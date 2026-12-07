-- مبلغ الكفالة الشهرية للطفل: يضعه المشرفون في الإدارة، بنسخٍ لكلّ دولةٍ أساسية أو DEFAULT
-- وبكلّ عملةٍ وحدها (لا تحويل أبداً)، ويُنشر بعينين كما تُنشر طرق الدفع.
--
-- • `sponsorship_amounts`: صفٌّ لكلّ نسخة (النطاق، العملة، المبلغ الشهري، تاريخ السريان،
--   الحالة draft → submitted → published → retired). المنشور لا يُعدَّل؛ يُسحب فقط.
-- • الساري لنطاقٍ وعملة: أحدث منشورٍ بدأ سريانه (`effective_from <= اليوم`).
-- • الاعتماد بمشرفٍ غير المنشئ وغير كلّ محرّر وغير المرسِل، بجلسة aal2 وسببٍ مكتوب.
--   كلّ كتابةٍ بجلسة aal2، وكلّ حركةٍ في `sponsorship_amount_audit` (إضافةٌ فقط).
-- • القراءة العامة `public_sponsorship_amount(country)`: المبالغ السارية للدولة وإلا DEFAULT،
--   بلا كاتبٍ ولا سجلّ.
-- • البدء: كفالةٌ شهرية لطفلٍ لا تقلّ عن المنشور لدولته وعملة التحصيل
--   (`sponsorship_amount_check`)، فإن نُشر مبلغٌ للنطاق ولم يُنشر بعملة التحصيل رُفضت.
--   ما لم يُنشر شيءٌ بقي السلوك كما كان. الكفالات القائمة لا تتغيّر: تحفظ مبلغها وعملتها.

CREATE TABLE IF NOT EXISTS public.sponsorship_amounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL CHECK (scope = 'DEFAULT' OR scope ~ '^[A-Z]{2}$'),
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  monthly_amount NUMERIC(12, 2) NOT NULL
    CHECK (monthly_amount >= 5 AND monthly_amount <= 100000 AND monthly_amount = trunc(monthly_amount)),
  effective_from DATE NOT NULL DEFAULT current_date,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'published', 'retired')),
  version INTEGER NOT NULL,
  note TEXT,
  created_by UUID NOT NULL,
  editors UUID[] NOT NULL DEFAULT '{}',
  submitted_by UUID,
  approved_by UUID,
  retired_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  retired_at TIMESTAMPTZ,
  UNIQUE (scope, currency, version)
);
-- مسودّةٌ واحدة مفتوحة لكلّ نطاقٍ وعملة.
CREATE UNIQUE INDEX IF NOT EXISTS sponsorship_amounts_one_open
  ON public.sponsorship_amounts (scope, currency) WHERE status IN ('draft', 'submitted');
CREATE INDEX IF NOT EXISTS sponsorship_amounts_live
  ON public.sponsorship_amounts (scope, currency, effective_from DESC, version DESC) WHERE status = 'published';
ALTER TABLE public.sponsorship_amounts ENABLE ROW LEVEL SECURITY;

-- المنشور والمسحوب لا يتغيّر مبلغه ولا عملته ولا نطاقه؛ المنشور يُسحب فقط.
CREATE OR REPLACE FUNCTION public.sponsorship_amounts_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'sponsorship_amount_immutable'; END IF;
  IF OLD.status IN ('published', 'retired') THEN
    IF OLD.status = 'retired'
       OR NEW.status <> 'retired'
       OR (NEW.scope, NEW.currency, NEW.monthly_amount, NEW.effective_from, NEW.version, NEW.created_by,
           NEW.approved_by, NEW.published_at)
          IS DISTINCT FROM
          (OLD.scope, OLD.currency, OLD.monthly_amount, OLD.effective_from, OLD.version, OLD.created_by,
           OLD.approved_by, OLD.published_at) THEN
      RAISE EXCEPTION 'sponsorship_amount_immutable';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.sponsorship_amounts_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_sponsorship_amounts_guard ON public.sponsorship_amounts;
CREATE TRIGGER trg_sponsorship_amounts_guard BEFORE UPDATE OR DELETE ON public.sponsorship_amounts
  FOR EACH ROW EXECUTE FUNCTION public.sponsorship_amounts_guard();

CREATE TABLE IF NOT EXISTS public.sponsorship_amount_audit (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor UUID,
  action TEXT NOT NULL CHECK (action IN ('draft', 'edit', 'submit', 'publish', 'retire')),
  amount_id UUID NOT NULL,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.sponsorship_amount_audit ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.sponsorship_amount_audit_append_only()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  RAISE EXCEPTION 'sponsorship_amount_audit is append only';
END $fn$;
REVOKE ALL ON FUNCTION public.sponsorship_amount_audit_append_only() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_sponsorship_amount_audit_append_only ON public.sponsorship_amount_audit;
CREATE TRIGGER trg_sponsorship_amount_audit_append_only BEFORE UPDATE OR DELETE ON public.sponsorship_amount_audit
  FOR EACH ROW EXECUTE FUNCTION public.sponsorship_amount_audit_append_only();

REVOKE ALL ON public.sponsorship_amounts, public.sponsorship_amount_audit FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.sponsorship_amounts TO service_role;
GRANT SELECT, INSERT ON public.sponsorship_amount_audit TO service_role;
REVOKE ALL ON SEQUENCE public.sponsorship_amount_audit_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SEQUENCE public.sponsorship_amount_audit_id_seq TO service_role;

-- ---------------------------------------------------------------------
-- القراءة: الساري لنطاقٍ، والساري لدولةٍ مع الرجوع إلى DEFAULT
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sponsorship_amounts_live(_scope TEXT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'currency', l.currency, 'amount', l.monthly_amount, 'effective_from', l.effective_from)
           ORDER BY l.currency), '[]'::jsonb)
    FROM (SELECT DISTINCT ON (a.currency) a.currency, a.monthly_amount, a.effective_from
            FROM public.sponsorship_amounts a
           WHERE a.scope = _scope AND a.status = 'published' AND a.effective_from <= current_date
           ORDER BY a.currency, a.effective_from DESC, a.version DESC) l;
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_amounts_live(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sponsorship_amounts_live(TEXT) TO service_role;

/** المبالغ السارية لدولة الطفل، وإلا DEFAULT. لا كاتب ولا سجلّ ولا مسودّة. */
CREATE OR REPLACE FUNCTION public.public_sponsorship_amount(_country TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _cc TEXT := upper(btrim(COALESCE(_country, ''))); _own JSONB;
BEGIN
  IF _cc ~ '^[A-Z]{2}$' THEN
    _own := public.sponsorship_amounts_live(_cc);
    IF jsonb_array_length(_own) > 0 THEN
      RETURN jsonb_build_object('scope', _cc, 'amounts', _own);
    END IF;
  END IF;
  _own := public.sponsorship_amounts_live('DEFAULT');
  IF jsonb_array_length(_own) > 0 THEN
    RETURN jsonb_build_object('scope', 'DEFAULT', 'amounts', _own);
  END IF;
  RETURN jsonb_build_object('scope', NULL, 'amounts', '[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.public_sponsorship_amount(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_sponsorship_amount(TEXT) TO anon, authenticated, service_role;

/**
 * حكم البدء لكفالةٍ شهرية: none (لا منشور، السلوك القديم)، ok، below (أقلّ من المنشور)،
 * currency (نُشر للنطاق ولم يُنشر بعملة التحصيل). لا تحويل بين العملات.
 */
CREATE OR REPLACE FUNCTION public.sponsorship_amount_check(_country TEXT, _currency TEXT, _amount NUMERIC)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _p JSONB := public.public_sponsorship_amount(_country); _min NUMERIC;
BEGIN
  IF jsonb_array_length(_p->'amounts') = 0 THEN RETURN 'none'; END IF;
  SELECT (x->>'amount')::numeric INTO _min
    FROM jsonb_array_elements(_p->'amounts') x
   WHERE x->>'currency' = upper(btrim(COALESCE(_currency, '')));
  IF _min IS NULL THEN RETURN 'currency'; END IF;
  IF _amount IS NULL OR _amount < _min THEN RETURN 'below'; END IF;
  RETURN 'ok';
END $fn$;
REVOKE ALL ON FUNCTION public.sponsorship_amount_check(TEXT, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sponsorship_amount_check(TEXT, TEXT, NUMERIC) TO service_role;

-- ---------------------------------------------------------------------
-- الإدارة
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sponsorship_amount_guard(_write BOOLEAN)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF _write AND COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.sponsorship_amount_guard(BOOLEAN) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sponsorship_amount_log(_action TEXT, _id UUID, _detail JSONB)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  INSERT INTO public.sponsorship_amount_audit (actor, action, amount_id, detail)
  VALUES (auth.uid(), _action, _id, COALESCE(_detail, '{}'::jsonb));
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_amount_log(TEXT, UUID, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sponsorship_amount_email(_uid UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT public.mask_email(u.email) FROM auth.users u WHERE u.id = _uid;
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_amount_email(UUID) FROM PUBLIC, anon, authenticated;

/** كلّ ما تعرضه اللوحة: النسخ ومن كتبها ومتى (بريدٌ مقنّع)، والساري، والسجلّ. قراءةٌ للمشرف. */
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

CREATE OR REPLACE FUNCTION public.admin_sponsorship_amount_draft(
  _scope TEXT, _currency TEXT, _amount NUMERIC, _effective_from DATE, _note TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _s TEXT := upper(btrim(COALESCE(_scope, '')));
  _c TEXT := upper(btrim(COALESCE(_currency, '')));
  _id UUID; _v INTEGER;
BEGIN
  PERFORM public.sponsorship_amount_guard(true);
  IF _s <> 'DEFAULT' AND NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _s AND live_focus) THEN
    RAISE EXCEPTION 'invalid_scope' USING ERRCODE = '22023';
  END IF;
  IF _c !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'invalid_currency' USING ERRCODE = '22023'; END IF;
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
  INSERT INTO public.sponsorship_amounts (scope, currency, monthly_amount, effective_from, version, note, created_by)
  VALUES (_s, _c, _amount, COALESCE(_effective_from, current_date), _v, NULLIF(left(btrim(COALESCE(_note, '')), 500), ''),
          auth.uid())
  RETURNING id INTO _id;
  PERFORM public.sponsorship_amount_log('draft', _id, jsonb_build_object(
    'scope', _s, 'currency', _c, 'amount', _amount, 'effective_from', COALESCE(_effective_from, current_date),
    'version', _v));
  RETURN _id;
END $fn$;

/** تعديل مسودّةٍ أو مُرسَلة: المعدِّل يُضاف إلى المحرّرين، والمُرسَلة تعود مسودّة. */
CREATE OR REPLACE FUNCTION public.admin_sponsorship_amount_edit(
  _id UUID, _amount NUMERIC, _effective_from DATE, _note TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _row public.sponsorship_amounts;
BEGIN
  PERFORM public.sponsorship_amount_guard(true);
  SELECT * INTO _row FROM public.sponsorship_amounts WHERE id = _id FOR UPDATE;
  IF _row.id IS NULL OR _row.status NOT IN ('draft', 'submitted') THEN
    RAISE EXCEPTION 'not_editable' USING ERRCODE = '22023';
  END IF;
  IF _amount IS NULL OR _amount < 5 OR _amount > 100000 OR _amount <> trunc(_amount) THEN
    RAISE EXCEPTION 'invalid_amount' USING ERRCODE = '22023';
  END IF;
  IF _effective_from IS NOT NULL AND _effective_from < current_date THEN
    RAISE EXCEPTION 'invalid_date' USING ERRCODE = '22023';
  END IF;
  UPDATE public.sponsorship_amounts
     SET monthly_amount = _amount,
         effective_from = COALESCE(_effective_from, effective_from),
         note = NULLIF(left(btrim(COALESCE(_note, '')), 500), ''),
         editors = CASE WHEN auth.uid() = ANY (editors) THEN editors ELSE editors || auth.uid() END,
         status = 'draft', submitted_by = NULL, submitted_at = NULL
   WHERE id = _id;
  PERFORM public.sponsorship_amount_log('edit', _id, jsonb_build_object(
    'amount', _amount, 'effective_from', COALESCE(_effective_from, _row.effective_from),
    'was', _row.monthly_amount, 'returned_from_review', _row.status = 'submitted'));
END $fn$;

CREATE OR REPLACE FUNCTION public.admin_sponsorship_amount_submit(_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _row public.sponsorship_amounts;
BEGIN
  PERFORM public.sponsorship_amount_guard(true);
  SELECT * INTO _row FROM public.sponsorship_amounts WHERE id = _id FOR UPDATE;
  IF _row.id IS NULL OR _row.status <> 'draft' THEN RAISE EXCEPTION 'not_draft' USING ERRCODE = '22023'; END IF;
  UPDATE public.sponsorship_amounts SET status = 'submitted', submitted_by = auth.uid(), submitted_at = now()
   WHERE id = _id;
  PERFORM public.sponsorship_amount_log('submit', _id, jsonb_build_object('version', _row.version));
END $fn$;

/** النشر بعينين: غير المنشئ وغير كلّ محرّرٍ وغير المرسِل، بسببٍ مكتوب. */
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
    'scope', _row.scope, 'currency', _row.currency, 'amount', _row.monthly_amount,
    'effective_from', _row.effective_from, 'version', _row.version, 'reason', _r));
END $fn$;

/**
 * السحب: مسودّةٌ تُلغى، أو منشورٌ يُوقَف ومعه كلّ منشورٍ أقدم للنطاق والعملة نفسيهما
 * (فلا يعود مبلغٌ قديم سارياً من تلقاء نفسه). بسببٍ مكتوب، ولا يمسّ كفالةً قائمة.
 */
CREATE OR REPLACE FUNCTION public.admin_sponsorship_amount_retire(_id UUID, _reason TEXT)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _row public.sponsorship_amounts; _r TEXT := left(btrim(COALESCE(_reason, '')), 500); _n INTEGER;
BEGIN
  PERFORM public.sponsorship_amount_guard(true);
  IF length(_r) < 3 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  SELECT * INTO _row FROM public.sponsorship_amounts WHERE id = _id FOR UPDATE;
  IF _row.id IS NULL OR _row.status = 'retired' THEN RAISE EXCEPTION 'not_retirable' USING ERRCODE = '22023'; END IF;
  UPDATE public.sponsorship_amounts
     SET status = 'retired', retired_by = auth.uid(), retired_at = now(),
         note = COALESCE(note, _r)
   WHERE id = _id
      OR (_row.status = 'published' AND scope = _row.scope AND currency = _row.currency
          AND status = 'published' AND (effective_from, version) < (_row.effective_from, _row.version));
  GET DIAGNOSTICS _n = ROW_COUNT;
  PERFORM public.sponsorship_amount_log('retire', _id, jsonb_build_object(
    'scope', _row.scope, 'currency', _row.currency, 'was', _row.status, 'rows', _n, 'reason', _r));
  RETURN _n;
END $fn$;

REVOKE ALL ON FUNCTION public.admin_sponsorship_amount_overview(),
  public.admin_sponsorship_amount_draft(TEXT, TEXT, NUMERIC, DATE, TEXT),
  public.admin_sponsorship_amount_edit(UUID, NUMERIC, DATE, TEXT),
  public.admin_sponsorship_amount_submit(UUID),
  public.admin_sponsorship_amount_publish(UUID, TEXT),
  public.admin_sponsorship_amount_retire(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_sponsorship_amount_overview(),
  public.admin_sponsorship_amount_draft(TEXT, TEXT, NUMERIC, DATE, TEXT),
  public.admin_sponsorship_amount_edit(UUID, NUMERIC, DATE, TEXT),
  public.admin_sponsorship_amount_submit(UUID),
  public.admin_sponsorship_amount_publish(UUID, TEXT),
  public.admin_sponsorship_amount_retire(UUID, TEXT) TO authenticated, service_role;

-- ---------------------------------------------------------------------
-- البدء للضيف: كما كان، ومعه حدّ المبلغ المنشور لدولة الطفل وعملة التحصيل.
-- ---------------------------------------------------------------------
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
