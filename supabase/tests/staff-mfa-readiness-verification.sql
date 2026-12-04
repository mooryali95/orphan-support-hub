-- جاهزية المصادقة الثنائية لفريق الدولة (20261228107000) — إثبات
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at) VALUES
  ('a8b00000-0000-4000-8000-000000000001', 'mr-admin@example.test', '{}', now()),
  ('a8b00000-0000-4000-8000-000000000002', 'mr-de@example.test', '{}', now()),
  ('a8b00000-0000-4000-8000-000000000003', 'mr-sup@example.test', '{}', now());
INSERT INTO public.user_roles (user_id, role) VALUES ('a8b00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('SN', 'a8b00000-0000-4000-8000-000000000002', 'data_entry'),
  ('LK', 'a8b00000-0000-4000-8000-000000000003', 'supervisor');
INSERT INTO auth.mfa_factors (user_id, status) VALUES ('a8b00000-0000-4000-8000-000000000003', 'verified');

DO $$
DECLARE _r JSONB;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"a8b00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  BEGIN
    PERFORM public.admin_staff_mfa_readiness();
    RAISE EXCEPTION 'FAIL — غير المشرف قرأ الجاهزية';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM set_config('request.jwt.claims', '{"sub":"a8b00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  _r := public.admin_staff_mfa_readiness();
  RESET ROLE;
  IF (_r->>'without_mfa')::int <> 1 OR _r->'countries' <> '["SN"]'::jsonb
     OR (_r->>'grace_end')::date <> public.staff_mfa_grace_end() OR _r::text LIKE '%example.test%' THEN
    RAISE EXCEPTION 'FAIL — الجاهزية: %', _r;
  END IF;
  RAISE NOTICE 'PASS — المشرف يرى عدد من لم يوثّق عاملاً ثانياً ودوله ونهاية المهلة، بلا بريد';
END $$;
ROLLBACK;
