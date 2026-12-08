-- =====================================================================
-- مستويات الصندوق وسجلّ التخصيص (20261228118000) — إثبات:
--   المستوى يُشتقّ من الهدف ويُفحص اتّساقه، والمكتب في دولة الدعم؛ التخصيص بعملة المصدر وحدها،
--   داخل نطاقه، ولا يتجاوز مبلغه؛ «بتقدير الندوة» يجوز في أيّ دولة؛ الإدارة بجلسة aal2؛
--   المتبرّع يرى صرف ما دعمه هو وحده بلا معرّف طفل؛ السجلّ لا يُحذف.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('fd100000-0000-4000-8000-000000000001', 'fl-admin@example.test', '{}'::jsonb),
  ('fd100000-0000-4000-8000-000000000002', 'fl-donor@example.test', '{}'::jsonb),
  ('fd100000-0000-4000-8000-000000000003', 'fl-other@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('fd100000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.offices (id, name, country_code) VALUES
  ('fd300000-0000-4000-8000-000000000001', 'مكتب الاختبار', 'AL'),
  ('fd300000-0000-4000-8000-000000000002', 'مكتب آخر', 'LK');
INSERT INTO public.support_pledges (id, supporter_id, kind, target_type, country_code, amount, currency, status)
VALUES ('fd400000-0000-4000-8000-000000000001', 'fd100000-0000-4000-8000-000000000002',
        'qualification', 'country', 'AL', 100, 'EUR', 'active');
INSERT INTO public.support_pledges (id, supporter_id, kind, target_type, country_code, amount, currency, status,
                                    fund_level, fund_office_id)
VALUES ('fd400000-0000-4000-8000-000000000002', 'fd100000-0000-4000-8000-000000000002',
        'in_kind', 'country', 'AL', 50, 'EUR', 'active', 'office', 'fd300000-0000-4000-8000-000000000001'),
       ('fd400000-0000-4000-8000-000000000003', 'fd100000-0000-4000-8000-000000000003',
        'qualification', 'country', 'AL', 70, 'EUR', 'active', 'wamy_general', NULL);

CREATE OR REPLACE FUNCTION pg_temp.as_user(_n INT, _aal TEXT DEFAULT 'aal2') RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"fd100000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"%s"}', _n, _aal), true);
$$;

DO $$
DECLARE _ok BOOLEAN; _j JSONB; _a UUID;
BEGIN
  -- الاشتقاق والاتّساق
  IF (SELECT fund_level FROM public.support_pledges WHERE id = 'fd400000-0000-4000-8000-000000000001') <> 'country' THEN
    RAISE EXCEPTION 'FAIL — المستوى لم يُشتقّ من الهدف';
  END IF;
  _ok := false;
  BEGIN
    INSERT INTO public.support_pledges (supporter_id, kind, target_type, country_code, amount, currency, status,
                                        fund_level, fund_office_id)
    VALUES ('fd100000-0000-4000-8000-000000000002', 'in_kind', 'country', 'AL', 5, 'EUR', 'active',
            'office', 'fd300000-0000-4000-8000-000000000002');
  EXCEPTION WHEN check_violation THEN _ok := SQLERRM = 'fund_office_mismatch';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مكتبٌ من دولةٍ أخرى قُبل'; END IF;
  _ok := false;
  BEGIN
    INSERT INTO public.support_pledges (supporter_id, kind, target_type, country_code, region, amount, currency,
                                        status, fund_level)
    VALUES ('fd100000-0000-4000-8000-000000000002', 'in_kind', 'region', 'AL', 'مدينة ج', 5, 'EUR', 'active', 'country');
  EXCEPTION WHEN check_violation THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مستوى لا يطابق الهدف قُبل'; END IF;

  SET LOCAL ROLE authenticated;
  -- الإدارة وحدها وبجلسة aal2
  _ok := false;
  BEGIN
    PERFORM pg_temp.as_user(1, 'aal1');
    PERFORM public.admin_fund_allocation_record('pledge', 'fd400000-0000-4000-8000-000000000001', 'AL', NULL, NULL,
      NULL, 'مدينة أ', 'training', 'دورة حاسوب', 10, 'EUR', current_date, NULL);
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'mfa_required';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تخصيصٌ بجلسة aal1'; END IF;
  _ok := false;
  BEGIN
    PERFORM pg_temp.as_user(2);
    PERFORM public.admin_fund_allocation_record('pledge', 'fd400000-0000-4000-8000-000000000001', 'AL', NULL, NULL,
      NULL, 'مدينة أ', 'training', 'دورة حاسوب', 10, 'EUR', current_date, NULL);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المتبرّع سجّل تخصيصاً'; END IF;

  PERFORM pg_temp.as_user(1);
  -- لا تحويل، ولا خروج عن النطاق، ولا تجاوز
  _j := public.admin_fund_allocation_record('pledge', 'fd400000-0000-4000-8000-000000000001', 'AL', NULL, NULL,
    NULL, 'مدينة أ', 'training', 'دورة حاسوب', 10, 'USD', current_date, NULL);
  IF _j->>'code' <> 'currency_mismatch' THEN RAISE EXCEPTION 'FAIL — عملةٌ أخرى: %', _j; END IF;
  _j := public.admin_fund_allocation_record('pledge', 'fd400000-0000-4000-8000-000000000001', 'LK', NULL, NULL,
    NULL, 'مدينة ب', 'training', 'دورة حاسوب', 10, 'EUR', current_date, NULL);
  IF _j->>'code' <> 'out_of_scope' THEN RAISE EXCEPTION 'FAIL — دولةٌ خارج النطاق: %', _j; END IF;
  _j := public.admin_fund_allocation_record('pledge', 'fd400000-0000-4000-8000-000000000002', 'AL', NULL, NULL,
    NULL, 'مدينة أ', 'in_kind', 'حقائب مدرسية', 10, 'EUR', current_date, NULL);
  IF _j->>'code' <> 'out_of_scope' THEN RAISE EXCEPTION 'FAIL — تعهّد المكتب صُرف بلا مكتبه: %', _j; END IF;
  _j := public.admin_fund_allocation_record('pledge', 'fd400000-0000-4000-8000-000000000001', 'AL', NULL, NULL,
    NULL, 'مدينة أ', 'training', 'دورة حاسوب', 60, 'EUR', current_date, 'TR-1');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — التخصيص الصحيح: %', _j; END IF;
  _a := (_j->>'id')::uuid;
  _j := public.admin_fund_allocation_record('pledge', 'fd400000-0000-4000-8000-000000000001', 'AL', NULL, NULL,
    NULL, 'مدينة ج', 'training', 'دورة ثانية', 50, 'EUR', current_date, NULL);
  IF _j->>'code' <> 'over_allocated' OR (_j->>'available')::numeric <> 40 THEN
    RAISE EXCEPTION 'FAIL — التجاوز: %', _j;
  END IF;
  _j := public.admin_fund_allocation_record('pledge', 'fd400000-0000-4000-8000-000000000002', 'AL', NULL,
    'fd300000-0000-4000-8000-000000000001', NULL, 'مخزن المكتب', 'in_kind', 'حقائب مدرسية', 50, 'EUR',
    current_date, NULL);
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — تخصيص المكتب: %', _j; END IF;
  -- «بتقدير الندوة» في دولةٍ أخرى
  _j := public.admin_fund_allocation_record('pledge', 'fd400000-0000-4000-8000-000000000003', 'LK', NULL, NULL,
    NULL, 'مدينة ب', 'health', 'فحوص طبّية', 70, 'EUR', current_date, NULL);
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — التقدير العامّ: %', _j; END IF;

  -- المسوّدة لا تظهر للمتبرّع قبل اعتماد مشرفٍ آخر (20261228119000؛ الاعتماد وظهوره في
  -- fund-allocation-review-verification.sql)
  PERFORM pg_temp.as_user(2);
  _j := public.my_fund_allocations();
  IF jsonb_array_length(_j->'items') <> 0 THEN
    RAISE EXCEPTION 'FAIL — مسوّدةٌ ظهرت للمتبرّع: %', _j;
  END IF;
  PERFORM pg_temp.as_user(3);
  IF jsonb_array_length(public.my_fund_allocations()->'items') <> 0 THEN
    RAISE EXCEPTION 'FAIL — مسوّدةٌ ظهرت للمتبرّع الآخر';
  END IF;

  -- الإبطال بسبب، ثم يتّسع المتاح
  PERFORM pg_temp.as_user(1);
  _j := public.admin_fund_allocation_void(_a, 'خطأ في المبلغ');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — الإبطال: %', _j; END IF;
  _j := public.admin_fund_allocation_record('pledge', 'fd400000-0000-4000-8000-000000000001', 'AL', NULL, NULL,
    NULL, 'مدينة ج', 'training', 'دورة ثانية', 100, 'EUR', current_date, NULL);
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — المبطَل ما زال محسوباً: %', _j; END IF;
  RESET ROLE;

  -- لا قراءة مباشرة، ولا حذف ولا تعديل حتى لصاحب الجدول
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM 1 FROM public.fund_allocations;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — العميل قرأ التخصيص مباشرةً'; END IF;
  _ok := false;
  BEGIN
    DELETE FROM public.fund_allocations WHERE id = _a;
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'fund_allocation_immutable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — التخصيص حُذف'; END IF;
  _ok := false;
  BEGIN
    UPDATE public.fund_allocations SET amount = 1 WHERE id <> _a;
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'fund_allocation_immutable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — التخصيص عُدّل'; END IF;
  _ok := false;
  BEGIN
    DELETE FROM public.fund_allocation_audit;
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'fund_allocation_audit_append_only';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — سجلّ التخصيص حُذف'; END IF;
  RAISE NOTICE 'PASS — مستويات الصندوق: الاتّساق والنطاق والعملة والسقف والإبطال وأثر المتبرّع';
END $$;

ROLLBACK;
