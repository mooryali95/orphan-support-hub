-- =====================================================================
-- مستويات الصندوق، المرحلة الثالثة (docs/design/fund-levels.ar.md)
-- ---------------------------------------------------------------------
-- 1) الاستيراد من كشوف المكاتب: ملفّ CSV يُفحص في الخادم، ثم معاينةٌ بأخطاء كلّ صفّ
--    (admin_fund_allocation_import بـ _dry = true، تُنفَّذ كاملةً ثم تُتراجَع)، ثم مسوّداتٌ عبر
--    admin_fund_allocation_record نفسها وحدها (المدفوع، والنطاق، والعملة، والسقف، ولا تحويل).
--    الاعتماد كما هو: مشرفٌ آخر بجلسة aal2. لا تكرار: بصمة الدفعة وبصمة كلّ صفّ، والصفّ الذي
--    أنشأ تخصيصاً لا يُنشئ غيره أبداً. لا اسم طفلٍ في الملفّ؛ الطفل من المصدر.
-- 2) إشعار المتبرّع بأوّل تخصيصٍ معتمدٍ من كلّ دعم عبر cc_enqueue (غرض impact، فالبوابة والتعليق
--    والإيقاف تسري)، بمفتاح تكرارٍ لكلّ دعم: المبلغ والعملة والمكان والطريقة فقط، والرابط «أثري».
--    الضيف قبل الربط لا يُراسَل هنا (مساراته المسمّاة للإيصال والتذكير والردّ وحدها).
-- 3) تقرير التخصيص لكلّ دولةٍ ومكتبٍ وعملة: المستلَم، والمعتمد، والمسوّدات، وتكاليف التشغيل،
--    بلا تحويلٍ ولا جمعٍ عبر العملات؛ للمشرف بجلسة aal2، ولمشرف الدولة (country_can … manage)
--    في دوله، وغيرها not_found؛ والخلايا من 1 إلى 4 مخفيّة لفريق الدولة (cc_cell).
--    والتصدير للمشرف وحده، ويُسجَّل في fund_allocation_audit.
-- =====================================================================

ALTER TABLE public.fund_allocation_audit ALTER COLUMN allocation_id DROP NOT NULL;
ALTER TABLE public.fund_allocation_audit DROP CONSTRAINT IF EXISTS fund_allocation_audit_action_check;
ALTER TABLE public.fund_allocation_audit ADD CONSTRAINT fund_allocation_audit_action_check CHECK (
  action IN ('record', 'void', 'approve', 'import', 'report_export'));

-- ── دفعات الاستيراد وصفوفها: للإلحاق ────────────────────────────────
CREATE TABLE IF NOT EXISTS public.fund_allocation_imports (
  batch_key TEXT PRIMARY KEY CHECK (batch_key ~ '^[0-9a-f]{64}$'),
  country_code TEXT NOT NULL REFERENCES public.countries(code),
  uploaded_by UUID NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  rows_total INTEGER NOT NULL,
  rows_created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS public.fund_allocation_import_rows (
  batch_key TEXT NOT NULL REFERENCES public.fund_allocation_imports(batch_key),
  row_hash TEXT NOT NULL CHECK (row_hash ~ '^[0-9a-f]{64}$'),
  row_no INTEGER NOT NULL,
  allocation_id UUID REFERENCES public.fund_allocations(id),
  code TEXT NOT NULL,
  PRIMARY KEY (batch_key, row_hash)
);
-- الصفّ نفسه لا يُنشئ تخصيصاً ثانياً، ولو جاء في ملفٍّ آخر.
CREATE UNIQUE INDEX IF NOT EXISTS ux_fund_import_row_created
  ON public.fund_allocation_import_rows (row_hash) WHERE allocation_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.fund_import_append_only()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  RAISE EXCEPTION 'fund_import_append_only' USING ERRCODE = '42501';
END $fn$;
REVOKE ALL ON FUNCTION public.fund_import_append_only() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_fund_imports_guard ON public.fund_allocation_imports;
CREATE TRIGGER trg_fund_imports_guard BEFORE UPDATE OR DELETE ON public.fund_allocation_imports
  FOR EACH ROW EXECUTE FUNCTION public.fund_import_append_only();
DROP TRIGGER IF EXISTS trg_fund_import_rows_guard ON public.fund_allocation_import_rows;
CREATE TRIGGER trg_fund_import_rows_guard BEFORE UPDATE OR DELETE ON public.fund_allocation_import_rows
  FOR EACH ROW EXECUTE FUNCTION public.fund_import_append_only();

ALTER TABLE public.fund_allocation_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fund_allocation_import_rows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fund_allocation_imports, public.fund_allocation_import_rows FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.fund_allocation_imports, public.fund_allocation_import_rows TO service_role;

-- المرجع في الكشف: رقم إيصال الضيف (G-…) أو المعرّف المختصر كما تعرضه لوحة المصادر، أو المعرّف كاملاً.
CREATE OR REPLACE FUNCTION public.fund_import_resolve(_ref TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _r TEXT := upper(btrim(COALESCE(_ref, ''))); _hits JSONB;
BEGIN
  IF _r ~ '^G-[A-Z0-9-]{3,40}$' THEN
    SELECT jsonb_agg(jsonb_build_object('kind', 'guest_support', 'id', g.id)) INTO _hits
      FROM public.guest_supports g WHERE upper(g.receipt_no) = _r;
  ELSIF _r ~ '^[0-9A-F]{8}$' THEN
    SELECT jsonb_agg(x) INTO _hits FROM (
      SELECT jsonb_build_object('kind', 'pledge', 'id', p.id) AS x FROM public.support_pledges p
       WHERE upper(left(p.id::text, 8)) = _r
      UNION ALL
      SELECT jsonb_build_object('kind', 'guest_support', 'id', g.id) FROM public.guest_supports g
       WHERE upper(left(g.id::text, 8)) = _r) q;
  ELSIF _r ~ '^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$' THEN
    SELECT jsonb_agg(x) INTO _hits FROM (
      SELECT jsonb_build_object('kind', 'pledge', 'id', p.id) AS x FROM public.support_pledges p
       WHERE p.id = _r::uuid
      UNION ALL
      SELECT jsonb_build_object('kind', 'guest_support', 'id', g.id) FROM public.guest_supports g
       WHERE g.id = _r::uuid) q;
  ELSE
    RETURN jsonb_build_object('code', 'bad_ref');
  END IF;
  IF _hits IS NULL THEN RETURN jsonb_build_object('code', 'source_unknown'); END IF;
  IF jsonb_array_length(_hits) > 1 THEN RETURN jsonb_build_object('code', 'source_ambiguous'); END IF;
  RETURN _hits->0;
END $fn$;
REVOKE ALL ON FUNCTION public.fund_import_resolve(TEXT) FROM PUBLIC, anon, authenticated;

-- ── الاستيراد: معاينة (_dry) أو مسوّدات ──────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_fund_allocation_import(_country TEXT, _rows JSONB, _dry BOOLEAN DEFAULT true)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _batch TEXT; _row JSONB; _n BIGINT; _hash TEXT; _src JSONB; _res JSONB; _code TEXT; _alloc UUID;
  _out JSONB := '[]'::jsonb; _created INT := 0; _amount NUMERIC; _date DATE; _s JSONB;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501'; END IF;
  IF public.has_role(auth.uid(), 'admin') THEN
    IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
      RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
    END IF;
  ELSIF _country IS NULL OR NOT public.country_can(_country, 'upload') THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  IF _country IS NULL OR NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _country) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_country');
  END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) NOT BETWEEN 1 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_rows');
  END IF;
  _batch := encode(sha256(convert_to(_country || ':' || _rows::text, 'UTF8')), 'hex');
  IF NOT _dry AND EXISTS (SELECT 1 FROM public.fund_allocation_imports WHERE batch_key = _batch) THEN
    RETURN jsonb_build_object('ok', true, 'batch', _batch, 'replay', true, 'created', 0,
      'rows', COALESCE((SELECT jsonb_agg(jsonb_build_object('row', r.row_no, 'code', r.code,
                 'id', r.allocation_id) ORDER BY r.row_no)
               FROM public.fund_allocation_import_rows r WHERE r.batch_key = _batch), '[]'::jsonb));
  END IF;

  BEGIN
    INSERT INTO public.fund_allocation_imports (batch_key, country_code, uploaded_by, rows_total, rows_created)
    VALUES (_batch, _country, auth.uid(), jsonb_array_length(_rows), 0);
    FOR _row, _n IN SELECT e, o FROM jsonb_array_elements(_rows) WITH ORDINALITY AS t(e, o) LOOP
      _code := NULL; _alloc := NULL; _amount := NULL; _date := NULL;
      IF jsonb_typeof(_row) <> 'object' THEN
        _code := 'bad_row';
      ELSIF COALESCE(_row->>'amount', '') !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' THEN
        _code := 'bad_amount';
      ELSIF COALESCE(_row->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN
        _code := 'bad_date';
      ELSIF COALESCE(_row->>'currency', '') !~ '^[A-Z]{3}$' THEN
        _code := 'currency_mismatch';
      ELSIF NOT (COALESCE(_row->>'method', '') = ANY (ARRAY['cash_transfer', 'in_kind', 'training',
                 'school_fees', 'health', 'service', 'other', 'operating_costs'])) THEN
        _code := 'bad_method';
      ELSIF length(btrim(COALESCE(_row->>'place', ''))) NOT BETWEEN 2 AND 200
         OR length(COALESCE(_row->>'proof', '')) > 200
         OR length(COALESCE(_row->>'description', '')) > 500 THEN
        _code := 'bad_text';
      END IF;
      IF _code IS NULL THEN
        BEGIN _date := (_row->>'date')::date;
        EXCEPTION WHEN others THEN _code := 'bad_date';
        END;
        _amount := (_row->>'amount')::numeric;
      END IF;
      _hash := encode(sha256(convert_to(concat_ws('|', _country, upper(btrim(COALESCE(_row->>'ref', ''))),
                 btrim(COALESCE(_row->>'place', '')), _row->>'method', _amount::text, _row->>'currency',
                 _date::text, btrim(COALESCE(_row->>'proof', ''))), 'UTF8')), 'hex');
      IF _code IS NULL AND EXISTS (SELECT 1 FROM public.fund_allocation_import_rows r
                                    WHERE r.row_hash = _hash AND r.allocation_id IS NOT NULL) THEN
        _code := 'duplicate';
      END IF;
      IF _code IS NULL AND EXISTS (SELECT 1 FROM public.fund_allocation_import_rows r
                                    WHERE r.batch_key = _batch AND r.row_hash = _hash) THEN
        _code := 'duplicate';
      END IF;
      IF _code IS NULL THEN
        _src := public.fund_import_resolve(_row->>'ref');
        _code := _src->>'code';
      END IF;
      IF _code IS NULL THEN
        -- المنطقة والمكتب من المصدر نفسه، فالكشف لا يحتاجهما ولا يحمل طفلاً.
        _s := public.fund_source_scope(_src->>'kind', (_src->>'id')::uuid);
        _res := public.admin_fund_allocation_record(_src->>'kind', (_src->>'id')::uuid, _country,
          CASE WHEN _s->>'level' = 'region' THEN _s->>'region' END,
          CASE WHEN _s->>'level' = 'office' THEN (_s->>'office')::uuid END, NULL,
          btrim(_row->>'place'), _row->>'method',
          COALESCE(NULLIF(btrim(COALESCE(_row->>'description', '')), ''), btrim(_row->>'place')),
          _amount, _row->>'currency', _date, NULLIF(btrim(COALESCE(_row->>'proof', '')), ''));
        IF (_res->>'ok')::boolean THEN
          _alloc := (_res->>'id')::uuid; _code := 'created'; _created := _created + 1;
          INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, detail)
          VALUES (auth.uid(), 'import', _alloc, jsonb_build_object('batch', _batch, 'row', _n));
        ELSE
          _code := COALESCE(_res->>'code', 'refused');
        END IF;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.fund_allocation_import_rows r
                      WHERE r.batch_key = _batch AND r.row_hash = _hash) THEN
        INSERT INTO public.fund_allocation_import_rows (batch_key, row_hash, row_no, allocation_id, code)
        VALUES (_batch, _hash, _n, _alloc, _code);
      END IF;
      _out := _out || jsonb_build_object('row', _n, 'code', _code, 'id', _alloc,
                                         'available', _res->'available');
      _res := NULL;
    END LOOP;
    IF _dry THEN RAISE EXCEPTION 'fund_import_dry_run' USING ERRCODE = 'P0001'; END IF;
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'fund_import_dry_run' THEN RAISE; END IF;
  END;
  IF NOT _dry THEN
    -- العدد النهائيّ: للإلحاق، فيُسجَّل في التدقيق لا بتعديل الدفعة.
    INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, detail)
    VALUES (auth.uid(), 'import', NULL, jsonb_build_object('batch', _batch, 'country', _country,
            'rows', jsonb_array_length(_rows), 'created', _created));
  END IF;
  RETURN jsonb_build_object('ok', true, 'batch', _batch, 'dry', _dry, 'replay', false,
                            'created', _created, 'rows', _out);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_fund_allocation_import(TEXT, JSONB, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fund_allocation_import(TEXT, JSONB, BOOLEAN) TO authenticated;

-- ── إشعار أوّل تخصيصٍ معتمدٍ من كلّ دعم ─────────────────────────────
CREATE OR REPLACE FUNCTION public.fund_allocation_notify_first()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _uid UUID; _contact UUID; _method TEXT;
BEGIN
  IF NEW.source_kind = 'pledge' THEN
    SELECT supporter_id INTO _uid FROM public.support_pledges WHERE id = NEW.source_id;
  ELSIF NEW.source_kind = 'sponsorship' THEN
    SELECT sponsor_id INTO _uid FROM public.sponsorships WHERE id = NEW.source_id;
  ELSE
    -- الضيف قبل الربط: لا مسار ضيفٍ مسمّى لهذا، فلا رسالة. بعد الربط يُراسَل حسابه.
    SELECT claimed_by INTO _uid FROM public.guest_supports WHERE id = NEW.source_id;
  END IF;
  IF _uid IS NULL THEN RETURN NEW; END IF;
  _contact := public.cc_member_contact(_uid);
  IF _contact IS NULL THEN RETURN NEW; END IF;
  _method := CASE NEW.method WHEN 'cash_transfer' THEN 'تحويل نقديّ' WHEN 'in_kind' THEN 'عينيّ'
    WHEN 'training' THEN 'تدريب' WHEN 'school_fees' THEN 'رسوم مدرسية' WHEN 'health' THEN 'صحّة'
    WHEN 'service' THEN 'خدمة' WHEN 'operating_costs' THEN 'تكاليف التشغيل' ELSE 'أخرى' END;
  BEGIN
    PERFORM public.cc_enqueue(_contact, 'impact', 'other'::public.notification_kind,
      'صُرف من دعمك',
      format('صُرف %s %s في %s (%s). التفصيل في «أثري».',
             trim_scale(NEW.amount)::text, NEW.currency, NEW.place_label, _method),
      '/dashboard', 'fund_allocation_first', NEW.id, 'email', 'anonymous', NULL,
      'fund_first:' || NEW.source_kind || ':' || NEW.source_id);
  EXCEPTION WHEN SQLSTATE 'P0002' OR SQLSTATE '22023' OR SQLSTATE '42501' THEN NULL;
  END;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.fund_allocation_notify_first() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_fund_allocation_notify_first ON public.fund_allocations;
CREATE TRIGGER trg_fund_allocation_notify_first AFTER UPDATE OF status ON public.fund_allocations
  FOR EACH ROW WHEN (OLD.status = 'draft' AND NEW.status = 'approved' AND NEW.voided_at IS NULL)
  EXECUTE FUNCTION public.fund_allocation_notify_first();

-- ── التقرير: لكلّ دولةٍ ومكتبٍ وعملة ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.fund_allocation_report(_country TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _admin BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  _admin := public.has_role(auth.uid(), 'admin');
  IF _admin THEN
    IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'mfa_required');
    END IF;
  ELSIF _country IS NULL OR NOT public.country_can(_country, 'manage') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true, 'items', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
        'country', k.country, 'office', (SELECT f.name FROM public.offices f WHERE f.id = k.office_id),
        'currency', k.currency,
        'received_count', public.cc_cell(k.rc), 'received', public.cc_cell_amount(k.rc, k.ra),
        'approved_count', public.cc_cell(k.ac), 'approved', public.cc_cell_amount(k.ac, k.aa),
        'draft_count', public.cc_cell(k.dc), 'draft', public.cc_cell_amount(k.dc, k.da),
        'operating_count', public.cc_cell(k.oc), 'operating', public.cc_cell_amount(k.oc, k.oa))
      ORDER BY k.country, k.office_id NULLS FIRST, k.currency)
    FROM (
      SELECT country, office_id, currency,
             sum(rc)::bigint rc, sum(ra) ra, sum(ac)::bigint ac, sum(aa) aa,
             sum(dc)::bigint dc, sum(da) da, sum(oc)::bigint oc, sum(oa) oa
        FROM (
          -- المستلَم: المدفوع أو المؤكَّد، ناقص المردود، بعملته.
          SELECT p.country_code country, p.fund_office_id office_id, p.currency,
                 1 rc, p.amount ra, 0 ac, 0::numeric aa, 0 dc, 0::numeric da, 0 oc, 0::numeric oa
            FROM public.support_pledges p WHERE p.status IN ('active', 'fulfilled')
          UNION ALL
          SELECT g.country_code, g.fund_office_id, g.currency, 1, g.amount - g.refunded_amount, 0, 0, 0, 0, 0, 0
            FROM public.guest_supports g WHERE g.status IN ('paid', 'claimed')
          UNION ALL
          SELECT a.country_code, a.office_id, a.currency, 0, 0,
                 (a.status = 'approved')::int, CASE WHEN a.status = 'approved' THEN a.amount ELSE 0 END,
                 (a.status = 'draft')::int, CASE WHEN a.status = 'draft' THEN a.amount ELSE 0 END,
                 (a.status = 'approved' AND a.method = 'operating_costs')::int,
                 CASE WHEN a.status = 'approved' AND a.method = 'operating_costs' THEN a.amount ELSE 0 END
            FROM public.fund_allocations a WHERE a.voided_at IS NULL) u
       WHERE _country IS NULL OR u.country = _country
       GROUP BY country, office_id, currency) k), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.fund_allocation_report(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fund_allocation_report(TEXT) TO authenticated;

-- التصدير: للمشرف بجلسة aal2، ويُسجَّل قبل أن يُعاد التقرير.
CREATE OR REPLACE FUNCTION public.admin_fund_allocation_report_export(_country TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'mfa_required');
  END IF;
  INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, detail)
  VALUES (auth.uid(), 'report_export', NULL, jsonb_build_object('country', _country));
  RETURN public.fund_allocation_report(_country);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_fund_allocation_report_export(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fund_allocation_report_export(TEXT) TO authenticated;
