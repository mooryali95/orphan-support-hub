-- =====================================================================
-- الحوكمة — إثبات (هجرة 20261209110000_governance_preview_audit)
-- ---------------------------------------------------------------------
--   المحاكاة للإدارة وحدها، تقرأ ولا تكتب، وتُعلن «الظلّ أولاً» قبل التفعيل؛
--   وعارض audit_log للإدارة وحدها، بمرشّحاته، بلا قيم حقولٍ ولا معرّف طفل.
-- كل شيء داخل معاملة تنتهي بـ ROLLBACK.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('a3a00000-0000-4000-8000-000000000001', 'gv-admin@example.test', '{}'::jsonb),
  ('a3a00000-0000-4000-8000-000000000002', 'gv-sponsor@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('a3a00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code) VALUES
  ('a3c00000-0000-4000-8000-000000000001', 'GV-SN-1', 'ملفّ الاختبار', 100, 'USD', 'approved', now(), 'SN', 'SN');
INSERT INTO public.audit_log (actor_id, action, entity, entity_id, meta, created_at) VALUES
  ('a3a00000-0000-4000-8000-000000000001', 'golden_conflict_resolve', 'orphans', 'a3c00000-0000-4000-8000-000000000001',
   '{"field":"birth_date","choice":"accept","value":"2013-07-01","was":"2013-06-01","note":"سرّ"}', now() - interval '1 day'),
  ('a3a00000-0000-4000-8000-000000000001', 'country_source_mode', 'countries', NULL,
   '{"country":"SN","from":"none","to":"shadow","reevaluated":3}', now());

DO $$
DECLARE
  _admin TEXT := '{"sub":"a3a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
  _sponsor TEXT := '{"sub":"a3a00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
  _r JSONB; _ok BOOLEAN;
BEGIN
  PERFORM set_config('request.jwt.claims', _sponsor, true);
  _ok := false;
  BEGIN PERFORM public.admin_country_source_preview('SN', 'shadow');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المحاكاة وصلت غير الإدارة'; END IF;
  _ok := false;
  BEGIN PERFORM public.admin_audit_log();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — سجلّ التدقيق وصل غير الإدارة'; END IF;

  PERFORM set_config('request.jwt.claims', _admin, true);
  _r := public.admin_country_source_preview('SN', 'active');
  IF _r->>'step' <> 'shadow_first' OR (_r->>'files')::int < 1 THEN
    RAISE EXCEPTION 'FAIL — المحاكاة لم تُعلن الظلّ أولاً: %', _r;
  END IF;
  IF public.admin_country_source_preview('SN', 'bogus')->>'code' <> 'mode_unknown' THEN
    RAISE EXCEPTION 'FAIL — وضعٌ مجهول قُبل';
  END IF;
  IF public.golden_office_mode('SN') <> 'none' THEN RAISE EXCEPTION 'FAIL — المحاكاة كتبت الوضع'; END IF;

  _r := public.admin_audit_log(_action => 'golden_conflict_resolve');
  IF jsonb_array_length(_r->'rows') <> 1 OR _r->'rows'->0->>'code' <> 'GV-SN-1'
     OR _r->'rows'->0->>'country' <> 'SN' OR _r->'rows'->0->'entity_id' <> 'null'::jsonb
     OR _r->'rows'->0->'detail' ? 'value' OR _r->'rows'->0->'detail' ? 'was'
     OR _r->'rows'->0->'detail' ? 'note' OR NOT (_r->'facets'->'actions') ? 'country_source_mode' THEN
    RAISE EXCEPTION 'FAIL — مرشّح الفعل أو القائمة المسموحة: %', _r;
  END IF;
  _r := public.admin_audit_log(_country => 'SN', _limit => 1);
  IF jsonb_array_length(_r->'rows') <> 1 OR NOT (_r->>'has_more')::boolean
     OR _r->'rows'->0->>'action' <> 'country_source_mode' THEN
    RAISE EXCEPTION 'FAIL — مرشّح الدولة أو الصفحات: %', _r;
  END IF;
  _r := public.admin_audit_log(_country => 'SN', _limit => 1,
          _before_at => (_r->'rows'->0->>'at')::timestamptz, _before_id => (_r->'rows'->0->>'id')::uuid);
  IF _r->'rows'->0->>'action' <> 'golden_conflict_resolve' OR _r->'facets' <> 'null'::jsonb THEN
    RAISE EXCEPTION 'FAIL — الصفحة التالية: %', _r;
  END IF;
  _ok := false;
  BEGIN PERFORM public.admin_audit_log(_action => 'x; drop');
  EXCEPTION WHEN invalid_parameter_value THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مرشّحٌ غير صالح قُبل'; END IF;
  IF has_function_privilege('anon', 'public.admin_audit_log(text,text,text,uuid,timestamptz,timestamptz,timestamptz,uuid,integer)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.admin_country_source_preview(text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — الزائر ينفّذ دوالّ الحوكمة';
  END IF;
  RAISE NOTICE 'PASS — المحاكاة وعارض التدقيق للإدارة وحدها، بلا قيمٍ ولا كتابة';
END $$;
ROLLBACK;
