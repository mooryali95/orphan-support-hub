-- طرق بيئة الاختبار تصل إليها بيئة الاختبار وحدها.
-- `public_checkout_options` تبقى كما هي: طرق live وحدها للعموم. هذه الدالة للخادم فقط
-- (service_role)، يستدعيها حين `PAYMENTS_ENV=test`، فتُرجع طرق env المطلوبة وحدها مع
-- حقل env، فلا تتسرّب طريقٌ تجريبية إلى live ولا العكس.

CREATE OR REPLACE FUNCTION public.server_checkout_options(_country TEXT, _env TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _set UUID; _version INTEGER; _scope TEXT := 'DEFAULT'; _code TEXT := upper(coalesce(_country, ''));
BEGIN
  IF _env IS NULL OR _env NOT IN ('test', 'live') THEN
    RAISE EXCEPTION 'bad_env' USING ERRCODE = '22023';
  END IF;
  SELECT id, version INTO _set, _version FROM public.payment_route_sets WHERE status = 'published';
  IF _set IS NULL THEN RETURN jsonb_build_object('version', NULL, 'scope', NULL, 'methods', '[]'::jsonb); END IF;
  IF _code ~ '^[A-Z]{2}$' AND EXISTS (
    SELECT 1 FROM public.payment_routes r JOIN public.payment_providers p ON p.id = r.provider_id
    WHERE r.set_id = _set AND r.scope = _code AND r.env = _env AND r.enabled AND NOT p.stopped
  ) THEN _scope := _code; END IF;
  RETURN jsonb_build_object(
    'version', _version, 'scope', _scope,
    'methods', (SELECT COALESCE(jsonb_agg(m - 'enabled' - 'stopped'), '[]'::jsonb)
                FROM jsonb_array_elements(public.payment_routes_json(_set, _scope, false)) m
                WHERE m->>'env' = _env AND (m->>'enabled')::boolean AND NOT (m->>'stopped')::boolean));
END $$;
REVOKE ALL ON FUNCTION public.server_checkout_options(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.server_checkout_options(TEXT, TEXT) TO service_role;
