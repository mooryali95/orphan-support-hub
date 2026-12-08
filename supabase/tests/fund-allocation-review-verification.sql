-- =====================================================================
-- مستويات الصندوق، المرحلة الثانية (20261228119000) — إثبات:
--   لا تخصيص من تعهّدٍ أو دعم ضيفٍ لم يُدفع؛ فريق الدولة يسجّل مسوّدة ومشرفٌ آخر يعتمدها
--   (aal2 وسبب)، ولا يعتمد المسجِّل نفسه؛ المتبرّع يرى المعتمد وحده؛ تكاليف التشغيل طريقةٌ
--   مستقلّة؛ «عامّ بتقدير الندوة» للضيف ويُصرف في أيّ دولة بعملته؛ المستوى عند التعهّد لصاحبه.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('fe100000-0000-4000-8000-000000000001', 'fr-admin1@example.test', '{}'::jsonb),
  ('fe100000-0000-4000-8000-000000000002', 'fr-donor@example.test', '{}'::jsonb),
  ('fe100000-0000-4000-8000-000000000003', 'fr-admin2@example.test', '{}'::jsonb),
  ('fe100000-0000-4000-8000-000000000004', 'fr-staff@example.test', '{}'::jsonb),
  ('fe100000-0000-4000-8000-000000000005', 'fr-viewer@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES
  ('fe100000-0000-4000-8000-000000000001', 'admin'),
  ('fe100000-0000-4000-8000-000000000003', 'admin');
INSERT INTO public.country_staff (user_id, country_code, role) VALUES
  ('fe100000-0000-4000-8000-000000000004', 'AL', 'supervisor'),
  ('fe100000-0000-4000-8000-000000000005', 'AL', 'viewer');
INSERT INTO public.offices (id, name, country_code) VALUES
  ('fe300000-0000-4000-8000-000000000001', 'مكتب المراجعة', 'AL');
INSERT INTO public.offices (id, name, country_code, is_demo, active) VALUES
  ('fe300000-0000-4000-8000-000000000002', 'مكتب تجريبي', 'AL', true, false);
INSERT INTO public.support_pledges (id, supporter_id, kind, target_type, country_code, amount, currency, status)
VALUES ('fe400000-0000-4000-8000-000000000001', 'fe100000-0000-4000-8000-000000000002',
        'qualification', 'country', 'AL', 100, 'EUR', 'pending'),
       ('fe400000-0000-4000-8000-000000000002', 'fe100000-0000-4000-8000-000000000002',
        'in_kind', 'country', 'AL', 80, 'EUR', 'active');
-- دعم ضيفٍ «عامّ بتقدير الندوة»: يُقبل المستوى، ولا تخصيص قبل الدفع.
INSERT INTO public.guest_supports (id, kind, support_kind, target_type, country_code, amount, currency, fund_level)
VALUES ('fe500000-0000-4000-8000-000000000001', 'general', 'qualification', 'country', 'AL', 40, 'EUR',
        'wamy_general');

CREATE OR REPLACE FUNCTION pg_temp.as_user(_n INT, _aal TEXT DEFAULT 'aal2') RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"fe100000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"%s"}', _n, _aal), true);
$$;

DO $$
DECLARE _ok BOOLEAN; _j JSONB; _a UUID; _op UUID; _g UUID;
BEGIN
  IF (SELECT fund_level FROM public.guest_supports WHERE id = 'fe500000-0000-4000-8000-000000000001')
     <> 'wamy_general' THEN
    RAISE EXCEPTION 'FAIL — الضيف لم يحمل «بتقدير الندوة»';
  END IF;
  RAISE NOTICE 'PASS — «عامّ بتقدير الندوة» متاحٌ لدعم الضيف';

  SET LOCAL ROLE authenticated;
  -- المستوى عند التعهّد: لصاحبه والتعهّد معلّق، والمكتب نشطٌ حقيقيّ في دولته
  PERFORM pg_temp.as_user(2, 'aal1');
  _j := public.set_my_pledge_fund_level('fe400000-0000-4000-8000-000000000001', 'office',
                                        'fe300000-0000-4000-8000-000000000002');
  IF _j->>'code' IS DISTINCT FROM 'fund_office_mismatch' THEN RAISE EXCEPTION 'FAIL — مكتبٌ موقوف قُبل: %', _j; END IF;
  _j := public.set_my_pledge_fund_level('fe400000-0000-4000-8000-000000000002', 'wamy_general', NULL);
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — مستوى تعهّدٍ مؤكَّد تغيّر: %', _j; END IF;
  _j := public.set_my_pledge_fund_level('fe400000-0000-4000-8000-000000000001', 'office',
                                        'fe300000-0000-4000-8000-000000000001');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — اختيار المكتب: %', _j; END IF;
  PERFORM pg_temp.as_user(3);
  _j := public.set_my_pledge_fund_level('fe400000-0000-4000-8000-000000000001', 'wamy_general', NULL);
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — غيرُ صاحبه غيّر المستوى: %', _j; END IF;
  IF jsonb_array_length(public.public_fund_offices('AL')) <> 1 THEN
    RAISE EXCEPTION 'FAIL — المكاتب العامّة تضمّ التجريبيّ أو الموقوف';
  END IF;
  RAISE NOTICE 'PASS — المستوى عند التعهّد لصاحبه ما دام معلّقاً، والمكتب نشطٌ حقيقيّ';

  -- لا تخصيص من غير المدفوع
  PERFORM pg_temp.as_user(1);
  _j := public.admin_fund_allocation_record('pledge', 'fe400000-0000-4000-8000-000000000001', 'AL', NULL,
    'fe300000-0000-4000-8000-000000000001', NULL, 'مخزن المكتب', 'in_kind', 'حقائب', 10, 'EUR', current_date);
  IF _j->>'code' IS DISTINCT FROM 'source_not_live' THEN RAISE EXCEPTION 'FAIL — تعهّدٌ معلّقٌ خُصِّص: %', _j; END IF;
  _j := public.admin_fund_allocation_record('guest_support', 'fe500000-0000-4000-8000-000000000001', 'LK', NULL,
    NULL, NULL, 'مدينة ب', 'health', 'فحوص', 10, 'EUR', current_date);
  IF _j->>'code' IS DISTINCT FROM 'source_not_live' THEN RAISE EXCEPTION 'FAIL — دعم ضيفٍ لم يُدفع خُصِّص: %', _j; END IF;
  RAISE NOTICE 'PASS — لا تخصيص من تعهّدٍ أو دعمٍ لم يُدفع';

  -- فريق الدولة: المشاهد لا يسجّل، والمشرف يسجّل مسوّدة
  _ok := false;
  BEGIN
    PERFORM pg_temp.as_user(5);
    PERFORM public.admin_fund_allocation_record('pledge', 'fe400000-0000-4000-8000-000000000002', 'AL', NULL,
      NULL, NULL, 'مدينة أ', 'in_kind', 'حقائب', 10, 'EUR', current_date);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مشاهدٌ سجّل تخصيصاً'; END IF;
  PERFORM pg_temp.as_user(4);
  _j := public.admin_fund_allocation_record('pledge', 'fe400000-0000-4000-8000-000000000002', 'AL', NULL,
    NULL, NULL, 'مدينة أ', 'in_kind', 'حقائب مدرسية', 70, 'EUR', current_date, 'DN-7');
  IF _j->>'status' IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'FAIL — تسجيل الفريق: %', _j; END IF;
  _a := (_j->>'id')::uuid;
  -- تكاليف التشغيل طريقةٌ مستقلّة، والمسوّدات تحجز من المتاح
  _j := public.admin_fund_allocation_record('pledge', 'fe400000-0000-4000-8000-000000000002', 'AL', NULL,
    NULL, NULL, 'مكتب الندوة', 'operating_costs', 'حصّة تكاليف التشغيل', 20, 'EUR', current_date);
  IF _j->>'code' IS DISTINCT FROM 'over_allocated' THEN RAISE EXCEPTION 'FAIL — المسوّدة لم تحجز: %', _j; END IF;
  _j := public.admin_fund_allocation_record('pledge', 'fe400000-0000-4000-8000-000000000002', 'AL', NULL,
    NULL, NULL, 'مكتب الندوة', 'operating_costs', 'حصّة تكاليف التشغيل', 10, 'EUR', current_date);
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — تكاليف التشغيل: %', _j; END IF;
  _op := (_j->>'id')::uuid;

  -- المسوّدة لا تظهر للمتبرّع
  PERFORM pg_temp.as_user(2);
  IF jsonb_array_length(public.my_fund_allocations()->'items') <> 0 THEN
    RAISE EXCEPTION 'FAIL — مسوّدةٌ ظهرت للمتبرّع';
  END IF;

  -- الاعتماد: مشرفٌ وحده، aal2، سبب، وغير المسجِّل
  _ok := false;
  BEGIN
    PERFORM pg_temp.as_user(4);
    PERFORM public.admin_fund_allocation_approve(_a, 'مطابقٌ للكشف');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — فريق الدولة اعتمد'; END IF;
  _ok := false;
  BEGIN
    PERFORM pg_temp.as_user(1, 'aal1');
    PERFORM public.admin_fund_allocation_approve(_a, 'مطابقٌ للكشف');
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'mfa_required';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — اعتمادٌ بجلسة aal1'; END IF;
  PERFORM pg_temp.as_user(1);
  _j := public.admin_fund_allocation_approve(_a, '');
  IF _j->>'code' IS DISTINCT FROM 'reason_required' THEN RAISE EXCEPTION 'FAIL — اعتمادٌ بلا سبب: %', _j; END IF;
  _j := public.admin_fund_allocation_approve(_a, 'مطابقٌ للكشف DN-7');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — الاعتماد: %', _j; END IF;
  _j := public.admin_fund_allocation_approve(_a, 'مرّةً ثانية');
  IF _j->>'code' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'FAIL — اعتمادٌ مكرّر: %', _j; END IF;
  -- المشرف يسجّل ثم لا يعتمد ما سجّله
  _j := public.admin_fund_allocation_record('pledge', 'fe400000-0000-4000-8000-000000000002', 'AL', NULL,
    NULL, NULL, 'مدينة أ', 'other', 'بقيّة', 1, 'EUR', current_date);
  IF _j->>'code' IS DISTINCT FROM 'over_allocated' THEN RAISE EXCEPTION 'FAIL — السقف بعد الاعتماد: %', _j; END IF;
  PERFORM public.admin_fund_allocation_void(_op, 'تُسجَّل من جديد');
  _j := public.admin_fund_allocation_record('pledge', 'fe400000-0000-4000-8000-000000000002', 'AL', NULL,
    NULL, NULL, 'مكتب الندوة', 'operating_costs', 'حصّة تكاليف التشغيل', 10, 'EUR', current_date);
  _op := (_j->>'id')::uuid;
  _j := public.admin_fund_allocation_approve(_op, 'أعتمد ما سجّلت');
  IF _j->>'code' IS DISTINCT FROM 'same_person' THEN RAISE EXCEPTION 'FAIL — المسجِّل اعتمد نفسه: %', _j; END IF;
  PERFORM pg_temp.as_user(3);
  _j := public.admin_fund_allocation_approve(_op, 'حصّة التشغيل المعلنة');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — اعتماد مشرفٍ آخر: %', _j; END IF;
  IF jsonb_array_length(public.admin_fund_allocations_list('approved')->'items') < 2
     OR public.admin_fund_allocations_list('approved')::text LIKE '%orphan%' THEN
    RAISE EXCEPTION 'FAIL — قائمة الإدارة';
  END IF;
  RAISE NOTICE 'PASS — أربع أعين: الفريق يسجّل مسوّدة، ومشرفٌ آخر يعتمد بجلسة aal2 وسبب';

  -- المتبرّع يرى المعتمد وحده، سطراً سطراً، وتكاليف التشغيل سطرٌ مستقلّ
  PERFORM pg_temp.as_user(2);
  _j := public.my_fund_allocations();
  IF jsonb_array_length(_j->'items') <> 2
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'items') i WHERE i->>'method' = 'operating_costs')
     OR _j::text LIKE '%orphan%' THEN
    RAISE EXCEPTION 'FAIL — أثر المتبرّع: %', _j;
  END IF;
  RAISE NOTICE 'PASS — المتبرّع يرى المعتمد وحده، وتكاليف التشغيل سطرٌ موسوم';
  RESET ROLE;

  -- الضيف بعد الدفع: «بتقدير الندوة» يُصرف في دولةٍ أخرى بعملته وحدها
  UPDATE public.guest_supports SET status = 'paid', paid_at = now()
   WHERE id = 'fe500000-0000-4000-8000-000000000001';
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1);
  _j := public.admin_fund_allocation_record('guest_support', 'fe500000-0000-4000-8000-000000000001', 'LK', NULL,
    NULL, NULL, 'مدينة ب', 'health', 'فحوص', 10, 'USD', current_date);
  IF _j->>'code' IS DISTINCT FROM 'currency_mismatch' THEN RAISE EXCEPTION 'FAIL — تحويل عملة: %', _j; END IF;
  _j := public.admin_fund_allocation_record('guest_support', 'fe500000-0000-4000-8000-000000000001', 'LK', NULL,
    NULL, NULL, 'مدينة ب', 'health', 'فحوص', 40, 'EUR', current_date);
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — تقدير الضيف العامّ: %', _j; END IF;
  _g := (_j->>'id')::uuid;
  RESET ROLE;
  RAISE NOTICE 'PASS — دعم الضيف العامّ يُصرف بعد الدفع في أيّ دولة بعملته';

  -- الاعتماد لا يُنقض، والمعتمد لا يُعدَّل
  _ok := false;
  BEGIN
    UPDATE public.fund_allocations SET status = 'draft', approved_by = NULL, approved_at = NULL WHERE id = _a;
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'fund_allocation_immutable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — اعتمادٌ نُقض'; END IF;
  _ok := false;
  BEGIN
    UPDATE public.fund_allocations SET status = 'approved', approved_by = recorded_by, approved_at = now()
     WHERE id = _g;
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'fund_allocation_immutable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المسجِّل اعتمد نفسه مباشرةً'; END IF;
  IF (SELECT count(*) FROM public.fund_allocation_audit WHERE action = 'approve'
        AND allocation_id IN (_a, _op)) <> 2 THEN
    RAISE EXCEPTION 'FAIL — الاعتماد لم يُسجَّل في السجلّ';
  END IF;
  RAISE NOTICE 'PASS — الاعتماد مرّةً لا يُنقض، ويُسجَّل في السجلّ';
END $$;

ROLLBACK;
