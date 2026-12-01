-- توجيه الدفع حسب دولة الكافل (docs/design/payment-routing.ar.md، الجزء الذي يُبنى الآن).
--
--   • `payment_providers`: كتالوج المزوّدين وحالتهم، بلا أسرار. `secret_refs` أسماء
--     متغيّرات البيئة على الخادم فقط (PAY_…، CREEM_…)، لا قيمها أبداً.
--   • `payment_route_sets`: نسخٌ مرقّمة من القواعد: مسودة، ثم بانتظار الاعتماد، ثم
--     منشورة، ثم مؤرشفة. نسخةٌ منشورة واحدة، ومسودةٌ مفتوحة واحدة، ومن يعتمد غير من أنشأ.
--   • `payment_routes`: لكل نطاق (دولة أو DEFAULT) طرقٌ مرتّبة بعملة تحصيلٍ صريحة،
--     وحدود، وقدرة تكرار، وتفعيل، ووضع test أو live. المزوّد التجريبي لا يكون live أبداً.
--   • `payment_config_audit`: سجلّ إضافةٍ فقط، لا يُعدَّل ولا يُحذف حتى من المشرف.
--
-- لا سياسة كتابة ولا قراءة للعميل على أيّ جدول هنا. الكتابة عبر دوال `admin_payment_*`
-- (is_admin) وحدها، والقراءة العامة عبر `public_checkout_options` من النسخة المنشورة
-- وطرق live وحدها، بلا مراجع أسرار.

CREATE TABLE IF NOT EXISTS public.payment_providers (
  id TEXT PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9_]{1,30}$'),
  label_ar TEXT NOT NULL CHECK (length(label_ar) BETWEEN 1 AND 80),
  label_en TEXT NOT NULL CHECK (length(label_en) BETWEEN 1 AND 80),
  kind TEXT NOT NULL CHECK (kind IN ('hosted', 'manual', 'sandbox')),
  -- أسماء متغيّرات البيئة فقط: حروف كبيرة وأرقام وشرطة سفلية.
  secret_refs TEXT[] NOT NULL DEFAULT '{}'
    CHECK (array_to_string(secret_refs, ',') ~ '^([A-Z][A-Z0-9_]{2,80}(,|$))*$'),
  test_only BOOLEAN NOT NULL DEFAULT false,
  stopped BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.payment_providers (id, label_ar, label_en, kind, secret_refs, test_only) VALUES
  ('creem', 'بطاقة عبر Creem', 'Card via Creem', 'hosted',
     ARRAY['CREEM_API_KEY', 'CREEM_WEBHOOK_SECRET', 'CREEM_PRODUCT_ONETIME', 'CREEM_PRODUCT_MONTHLY'], false),
  ('manual', 'تحويل بنكي', 'Bank transfer', 'manual', '{}', false),
  ('fake', 'مزوّد تجريبي', 'Sandbox provider', 'sandbox', '{}', true)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.payment_route_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version INTEGER NOT NULL UNIQUE CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('draft', 'pending', 'published', 'archived')),
  note TEXT CHECK (note IS NULL OR length(note) <= 500),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ,
  approved_by UUID,
  published_at TIMESTAMPTZ,
  CONSTRAINT payment_route_sets_four_eyes CHECK (approved_by IS NULL OR approved_by <> created_by)
);
CREATE UNIQUE INDEX IF NOT EXISTS payment_route_sets_one_published
  ON public.payment_route_sets ((true)) WHERE status = 'published';
CREATE UNIQUE INDEX IF NOT EXISTS payment_route_sets_one_open
  ON public.payment_route_sets ((true)) WHERE status IN ('draft', 'pending');

CREATE TABLE IF NOT EXISTS public.payment_routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  set_id UUID NOT NULL REFERENCES public.payment_route_sets(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope = 'DEFAULT' OR scope ~ '^[A-Z]{2}$'),
  priority INTEGER NOT NULL CHECK (priority BETWEEN 1 AND 50),
  provider_id TEXT NOT NULL REFERENCES public.payment_providers(id),
  method_code TEXT NOT NULL CHECK (method_code ~ '^[a-z][a-z0-9_]{1,30}$'),
  label_ar TEXT NOT NULL CHECK (length(label_ar) BETWEEN 1 AND 80),
  label_en TEXT NOT NULL CHECK (length(label_en) BETWEEN 1 AND 80),
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  min_amount NUMERIC(14, 2) CHECK (min_amount IS NULL OR min_amount >= 0),
  max_amount NUMERIC(14, 2) CHECK (max_amount IS NULL OR max_amount > 0),
  recurring BOOLEAN NOT NULL DEFAULT false,
  enabled BOOLEAN NOT NULL DEFAULT true,
  env TEXT NOT NULL CHECK (env IN ('test', 'live')),
  CONSTRAINT payment_routes_limits CHECK (min_amount IS NULL OR max_amount IS NULL OR min_amount <= max_amount),
  CONSTRAINT payment_routes_unique UNIQUE (set_id, scope, priority)
);
CREATE INDEX IF NOT EXISTS payment_routes_set_scope ON public.payment_routes (set_id, scope, priority);

-- المزوّد التجريبي لا يُوجَّه إليه مالٌ حقيقي.
CREATE OR REPLACE FUNCTION public.payment_routes_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.env = 'live' AND EXISTS (
    SELECT 1 FROM public.payment_providers p WHERE p.id = NEW.provider_id AND p.test_only
  ) THEN
    RAISE EXCEPTION 'test_provider_in_live' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS payment_routes_guard ON public.payment_routes;
CREATE TRIGGER payment_routes_guard BEFORE INSERT OR UPDATE ON public.payment_routes
  FOR EACH ROW EXECUTE FUNCTION public.payment_routes_guard();

CREATE TABLE IF NOT EXISTS public.payment_config_audit (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor UUID,
  action TEXT NOT NULL,
  set_id UUID,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE OR REPLACE FUNCTION public.payment_config_audit_append_only()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'payment_audit_append_only' USING ERRCODE = '42501';
END $$;
DROP TRIGGER IF EXISTS payment_config_audit_append_only ON public.payment_config_audit;
CREATE TRIGGER payment_config_audit_append_only BEFORE UPDATE OR DELETE ON public.payment_config_audit
  FOR EACH ROW EXECUTE FUNCTION public.payment_config_audit_append_only();

ALTER TABLE public.payment_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_route_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_config_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_providers, public.payment_route_sets, public.payment_routes,
  public.payment_config_audit FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_providers, public.payment_route_sets, public.payment_routes TO service_role;
GRANT SELECT, INSERT ON public.payment_config_audit TO service_role;
REVOKE ALL ON SEQUENCE public.payment_config_audit_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SEQUENCE public.payment_config_audit_id_seq TO service_role;

-- النسخة الأولى منشورة كما يعمل الدفع اليوم: Creem للجميع ثم التحويل اليدوي.
DO $$
DECLARE _set UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.payment_route_sets) THEN
    INSERT INTO public.payment_route_sets (version, status, note, published_at)
      VALUES (1, 'published', 'النسخة الأولى: كما يعمل الدفع اليوم', now())
      RETURNING id INTO _set;
    INSERT INTO public.payment_routes
      (set_id, scope, priority, provider_id, method_code, label_ar, label_en, currency, recurring, env)
    VALUES
      (_set, 'DEFAULT', 1, 'creem', 'card', 'بطاقة', 'Card', 'USD', true, 'live'),
      (_set, 'DEFAULT', 2, 'manual', 'bank_transfer', 'تحويل بنكي', 'Bank transfer', 'USD', false, 'live');
  END IF;
END $$;

/* ------------------------------------------------------------------ */
/* القراءة العامة                                                     */
/* ------------------------------------------------------------------ */

CREATE OR REPLACE FUNCTION public.payment_routes_json(_set UUID, _scope TEXT, _live_only BOOLEAN)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'scope', r.scope, 'priority', r.priority, 'provider', r.provider_id,
    'method', r.method_code, 'label_ar', r.label_ar, 'label_en', r.label_en,
    'currency', r.currency, 'min', r.min_amount, 'max', r.max_amount,
    'recurring', r.recurring, 'enabled', r.enabled, 'env', r.env,
    'stopped', p.stopped
  ) ORDER BY r.scope, r.priority), '[]'::jsonb)
  FROM public.payment_routes r JOIN public.payment_providers p ON p.id = r.provider_id
  WHERE r.set_id = _set
    AND (_scope IS NULL OR r.scope = _scope)
    AND (NOT _live_only OR (r.env = 'live' AND r.enabled AND NOT p.stopped));
$$;
REVOKE ALL ON FUNCTION public.payment_routes_json(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;

/**
 * طرق الدفع المنشورة لدولة الكافل: قاعدة الدولة إن وُجدت، وإلا DEFAULT. طرق live
 * المفعّلة وحدها، بمزوّدٍ غير موقوف، بلا مرجع سرّ ولا حساب. الفرز بالقدرة والمبلغ في
 * الخادم (`resolveCheckoutOptions`)، لأنّه يعرف أيّ المزوّدين مهيّأٌ في البيئة.
 */
CREATE OR REPLACE FUNCTION public.public_checkout_options(_country TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _set UUID; _version INTEGER; _scope TEXT := 'DEFAULT'; _code TEXT := upper(coalesce(_country, ''));
BEGIN
  SELECT id, version INTO _set, _version FROM public.payment_route_sets WHERE status = 'published';
  IF _set IS NULL THEN RETURN jsonb_build_object('version', NULL, 'scope', NULL, 'methods', '[]'::jsonb); END IF;
  IF _code ~ '^[A-Z]{2}$' AND EXISTS (
    SELECT 1 FROM public.payment_routes r JOIN public.payment_providers p ON p.id = r.provider_id
    WHERE r.set_id = _set AND r.scope = _code AND r.env = 'live' AND r.enabled AND NOT p.stopped
  ) THEN _scope := _code; END IF;
  RETURN jsonb_build_object(
    'version', _version, 'scope', _scope,
    'methods', (SELECT COALESCE(jsonb_agg(m - 'enabled' - 'env' - 'stopped'), '[]'::jsonb)
                FROM jsonb_array_elements(public.payment_routes_json(_set, _scope, true)) m));
END $$;
REVOKE ALL ON FUNCTION public.public_checkout_options(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_checkout_options(TEXT) TO anon, authenticated, service_role;

/* ------------------------------------------------------------------ */
/* الإدارة                                                             */
/* ------------------------------------------------------------------ */

CREATE OR REPLACE FUNCTION public.payment_admin_guard()
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.payment_admin_guard() FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.payment_audit(_action TEXT, _set UUID, _detail JSONB)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.payment_config_audit (actor, action, set_id, detail)
  VALUES (auth.uid(), _action, _set, coalesce(_detail, '{}'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.payment_audit(TEXT, UUID, JSONB) FROM PUBLIC, anon, authenticated;

/** كل ما تعرضه لوحة الدفع: المزوّدون (بأسماء أسرارهم لا قيمها)، والنسختان، والسجلّ. */
CREATE OR REPLACE FUNCTION public.admin_payment_overview()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _pub public.payment_route_sets; _open public.payment_route_sets;
BEGIN
  PERFORM public.payment_admin_guard();
  SELECT * INTO _pub FROM public.payment_route_sets WHERE status = 'published';
  SELECT * INTO _open FROM public.payment_route_sets WHERE status IN ('draft', 'pending');
  RETURN jsonb_build_object(
    'me', auth.uid(),
    'providers', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', p.id, 'label_ar', p.label_ar, 'label_en', p.label_en, 'kind', p.kind,
        'secret_refs', to_jsonb(p.secret_refs), 'test_only', p.test_only, 'stopped', p.stopped
      ) ORDER BY p.id), '[]'::jsonb) FROM public.payment_providers p),
    'published', CASE WHEN _pub.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', _pub.id, 'version', _pub.version, 'status', _pub.status, 'note', _pub.note,
      'created_by', _pub.created_by, 'approved_by', _pub.approved_by, 'published_at', _pub.published_at,
      'routes', public.payment_routes_json(_pub.id, NULL, false)) END,
    'draft', CASE WHEN _open.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', _open.id, 'version', _open.version, 'status', _open.status, 'note', _open.note,
      'created_by', _open.created_by, 'submitted_at', _open.submitted_at,
      'routes', public.payment_routes_json(_open.id, NULL, false)) END,
    'audit', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'at', a.at, 'actor', a.actor, 'action', a.action, 'detail', a.detail) ORDER BY a.id DESC), '[]'::jsonb)
      FROM (SELECT * FROM public.payment_config_audit ORDER BY id DESC LIMIT 30) a)
  );
END $$;

/** يفتح مسودةً بنسخ المنشور، أو يعيد المفتوحة إن وُجدت. */
CREATE OR REPLACE FUNCTION public.admin_payment_draft_open()
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _open UUID; _pub UUID; _next INTEGER;
BEGIN
  PERFORM public.payment_admin_guard();
  SELECT id INTO _open FROM public.payment_route_sets WHERE status IN ('draft', 'pending');
  IF _open IS NOT NULL THEN RETURN _open; END IF;
  SELECT id INTO _pub FROM public.payment_route_sets WHERE status = 'published';
  SELECT COALESCE(max(version), 0) + 1 INTO _next FROM public.payment_route_sets;
  INSERT INTO public.payment_route_sets (version, status, created_by)
    VALUES (_next, 'draft', auth.uid()) RETURNING id INTO _open;
  IF _pub IS NOT NULL THEN
    INSERT INTO public.payment_routes
      (set_id, scope, priority, provider_id, method_code, label_ar, label_en, currency,
       min_amount, max_amount, recurring, enabled, env)
    SELECT _open, scope, priority, provider_id, method_code, label_ar, label_en, currency,
           min_amount, max_amount, recurring, enabled, env
    FROM public.payment_routes WHERE set_id = _pub;
  END IF;
  PERFORM public.payment_audit('draft_open', _open, jsonb_build_object('version', _next));
  RETURN _open;
END $$;

/**
 * يحفظ طرق نطاقٍ واحد في المسودة كما رتّبها المشرف: الأولوية ترتيب المصفوفة. مصفوفة
 * فارغة تحذف قاعدة الدولة فترث DEFAULT. يُسجَّل ما قبل وما بعد.
 */
CREATE OR REPLACE FUNCTION public.admin_payment_routes_save(_set UUID, _scope TEXT, _routes JSONB)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _status TEXT; _before JSONB; _r JSONB; _i INTEGER := 0;
BEGIN
  PERFORM public.payment_admin_guard();
  SELECT status INTO _status FROM public.payment_route_sets WHERE id = _set FOR UPDATE;
  IF _status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'not_draft' USING ERRCODE = '22023'; END IF;
  IF _scope IS NULL OR NOT (_scope = 'DEFAULT' OR _scope ~ '^[A-Z]{2}$') THEN
    RAISE EXCEPTION 'bad_scope' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(_routes) IS DISTINCT FROM 'array' OR jsonb_array_length(_routes) > 20 THEN
    RAISE EXCEPTION 'bad_routes' USING ERRCODE = '22023';
  END IF;
  IF _scope = 'DEFAULT' AND jsonb_array_length(_routes) = 0 THEN
    RAISE EXCEPTION 'default_required' USING ERRCODE = '22023';
  END IF;
  _before := public.payment_routes_json(_set, _scope, false);
  DELETE FROM public.payment_routes WHERE set_id = _set AND scope = _scope;
  FOR _r IN SELECT value FROM jsonb_array_elements(_routes) LOOP
    _i := _i + 1;
    INSERT INTO public.payment_routes
      (set_id, scope, priority, provider_id, method_code, label_ar, label_en, currency,
       min_amount, max_amount, recurring, enabled, env)
    VALUES (_set, _scope, _i, _r->>'provider', _r->>'method', btrim(_r->>'label_ar'),
            btrim(_r->>'label_en'), upper(_r->>'currency'),
            NULLIF(_r->>'min', '')::numeric, NULLIF(_r->>'max', '')::numeric,
            coalesce((_r->>'recurring')::boolean, false), coalesce((_r->>'enabled')::boolean, true),
            coalesce(_r->>'env', 'live'));
  END LOOP;
  PERFORM public.payment_audit('routes_save', _set, jsonb_build_object(
    'scope', _scope, 'before', _before, 'after', public.payment_routes_json(_set, _scope, false)));
END $$;

CREATE OR REPLACE FUNCTION public.admin_payment_draft_submit(_set UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.payment_admin_guard();
  UPDATE public.payment_route_sets SET status = 'pending', submitted_at = now()
    WHERE id = _set AND status = 'draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'not_draft' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payment_routes WHERE set_id = _set AND scope = 'DEFAULT' AND enabled) THEN
    RAISE EXCEPTION 'default_required' USING ERRCODE = '22023';
  END IF;
  PERFORM public.payment_audit('draft_submit', _set, '{}'::jsonb);
END $$;

/** يعيد المعلّقة إلى مسودة للتعديل (أيّ مشرف)، أو يتركها إن رُفضت. */
CREATE OR REPLACE FUNCTION public.admin_payment_draft_return(_set UUID, _note TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.payment_admin_guard();
  UPDATE public.payment_route_sets SET status = 'draft', submitted_at = NULL
    WHERE id = _set AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'not_pending' USING ERRCODE = '22023'; END IF;
  PERFORM public.payment_audit('draft_return', _set, jsonb_build_object('note', left(coalesce(_note, ''), 500)));
END $$;

CREATE OR REPLACE FUNCTION public.admin_payment_draft_discard(_set UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _v INTEGER;
BEGIN
  PERFORM public.payment_admin_guard();
  DELETE FROM public.payment_route_sets WHERE id = _set AND status IN ('draft', 'pending')
    RETURNING version INTO _v;
  IF _v IS NULL THEN RAISE EXCEPTION 'not_open' USING ERRCODE = '22023'; END IF;
  PERFORM public.payment_audit('draft_discard', NULL, jsonb_build_object('version', _v));
END $$;

/**
 * النشر: مشرفٌ غير المنشئ، بملاحظة إلزامية، ذرّياً. المنشور السابق يُؤرشف ولا يُحذف،
 * فالتراجع مسودةٌ جديدة تُنشر بالطريق نفسه. الجلسات المفتوحة تبقى على مزوّدها.
 */
CREATE OR REPLACE FUNCTION public.admin_payment_publish(_set UUID, _note TEXT)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _row public.payment_route_sets; _old UUID;
BEGIN
  PERFORM public.payment_admin_guard();
  IF length(btrim(coalesce(_note, ''))) < 3 THEN RAISE EXCEPTION 'note_required' USING ERRCODE = '22023'; END IF;
  SELECT * INTO _row FROM public.payment_route_sets WHERE id = _set FOR UPDATE;
  IF _row.id IS NULL OR _row.status <> 'pending' THEN RAISE EXCEPTION 'not_pending' USING ERRCODE = '22023'; END IF;
  IF _row.created_by IS NOT DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'same_approver' USING ERRCODE = '42501';
  END IF;
  SELECT id INTO _old FROM public.payment_route_sets WHERE status = 'published' FOR UPDATE;
  UPDATE public.payment_route_sets SET status = 'archived' WHERE id = _old;
  UPDATE public.payment_route_sets
    SET status = 'published', approved_by = auth.uid(), published_at = now(), note = left(btrim(_note), 500)
    WHERE id = _set;
  PERFORM public.payment_audit('publish', _set, jsonb_build_object(
    'version', _row.version, 'replaces', _old, 'note', left(btrim(_note), 500)));
  RETURN _row.version;
END $$;

/** إيقافٌ طارئ لمزوّد: يختفي من كل الطرق المعروضة فوراً بلا نشر، ويُسجَّل. */
CREATE OR REPLACE FUNCTION public.admin_payment_provider_stop(_provider TEXT, _stopped BOOLEAN, _note TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.payment_admin_guard();
  IF length(btrim(coalesce(_note, ''))) < 3 THEN RAISE EXCEPTION 'note_required' USING ERRCODE = '22023'; END IF;
  UPDATE public.payment_providers SET stopped = _stopped, updated_at = now() WHERE id = _provider;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown_provider' USING ERRCODE = '22023'; END IF;
  PERFORM public.payment_audit(CASE WHEN _stopped THEN 'provider_stop' ELSE 'provider_resume' END, NULL,
    jsonb_build_object('provider', _provider, 'note', left(btrim(_note), 500)));
END $$;

REVOKE ALL ON FUNCTION public.admin_payment_overview(), public.admin_payment_draft_open(),
  public.admin_payment_routes_save(UUID, TEXT, JSONB), public.admin_payment_draft_submit(UUID),
  public.admin_payment_draft_return(UUID, TEXT), public.admin_payment_draft_discard(UUID),
  public.admin_payment_publish(UUID, TEXT), public.admin_payment_provider_stop(TEXT, BOOLEAN, TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_payment_overview(), public.admin_payment_draft_open(),
  public.admin_payment_routes_save(UUID, TEXT, JSONB), public.admin_payment_draft_submit(UUID),
  public.admin_payment_draft_return(UUID, TEXT), public.admin_payment_draft_discard(UUID),
  public.admin_payment_publish(UUID, TEXT), public.admin_payment_provider_stop(TEXT, BOOLEAN, TEXT)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.payment_admin_guard() TO authenticated;
