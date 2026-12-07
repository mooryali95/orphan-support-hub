-- نمط مبلغ الكفالة الشهرية (قرار المالك): يختاره المشرف لكلّ مبلغٍ منشور.
--
-- • `mode`: 'minimum' (الحدّ الأدنى، وللكافل أن يزيد) أو 'fixed' (المبلغ نفسه بالضبط).
--   الافتراض 'minimum'، فما نُشر قبل هذه الهجرة يبقى حدّاً أدنى كما كان.
-- • يُضبط في المسودّة والتعديل، ويراه المعتمِد ضمن ما ينشره (العينان كما هما)، ويُسجَّل
--   في `sponsorship_amount_audit` مع كلّ مسودّةٍ وتعديلٍ ونشر. المنشور لا يتغيّر نمطه.
-- • القراءة العامة تعيد النمط، والحكم `sponsorship_amount_check` يعيد 'above' لمبلغٍ
--   أكبر من مبلغٍ ثابت، فيرفض البدء (`sponsorship_amount_fixed`). لا تحويل بين العملات.

ALTER TABLE public.sponsorship_amounts
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'minimum' CHECK (mode IN ('minimum', 'fixed'));

CREATE OR REPLACE FUNCTION public.sponsorship_amounts_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'sponsorship_amount_immutable'; END IF;
  IF OLD.status IN ('published', 'retired') THEN
    IF OLD.status = 'retired'
       OR NEW.status <> 'retired'
       OR (NEW.scope, NEW.currency, NEW.monthly_amount, NEW.mode, NEW.effective_from, NEW.version, NEW.created_by,
           NEW.approved_by, NEW.published_at)
          IS DISTINCT FROM
          (OLD.scope, OLD.currency, OLD.monthly_amount, OLD.mode, OLD.effective_from, OLD.version, OLD.created_by,
           OLD.approved_by, OLD.published_at) THEN
      RAISE EXCEPTION 'sponsorship_amount_immutable';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.sponsorship_amounts_guard() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sponsorship_amounts_live(_scope TEXT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'currency', l.currency, 'amount', l.monthly_amount, 'mode', l.mode,
           'effective_from', l.effective_from)
           ORDER BY l.currency), '[]'::jsonb)
    FROM (SELECT DISTINCT ON (a.currency) a.currency, a.monthly_amount, a.mode, a.effective_from
            FROM public.sponsorship_amounts a
           WHERE a.scope = _scope AND a.status = 'published' AND a.effective_from <= current_date
           ORDER BY a.currency, a.effective_from DESC, a.version DESC) l;
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_amounts_live(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sponsorship_amounts_live(TEXT) TO service_role;

/**
 * حكم البدء: none، ok، below (أقلّ من المنشور)، above (أكثر من مبلغٍ ثابت)،
 * currency (نُشر للنطاق ولم يُنشر بعملة التحصيل). لا تحويل بين العملات.
 */
CREATE OR REPLACE FUNCTION public.sponsorship_amount_check(_country TEXT, _currency TEXT, _amount NUMERIC)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _p JSONB := public.public_sponsorship_amount(_country); _min NUMERIC; _mode TEXT;
BEGIN
  IF jsonb_array_length(_p->'amounts') = 0 THEN RETURN 'none'; END IF;
  SELECT (x->>'amount')::numeric, COALESCE(x->>'mode', 'minimum') INTO _min, _mode
    FROM jsonb_array_elements(_p->'amounts') x
   WHERE x->>'currency' = upper(btrim(COALESCE(_currency, '')));
  IF _min IS NULL THEN RETURN 'currency'; END IF;
  IF _amount IS NULL OR _amount < _min THEN RETURN 'below'; END IF;
  IF _mode = 'fixed' AND _amount <> _min THEN RETURN 'above'; END IF;
  RETURN 'ok';
END $fn$;
REVOKE ALL ON FUNCTION public.sponsorship_amount_check(TEXT, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sponsorship_amount_check(TEXT, TEXT, NUMERIC) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_sponsorship_amount_overview()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _me UUID := auth.uid();
BEGIN
  PERFORM public.sponsorship_amount_guard(false);
  RETURN jsonb_build_object(
    'focus', COALESCE((SELECT jsonb_agg(c.code ORDER BY c.code) FROM public.countries c WHERE c.live_focus), '[]'::jsonb),
    'live', jsonb_build_object(
      'DEFAULT', public.sponsorship_amounts_live('DEFAULT'))
      || COALESCE((SELECT jsonb_object_agg(c.code, public.sponsorship_amounts_live(c.code))
                     FROM public.countries c WHERE c.live_focus), '{}'::jsonb),
    'rows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', a.id, 'scope', a.scope, 'currency', a.currency, 'amount', a.monthly_amount,
               'mode', a.mode,
               'effective_from', a.effective_from, 'status', a.status, 'version', a.version, 'note', a.note,
               'created_by', public.sponsorship_amount_email(a.created_by), 'created_at', a.created_at,
               'submitted_by', public.sponsorship_amount_email(a.submitted_by), 'submitted_at', a.submitted_at,
               'approved_by', public.sponsorship_amount_email(a.approved_by), 'published_at', a.published_at,
               'retired_by', public.sponsorship_amount_email(a.retired_by), 'retired_at', a.retired_at,
               'editors', cardinality(a.editors),
               'mine', a.created_by = _me OR a.submitted_by IS NOT DISTINCT FROM _me OR _me = ANY (a.editors),
               'can_publish', a.status = 'submitted' AND a.created_by <> _me
                              AND a.submitted_by IS DISTINCT FROM _me AND NOT (_me = ANY (a.editors)))
             ORDER BY a.scope, a.currency, a.version DESC)
        FROM (SELECT * FROM public.sponsorship_amounts ORDER BY updated_at DESC LIMIT 300) a), '[]'::jsonb),
    'audit', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'at', l.at, 'action', l.action, 'amount_id', l.amount_id,
               'actor', public.sponsorship_amount_email(l.actor), 'detail', l.detail)
             ORDER BY l.id DESC)
        FROM (SELECT * FROM public.sponsorship_amount_audit ORDER BY id DESC LIMIT 50) l), '[]'::jsonb));
END $fn$;

-- المسودّة والتعديل يأخذان النمط: تُستبدل التواقيع القديمة فلا يبقى بابٌ بلا نمط.
DROP FUNCTION IF EXISTS public.admin_sponsorship_amount_draft(TEXT, TEXT, NUMERIC, DATE, TEXT);
DROP FUNCTION IF EXISTS public.admin_sponsorship_amount_edit(UUID, NUMERIC, DATE, TEXT);

CREATE OR REPLACE FUNCTION public.admin_sponsorship_amount_draft(
  _scope TEXT, _currency TEXT, _amount NUMERIC, _effective_from DATE, _note TEXT, _mode TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _s TEXT := upper(btrim(COALESCE(_scope, '')));
  _c TEXT := upper(btrim(COALESCE(_currency, '')));
  _m TEXT := lower(btrim(COALESCE(_mode, 'minimum')));
  _id UUID; _v INTEGER;
BEGIN
  PERFORM public.sponsorship_amount_guard(true);
  IF _s <> 'DEFAULT' AND NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _s AND live_focus) THEN
    RAISE EXCEPTION 'invalid_scope' USING ERRCODE = '22023';
  END IF;
  IF _c !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'invalid_currency' USING ERRCODE = '22023'; END IF;
  IF _m NOT IN ('minimum', 'fixed') THEN RAISE EXCEPTION 'invalid_mode' USING ERRCODE = '22023'; END IF;
  IF _amount IS NULL OR _amount < 5 OR _amount > 100000 OR _amount <> trunc(_amount) THEN
    RAISE EXCEPTION 'invalid_amount' USING ERRCODE = '22023';
  END IF;
  IF _effective_from IS NOT NULL AND _effective_from < current_date THEN
    RAISE EXCEPTION 'invalid_date' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.sponsorship_amounts
              WHERE scope = _s AND currency = _c AND status IN ('draft', 'submitted')) THEN
    RAISE EXCEPTION 'draft_exists' USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(max(version), 0) + 1 INTO _v FROM public.sponsorship_amounts WHERE scope = _s AND currency = _c;
  INSERT INTO public.sponsorship_amounts (scope, currency, monthly_amount, mode, effective_from, version, note, created_by)
  VALUES (_s, _c, _amount, _m, COALESCE(_effective_from, current_date), _v,
          NULLIF(left(btrim(COALESCE(_note, '')), 500), ''), auth.uid())
  RETURNING id INTO _id;
  PERFORM public.sponsorship_amount_log('draft', _id, jsonb_build_object(
    'scope', _s, 'currency', _c, 'amount', _amount, 'mode', _m,
    'effective_from', COALESCE(_effective_from, current_date), 'version', _v));
  RETURN _id;
END $fn$;

/** تعديل مسودّةٍ أو مُرسَلة (المبلغ والنمط والتاريخ): المعدِّل محرّر، والمُرسَلة تعود مسودّة. */
CREATE OR REPLACE FUNCTION public.admin_sponsorship_amount_edit(
  _id UUID, _amount NUMERIC, _effective_from DATE, _note TEXT, _mode TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _row public.sponsorship_amounts; _m TEXT;
BEGIN
  PERFORM public.sponsorship_amount_guard(true);
  SELECT * INTO _row FROM public.sponsorship_amounts WHERE id = _id FOR UPDATE;
  IF _row.id IS NULL OR _row.status NOT IN ('draft', 'submitted') THEN
    RAISE EXCEPTION 'not_editable' USING ERRCODE = '22023';
  END IF;
  _m := lower(btrim(COALESCE(_mode, _row.mode)));
  IF _m NOT IN ('minimum', 'fixed') THEN RAISE EXCEPTION 'invalid_mode' USING ERRCODE = '22023'; END IF;
  IF _amount IS NULL OR _amount < 5 OR _amount > 100000 OR _amount <> trunc(_amount) THEN
    RAISE EXCEPTION 'invalid_amount' USING ERRCODE = '22023';
  END IF;
  IF _effective_from IS NOT NULL AND _effective_from < current_date THEN
    RAISE EXCEPTION 'invalid_date' USING ERRCODE = '22023';
  END IF;
  UPDATE public.sponsorship_amounts
     SET monthly_amount = _amount,
         mode = _m,
         effective_from = COALESCE(_effective_from, effective_from),
         note = NULLIF(left(btrim(COALESCE(_note, '')), 500), ''),
         editors = CASE WHEN auth.uid() = ANY (editors) THEN editors ELSE editors || auth.uid() END,
         status = 'draft', submitted_by = NULL, submitted_at = NULL
   WHERE id = _id;
  PERFORM public.sponsorship_amount_log('edit', _id, jsonb_build_object(
    'amount', _amount, 'mode', _m, 'effective_from', COALESCE(_effective_from, _row.effective_from),
    'was', _row.monthly_amount, 'was_mode', _row.mode, 'returned_from_review', _row.status = 'submitted'));
END $fn$;

/** النشر بعينين كما كان؛ النمط جزءٌ ممّا يُعتمد ويُسجَّل. */
CREATE OR REPLACE FUNCTION public.admin_sponsorship_amount_publish(_id UUID, _reason TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _row public.sponsorship_amounts; _r TEXT := left(btrim(COALESCE(_reason, '')), 500);
BEGIN
  PERFORM public.sponsorship_amount_guard(true);
  IF length(_r) < 3 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  SELECT * INTO _row FROM public.sponsorship_amounts WHERE id = _id FOR UPDATE;
  IF _row.id IS NULL OR _row.status <> 'submitted' THEN RAISE EXCEPTION 'not_submitted' USING ERRCODE = '22023'; END IF;
  IF _row.created_by = auth.uid() OR _row.submitted_by IS NOT DISTINCT FROM auth.uid()
     OR auth.uid() = ANY (_row.editors) THEN
    RAISE EXCEPTION 'same_approver' USING ERRCODE = '42501';
  END IF;
  IF _row.effective_from < current_date THEN RAISE EXCEPTION 'invalid_date' USING ERRCODE = '22023'; END IF;
  UPDATE public.sponsorship_amounts
     SET status = 'published', approved_by = auth.uid(), published_at = now()
   WHERE id = _id;
  PERFORM public.sponsorship_amount_log('publish', _id, jsonb_build_object(
    'scope', _row.scope, 'currency', _row.currency, 'amount', _row.monthly_amount, 'mode', _row.mode,
    'effective_from', _row.effective_from, 'version', _row.version, 'reason', _r));
END $fn$;

REVOKE ALL ON FUNCTION public.admin_sponsorship_amount_overview(),
  public.admin_sponsorship_amount_draft(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT),
  public.admin_sponsorship_amount_edit(UUID, NUMERIC, DATE, TEXT, TEXT),
  public.admin_sponsorship_amount_publish(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_sponsorship_amount_overview(),
  public.admin_sponsorship_amount_draft(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT),
  public.admin_sponsorship_amount_edit(UUID, NUMERIC, DATE, TEXT, TEXT),
  public.admin_sponsorship_amount_publish(UUID, TEXT) TO authenticated, service_role;

-- البدء للضيف: كما كان، ومعه رفض مبلغٍ يخالف مبلغاً ثابتاً.
CREATE OR REPLACE FUNCTION public.create_guest_child_support(
  _orphan UUID, _amount NUMERIC, _currency TEXT, _token_hash TEXT,
  _ip_hash TEXT DEFAULT NULL, _payer_country TEXT DEFAULT NULL, _payer_country_source TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _id UUID; _cc TEXT; _verdict TEXT;
  _cur TEXT := upper(btrim(COALESCE(_currency, '')));
BEGIN
  IF _cur !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'invalid_currency'; END IF;
  IF _amount IS NULL OR _amount < 5 OR _amount <> trunc(_amount) THEN RAISE EXCEPTION 'amount_out_of_range'; END IF;
  IF _amount > public.guest_amount_cap() THEN RAISE EXCEPTION 'guest_amount_cap'; END IF;
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'invalid_token'; END IF;

  SELECT o.country_code INTO _cc FROM public.orphans o WHERE o.id = _orphan AND o.status = 'approved';
  IF _cc IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _cc AND status = 'active') THEN
    RAISE EXCEPTION 'country_not_active';
  END IF;
  _verdict := public.sponsorship_amount_check(_cc, _cur, _amount);
  IF _verdict = 'below' THEN RAISE EXCEPTION 'sponsorship_amount_below'; END IF;
  IF _verdict = 'currency' THEN RAISE EXCEPTION 'sponsorship_amount_currency'; END IF;
  IF _verdict = 'above' THEN RAISE EXCEPTION 'sponsorship_amount_fixed'; END IF;
  IF NOT public.golden_accepts_new_support(_orphan) THEN RAISE EXCEPTION 'file_under_verification'; END IF;
  IF NOT public.guest_child_free(_orphan) THEN RAISE EXCEPTION 'child_taken'; END IF;
  IF NOT public.payment_currency_ok(_cur, _payer_country, _cc, _orphan) THEN
    RAISE EXCEPTION 'currency_not_payable';
  END IF;

  INSERT INTO public.guest_supports
    (kind, support_kind, target_type, orphan_id, country_code, amount, currency, recurring,
     ip_hash, payer_country, payer_country_source)
  VALUES ('child_monthly', 'sponsorship', 'orphan', _orphan, _cc, round(_amount, 2), _cur, true,
          left(_ip_hash, 64),
          CASE WHEN upper(_payer_country) ~ '^[A-Z]{2}$' THEN upper(_payer_country) END,
          CASE WHEN _payer_country_source IN ('explicit', 'stored', 'account', 'edge', 'default')
               THEN _payer_country_source END)
  RETURNING id INTO _id;

  INSERT INTO public.guest_claim_tokens (token_hash, guest_support_id, expires_at)
  VALUES (_token_hash, _id, now() + interval '30 days');
  RETURN _id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_guest_child_support(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_child_support(UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT)
  TO service_role;
