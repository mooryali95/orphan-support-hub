-- المطالبة بعد استرداد كامل: رمزٌ صريح `refunded` بدل `used`، فيعرف الضيف أنّ ماله رُدّ
-- لا أنّ أحداً سبقه إلى الرابط. لا يُحسب محاولةً على الرمز ولا يربط شيئاً.

DO $do$ BEGIN
  IF to_regprocedure('public.claim_guest_support_core(text)') IS NULL THEN
    ALTER FUNCTION public.claim_guest_support(TEXT) RENAME TO claim_guest_support_core;
  END IF;
END $do$;
REVOKE ALL ON FUNCTION public.claim_guest_support_core(TEXT) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.claim_guest_support(_token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _status TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'auth_required' USING ERRCODE = '42501'; END IF;
  IF _token_hash IS NOT NULL AND _token_hash ~ '^[0-9a-f]{64}$' THEN
    SELECT g.status INTO _status
      FROM public.guest_claim_tokens t JOIN public.guest_supports g ON g.id = t.guest_support_id
     WHERE t.token_hash = _token_hash;
    IF _status = 'refunded' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'refunded');
    END IF;
  END IF;
  RETURN public.claim_guest_support_core(_token_hash);
END $fn$;
REVOKE ALL ON FUNCTION public.claim_guest_support(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_guest_support(TEXT) TO authenticated;
