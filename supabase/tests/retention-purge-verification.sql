-- =====================================================================
-- كنس الاستبقاء المجدول — إثبات (هجرة 20261207100000_retention_purge)
-- ---------------------------------------------------------------------
--   المُدد مزروعةٌ معطّلة فلا يُحذف شيء؛ التفعيل يحتاج اعتماداً؛ المفعَّل
--   يكنس القديم وحده ويُبقي الحديث؛ كلّ تشغيلٍ يُسجَّل بأعداده؛ والدالّة
--   لعميل الخدمة وحده. كل شيء داخل معاملة تنتهي بـ ROLLBACK.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO public.rate_limits (bucket, identity, window_start, hits) VALUES
  ('rp', 'old', now() - interval '10 days', 1),
  ('rp', 'new', now(), 1);
INSERT INTO public.sso_replay (jti, expires_at) VALUES
  ('rp-old-jti-000', now() - interval '30 days'),
  ('rp-new-jti-000', now() + interval '5 minutes');
INSERT INTO public.dispatch_runs (created_at) VALUES (now() - interval '200 days'), (now());
INSERT INTO public.admin_test_accounts (user_id, email, full_name, created_by, created_at, deleted_at) VALUES
  ('e7a00000-0000-4000-8000-000000000001', 'rp-old@example.test', 'old', 'e7a00000-0000-4000-8000-0000000000ff', now() - interval '90 days', now() - interval '60 days'),
  ('e7a00000-0000-4000-8000-000000000002', 'rp-live@example.test', 'live', 'e7a00000-0000-4000-8000-0000000000ff', now() - interval '90 days', NULL);

DO $$
BEGIN
  IF (SELECT count(*) FROM public.retention_purge_config) <> 6
     OR EXISTS (SELECT 1 FROM public.retention_purge_config WHERE enabled) THEN
    RAISE EXCEPTION 'FAIL — المُدد المقترحة ليست ستّاً معطّلة';
  END IF;
  RAISE NOTICE 'PASS — المُدد الستّ مزروعةٌ معطّلةً حتى الاعتماد القانوني';
END $$;

DO $$
BEGIN
  BEGIN
    UPDATE public.retention_purge_config SET enabled = true WHERE target = 'rate_limits';
    RAISE EXCEPTION 'FAIL — فُعِّل هدفٌ بلا اعتماد';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  RAISE NOTICE 'PASS — التفعيل بلا اسم المعتمد وتاريخه مرفوض';
END $$;

DO $$
DECLARE _r JSONB; _before BIGINT := (SELECT count(*) FROM public.rate_limits);
BEGIN
  _r := public.retention_purge();
  IF (_r->>'deleted')::int <> 0 OR (_r->>'enabled')::int <> 0
     OR (SELECT count(*) FROM public.rate_limits) <> _before THEN
    RAISE EXCEPTION 'FAIL — المعطّل حذف شيئاً: %', _r;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.retention_purge_runs WHERE id = (_r->>'run_id')::bigint AND enabled = 0) THEN
    RAISE EXCEPTION 'FAIL — التشغيل المعطّل لم يُسجَّل نبضاً';
  END IF;
  RAISE NOTICE 'PASS — المعطّل لا يحذف، ويُسجَّل تشغيله نبضاً';
END $$;

UPDATE public.retention_purge_config
   SET enabled = true, approved_by = 'legal-test', approved_at = now()
 WHERE target IN ('rate_limits', 'sso_replay', 'dispatch_runs', 'admin_test_accounts');

DO $$
DECLARE _r JSONB;
BEGIN
  _r := public.retention_purge();
  IF (_r->>'enabled')::int <> 4 THEN RAISE EXCEPTION 'FAIL — عدد المفعَّل: %', _r; END IF;
  IF EXISTS (SELECT 1 FROM public.rate_limits WHERE bucket = 'rp' AND identity = 'old')
     OR NOT EXISTS (SELECT 1 FROM public.rate_limits WHERE bucket = 'rp' AND identity = 'new')
     OR EXISTS (SELECT 1 FROM public.sso_replay WHERE jti = 'rp-old-jti-000')
     OR NOT EXISTS (SELECT 1 FROM public.sso_replay WHERE jti = 'rp-new-jti-000')
     OR EXISTS (SELECT 1 FROM public.dispatch_runs WHERE created_at < now() - interval '100 days')
     OR NOT EXISTS (SELECT 1 FROM public.dispatch_runs WHERE created_at > now() - interval '1 day')
     OR EXISTS (SELECT 1 FROM public.admin_test_accounts WHERE user_id = 'e7a00000-0000-4000-8000-000000000001')
     OR NOT EXISTS (SELECT 1 FROM public.admin_test_accounts WHERE user_id = 'e7a00000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL — الكنس لم يفرّق بين القديم والحديث: %', _r;
  END IF;
  IF (_r->'counts'->>'sso_replay')::int < 1 OR (_r->'counts'->>'admin_test_accounts')::int <> 1
     OR _r->'counts'->'sso_handoff' <> 'null'::jsonb THEN
    RAISE EXCEPTION 'FAIL — أعداد الكنس: %', _r;
  END IF;
  IF (SELECT deleted FROM public.retention_purge_runs WHERE id = (_r->>'run_id')::bigint) <> (_r->>'deleted')::bigint THEN
    RAISE EXCEPTION 'FAIL — سجلّ التشغيل لا يطابق الأعداد';
  END IF;
  RAISE NOTICE 'PASS — المفعَّل يكنس القديم ويُبقي الحديث وحساب الاختبار القائم، ويُسجّل أعداده';
END $$;

DO $$
BEGIN
  BEGIN
    DELETE FROM public.retention_purge_runs;
    RAISE EXCEPTION 'FAIL — سجلّ التشغيلات قابلٌ للحذف';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL%' THEN RAISE; END IF;
  END;
  IF has_function_privilege('authenticated', 'public.retention_purge()', 'EXECUTE')
     OR has_function_privilege('anon', 'public.retention_purge()', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.retention_purge()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — الدالّة ليست لعميل الخدمة وحده';
  END IF;
  RAISE NOTICE 'PASS — السجلّ إلحاقٌ فقط، والدالّة لعميل الخدمة وحده';
END $$;

ROLLBACK;
