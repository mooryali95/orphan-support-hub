-- =====================================================================
-- صلاحيات تنفيذ دوالّ SECURITY DEFINER للمسجَّل (مراجعة الجاهزية، العائق ٤)
-- ---------------------------------------------------------------------
-- جرد الدوالّ التي ينفّذها `authenticated` وجد كلّها مستعملةً من العميل أو من
-- سياسةٍ أو ممنوحةً عن قصد، إلا `session_strong` (لا نداء له ولا سياسة)، فتُسحب.
-- القائمة الكاملة مثبّتة في supabase/tests/grants-verification.sql.
--
-- ومن الآن لا تُمنح دالّةٌ جديدة لأحدٍ ضمناً: الصلاحيات الافتراضية تسحب التنفيذ
-- من PUBLIC وanon وauthenticated، فكلّ هجرةٍ تمنح ما تقصد صراحةً (GRANT EXECUTE).
-- service_role يبقى ممنوحاً افتراضياً كما في Supabase.
-- =====================================================================

REVOKE ALL ON FUNCTION public.session_strong() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.session_strong() TO service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO service_role;
