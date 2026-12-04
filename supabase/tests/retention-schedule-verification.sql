-- جدول الاحتفاظ الواحد (20261228105000) — إثبات
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('caa00000-0000-4000-8000-000000000001', 'ca-admin@example.test', '{}'::jsonb),
  ('caa00000-0000-4000-8000-000000000002', 'ca-user@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('caa00000-0000-4000-8000-000000000001', 'admin');
DO $$
DECLARE _p INTEGER; _c INTEGER;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"caa00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  BEGIN
    PERFORM * FROM public.admin_retention_schedule();
    RAISE EXCEPTION 'FAIL — غير المشرف قرأ جدول الاحتفاظ';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims', '{"sub":"caa00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  SELECT count(*) FILTER (WHERE source = 'platform'), count(*) FILTER (WHERE source = 'contact_center')
    INTO _p, _c FROM public.admin_retention_schedule();
  RESET ROLE;
  IF _p <> (SELECT count(*) FROM public.data_retention_policy)
     OR _c <> (SELECT count(*) FROM public.cc_retention_policy) OR _c = 0 THEN
    RAISE EXCEPTION 'FAIL — الجدول الواحد ناقص: % %', _p, _c;
  END IF;
  RAISE NOTICE 'PASS — المشرف وحده يقرأ الجدولين معاً بالأيام';
END $$;
ROLLBACK;
