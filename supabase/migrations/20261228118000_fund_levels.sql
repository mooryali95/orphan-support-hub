-- =====================================================================
-- مستويات الصندوق العامّ وسجلّ التخصيص (docs/design/fund-levels.ar.md)
-- ---------------------------------------------------------------------
-- قرار المالك (8 ديسمبر 2026): الدعم قد يكون لطفل، أو لمنطقة، أو لدولة، أو لمكتبٍ من مكاتب
-- الندوة، أو عامّاً «بتقدير الندوة». يجب أن يكون المستوى واضحاً عند التعهّد، وحين يُصرف يظهر
-- أين، وفي أيّ مكان، وكيف وُزّع.
--
-- 1) `fund_level` على `support_pledges` و`guest_supports`: child · group · institution ·
--    region · country · office · wamy_general. يُشتقّ من `target_type` إن لم يُرسَل، ويُفحص
--    اتّساقه معه: office يحتاج `fund_office_id` في الدولة نفسها، وwamy_general يبقى
--    `target_type = 'country'` ودولته للتسوية والتوجيه وحدهما.
-- 2) `fund_allocations`: كلّ صرفٍ من مصدر (تعهّد، دعم ضيف، كفالة) إلى مكانٍ وطريقة، بعملة
--    المصدر نفسها ولا تحويل، ولا يتجاوز مجموعه (لكلّ مصدر) مبلغ المصدر ناقص المردود.
--    المكان داخل نطاق المصدر. للإلحاق وحده؛ الخطأ يُبطَل بسبب ولا يُحذف.
-- 3) `my_fund_allocations`: المتبرّع يرى صرف ما دعمه هو فقط، بلا معرّف طفلٍ ولا اسمه ولا صورته،
--    سطراً سطراً بلا جمعٍ عبر الأنواع أو العملات (الجمع والعرض في «أثري» لاحقاً).
-- =====================================================================

-- ── المستوى على التعهّد ودعم الضيف ────────────────────────────────────
ALTER TABLE public.support_pledges
  ADD COLUMN IF NOT EXISTS fund_level TEXT,
  ADD COLUMN IF NOT EXISTS fund_office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.guest_supports
  ADD COLUMN IF NOT EXISTS fund_level TEXT,
  ADD COLUMN IF NOT EXISTS fund_office_id UUID REFERENCES public.offices(id);

CREATE OR REPLACE FUNCTION public.fund_level_of_target(_target TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _target WHEN 'orphan' THEN 'child' WHEN 'group' THEN 'group'
                      WHEN 'institution' THEN 'institution' WHEN 'region' THEN 'region'
                      WHEN 'country' THEN 'country' END;
$$;
REVOKE ALL ON FUNCTION public.fund_level_of_target(TEXT) FROM PUBLIC, anon, authenticated;

UPDATE public.support_pledges SET fund_level = public.fund_level_of_target(target_type) WHERE fund_level IS NULL;
UPDATE public.guest_supports SET fund_level = public.fund_level_of_target(target_type) WHERE fund_level IS NULL;

-- يُشتقّ المستوى إن غاب، ويُفحص المكتب: موجودٌ ونشطٌ وفي دولة الدعم.
CREATE OR REPLACE FUNCTION public.fund_level_fill()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF NEW.fund_level IS NULL THEN NEW.fund_level := public.fund_level_of_target(NEW.target_type); END IF;
  IF NEW.fund_level = 'office' AND NOT EXISTS (
       SELECT 1 FROM public.offices f
        WHERE f.id = NEW.fund_office_id AND f.country_code = NEW.country_code AND f.active) THEN
    RAISE EXCEPTION 'fund_office_mismatch' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.fund_level_fill() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_pledge_fund_level ON public.support_pledges;
CREATE TRIGGER trg_pledge_fund_level BEFORE INSERT OR UPDATE OF fund_level, fund_office_id, target_type, country_code
  ON public.support_pledges FOR EACH ROW EXECUTE FUNCTION public.fund_level_fill();
DROP TRIGGER IF EXISTS trg_guest_fund_level ON public.guest_supports;
CREATE TRIGGER trg_guest_fund_level BEFORE INSERT OR UPDATE OF fund_level, fund_office_id, target_type, country_code
  ON public.guest_supports FOR EACH ROW EXECUTE FUNCTION public.fund_level_fill();

ALTER TABLE public.support_pledges DROP CONSTRAINT IF EXISTS ck_pledge_fund_level;
ALTER TABLE public.support_pledges ADD CONSTRAINT ck_pledge_fund_level CHECK (
  -- NULL (صفٌّ كُتب والمُشغِّلات معطّلة) يُقرأ مشتقّاً من الهدف عبر fund_level_of_target.
  (fund_level IS NULL AND fund_office_id IS NULL)
  OR (fund_level = public.fund_level_of_target(target_type) AND fund_office_id IS NULL)
  OR (fund_level IN ('office', 'wamy_general') AND target_type = 'country'
        AND (fund_level = 'office') = (fund_office_id IS NOT NULL)));
ALTER TABLE public.guest_supports DROP CONSTRAINT IF EXISTS ck_guest_fund_level;
ALTER TABLE public.guest_supports ADD CONSTRAINT ck_guest_fund_level CHECK (
  -- NULL (صفٌّ كُتب والمُشغِّلات معطّلة) يُقرأ مشتقّاً من الهدف عبر fund_level_of_target.
  (fund_level IS NULL AND fund_office_id IS NULL)
  OR (fund_level = public.fund_level_of_target(target_type) AND fund_office_id IS NULL)
  OR (fund_level IN ('office', 'wamy_general') AND target_type = 'country'
        AND (fund_level = 'office') = (fund_office_id IS NOT NULL)));

-- ── سجلّ التخصيص ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.fund_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_kind TEXT NOT NULL CHECK (source_kind IN ('pledge', 'guest_support', 'sponsorship')),
  source_id UUID NOT NULL,
  fund_level TEXT NOT NULL CHECK (fund_level IN ('child', 'group', 'institution', 'region',
                                                 'country', 'office', 'wamy_general')),
  country_code TEXT NOT NULL REFERENCES public.countries(code),
  region TEXT CHECK (region IS NULL OR length(region) <= 120),
  office_id UUID REFERENCES public.offices(id),
  orphan_id UUID REFERENCES public.orphans(id),
  place_label TEXT NOT NULL CHECK (length(btrim(place_label)) BETWEEN 2 AND 200),
  method TEXT NOT NULL CHECK (method IN ('cash_transfer', 'in_kind', 'training', 'school_fees',
                                         'health', 'service', 'other')),
  description TEXT NOT NULL CHECK (length(btrim(description)) BETWEEN 3 AND 500),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  spent_on DATE NOT NULL,
  evidence_ref TEXT CHECK (evidence_ref IS NULL OR length(evidence_ref) <= 200),
  recorded_by UUID NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  voided_at TIMESTAMPTZ,
  voided_by UUID,
  void_reason TEXT CHECK (void_reason IS NULL OR length(void_reason) <= 500)
);
CREATE INDEX IF NOT EXISTS idx_fund_allocations_source ON public.fund_allocations (source_kind, source_id);
CREATE INDEX IF NOT EXISTS idx_fund_allocations_place ON public.fund_allocations (country_code, spent_on DESC);

CREATE TABLE IF NOT EXISTS public.fund_allocation_audit (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor UUID,
  action TEXT NOT NULL CHECK (action IN ('record', 'void')),
  allocation_id UUID NOT NULL,
  reason TEXT,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE OR REPLACE FUNCTION public.fund_allocation_audit_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  RAISE EXCEPTION 'fund_allocation_audit_append_only' USING ERRCODE = '42501';
END $fn$;
REVOKE ALL ON FUNCTION public.fund_allocation_audit_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_fund_allocation_audit_guard ON public.fund_allocation_audit;
CREATE TRIGGER trg_fund_allocation_audit_guard BEFORE UPDATE OR DELETE ON public.fund_allocation_audit
  FOR EACH ROW EXECUTE FUNCTION public.fund_allocation_audit_guard();

-- التخصيص لا يُحذف، ولا يتغيّر إلا إبطالُه مرّةً واحدة.
CREATE OR REPLACE FUNCTION public.fund_allocations_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.voided_at IS NOT NULL
     OR (to_jsonb(NEW) - 'voided_at' - 'voided_by' - 'void_reason')
        IS DISTINCT FROM (to_jsonb(OLD) - 'voided_at' - 'voided_by' - 'void_reason') THEN
    RAISE EXCEPTION 'fund_allocation_immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.fund_allocations_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_fund_allocations_guard ON public.fund_allocations;
CREATE TRIGGER trg_fund_allocations_guard BEFORE UPDATE OR DELETE ON public.fund_allocations
  FOR EACH ROW EXECUTE FUNCTION public.fund_allocations_guard();

ALTER TABLE public.fund_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fund_allocation_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fund_allocations, public.fund_allocation_audit FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.fund_allocations, public.fund_allocation_audit TO service_role;
REVOKE ALL ON SEQUENCE public.fund_allocation_audit_id_seq FROM PUBLIC, anon, authenticated;

-- نطاق المصدر: المستوى والدولة والمنطقة والمكتب والطفل والعملة والمبلغ المتاح.
CREATE OR REPLACE FUNCTION public.fund_source_scope(_kind TEXT, _id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _j JSONB;
BEGIN
  IF _kind = 'pledge' THEN
    SELECT jsonb_build_object('level', COALESCE(p.fund_level, public.fund_level_of_target(p.target_type)), 'country', p.country_code, 'region', p.region,
             'office', p.fund_office_id, 'orphan', p.orphan_id, 'currency', p.currency,
             'available', p.amount, 'live', p.status <> 'cancelled')
      INTO _j FROM public.support_pledges p WHERE p.id = _id;
  ELSIF _kind = 'guest_support' THEN
    SELECT jsonb_build_object('level', COALESCE(g.fund_level, public.fund_level_of_target(g.target_type)), 'country', g.country_code, 'region', g.region,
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
                                       AND sp.currency = s.currency), 0),
             'live', true)
      INTO _j FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id WHERE s.id = _id;
  END IF;
  RETURN _j;
END $fn$;
REVOKE ALL ON FUNCTION public.fund_source_scope(TEXT, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_fund_allocation_record(
  _source_kind TEXT, _source_id UUID, _country TEXT, _region TEXT, _office UUID, _orphan UUID,
  _place_label TEXT, _method TEXT, _description TEXT, _amount NUMERIC, _currency TEXT,
  _spent_on DATE, _evidence_ref TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _s JSONB; _used NUMERIC; _id UUID; _lvl TEXT;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;
  _s := public.fund_source_scope(_source_kind, _source_id);
  IF _s IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'source_unknown'); END IF;
  IF NOT (_s->>'live')::boolean THEN RETURN jsonb_build_object('ok', false, 'code', 'source_not_live'); END IF;
  _lvl := _s->>'level';
  -- لا تحويل: عملة المصدر وحدها.
  IF _currency IS DISTINCT FROM _s->>'currency' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'currency_mismatch');
  END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RETURN jsonb_build_object('ok', false, 'code', 'bad_amount'); END IF;
  IF _spent_on IS NULL OR _spent_on > current_date THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_date');
  END IF;
  -- المكان داخل نطاق المصدر. «بتقدير الندوة» وحده يجوز في أيّ دولة.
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
  SELECT COALESCE(sum(amount), 0) INTO _used FROM public.fund_allocations
   WHERE source_kind = _source_kind AND source_id = _source_id AND voided_at IS NULL;
  IF _used + _amount > (_s->>'available')::numeric THEN
    RETURN jsonb_build_object('ok', false, 'code', 'over_allocated',
                              'available', (_s->>'available')::numeric - _used);
  END IF;
  INSERT INTO public.fund_allocations (source_kind, source_id, fund_level, country_code, region, office_id,
    orphan_id, place_label, method, description, amount, currency, spent_on, evidence_ref, recorded_by)
  VALUES (_source_kind, _source_id, _lvl, _country, NULLIF(btrim(COALESCE(_region, '')), ''), _office,
    _orphan, btrim(COALESCE(_place_label, '')), _method, btrim(COALESCE(_description, '')), _amount, _currency,
    _spent_on, NULLIF(btrim(COALESCE(_evidence_ref, '')), ''), auth.uid())
  RETURNING id INTO _id;
  INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, detail)
  VALUES (auth.uid(), 'record', _id, jsonb_build_object('source_kind', _source_kind, 'source_id', _source_id,
          'amount', _amount, 'currency', _currency));
  RETURN jsonb_build_object('ok', true, 'id', _id);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_fund_allocation_record(TEXT, UUID, TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT,
  NUMERIC, TEXT, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fund_allocation_record(TEXT, UUID, TEXT, TEXT, UUID, UUID, TEXT, TEXT, TEXT,
  NUMERIC, TEXT, DATE, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_fund_allocation_void(_id UUID, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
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
  UPDATE public.fund_allocations SET voided_at = now(), voided_by = auth.uid(), void_reason = btrim(_reason)
   WHERE id = _id AND voided_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, reason)
  VALUES (auth.uid(), 'void', _id, btrim(_reason));
  RETURN jsonb_build_object('ok', true);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_fund_allocation_void(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fund_allocation_void(UUID, TEXT) TO authenticated;

-- أثر المتبرّع: صرفُ ما دعمه هو وحده، سطراً سطراً، بلا جمعٍ ولا تحويل ولا بيانات طفل.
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
   WHERE a.voided_at IS NULL), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.my_fund_allocations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_fund_allocations() TO authenticated;
