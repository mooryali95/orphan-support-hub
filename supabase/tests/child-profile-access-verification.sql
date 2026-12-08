-- =====================================================================
-- ملفّ الطفل بالإفصاح الديناميكيّ (20261228117000) — إثبات:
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
  ('cf100000-0000-4000-8000-000000000005', 'cpa-sup@example.test', now(), '{}'::jsonb),
  ('cf100000-0000-4000-8000-000000000006', 'cpa-admin2@example.test', now(), '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('cf100000-0000-4000-8000-000000000001', 'admin'),
  ('cf100000-0000-4000-8000-000000000006', 'admin');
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
DECLARE _ok BOOLEAN; _j JSONB; _req UUID; _g UUID; _g2 UUID; _n INTEGER;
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
  -- قرار المالك: الانتهاء الافتراضيّ سنة
  IF NOT EXISTS (SELECT 1 FROM public.child_profile_grants WHERE id = _g
                    AND expires_at BETWEEN now() + interval '364 days' AND now() + interval '366 days') THEN
    RAISE EXCEPTION 'FAIL — المنح بلا تاريخٍ لم ينتهِ بعد سنة';
  END IF;
  -- قرار المالك: الحسم يُعلَم به الكافل عبر البوابة، بلا اسم الطفل، برابط الصفحة
  IF EXISTS (SELECT 1 FROM public.notifications n
              WHERE n.entity = 'child_profile_request' AND n.entity_id = _req
                AND (n.purpose IS DISTINCT FROM 'service' OR position('طفل الملفّ' in COALESCE(n.title, '') || COALESCE(n.body, '')) > 0
                     OR n.link IS DISTINCT FROM '/children/' || _child || '/profile')) THEN
    RAISE EXCEPTION 'FAIL — إعلام الحسم يحمل بيانات الطفل أو غرضاً آخر';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications n
                  WHERE n.entity = 'child_profile_request' AND n.entity_id = _req
                    AND n.user_id = 'cf100000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL — الكافل لم يُعلَم بحسم طلبه';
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
  -- قرار المالك: المنح للكافل النشط وحده
  _j := public.admin_child_profile_grant(_child, 'CPA-Stranger@example.test', 'education',
                                         NULL, 'زيارة ميدانية', NULL);
  IF _j->>'code' IS DISTINCT FROM 'not_sponsor' THEN RAISE EXCEPTION 'FAIL — مُنح غير كافل: %', _j; END IF;
  -- الصور: لا شيء بلا موافقة الوليّ الموثَّقة
  _j := public.admin_child_profile_grant(_child, 'cpa-sponsor@example.test', 'photos',
                                         now() + interval '30 days', 'زيارة ميدانية', ARRAY['field_visit']);
  IF _j->>'code' IS DISTINCT FROM 'photo_consent_required' THEN RAISE EXCEPTION 'FAIL — صورٌ بلا موافقة: %', _j; END IF;
  RESET ROLE;
  UPDATE public.orphans SET photo_consent = 'granted', photo_consent_doc = 'doc:cpa', photo_consent_at = now()
   WHERE id = _child;
  SET LOCAL ROLE authenticated;
  -- الصور بعينين: الاقتراح لا يفتح، والمقترح لا يعتمد نفسه، والثاني يعتمد
  PERFORM pg_temp.as_user(1);
  _j := public.admin_child_profile_grant(_child, 'cpa-sponsor@example.test', 'photos',
                                         now() + interval '30 days', 'زيارة ميدانية', ARRAY['field_visit']);
  IF (_j->>'pending')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — منح الصور لم يصر اقتراحاً: %', _j; END IF;
  PERFORM pg_temp.as_user(3);
  IF public.child_profile_view(_child)->'sections' ? 'photos' THEN
    RAISE EXCEPTION 'FAIL — الاقتراح فتح الصور قبل العين الثانية';
  END IF;
  PERFORM pg_temp.as_user(1);
  IF public.admin_child_profile_photo_settle((_j->>'proposal_id')::uuid, true, 'نعم')->>'code' <> 'same_admin' THEN
    RAISE EXCEPTION 'FAIL — المقترح اعتمد اقتراحه';
  END IF;
  PERFORM pg_temp.as_user(6);
  _j := public.admin_child_profile_photo_settle((_j->>'proposal_id')::uuid, true, 'راجعتُ الموافقة');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — العين الثانية: %', _j; END IF;
  PERFORM pg_temp.as_user(3);
  _j := public.child_profile_view(_child);
  IF NOT (_j->'sections' ? 'photos') THEN RAISE EXCEPTION 'FAIL — المنح المعتمد لم يُفتح: %', _j; END IF;
  -- سحب موافقة الوليّ يغلق الصور فوراً
  RESET ROLE;
  UPDATE public.orphans SET photo_consent = 'withdrawn' WHERE id = _child;
  SET LOCAL ROLE authenticated;
  IF public.child_profile_view(_child)->'sections' ? 'photos' THEN
    RAISE EXCEPTION 'FAIL — الصور ظاهرة بعد سحب الموافقة';
  END IF;
  RESET ROLE;
  UPDATE public.orphans SET photo_consent = 'granted' WHERE id = _child;
  SET LOCAL ROLE authenticated;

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
  _j := public.child_profile_view(_child);
  IF NOT (_j->'sections' ? 'education') THEN
    RAISE EXCEPTION 'FAIL — الموثوق الكافل لم يرَ التعليم';
  END IF;
  -- قرار المالك: الهوية والتحديثات trusted_sponsor عند الإطلاق، والصور لا تُفتح بالوسم
  IF NOT (_j->'sections' ? 'identity') OR NOT (_j->'sections' ? 'updates') OR _j->'sections' ? 'photos' THEN
    RAISE EXCEPTION 'FAIL — مستويات الإطلاق: %', _j->'granted';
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
  _j := public.admin_child_profile_state(NULL, 'field_visit', NULL, NULL, false);
  IF jsonb_array_length(_j->'grants') <> 1 OR _j #>> '{grants,0,section}' <> 'photos' THEN
    RAISE EXCEPTION 'FAIL — التصفية بوسم المنح: %', _j->'grants';
  END IF;
  _j := public.admin_child_profile_state(NULL, NULL, 'wamy_trusted', NULL, false);
  IF jsonb_array_length(_j->'grants') <> 0 THEN
    RAISE EXCEPTION 'FAIL — التصفية بوسم المطّلع: %', _j->'grants';
  END IF;

  -- السحب: بسبب، ومرّة واحدة، ثم يُغلق القسم
  _j := public.admin_child_profile_revoke(_g, 'انتهى الغرض');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — السحب: %', _j; END IF;
  _j := public.admin_child_profile_revoke(_g, 'مرّة أخرى');
  IF _j->>'code' <> 'already_revoked' THEN RAISE EXCEPTION 'FAIL — سُحب مرّتين: %', _j; END IF;
  PERFORM pg_temp.as_user(3);
  IF public.child_profile_view(_child)->'granted' ? 'identity' THEN
    RAISE EXCEPTION 'FAIL — المنح المسحوب ما زال يفتح';
  END IF;
  -- التجديد: منحٌ جديد يحمل أصله، والقديم مسحوب، والمسحوب لا يُجدَّد
  PERFORM pg_temp.as_user(1);
  IF public.admin_child_profile_renew(_g, NULL, 'تجديد سنوي')->>'code' <> 'already_revoked' THEN
    RAISE EXCEPTION 'FAIL — جُدِّد منحٌ مسحوب';
  END IF;
  RESET ROLE;
  SELECT id INTO _g2 FROM public.child_profile_grants
   WHERE orphan_id = _child AND section = 'photos' AND revoked_at IS NULL;
  SET LOCAL ROLE authenticated;
  _j := public.admin_child_profile_renew(_g2, NULL, 'تجديد سنوي');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — التجديد: %', _j; END IF;
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.child_profile_grants WHERE id = (_j->>'id')::uuid AND renewed_from = _g2
                    AND expires_at > now() + interval '364 days')
     OR NOT EXISTS (SELECT 1 FROM public.child_profile_grants WHERE id = _g2 AND revoked_at IS NOT NULL)
     OR NOT EXISTS (SELECT 1 FROM public.child_profile_audit WHERE action = 'renew' AND grant_id = (_j->>'id')::uuid) THEN
    RAISE EXCEPTION 'FAIL — التجديد لم يُسجَّل كما صُمّم';
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(3);

  -- كتابة المحتوى: فريق الدولة نعم، والكافل لا
  _j := public.child_profile_entry_add(_child, 'activities', 'نادي القراءة');
  IF _j->>'code' <> 'not_found' THEN RAISE EXCEPTION 'FAIL — الكافل كتب في الملفّ: %', _j; END IF;
  PERFORM pg_temp.as_user(5);
  _j := public.child_profile_entry_add(_child, 'activities', 'نادي القراءة');
  IF (_j->>'ok')::boolean IS NOT TRUE OR _j->>'status' <> 'published' THEN
    RAISE EXCEPTION 'FAIL — الفريق لم يكتب: %', _j;
  END IF;
  -- الملخّص الصحّي حرج: ينتظر حسم غير كاتبه
  _j := public.child_profile_entry_add(_child, 'health_summary', 'بصحّة جيّدة');
  IF _j->>'status' <> 'pending' THEN RAISE EXCEPTION 'FAIL — الصحّي نُشر بلا حسم: %', _j; END IF;
  IF public.child_profile_entry_settle((_j->>'id')::uuid, true, 'راجعته')->>'code' <> 'same_person' THEN
    RAISE EXCEPTION 'FAIL — الكاتب حسم إدخاله';
  END IF;
  IF (public.child_profile_entries_list(_child)->>'can_write')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL — قائمة الإدخالات للفريق';
  END IF;
  PERFORM pg_temp.as_user(3);
  IF public.child_profile_entries_list(_child)->>'code' <> 'not_found' THEN
    RAISE EXCEPTION 'FAIL — الكافل قرأ قائمة الإدخالات';
  END IF;
  PERFORM pg_temp.as_user(1);
  IF (public.child_profile_entry_settle((_j->>'id')::uuid, true, 'راجعته')->>'ok')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL — حسم الإدخال الحرج';
  END IF;
  RESET ROLE;
  -- الاحتفاظ 24 شهراً، والكنس وحده يمحو
  IF (SELECT retain_months FROM public.data_retention_policy WHERE entity = 'child_profile_audit') <> 24 THEN
    RAISE EXCEPTION 'FAIL — احتفاظ سجلّ الملفّ ليس 24 شهراً';
  END IF;
  INSERT INTO public.child_profile_audit (at, action, orphan_id) VALUES (now() - interval '25 months', 'read', _child);
  IF public.child_profile_audit_sweep() <> 1 THEN RAISE EXCEPTION 'FAIL — الكنس لم يمحُ القديم وحده'; END IF;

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
