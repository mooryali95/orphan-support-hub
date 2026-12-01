-- توجيه الدفع: فرضه في الخادم والقاعدة (docs/design/payment-routing.ar.md).
--
--   • الإيقاف الطارئ يُقرأ في الخادم عند كل بدء دفع (`payment_stopped_providers`).
--   • جلسة الضيف وقيد الدفعة يحملان الطريقة ونسخة القواعد المنشورة التي أجازتهما.
--   • عملةٌ تحصّل بها طريقةٌ منشورة لدولة الكافل (أو DEFAULT) تُقبل عملةً للتعهّد كما
--     كُتب، بلا تحويل: مصر تدفع بالجنيه إن نشر المشرف طريقةً بالجنيه.
--   • أربع عيون حقيقية: كل من أنشأ المسودة أو عدّلها أو أرسلها مسجّل، ولا يعتمدها أحدٌ منهم.

CREATE OR REPLACE FUNCTION public.payment_stopped_providers()
RETURNS TEXT[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(id ORDER BY id), '{}') FROM public.payment_providers WHERE stopped;
$$;
REVOKE ALL ON FUNCTION public.payment_stopped_providers() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_stopped_providers() TO service_role;

ALTER TABLE public.guest_supports
  ADD COLUMN IF NOT EXISTS route_method TEXT CHECK (route_method IS NULL OR route_method ~ '^[a-z][a-z0-9_]{1,30}$'),
  ADD COLUMN IF NOT EXISTS route_version INTEGER,
  ADD COLUMN IF NOT EXISTS payer_country TEXT CHECK (payer_country IS NULL OR payer_country ~ '^[A-Z]{2}$'),
  -- من أين عُرفت دولة الكافل: اختيارٌ صريح، أو محفوظ، أو الحساب، أو اقتراح الحافة الذي
  -- عرضته الواجهة. ترويسة الحافة لا تُخزَّن عنواناً؛ الدولة ومصدرها فقط، للتدقيق.
  ADD COLUMN IF NOT EXISTS payer_country_source TEXT
    CHECK (payer_country_source IS NULL OR payer_country_source IN ('explicit', 'stored', 'account', 'edge', 'default'));
ALTER TABLE public.sponsorship_payments
  ADD COLUMN IF NOT EXISTS route_method TEXT,
  ADD COLUMN IF NOT EXISTS route_version INTEGER,
  ADD COLUMN IF NOT EXISTS payer_country TEXT CHECK (payer_country IS NULL OR payer_country ~ '^[A-Z]{2}$'),
  ADD COLUMN IF NOT EXISTS payer_country_source TEXT
    CHECK (payer_country_source IS NULL OR payer_country_source IN ('explicit', 'stored', 'account', 'edge', 'default'));

/** هل تحصّل طريقةٌ منشورة مفعّلة (live، بمزوّدٍ غير موقوف) بهذه العملة لدولة الكافل أو DEFAULT؟ */
CREATE OR REPLACE FUNCTION public.payment_route_currency_ok(_cur TEXT, _payer TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.payment_route_sets s
      JOIN public.payment_routes r ON r.set_id = s.id
      JOIN public.payment_providers p ON p.id = r.provider_id
     WHERE s.status = 'published' AND r.env = 'live' AND r.enabled AND NOT p.stopped
       AND r.currency = upper(_cur)
       AND (r.scope = 'DEFAULT' OR r.scope = upper(coalesce(_payer, ''))));
$$;
REVOKE ALL ON FUNCTION public.payment_route_currency_ok(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_route_currency_ok(TEXT, TEXT) TO service_role;

/* قاعدة العملة الواحدة للمال الجديد: بدء دفع الضيف (`create_guest_support`) وحارس التعهّد
   (`guard_pledge_currency`) يسألانها هي، فلا يقبل أحدهما ما يرفضه الآخر. */
CREATE OR REPLACE FUNCTION public.payment_currency_ok(_cur TEXT, _payer TEXT, _cc TEXT, _orphan UUID DEFAULT NULL)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
       upper(_cur) = public.unified_currency()
    OR upper(_cur) = (SELECT c.currency FROM public.countries c WHERE c.code = _cc)
    OR upper(_cur) = (SELECT o.currency FROM public.orphans o WHERE o.id = _orphan)
    OR EXISTS (SELECT 1 FROM public.orphans o
                WHERE o.country_code = _cc AND o.currency = upper(_cur)
                  AND o.status IN ('approved', 'fully_sponsored'))
    OR public.payment_route_currency_ok(_cur, _payer), false);
$$;
REVOKE ALL ON FUNCTION public.payment_currency_ok(TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_currency_ok(TEXT, TEXT, TEXT, UUID) TO service_role;

DROP FUNCTION IF EXISTS public.create_guest_support(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.create_guest_support(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.create_guest_support(
  _support_kind TEXT, _target_type TEXT, _target TEXT, _amount NUMERIC,
  _currency TEXT, _country TEXT DEFAULT NULL, _token_hash TEXT DEFAULT NULL,
  _ip_hash TEXT DEFAULT NULL, _payer_country TEXT DEFAULT NULL, _payer_country_source TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _id UUID; _group UUID; _org UUID; _region TEXT; _cc TEXT;
  _cur TEXT := upper(btrim(COALESCE(_currency, '')));
BEGIN
  IF _support_kind NOT IN ('qualification', 'in_kind') THEN RAISE EXCEPTION 'invalid_kind'; END IF;
  IF _cur !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'invalid_currency'; END IF;
  IF _amount IS NULL OR _amount < 1 THEN RAISE EXCEPTION 'amount_out_of_range'; END IF;
  IF _amount > public.guest_amount_cap() THEN RAISE EXCEPTION 'guest_amount_cap'; END IF;
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'invalid_token'; END IF;

  IF _target_type = 'orphan' THEN
    -- كفالة طفلٍ بعينه للضيف مرحلةٌ لاحقة: لا حجز ولا كفالة بلا حساب الآن.
    RAISE EXCEPTION 'guest_child_not_supported';
  ELSIF _target_type = 'group' THEN
    SELECT g.id, g.country_code INTO _group, _cc FROM public.mirror_groups g
     WHERE g.id = _target::UUID AND g.deleted_at IS NULL;
    IF _group IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
  ELSIF _target_type = 'institution' THEN
    SELECT c.id INTO _org FROM public.care_organizations c
     WHERE c.id = _target::UUID AND c.status = 'approved';
    IF _org IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
    IF _support_kind = 'qualification' THEN RAISE EXCEPTION 'target_not_found'; END IF;
    _cc := _country;
  ELSIF _target_type = 'region' THEN
    _region := NULLIF(btrim(_target), '');
    IF _region IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
    _cc := _country;
  ELSIF _target_type = 'country' THEN
    _cc := COALESCE(NULLIF(btrim(_target), ''), _country);
  ELSE
    RAISE EXCEPTION 'invalid_target_type';
  END IF;

  IF _cc IS NULL OR NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _cc AND status = 'active') THEN
    RAISE EXCEPTION 'country_not_active';
  END IF;

  -- عملة الضيف بقاعدة التعهّد نفسها (guard_pledge_currency)، فلا يُرفض الربط لاحقاً.
  IF NOT public.payment_currency_ok(_cur, _payer_country, _cc) THEN
    RAISE EXCEPTION 'currency_not_payable';
  END IF;

  INSERT INTO public.guest_supports
    (kind, support_kind, target_type, group_id, org_id, region, country_code,
     amount, currency, recurring, ip_hash, payer_country, payer_country_source)
  VALUES ('general', _support_kind, _target_type, _group, _org, _region, _cc,
          round(_amount, 2), _cur, false, left(_ip_hash, 64),
          CASE WHEN upper(_payer_country) ~ '^[A-Z]{2}$' THEN upper(_payer_country) END,
          CASE WHEN _payer_country_source IN ('explicit', 'stored', 'account', 'edge', 'default')
               THEN _payer_country_source END)
  RETURNING id INTO _id;

  -- الرمز يُصدر مع الجلسة ويُحفظ مجزّأً؛ لا يصلح لشيء قبل تأكيد الدفع،
  -- وصلاحيته تبدأ من الدفع (record_guest_payment).
  INSERT INTO public.guest_claim_tokens (token_hash, guest_support_id, expires_at)
  VALUES (_token_hash, _id, now() + interval '30 days');
  RETURN _id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_guest_support(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_guest_support(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)
  TO service_role;

-- الجلسة تحمل الطريقة ونسخة القواعد التي أجازتها، للتدقيق.
CREATE OR REPLACE FUNCTION public.attach_guest_checkout(
  _guest UUID, _provider TEXT, _checkout_id TEXT, _method TEXT, _route_version INTEGER)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  UPDATE public.guest_supports
     SET provider = _provider, provider_checkout_id = NULLIF(_checkout_id, ''),
         route_method = _method, route_version = _route_version, updated_at = now()
   WHERE id = _guest AND status = 'pending_payment';
$fn$;
REVOKE ALL ON FUNCTION public.attach_guest_checkout(UUID, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attach_guest_checkout(UUID, TEXT, TEXT, TEXT, INTEGER) TO service_role;

-- الربط بعد الدفع يُدرج تعهّداً بعملة الدفع؛ فتُقبل هنا العملة نفسها التي قبلها بدء الدفع.
CREATE OR REPLACE FUNCTION public.guard_pledge_currency()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF public.payment_currency_ok(NEW.currency, NULL, NEW.country_code, NEW.orphan_id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'currency_not_payable' USING ERRCODE = '22023';
END $fn$;
REVOKE ALL ON FUNCTION public.guard_pledge_currency() FROM PUBLIC, anon, authenticated;

/* ------------------------------------------------------------------ */
/* أربع عيون: المنشئ والمحرّرون والمُرسِل لا يعتمدون                    */
/* ------------------------------------------------------------------ */

ALTER TABLE public.payment_route_sets
  ADD COLUMN IF NOT EXISTS editors UUID[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS submitted_by UUID;
UPDATE public.payment_route_sets SET editors = ARRAY[created_by]
 WHERE created_by IS NOT NULL AND editors = '{}';
ALTER TABLE public.payment_route_sets DROP CONSTRAINT IF EXISTS payment_route_sets_four_eyes;
ALTER TABLE public.payment_route_sets ADD CONSTRAINT payment_route_sets_four_eyes CHECK (
  approved_by IS NULL OR (approved_by IS DISTINCT FROM created_by
                          AND approved_by IS DISTINCT FROM submitted_by
                          AND NOT (approved_by = ANY (editors))));

CREATE OR REPLACE FUNCTION public.payment_set_touch(_set UUID)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.payment_route_sets
     SET editors = CASE WHEN auth.uid() IS NULL OR auth.uid() = ANY (editors) THEN editors
                        ELSE editors || auth.uid() END
   WHERE id = _set;
$$;
REVOKE ALL ON FUNCTION public.payment_set_touch(UUID) FROM PUBLIC, anon, authenticated;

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
      'submitted_by', _open.submitted_by, 'editors', to_jsonb(_open.editors),
      'routes', public.payment_routes_json(_open.id, NULL, false)) END,
    'audit', (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'at', a.at, 'actor', a.actor, 'action', a.action, 'detail', a.detail) ORDER BY a.id DESC), '[]'::jsonb)
      FROM (SELECT * FROM public.payment_config_audit ORDER BY id DESC LIMIT 30) a)
  );
END $$;

CREATE OR REPLACE FUNCTION public.admin_payment_draft_open()
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _open UUID; _pub UUID; _next INTEGER;
BEGIN
  PERFORM public.payment_admin_guard();
  SELECT id INTO _open FROM public.payment_route_sets WHERE status IN ('draft', 'pending');
  IF _open IS NOT NULL THEN RETURN _open; END IF;
  SELECT id INTO _pub FROM public.payment_route_sets WHERE status = 'published';
  SELECT COALESCE(max(version), 0) + 1 INTO _next FROM public.payment_route_sets;
  INSERT INTO public.payment_route_sets (version, status, created_by, editors)
    VALUES (_next, 'draft', auth.uid(), CASE WHEN auth.uid() IS NULL THEN '{}'::uuid[] ELSE ARRAY[auth.uid()] END)
    RETURNING id INTO _open;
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
  PERFORM public.payment_set_touch(_set);
  PERFORM public.payment_audit('routes_save', _set, jsonb_build_object(
    'scope', _scope, 'before', _before, 'after', public.payment_routes_json(_set, _scope, false)));
END $$;

CREATE OR REPLACE FUNCTION public.admin_payment_draft_submit(_set UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.payment_admin_guard();
  UPDATE public.payment_route_sets SET status = 'pending', submitted_at = now(), submitted_by = auth.uid()
    WHERE id = _set AND status = 'draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'not_draft' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.payment_routes WHERE set_id = _set AND scope = 'DEFAULT' AND enabled) THEN
    RAISE EXCEPTION 'default_required' USING ERRCODE = '22023';
  END IF;
  PERFORM public.payment_set_touch(_set);
  PERFORM public.payment_audit('draft_submit', _set, '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.admin_payment_publish(_set UUID, _note TEXT)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _row public.payment_route_sets; _old UUID;
BEGIN
  PERFORM public.payment_admin_guard();
  IF length(btrim(coalesce(_note, ''))) < 3 THEN RAISE EXCEPTION 'note_required' USING ERRCODE = '22023'; END IF;
  SELECT * INTO _row FROM public.payment_route_sets WHERE id = _set FOR UPDATE;
  IF _row.id IS NULL OR _row.status <> 'pending' THEN RAISE EXCEPTION 'not_pending' USING ERRCODE = '22023'; END IF;
  -- المعتمد غير المنشئ وغير كلّ من عدّل المسودة وغير من أرسلها.
  IF auth.uid() IS NULL OR _row.created_by IS NOT DISTINCT FROM auth.uid()
     OR _row.submitted_by IS NOT DISTINCT FROM auth.uid()
     OR auth.uid() = ANY (_row.editors) THEN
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
