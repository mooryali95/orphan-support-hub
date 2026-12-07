-- «الأطفال» لفريق الدولة خارج الإدارة (country-data): مُدخل الدولة أ يرى أ وحدها، ودولةٌ أخرى
-- not_found، ولا يقرأ سجلّ الاطّلاع؛ ومشرف أ يقرأ سجلّ أ وحدها (بجلسة aal2).
\set ON_ERROR_STOP on
BEGIN;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('cc700000-0000-4000-8000-000000000001', 'ccw-admin@example.test', '{}'::jsonb),
  ('cc700000-0000-4000-8000-000000000002', 'ccw-sd-entry@example.test', '{}'::jsonb),
  ('cc700000-0000-4000-8000-000000000003', 'ccw-sd-sup@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('cc700000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.country_staff (user_id, country_code, role) VALUES
  ('cc700000-0000-4000-8000-000000000002', 'SD', 'data_entry'),
  ('cc700000-0000-4000-8000-000000000003', 'SD', 'supervisor');
INSERT INTO public.orphans (id, code, display_name, created_by, country, country_code, region, city, gender,
                            birth_date, education_stage, monthly_need, status)
VALUES ('cc710000-0000-4000-8000-000000000001', 'CCW-A', 'طفل أ', 'cc700000-0000-4000-8000-000000000001',
        'السودان', 'SD', 'كسلا', 'كسلا', 'male', (now() - interval '9 years')::date, 'ابتدائي', 100, 'draft'),
       ('cc710000-0000-4000-8000-000000000002', 'CCW-B', 'طفل ب', 'cc700000-0000-4000-8000-000000000001',
        'تايلاند', 'TH', 'يالا', 'يالا', 'female', (now() - interval '8 years')::date, 'ابتدائي', 100, 'draft');

CREATE OR REPLACE FUNCTION pg_temp.as_user(_n INT, _aal TEXT DEFAULT 'aal1') RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"cc700000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"%s"}', _n, _aal), true);
$$;

DO $$
DECLARE _j JSONB; _ok BOOLEAN;
BEGIN
  SET LOCAL ROLE authenticated;
  -- مُدخل السودان بجلسة aal1: بحث السودان يرى طفل السودان وحده
  PERFORM pg_temp.as_user(2);
  _j := public.admin_children_search(NULL, 'SD');
  IF NOT (_j->'rows' @> '[{"code":"CCW-A"}]'::jsonb) OR _j->'rows' @> '[{"code":"CCW-B"}]'::jsonb THEN
    RAISE EXCEPTION 'FAIL — بحث المُدخل خارج دولته: %', _j;
  END IF;
  _j := public.admin_child_overview('cc710000-0000-4000-8000-000000000001');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — المُدخل لم يرَ ملف دولته'; END IF;
  -- دولةٌ أخرى وملفٌّ مجهول: not_found سواء
  _j := public.admin_child_overview('cc710000-0000-4000-8000-000000000002');
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — ملف تايلاند: %', _j; END IF;
  _j := public.admin_child_overview('cc710000-0000-4000-8000-0000000000ff');
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — ملف مجهول: %', _j; END IF;
  _ok := false;
  BEGIN
    PERFORM public.admin_children_search(NULL, 'TH');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المُدخل بحث في تايلاند'; END IF;
  _ok := false;
  BEGIN
    PERFORM public.admin_children_search(NULL, NULL);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المُدخل بحث بلا دولة'; END IF;
  -- المُدخل لا يقرأ سجلّ الاطّلاع، ولو بجلسة aal2
  _j := public.child_access_summary('cc710000-0000-4000-8000-000000000001');
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — المُدخل قرأ السجلّ'; END IF;
  PERFORM pg_temp.as_user(2, 'aal2');
  _j := public.child_access_summary('cc710000-0000-4000-8000-000000000001');
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — المُدخل aal2 قرأ السجلّ'; END IF;

  -- مشرف السودان: aal1 لا يقرأ السجلّ، وaal2 يقرأ السودان وحدها
  PERFORM pg_temp.as_user(3);
  _j := public.child_access_summary('cc710000-0000-4000-8000-000000000001');
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — مشرف aal1 قرأ السجلّ'; END IF;
  PERFORM pg_temp.as_user(3, 'aal2');
  _j := public.child_access_summary('cc710000-0000-4000-8000-000000000001');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — المشرف لم يقرأ سجلّ دولته: %', _j; END IF;
  IF (_j->>'threshold')::int <> 6 THEN RAISE EXCEPTION 'FAIL — العتبة ليست 6'; END IF;
  _j := public.child_access_summary('cc710000-0000-4000-8000-000000000002');
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — المشرف قرأ سجلّ تايلاند'; END IF;
  RESET ROLE;
END $$;

-- 24 شهراً كما اعتمدها المالك
DO $$ BEGIN
  IF (SELECT COALESCE(retain_months, 24) FROM public.data_retention_policy
       WHERE entity = 'child_access_log') IS DISTINCT FROM 24 THEN
    RAISE EXCEPTION 'FAIL — مدّة الاحتفاظ ليست 24 شهراً';
  END IF;
END $$;

DO $$ BEGIN RAISE NOTICE 'PASS — «الأطفال» لفريق الدولة: دولته وحدها، ودولةٌ أخرى not_found، والسجلّ لمشرفها بـaal2'; END $$;
ROLLBACK;
