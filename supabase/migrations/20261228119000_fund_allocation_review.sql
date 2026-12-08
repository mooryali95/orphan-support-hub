-- =====================================================================
-- مستويات الصندوق، المرحلة الثانية (docs/design/fund-levels.ar.md)
-- ---------------------------------------------------------------------
-- قرارات المالك (8 ديسمبر 2026) على أسئلة المرحلة الأولى:
-- 1) «عامّ بتقدير الندوة» متاحٌ للضيف أيضاً؛ يُسوّى بعملة طريق دولة الدافع (payment_currency_ok
--    كما هو) ولا يُحوَّل. لا يتغيّر شيءٌ في القيد: الضيف يضع المستوى قبل الدفع وحده.
-- 2) لا تخصيص من تعهّدٍ أو دعمٍ لم يُدفع أو يُؤكَّد: التعهّد `active` أو `fulfilled` وحدهما
--    (كان: كلّ ما لم يُلغَ)، ودعم الضيف `paid` أو `claimed`، والكفالة بمدفوعها.
-- 3) أربع أعين: عضو فريق الدولة (country_can … upload) أو المشرف يسجّل مسوّدة؛ ومشرفٌ آخر يعتمدها
--    بجلسة aal2 وسبب. لا يرى المتبرّع إلا المعتمد. السجلّ للإلحاق.
-- 4) حصّة تكاليف التشغيل، إن وُجدت، طريقةٌ مستقلّة `operating_costs` تُعرض سطراً موسوماً
--    «تكاليف التشغيل»، لا تُخفى ولا تُجمع عبر العملات.
-- وتمرير المستوى عند التعهّد: `set_my_pledge_fund_level` (صاحب التعهّد، والتعهّد معلّق)،
-- و`public_fund_offices` (مكاتب الندوة النشطة الحقيقية في دولة) لاختيار المكتب.
-- =====================================================================

-- ── الحالة والاعتماد والطريقة ─────────────────────────────────────────
ALTER TABLE public.fund_allocations
  ADD COLUMN IF NOT EXISTS status TEXT,
  ADD COLUMN IF NOT EXISTS approved_by UUID,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approve_reason TEXT CHECK (approve_reason IS NULL OR length(approve_reason) <= 500);

-- ما سُجّل قبل هذه الهجرة سجّله مشرفٌ بجلسة aal2، فيبقى ظاهراً كما كان.
ALTER TABLE public.fund_allocations DISABLE TRIGGER trg_fund_allocations_guard;
UPDATE public.fund_allocations SET status = 'approved', approved_by = recorded_by, approved_at = recorded_at
 WHERE status IS NULL;
ALTER TABLE public.fund_allocations ENABLE TRIGGER trg_fund_allocations_guard;
ALTER TABLE public.fund_allocations ALTER COLUMN status SET DEFAULT 'draft';
ALTER TABLE public.fund_allocations ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.fund_allocations DROP CONSTRAINT IF EXISTS ck_fund_allocation_status;
ALTER TABLE public.fund_allocations ADD CONSTRAINT ck_fund_allocation_status CHECK (
  (status = 'draft' AND approved_by IS NULL AND approved_at IS NULL)
  OR (status = 'approved' AND approved_by IS NOT NULL AND approved_at IS NOT NULL));

ALTER TABLE public.fund_allocations DROP CONSTRAINT IF EXISTS fund_allocations_method_check;
ALTER TABLE public.fund_allocations ADD CONSTRAINT fund_allocations_method_check CHECK (
  method IN ('cash_transfer', 'in_kind', 'training', 'school_fees', 'health', 'service', 'other',
             'operating_costs'));

ALTER TABLE public.fund_allocation_audit DROP CONSTRAINT IF EXISTS fund_allocation_audit_action_check;
ALTER TABLE public.fund_allocation_audit ADD CONSTRAINT fund_allocation_audit_action_check CHECK (
  action IN ('record', 'void', 'approve'));

-- لا حذف؛ والتغيّر الوحيد: اعتمادٌ مرّةً (مسوّدة ← معتمد) أو إبطالٌ مرّة.
CREATE OR REPLACE FUNCTION public.fund_allocations_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
DECLARE _free TEXT[] := ARRAY['voided_at', 'voided_by', 'void_reason',
                              'status', 'approved_by', 'approved_at', 'approve_reason'];
BEGIN
  IF TG_OP = 'DELETE' OR OLD.voided_at IS NOT NULL
     OR (to_jsonb(NEW) - _free) IS DISTINCT FROM (to_jsonb(OLD) - _free)
     OR (OLD.status = 'approved' AND (NEW.status IS DISTINCT FROM 'approved'
           OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
           OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
           OR NEW.approve_reason IS DISTINCT FROM OLD.approve_reason))
     OR (NEW.status = 'approved' AND NEW.approved_by IS NOT DISTINCT FROM NEW.recorded_by
           AND OLD.status = 'draft') THEN
    RAISE EXCEPTION 'fund_allocation_immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.fund_allocations_guard() FROM PUBLIC, anon, authenticated;

-- ── المصدر: المدفوع أو المؤكَّد وحده ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.fund_source_scope(_kind TEXT, _id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _j JSONB;
BEGIN
  IF _kind = 'pledge' THEN
    SELECT jsonb_build_object('level', COALESCE(p.fund_level, public.fund_level_of_target(p.target_type)),
             'country', p.country_code, 'region', p.region,
             'office', p.fund_office_id, 'orphan', p.orphan_id, 'currency', p.currency,
             'available', p.amount, 'live', p.status IN ('active', 'fulfilled'))
      INTO _j FROM public.support_pledges p WHERE p.id = _id;
  ELSIF _kind = 'guest_support' THEN
    SELECT jsonb_build_object('level', COALESCE(g.fund_level, public.fund_level_of_target(g.target_type)),
             'country', g.country_code, 'region', g.region,
             'office', g.fund_office_id, 'orphan', g.orphan_id, 'currency', g.currency,
             'available', g.amount - g.refunded_amount,
             'live', g.status IN ('paid', 'claimed'))
      INTO _j FROM public.guest_supports g WHERE g.id = _id;
  ELSIF _kind = 'sponsorship' THEN
    SELECT jsonb_build_object('level', 'child', 'country', o.country_code, 'region', NULL,
             'office', NULL, 'orphan', s.orphan_id, 'currency', s.currency,
             'available', COALESCE((SELECT sum(sp.amount - COALESCE(sp.refunded_amount, 0))
                                      FROM public.sponsorship_payments sp
                                     WHERE sp.sponsorship_id = s.id AND sp.status::text = 'paid'
                                       AND sp.currency = s.currency), 0))
      INTO _j FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id WHERE s.id = _id;
    -- كفالةٌ بلا دفعةٍ مؤكَّدة لا يُخصَّص منها.
    IF _j IS NOT NULL THEN _j := _j || jsonb_build_object('live', (_j->>'available')::numeric > 0); END IF;
  END IF;
  RETURN _j;
END $fn$;
REVOKE ALL ON FUNCTION public.fund_source_scope(TEXT, UUID) FROM PUBLIC, anon, authenticated;

-- ── التسجيل: مسوّدة من فريق الدولة أو المشرف ─────────────────────────
CREATE OR REPLACE FUNCTION public.admin_fund_allocation_record(
  _source_kind TEXT, _source_id UUID, _country TEXT, _region TEXT, _office UUID, _orphan UUID,
  _place_label TEXT, _method TEXT, _description TEXT, _amount NUMERIC, _currency TEXT,
  _spent_on DATE, _evidence_ref TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _s JSONB; _used NUMERIC; _id UUID; _lvl TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501'; END IF;
  IF public.has_role(auth.uid(), 'admin') THEN
    IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
      RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
    END IF;
  ELSIF _country IS NULL OR NOT public.country_can(_country, 'upload') THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  _s := public.fund_source_scope(_source_kind, _source_id);
  IF _s IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'source_unknown'); END IF;
  IF NOT (_s->>'live')::boolean THEN RETURN jsonb_build_object('ok', false, 'code', 'source_not_live'); END IF;
  _lvl := _s->>'level';
  IF _currency IS DISTINCT FROM _s->>'currency' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'currency_mismatch');
  END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RETURN jsonb_build_object('ok', false, 'code', 'bad_amount'); END IF;
  IF _spent_on IS NULL OR _spent_on > current_date THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_date');
  END IF;
  -- طفل المصدر يُؤخذ من المصدر نفسه، فلا تحتاج الواجهة معرّف طفل.
  IF _lvl = 'child' AND _orphan IS NULL THEN _orphan := (_s->>'orphan')::uuid; END IF;
  IF _lvl <> 'wamy_general' AND _country IS DISTINCT FROM _s->>'country' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'out_of_scope');
  END IF;
  IF (_lvl = 'region' AND _region IS DISTINCT FROM _s->>'region')
     OR (_lvl = 'office' AND _office IS DISTINCT FROM (_s->>'office')::uuid)
     OR (_lvl = 'child' AND _orphan IS DISTINCT FROM (_s->>'orphan')::uuid)
     OR (_lvl <> 'child' AND _orphan IS NOT NULL) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'out_of_scope');
  END IF;
  IF _office IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.offices f
                                           WHERE f.id = _office AND f.country_code = _country) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'out_of_scope');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('fund_alloc:' || _source_kind || ':' || _source_id::text, 11));
  -- المسوّدات تحجز من المتاح أيضاً، فلا تتجاوز مسوّدتان معاً المبلغ.
  SELECT COALESCE(sum(amount), 0) INTO _used FROM public.fund_allocations
   WHERE source_kind = _source_kind AND source_id = _source_id AND voided_at IS NULL;
  IF _used + _amount > (_s->>'available')::numeric THEN
    RETURN jsonb_build_object('ok', false, 'code', 'over_allocated',
                              'available', (_s->>'available')::numeric - _used);
  END IF;
  INSERT INTO public.fund_allocations (source_kind, source_id, fund_level, country_code, region, office_id,
    orphan_id, place_label, method, description, amount, currency, spent_on, evidence_ref, recorded_by, status)
  VALUES (_source_kind, _source_id, _lvl, _country, NULLIF(btrim(COALESCE(_region, '')), ''), _office,
    _orphan, btrim(COALESCE(_place_label, '')), _method, btrim(COALESCE(_description, '')), _amount, _currency,
    _spent_on, NULLIF(btrim(COALESCE(_evidence_ref, '')), ''), auth.uid(), 'draft')
  RETURNING id INTO _id;
  INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, detail)
  VALUES (auth.uid(), 'record', _id, jsonb_build_object('source_kind', _source_kind, 'source_id', _source_id,
          'amount', _amount, 'currency', _currency, 'method', _method));
  RETURN jsonb_build_object('ok', true, 'id', _id, 'status', 'draft');
END $fn$;

-- ── الاعتماد: مشرفٌ آخر، aal2، وسبب ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_fund_allocation_approve(_id UUID, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _a public.fund_allocations; _s JSONB; _other NUMERIC;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  SELECT * INTO _a FROM public.fund_allocations WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR _a.voided_at IS NOT NULL OR _a.status <> 'draft' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  IF _a.recorded_by = auth.uid() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'same_person');
  END IF;
  -- المصدر قد رُدّ أو أُلغي منذ المسوّدة: يُعاد الفحص.
  _s := public.fund_source_scope(_a.source_kind, _a.source_id);
  IF _s IS NULL OR NOT (_s->>'live')::boolean THEN
    RETURN jsonb_build_object('ok', false, 'code', 'source_not_live');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('fund_alloc:' || _a.source_kind || ':' || _a.source_id::text, 11));
  SELECT COALESCE(sum(amount), 0) INTO _other FROM public.fund_allocations
   WHERE source_kind = _a.source_kind AND source_id = _a.source_id AND voided_at IS NULL
     AND status = 'approved';
  IF _other + _a.amount > (_s->>'available')::numeric THEN
    RETURN jsonb_build_object('ok', false, 'code', 'over_allocated',
                              'available', (_s->>'available')::numeric - _other);
  END IF;
  UPDATE public.fund_allocations
     SET status = 'approved', approved_by = auth.uid(), approved_at = now(), approve_reason = btrim(_reason)
   WHERE id = _id;
  INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, reason)
  VALUES (auth.uid(), 'approve', _id, btrim(_reason));
  RETURN jsonb_build_object('ok', true);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_fund_allocation_approve(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fund_allocation_approve(UUID, TEXT) TO authenticated;

-- ── قائمة الإدارة: بلا معرّف طفلٍ ولا اسمه ولا صورته، والمسجِّل مقنّع ──
CREATE OR REPLACE FUNCTION public.admin_fund_allocations_list(_status TEXT DEFAULT 'draft')
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true, 'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', a.id, 'source_kind', a.source_kind, 'source_ref', upper(left(a.source_id::text, 8)),
      'level', a.fund_level, 'country', a.country_code, 'region', a.region,
      'office', (SELECT f.name FROM public.offices f WHERE f.id = a.office_id),
      'place', a.place_label, 'method', a.method, 'description', a.description,
      'amount', a.amount, 'currency', a.currency, 'spent_on', a.spent_on,
      'evidence_ref', a.evidence_ref, 'status', a.status,
      'recorded_by', public.mask_email((SELECT u.email FROM auth.users u WHERE u.id = a.recorded_by)),
      'recorded_by_me', a.recorded_by = auth.uid(), 'recorded_at', a.recorded_at,
      'approved_at', a.approved_at) ORDER BY a.recorded_at DESC)
    FROM (SELECT * FROM public.fund_allocations
           WHERE voided_at IS NULL AND status = COALESCE(_status, 'draft')
           ORDER BY recorded_at DESC LIMIT 200) a), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_fund_allocations_list(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fund_allocations_list(TEXT) TO authenticated;

-- مصادر قابلة للتخصيص في دولة: المدفوع أو المؤكَّد، وما بقي منه، بلا متبرّعٍ ولا طفل.
CREATE OR REPLACE FUNCTION public.admin_fund_sources(_country TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF auth.uid() IS NULL OR _country IS NULL OR NOT public.country_can(_country, 'read') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true, 'items', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'ref') FROM (
    SELECT jsonb_build_object('kind', src.kind, 'id', src.id, 'ref', upper(left(src.id::text, 8)),
             'level', sc->>'level', 'region', sc->>'region',
             'office_id', sc->>'office',
             'office', (SELECT f.name FROM public.offices f WHERE f.id = (sc->>'office')::uuid),
             'currency', sc->>'currency', 'amount', (sc->>'available')::numeric,
             'remaining', (sc->>'available')::numeric - COALESCE((SELECT sum(a.amount)
                FROM public.fund_allocations a WHERE a.source_kind = src.kind AND a.source_id = src.id
                 AND a.voided_at IS NULL), 0)) AS x
      FROM (SELECT 'pledge'::text AS kind, p.id FROM public.support_pledges p
             WHERE p.country_code = _country AND p.status IN ('active', 'fulfilled')
            UNION ALL
            SELECT 'guest_support', g.id FROM public.guest_supports g
             WHERE g.country_code = _country AND g.status IN ('paid', 'claimed')) src
      CROSS JOIN LATERAL public.fund_source_scope(src.kind, src.id) sc
     LIMIT 200) q), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_fund_sources(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fund_sources(TEXT) TO authenticated;

-- ── أثر المتبرّع: المعتمد وحده ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.my_fund_allocations()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _uid UUID := auth.uid();
BEGIN
  IF _uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  RETURN jsonb_build_object('ok', true, 'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', a.id, 'source_kind', a.source_kind, 'source_id', a.source_id,
      'support_kind', src.support_kind, 'level', a.fund_level,
      'country', a.country_code, 'region', a.region,
      'office', (SELECT f.name FROM public.offices f WHERE f.id = a.office_id),
      'place', a.place_label, 'method', a.method, 'description', a.description,
      'amount', a.amount, 'currency', a.currency, 'spent_on', a.spent_on)
      ORDER BY a.spent_on DESC, a.recorded_at DESC)
    FROM public.fund_allocations a
    JOIN (SELECT 'pledge'::text AS k, p.id, p.kind AS support_kind FROM public.support_pledges p
           WHERE p.supporter_id = _uid
          UNION ALL
          SELECT 'guest_support', g.id, g.support_kind FROM public.guest_supports g WHERE g.claimed_by = _uid
          UNION ALL
          SELECT 'sponsorship', s.id, 'sponsorship' FROM public.sponsorships s WHERE s.sponsor_id = _uid) src
      ON src.k = a.source_kind AND src.id = a.source_id
   WHERE a.voided_at IS NULL AND a.status = 'approved'), '[]'::jsonb));
END $fn$;

-- ── المستوى عند التعهّد ─────────────────────────────────────────────
-- صاحب التعهّد يحدّد مستوى دعمه لدولة (الدولة، أو مكتبٌ فيها، أو عامّ بتقدير الندوة) ما دام معلّقاً.
CREATE OR REPLACE FUNCTION public.set_my_pledge_fund_level(_pledge UUID, _level TEXT, _office UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _p public.support_pledges;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'auth_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _p FROM public.support_pledges WHERE id = _pledge AND supporter_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR _p.status <> 'pending' THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  IF _p.target_type <> 'country' OR _level NOT IN ('country', 'office', 'wamy_general') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_level');
  END IF;
  IF _level <> 'office' THEN _office := NULL; END IF;
  BEGIN
    UPDATE public.support_pledges SET fund_level = _level, fund_office_id = _office WHERE id = _pledge;
  EXCEPTION WHEN check_violation THEN
    RETURN jsonb_build_object('ok', false, 'code', 'fund_office_mismatch');
  END;
  RETURN jsonb_build_object('ok', true);
END $fn$;
REVOKE ALL ON FUNCTION public.set_my_pledge_fund_level(UUID, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_pledge_fund_level(UUID, TEXT, UUID) TO authenticated;

-- مكاتب الندوة النشطة الحقيقية في دولة (لا التجريبية): المعرّف والاسم فقط.
CREATE OR REPLACE FUNCTION public.public_fund_offices(_country TEXT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) ORDER BY o.name), '[]'::jsonb)
    FROM public.offices o
   WHERE o.country_code = upper(_country) AND o.active AND NOT COALESCE(o.is_demo, false);
$fn$;
REVOKE ALL ON FUNCTION public.public_fund_offices(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_fund_offices(TEXT) TO anon, authenticated, service_role;
