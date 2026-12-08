-- =====================================================================
-- مستويات الصندوق، المرحلة الثالثة (20261228121000) — إثبات:
--   الاستيراد: معاينةٌ لا تكتب شيئاً، وأخطاء كلّ صفّ، والقواعد نفسها (المدفوع، العملة، السقف)،
--   ومسوّداتٌ لا اعتماد؛ لا تكرار للدفعة ولا للصفّ ولو في ملفٍّ آخر؛ المشاهد ودولةٌ أخرى ممنوعان.
--   الإشعار: أوّل اعتمادٍ لكلّ دعمٍ عبر cc_enqueue (impact)، مرّةً واحدة، بلا طفل، والضيف غير المربوط لا.
--   التقرير: المشرف بجلسة aal2، ومشرف الدولة في دوله وحدها، والخلايا الصغيرة مخفيّة للفريق،
--   ولكلّ عملةٍ على حدة؛ والتصدير للمشرف ويُسجَّل.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at) VALUES
  ('fd100000-0000-4000-8000-000000000001', 'fi-admin1@example.test', '{}'::jsonb, now()),
  ('fd100000-0000-4000-8000-000000000002', 'fi-donor@example.test', '{}'::jsonb, now()),
  ('fd100000-0000-4000-8000-000000000003', 'fi-admin2@example.test', '{}'::jsonb, now()),
  ('fd100000-0000-4000-8000-000000000004', 'fi-staff@example.test', '{}'::jsonb, now()),
  ('fd100000-0000-4000-8000-000000000005', 'fi-viewer@example.test', '{}'::jsonb, now()),
  ('fd100000-0000-4000-8000-000000000006', 'fi-entry@example.test', '{}'::jsonb, now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('fd100000-0000-4000-8000-000000000001', 'admin'),
  ('fd100000-0000-4000-8000-000000000003', 'admin');
INSERT INTO public.country_staff (user_id, country_code, role) VALUES
  ('fd100000-0000-4000-8000-000000000004', 'AL', 'supervisor'),
  ('fd100000-0000-4000-8000-000000000005', 'AL', 'viewer'),
  ('fd100000-0000-4000-8000-000000000006', 'AL', 'data_entry');
INSERT INTO public.support_pledges (id, supporter_id, kind, target_type, country_code, amount, currency, status)
VALUES ('fd400000-0000-4000-8000-000000000001', 'fd100000-0000-4000-8000-000000000002',
        'in_kind', 'country', 'AL', 80, 'EUR', 'active'),
       ('fd410000-0000-4000-8000-000000000002', 'fd100000-0000-4000-8000-000000000002',
        'qualification', 'country', 'AL', 50, 'EUR', 'pending');
INSERT INTO public.guest_supports (id, kind, support_kind, target_type, country_code, amount, currency, receipt_no)
VALUES ('fd500000-0000-4000-8000-000000000001', 'general', 'qualification', 'country', 'AL', 30, 'EUR',
        'G-FDTEST1');
UPDATE public.guest_supports SET status = 'paid', paid_at = now() WHERE id = 'fd500000-0000-4000-8000-000000000001';

CREATE OR REPLACE FUNCTION pg_temp.as_user(_n INT, _aal TEXT DEFAULT 'aal2') RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"fd100000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"%s"}', _n, _aal), true);
$$;

DO $$
DECLARE _ok BOOLEAN; _j JSONB; _rows JSONB; _a UUID; _g UUID; _code TEXT;
BEGIN
  _rows := jsonb_build_array(
    jsonb_build_object('ref', 'FD400000', 'place', 'مدينة أ', 'method', 'in_kind', 'amount', '60',
                       'currency', 'EUR', 'date', to_char(current_date, 'YYYY-MM-DD'), 'proof', 'DN-1'),
    jsonb_build_object('ref', 'fd410000-0000-4000-8000-000000000002', 'place', 'مدينة أ', 'method', 'training',
                       'amount', '10', 'currency', 'EUR', 'date', to_char(current_date, 'YYYY-MM-DD')),
    jsonb_build_object('ref', 'G-FDTEST1', 'place', 'مدينة ب', 'method', 'health', 'amount', '10',
                       'currency', 'USD', 'date', to_char(current_date, 'YYYY-MM-DD')),
    jsonb_build_object('ref', 'G-FDTEST1', 'place', 'مدينة ب', 'method', 'operating_costs', 'amount', '5',
                       'currency', 'EUR', 'date', to_char(current_date, 'YYYY-MM-DD')),
    jsonb_build_object('ref', 'G-NOPE999', 'place', 'مدينة ب', 'method', 'health', 'amount', '5',
                       'currency', 'EUR', 'date', to_char(current_date, 'YYYY-MM-DD')),
    jsonb_build_object('ref', 'FD400000', 'place', 'مدينة أ', 'method', 'in_kind', 'amount', '60',
                       'currency', 'EUR', 'date', to_char(current_date, 'YYYY-MM-DD'), 'proof', 'DN-1'),
    jsonb_build_object('ref', 'fd400000-0000-4000-8000-000000000001', 'place', 'مدينة أ', 'method', 'other',
                       'amount', '30', 'currency', 'EUR', 'date', to_char(current_date, 'YYYY-MM-DD')),
    jsonb_build_object('ref', 'FD400000', 'place', 'مدينة أ', 'method', 'gift', 'amount', '1,5',
                       'currency', 'EUR', 'date', '2026-13-40'));

  SET LOCAL ROLE authenticated;
  -- المشاهد لا يستورد، ولا دولةٌ ليست له
  _ok := false;
  BEGIN
    PERFORM pg_temp.as_user(5);
    PERFORM public.admin_fund_allocation_import('AL', _rows, true);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مشاهدٌ استورد'; END IF;
  _ok := false;
  BEGIN
    PERFORM pg_temp.as_user(4);
    PERFORM public.admin_fund_allocation_import('LK', _rows, true);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — فريقٌ استورد لدولةٍ أخرى'; END IF;
  _ok := false;
  BEGIN
    PERFORM pg_temp.as_user(1, 'aal1');
    PERFORM public.admin_fund_allocation_import('AL', _rows, true);
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'mfa_required';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مشرفٌ بجلسة aal1 استورد'; END IF;
  -- مدخل البيانات (country_can … upload) يستورد: قرار المالك، لأنّ الاعتماد لمشرفٍ آخر (20261228122000)
  PERFORM pg_temp.as_user(6);
  _j := public.admin_fund_allocation_import('AL', _rows, true);
  IF (_j->>'ok')::boolean IS NOT TRUE OR (_j->>'dry')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL — مدخل البيانات لم يستورد: %', _j;
  END IF;
  RAISE NOTICE 'PASS — الاستيراد لفريق الدولة الرافع (ومنه مدخل البيانات) أو المشرف بجلسة aal2 وحدهما';

  -- المعاينة: أخطاء كلّ صفّ، ولا كتابة
  PERFORM pg_temp.as_user(4);
  _j := public.admin_fund_allocation_import('AL', _rows, true);
  SELECT string_agg(r->>'code', ',' ORDER BY (r->>'row')::int) INTO _code FROM jsonb_array_elements(_j->'rows') r;
  IF _code IS DISTINCT FROM
     'created,source_not_live,currency_mismatch,created,source_unknown,duplicate,over_allocated,bad_amount' THEN
    RAISE EXCEPTION 'FAIL — أخطاء المعاينة: %', _code;
  END IF;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.fund_allocations WHERE source_id IN ('fd400000-0000-4000-8000-000000000001',
               'fd500000-0000-4000-8000-000000000001'))
     OR EXISTS (SELECT 1 FROM public.fund_allocation_imports) THEN
    RAISE EXCEPTION 'FAIL — المعاينة كتبت';
  END IF;
  RAISE NOTICE 'PASS — المعاينة تعيد خطأ كلّ صفّ (المدفوع، العملة، السقف، المرجع، التكرار) ولا تكتب';

  -- الاستيراد: مسوّداتٌ وحدها، ثم لا تكرار
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(4);
  _j := public.admin_fund_allocation_import('AL', _rows, false);
  IF (_j->>'created')::int <> 2 THEN RAISE EXCEPTION 'FAIL — الاستيراد: %', _j; END IF;
  _a := (_j->'rows'->0->>'id')::uuid;
  _g := (_j->'rows'->3->>'id')::uuid;
  _j := public.admin_fund_allocation_import('AL', _rows, false);
  IF (_j->>'replay')::boolean IS NOT TRUE OR (_j->>'created')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL — إعادة الدفعة: %', _j;
  END IF;
  _j := public.admin_fund_allocation_import('AL', _rows - 7, false);
  IF (_j->>'created')::int <> 0 OR _j->'rows'->0->>'code' <> 'duplicate' THEN
    RAISE EXCEPTION 'FAIL — صفٌّ مكرّر في ملفٍّ آخر: %', _j;
  END IF;
  RESET ROLE;
  IF (SELECT count(*) FROM public.fund_allocations WHERE status = 'draft'
        AND source_id IN ('fd400000-0000-4000-8000-000000000001', 'fd500000-0000-4000-8000-000000000001')) <> 2
     OR (SELECT count(*) FROM public.fund_allocation_audit WHERE action = 'import') < 3 THEN
    RAISE EXCEPTION 'FAIL — المسوّدات أو التدقيق';
  END IF;
  _ok := false;
  BEGIN
    DELETE FROM public.fund_allocation_import_rows;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — صفوف الاستيراد حُذفت'; END IF;
  RAISE NOTICE 'PASS — الاستيراد مسوّداتٌ فقط، مدقّق، لا يتكرّر بالدفعة ولا بالصفّ، وللإلحاق';

  -- الإشعار: أوّل اعتمادٍ لكلّ دعم، مرّةً واحدة، بلا طفل؛ والضيف غير المربوط لا
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1);
  _j := public.admin_fund_allocation_approve(_a, 'مطابقٌ للكشف DN-1');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — اعتماد المستورد: %', _j; END IF;
  _j := public.admin_fund_allocation_approve(_g, 'مطابق');
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — اعتماد الضيف: %', _j; END IF;
  PERFORM pg_temp.as_user(4);
  _j := public.admin_fund_allocation_record('pledge', 'fd400000-0000-4000-8000-000000000001', 'AL', NULL, NULL,
    NULL, 'مدينة أ', 'other', 'بقيّة', 10, 'EUR', current_date);
  PERFORM pg_temp.as_user(3);
  PERFORM public.admin_fund_allocation_approve((_j->>'id')::uuid, 'مطابق');
  RESET ROLE;
  IF (SELECT count(*) FROM public.notifications WHERE entity = 'fund_allocation_first'
        AND dedupe_key = 'fund_first:pledge:fd400000-0000-4000-8000-000000000001'
        AND purpose = 'impact' AND user_id = 'fd100000-0000-4000-8000-000000000002'
        AND link = '/dashboard' AND body LIKE '%60 EUR%ألبانيا%عينيّ%'
        AND body NOT LIKE '%مدينة أ%' AND body NOT LIKE '%بقيّة%') <> 1 THEN
    RAISE EXCEPTION 'FAIL — إشعار أوّل صرف';
  END IF;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE dedupe_key LIKE 'fund_first:guest_support:%') THEN
    RAISE EXCEPTION 'FAIL — ضيفٌ غير مربوطٍ رُوسل';
  END IF;
  -- الضيف قبل الربط: اعتُمد صرفٌ من دعمه ولا إشعار له (قرار المالك)
  IF NOT EXISTS (SELECT 1 FROM public.fund_allocations WHERE id = _g AND status = 'approved')
     OR (SELECT claimed_by FROM public.guest_supports WHERE id = 'fd500000-0000-4000-8000-000000000001') IS NOT NULL
     OR (SELECT count(*) FROM public.notifications WHERE entity = 'fund_allocation_first') <> 1 THEN
    RAISE EXCEPTION 'FAIL — إشعارٌ لدعم ضيفٍ قبل الربط';
  END IF;
  RAISE NOTICE 'PASS — أوّل صرفٍ معتمدٍ يُشعر صاحب الدعم مرّةً عبر cc_enqueue بمكان السجلّ لا الكشف، والضيف غير المربوط لا';

  -- المتبرّع: لا وصف حرّ، والمكان من السجلّ (الدولة هنا) لا من الكشف؛ والإدارة تبقى بما سُجّل
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(2);
  _j := public.my_fund_allocations();
  RESET ROLE;
  IF jsonb_array_length(_j->'items') <> 2
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'items') i
                 WHERE i ? 'description' OR i->>'place' <> 'ألبانيا') THEN
    RAISE EXCEPTION 'FAIL — ما يراه المتبرّع: %', _j;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.fund_allocations WHERE id = _a AND place_label = 'مدينة أ') THEN
    RAISE EXCEPTION 'FAIL — المكان المسجّل تغيّر';
  END IF;
  RAISE NOTICE 'PASS — المتبرّع يرى مكان السجلّ بلا وصفٍ حرّ، والإدارة تحتفظ بالمكان كما سُجّل';

  -- التقرير
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1, 'aal1');
  IF public.fund_allocation_report('AL')->>'code' IS DISTINCT FROM 'mfa_required' THEN
    RAISE EXCEPTION 'FAIL — تقريرٌ بجلسة aal1';
  END IF;
  PERFORM pg_temp.as_user(1);
  _j := public.fund_allocation_report('AL');
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'items') i
                  WHERE i->>'currency' = 'EUR' AND (i->>'received')::numeric = 110
                    AND (i->>'approved')::numeric = 75 AND (i->>'operating')::numeric = 5) THEN
    RAISE EXCEPTION 'FAIL — تقرير المشرف: %', _j;
  END IF;
  PERFORM pg_temp.as_user(4);
  _j := public.fund_allocation_report('AL');
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'items') i
                  WHERE i->>'currency' = 'EUR' AND i->'received' = 'null'::jsonb
                    AND i->'approved_count' = 'null'::jsonb) THEN
    RAISE EXCEPTION 'FAIL — الخلايا الصغيرة ظهرت للفريق: %', _j;
  END IF;
  IF public.fund_allocation_report('LK')->>'code' IS DISTINCT FROM 'not_found'
     OR public.fund_allocation_report(NULL)->>'code' IS DISTINCT FROM 'not_found' THEN
    RAISE EXCEPTION 'FAIL — مشرف الدولة رأى غير دولته';
  END IF;
  IF public.admin_fund_allocation_report_export('AL')->>'code' IS DISTINCT FROM 'not_found' THEN
    RAISE EXCEPTION 'FAIL — فريق الدولة صدّر';
  END IF;
  PERFORM pg_temp.as_user(5);
  IF public.fund_allocation_report('AL')->>'code' IS DISTINCT FROM 'not_found' THEN
    RAISE EXCEPTION 'FAIL — مشاهدٌ رأى التقرير';
  END IF;
  PERFORM pg_temp.as_user(1);
  IF (public.admin_fund_allocation_report_export('AL')->>'ok')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL — تصدير المشرف';
  END IF;
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.fund_allocation_audit WHERE action = 'report_export') THEN
    RAISE EXCEPTION 'FAIL — التصدير لم يُسجَّل';
  END IF;
  RAISE NOTICE 'PASS — التقرير لكلّ عملة: المشرف aal2، ومشرف الدولة في دوله بخلايا مخفيّة، والتصدير مسجَّل';
END $$;

ROLLBACK;
