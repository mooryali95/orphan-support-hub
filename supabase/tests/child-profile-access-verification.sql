-- =====================================================================
-- ملفّ الطفل بالإفصاح الديناميكيّ (20261228116000) — إثبات:
--   المنع هو الأصل؛ الغريب not_found؛ الكافل يطلب والإدارة (aal2) تحسم بمنحٍ موسومٍ بالطلب؛
--   القراءة تسجّل في child_access_log وchild_profile_audit؛ المنح يُسحب ولا يُحذف؛
--   «موثوق لدى الندوة» يفتح قسم trusted_sponsor لكافله النشط وحده؛ القسم المغلق لا يُمنح؛
--   التصفية بالوسم؛ الجداول بلا منحٍ مباشر.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
  ('cf100000-0000-4000-8000-000000000001', 'cpa-admin@example.test', now(), '{}'::jsonb),
  ('cf100000-0000-4000-8000-000000000002', 'cpa-trusted@example.test', now(), '{}'::jsonb),
  ('cf100000-0000-4000-8000-000000000003', 'cpa-sponsor@example.test', now(), '{}'::jsonb),
  ('cf100000-0000-4000-8000-000000000004', 'cpa-stranger@example.test', now(), '{}'::jsonb),
  ('cf100000-0000-4000-8000-000000000005', 'cpa-sup@example.test', now(), '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('cf100000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('SN', 'cf100000-0000-4000-8000-000000000005', 'supervisor');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country,
                            country_code, city, gender, education_stage)
VALUES ('cf200000-0000-4000-8000-000000000001', 'CPA-1', 'طفل الملفّ', 100, 'USD', 'approved', now(),
        'SN', 'SN', 'داكار', 'male', 'ابتدائي');
INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, started_at) VALUES
  ('cf100000-0000-4000-8000-000000000002', 'cf200000-0000-4000-8000-000000000001', 50, 'USD', 'active', now()),
  ('cf100000-0000-4000-8000-000000000003', 'cf200000-0000-4000-8000-000000000001', 50, 'USD', 'active', now());

CREATE OR REPLACE FUNCTION pg_temp.as_user(_n INT, _aal TEXT DEFAULT 'aal2') RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"cf100000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"%s"}', _n, _aal), true);
$$;

DO $$
DECLARE _ok BOOLEAN; _j JSONB; _req UUID; _g UUID; _n INTEGER;
        _child CONSTANT UUID := 'cf200000-0000-4000-8000-000000000001';
BEGIN
  -- الجداول بلا منحٍ مباشر
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM pg_temp.as_user(1);
    PERFORM 1 FROM public.child_profile_grants;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — العميل قرأ المنح مباشرةً'; END IF;

  SET LOCAL ROLE authenticated;
  -- الغريب لا يعلم بالملفّ
  PERFORM pg_temp.as_user(4);
  _j := public.child_profile_view(_child);
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — الغريب رأى الملفّ: %', _j; END IF;

  -- الكافل بلا منح: لا قسم، والمغلق ليس في القابل للطلب
  PERFORM pg_temp.as_user(3);
  _j := public.child_profile_view(_child);
  IF (_j->>'ok')::boolean IS NOT TRUE OR jsonb_array_length(_j->'granted') <> 0
     OR _j->'sections' <> '{}'::jsonb OR (_j->'requestable') ? 'health_summary' THEN
    RAISE EXCEPTION 'FAIL — المنع ليس الأصل: %', _j;
  END IF;

  -- الطلب: سبب، ولا تكرار، والمغلق مرفوض
  _j := public.child_profile_request(_child, 'identity', 'قصير');
  IF _j->>'code' <> 'reason_required' THEN RAISE EXCEPTION 'FAIL — طلبٌ بلا سبب: %', _j; END IF;
  _j := public.child_profile_request(_child, 'identity', 'أودّ معرفة مدينته لأتابع أخباره');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — الطلب رُفض: %', _j; END IF;
  _req := (_j->>'id')::uuid;
  _j := public.child_profile_request(_child, 'identity', 'أودّ معرفة مدينته لأتابع أخباره');
  IF _j->>'code' <> 'already_pending' THEN RAISE EXCEPTION 'FAIL — طلبٌ مكرّر: %', _j; END IF;
  _j := public.child_profile_request(_child, 'health_summary', 'أودّ الاطمئنان على صحّته عموماً');
  IF _j->>'code' <> 'section_closed' THEN RAISE EXCEPTION 'FAIL — المغلق قُبل طلبه: %', _j; END IF;
  -- الغريب لا يطلب
  PERFORM pg_temp.as_user(4);
  _j := public.child_profile_request(_child, 'identity', 'أودّ معرفة مدينته لأتابع أخباره');
  IF _j->>'code' <> 'not_found' THEN RAISE EXCEPTION 'FAIL — الغريب طلب: %', _j; END IF;

  -- الحسم: المشرف بجلسة aal1 مرفوض، والكافل ليس مشرفاً
  _ok := false;
  BEGIN
    PERFORM pg_temp.as_user(1, 'aal1');
    PERFORM public.admin_child_profile_decide(_req, true, 'موافقة', NULL, ARRAY['vip']);
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'mfa_required';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حُسم الطلب بجلسة aal1'; END IF;
  _ok := false;
  BEGIN
    PERFORM pg_temp.as_user(3);
    PERFORM public.admin_child_profile_decide(_req, true, 'موافقة', NULL, ARRAY['vip']);
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'not_authorised';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — الكافل حسم طلبه'; END IF;

  PERFORM pg_temp.as_user(1);
  _j := public.admin_child_profile_decide(_req, true, 'كافلٌ منتظم منذ عام', NULL, ARRAY['VIP']);
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — الحسم: %', _j; END IF;
  _g := (_j->>'grant_id')::uuid;
  _j := public.admin_child_profile_decide(_req, true, 'مرّة أخرى', NULL, NULL);
  IF _j->>'code' <> 'already_decided' THEN RAISE EXCEPTION 'FAIL — حُسم مرّتين: %', _j; END IF;
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.child_profile_grants
                  WHERE id = _g AND request_id = _req AND tags = ARRAY['request', 'vip']) THEN
    RAISE EXCEPTION 'FAIL — المنح لا يحمل الطلب ووسومه';
  END IF;

  -- القراءة بعد المنح: الهوية وحدها، وتُسجَّل في السجلّين
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(3);
  _j := public.child_profile_view(_child);
  IF _j->'granted' <> '["identity"]'::jsonb OR _j #>> '{sections,identity,city}' <> 'داكار'
     OR _j->'sections' ? 'photos' THEN
    RAISE EXCEPTION 'FAIL — الممنوح غير المتوقّع: %', _j;
  END IF;
  PERFORM public.child_profile_view(_child);
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.child_access_log
                  WHERE orphan_id = _child AND viewer_id = 'cf100000-0000-4000-8000-000000000003'
                    AND viewer_kind = 'sponsor' AND 'profile:identity' = ANY (scopes)) THEN
    RAISE EXCEPTION 'FAIL — قراءة الملفّ لم تُسجَّل في سجلّ الاطّلاع';
  END IF;
  SELECT count(*) INTO _n FROM public.child_profile_audit
   WHERE orphan_id = _child AND action = 'read' AND actor = 'cf100000-0000-4000-8000-000000000003';
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL — كلّ قراءةٍ تُكتب في سجلّ الملفّ (وجدنا %)', _n; END IF;

  -- منحٌ مباشر: انتهاءٌ في الماضي مرفوض، وغير المسجَّل مجهول، والمغلق لا يُمنح
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1);
  _j := public.admin_child_profile_grant(_child, 'cpa-stranger@example.test', 'photos', now() - interval '1 day', 'سبب', NULL);
  IF _j->>'code' <> 'expiry_past' THEN RAISE EXCEPTION 'FAIL — انتهاءٌ ماضٍ: %', _j; END IF;
  _j := public.admin_child_profile_grant(_child, 'nobody@example.test', 'photos', NULL, 'سبب', NULL);
  IF _j->>'code' <> 'viewer_unknown' THEN RAISE EXCEPTION 'FAIL — مطّلعٌ مجهول: %', _j; END IF;
  _j := public.admin_child_profile_grant(_child, 'cpa-stranger@example.test', 'health_summary', NULL, 'سبب', NULL);
  IF _j->>'code' <> 'section_closed' THEN RAISE EXCEPTION 'FAIL — المغلق مُنح: %', _j; END IF;
  _j := public.admin_child_profile_grant(_child, 'CPA-Stranger@example.test', 'photos',
                                         now() + interval '30 days', 'زيارة ميدانية', ARRAY['field_visit']);
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — المنح المباشر: %', _j; END IF;
  PERFORM pg_temp.as_user(4);
  _j := public.child_profile_view(_child);
  IF _j->'granted' <> '["photos"]'::jsonb THEN RAISE EXCEPTION 'FAIL — المنح المباشر لم يُفتح: %', _j; END IF;

  -- «موثوق لدى الندوة»: يفتح trusted_sponsor لكافله النشط وحده
  PERFORM pg_temp.as_user(1);
  _j := public.admin_child_profile_section_set('education', 'trusted_sponsor', 'قرار المالك');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — تغيير المستوى: %', _j; END IF;
  PERFORM pg_temp.as_user(2);
  IF public.child_profile_view(_child)->'sections' ? 'education' THEN
    RAISE EXCEPTION 'FAIL — التعليم فُتح بلا وسم';
  END IF;
  PERFORM pg_temp.as_user(1);
  _j := public.admin_viewer_tag_set('cpa-trusted@example.test', 'wamy_trusted', true, 'كافلٌ معروف للندوة');
  _j := public.admin_viewer_tag_set('cpa-stranger@example.test', 'wamy_trusted', true, 'معروف للندوة');
  PERFORM pg_temp.as_user(2);
  IF NOT (public.child_profile_view(_child)->'sections' ? 'education') THEN
    RAISE EXCEPTION 'FAIL — الموثوق الكافل لم يرَ التعليم';
  END IF;
  PERFORM pg_temp.as_user(4);
  IF public.child_profile_view(_child)->'sections' ? 'education' THEN
    RAISE EXCEPTION 'FAIL — موثوقٌ غير كافل رأى التعليم';
  END IF;

  -- التصفية بالوسم
  PERFORM pg_temp.as_user(1);
  _j := public.admin_child_profile_state(NULL, 'vip', NULL, NULL, true);
  IF jsonb_array_length(_j->'grants') <> 1 OR _j #>> '{grants,0,request_id}' <> _req::text
     OR _j #>> '{grants,0,viewer}' LIKE '%cpa-sponsor@%' THEN
    RAISE EXCEPTION 'FAIL — التصفية بالوسم أو قناع البريد: %', _j->'grants';
  END IF;
  _j := public.admin_child_profile_state(NULL, NULL, 'wamy_trusted', NULL, false);
  IF jsonb_array_length(_j->'grants') <> 1 THEN
    RAISE EXCEPTION 'FAIL — التصفية بوسم المطّلع: %', _j->'grants';
  END IF;

  -- السحب: بسبب، ومرّة واحدة، ثم يُغلق القسم
  _j := public.admin_child_profile_revoke(_g, 'انتهى الغرض');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — السحب: %', _j; END IF;
  _j := public.admin_child_profile_revoke(_g, 'مرّة أخرى');
  IF _j->>'code' <> 'already_revoked' THEN RAISE EXCEPTION 'FAIL — سُحب مرّتين: %', _j; END IF;
  PERFORM pg_temp.as_user(3);
  IF jsonb_array_length(public.child_profile_view(_child)->'granted') <> 0 THEN
    RAISE EXCEPTION 'FAIL — المنح المسحوب ما زال يفتح';
  END IF;

  -- كتابة المحتوى: فريق الدولة نعم، والكافل لا
  _j := public.child_profile_entry_add(_child, 'activities', 'نادي القراءة');
  IF _j->>'code' <> 'not_found' THEN RAISE EXCEPTION 'FAIL — الكافل كتب في الملفّ: %', _j; END IF;
  PERFORM pg_temp.as_user(5);
  _j := public.child_profile_entry_add(_child, 'activities', 'نادي القراءة');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — الفريق لم يكتب: %', _j; END IF;
  RESET ROLE;

  -- المنح لا يُحذف ولا يُعدَّل، والسجلّ للإلحاق وحده، حتى لصاحب الجدول
  _ok := false;
  BEGIN
    DELETE FROM public.child_profile_grants WHERE id = _g;
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'child_profile_grant_immutable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المنح حُذف'; END IF;
  _ok := false;
  BEGIN
    UPDATE public.child_profile_grants SET revoked_at = NULL WHERE id = _g;
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'child_profile_grant_immutable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المنح المسحوب أُعيد'; END IF;
  _ok := false;
  BEGIN
    DELETE FROM public.child_profile_audit;
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'child_profile_audit_append_only';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — سجلّ الملفّ حُذف'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.child_profile_audit WHERE action = 'decide' AND request_id = _req)
     OR NOT EXISTS (SELECT 1 FROM public.child_profile_audit WHERE action = 'revoke' AND grant_id = _g)
     OR NOT EXISTS (SELECT 1 FROM public.child_profile_audit WHERE action = 'tag_set') THEN
    RAISE EXCEPTION 'FAIL — الحسم أو السحب أو الوسم لم يُسجَّل';
  END IF;
  RAISE NOTICE 'PASS — ملفّ الطفل: المنع أصل، والطلب والحسم والمنح والسحب والوسم والتسجيل كما صُمّمت';
END $$;

ROLLBACK;
