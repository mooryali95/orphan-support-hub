-- توجيه الدفع — إثبات الفرض: أربع عيون على كل محرّر ومُرسِل، والإيقاف يُقرأ في الخادم،
-- وعملة الطريقة المنشورة تُقبل للضيف وللتعهّد بلا تحويل، والجلسة تحمل الطريقة والنسخة.
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email) VALUES
  ('c3b00000-0000-4000-8000-000000000001', 'pay-a@example.test'),
  ('c3b00000-0000-4000-8000-000000000002', 'pay-b@example.test'),
  ('c3b00000-0000-4000-8000-000000000003', 'pay-c@example.test'),
  ('c3b00000-0000-4000-8000-000000000004', 'pay-d@example.test');
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('c3b00000-0000-4000-8000-000000000006', 'payer-eg@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('c3b00000-0000-4000-8000-000000000001', 'admin'),
  ('c3b00000-0000-4000-8000-000000000002', 'admin'),
  ('c3b00000-0000-4000-8000-000000000003', 'admin'),
  ('c3b00000-0000-4000-8000-000000000004', 'admin');
UPDATE public.countries SET status = 'active' WHERE code = 'LK';

CREATE OR REPLACE FUNCTION pg_temp.as_user(_n INTEGER) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"c3b00000-0000-4000-8000-00000000000%s","role":"authenticated"}', _n), true);
$$;

DO $$
DECLARE _set UUID; _ok BOOLEAN; _who INTEGER; _g UUID; _paid UUID; _row public.guest_supports; _s TEXT[]; _p TEXT; _r JSONB;
BEGIN
  -- أ يفتح، ب يعدّل، ج يُرسل
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1);
  _set := public.admin_payment_draft_open();
  PERFORM pg_temp.as_user(2);
  PERFORM public.admin_payment_routes_save(_set, 'EG', '[
    {"provider":"creem","method":"card_egp","label_ar":"بطاقة بالجنيه","label_en":"Card in EGP","currency":"EGP","recurring":false,"enabled":true,"env":"live"}
  ]'::jsonb);
  PERFORM pg_temp.as_user(3);
  PERFORM public.admin_payment_draft_submit(_set);
  RESET ROLE;
  IF (SELECT editors FROM public.payment_route_sets WHERE id = _set)
       @> ARRAY['c3b00000-0000-4000-8000-000000000002'::uuid, 'c3b00000-0000-4000-8000-000000000003'::uuid,
                'c3b00000-0000-4000-8000-000000000001'::uuid] IS NOT TRUE
     OR (SELECT submitted_by FROM public.payment_route_sets WHERE id = _set)
        <> 'c3b00000-0000-4000-8000-000000000003' THEN
    RAISE EXCEPTION 'FAIL — المحرّرون أو المُرسِل لم يُسجَّلوا';
  END IF;

  FOREACH _who IN ARRAY ARRAY[1, 2, 3] LOOP
    SET LOCAL ROLE authenticated;
    PERFORM pg_temp.as_user(_who);
    _ok := false;
    BEGIN PERFORM public.admin_payment_publish(_set, 'محاولة اعتماد');
    EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'same_approver';
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المشارك % اعتمد بنفسه', _who; END IF;
  END LOOP;
  RAISE NOTICE 'PASS — لا يعتمد المنشئ ولا أيّ محرّر ولا المُرسِل';

  -- تعديلٌ بعد الإعادة يُضاف إلى المحرّرين
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(4);
  PERFORM public.admin_payment_draft_return(_set, 'تعديل');
  PERFORM public.admin_payment_routes_save(_set, 'EG', '[
    {"provider":"creem","method":"card_egp","label_ar":"بطاقة بالجنيه","label_en":"Card in EGP","currency":"EGP","recurring":false,"enabled":true,"env":"live"}
  ]'::jsonb);
  PERFORM pg_temp.as_user(1);
  PERFORM public.admin_payment_draft_submit(_set);
  PERFORM pg_temp.as_user(4);
  _ok := false;
  BEGIN PERFORM public.admin_payment_publish(_set, 'محاولة اعتماد');
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'same_approver';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — محرّرٌ بعد الإعادة اعتمد'; END IF;
  RESET ROLE;
  -- لا معتمد بقي: كلّهم شاركوا. القيد نفسه يمنع الكتابة المباشرة أيضاً.
  _ok := false;
  BEGIN UPDATE public.payment_route_sets SET approved_by = 'c3b00000-0000-4000-8000-000000000002' WHERE id = _set;
  EXCEPTION WHEN check_violation THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — القيد قبل معتمداً محرّراً'; END IF;
  RAISE NOTICE 'PASS — من عدّل بعد الإعادة لا يعتمد، والقيد يحرس الجدول';

  -- معتمدٌ خامس لم يشارك ينشر
  INSERT INTO auth.users (id, email) VALUES ('c3b00000-0000-4000-8000-000000000005', 'pay-e@example.test');
  INSERT INTO public.user_roles (user_id, role) VALUES ('c3b00000-0000-4000-8000-000000000005', 'admin');
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(5);
  PERFORM public.admin_payment_publish(_set, 'اعتماد مستقل');
  RESET ROLE;
  RAISE NOTICE 'PASS — من لم يشارك يعتمد';

  -- عملة الطريقة المنشورة لدولة الكافل تُقبل للضيف وتُحفظ معها الطريقة والنسخة
  IF NOT public.payment_route_currency_ok('EGP', 'EG') OR public.payment_route_currency_ok('EGP', 'PK') THEN
    RAISE EXCEPTION 'FAIL — عملة الطريقة لم تُقيَّد بدولة الكافل';
  END IF;
  _g := public.create_guest_support('in_kind', 'country', 'LK', 500, 'EGP', 'LK', repeat('e', 64), NULL, 'EG');
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_egp', 'card_egp', 2);
  SELECT * INTO _row FROM public.guest_supports WHERE id = _g;
  IF _row.currency <> 'EGP' OR _row.amount <> 500 OR _row.route_method <> 'card_egp'
     OR _row.route_version <> 2 OR _row.payer_country <> 'EG' THEN
    RAISE EXCEPTION 'FAIL — جلسة الضيف لم تحفظ العملة والطريقة والنسخة: %', row_to_json(_row);
  END IF;
  _ok := false;
  BEGIN PERFORM public.create_guest_support('in_kind', 'country', 'LK', 500, 'EGP', 'LK', repeat('f', 64), NULL, 'PK');
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'currency_not_payable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — قُبل الجنيه لكافلٍ لا طريقة له به'; END IF;
  RAISE NOTICE 'PASS — الجنيه يُقبل لكافل مصر وحده، والجلسة تحمل الطريقة ونسخة القواعد';

  -- التعهّد بالقاعدة نفسها: عملة الطريقة لدولة الكافل أو DEFAULT فقط، لا أيّ نطاق
  INSERT INTO public.support_pledges (supporter_id, kind, target_type, country_code, amount, currency, payer_country)
  VALUES ('c3b00000-0000-4000-8000-000000000001', 'in_kind', 'country', 'LK', 500, 'EGP', 'EG');
  FOREACH _p IN ARRAY ARRAY['PK', ''] LOOP
    _ok := false;
    BEGIN
      INSERT INTO public.support_pledges (supporter_id, kind, target_type, country_code, amount, currency, payer_country)
      VALUES ('c3b00000-0000-4000-8000-000000000001', 'in_kind', 'country', 'LK', 500, 'EGP', NULLIF(_p, ''));
    EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'currency_not_payable';
    END;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تعهّدٌ بالجنيه قُبل لكافل [%] بلا طريقةٍ له به', _p; END IF;
  END LOOP;
  RAISE NOTICE 'PASS — التعهّد يقبل عملة طريقةٍ منشورة لدولة الكافل وحدها، كبدء الدفع';

  -- ضيفٌ من مصر يدفع بالجنيه قبل الإيقاف، ومصدر دولته محفوظ
  _paid := public.create_guest_support('in_kind', 'country', 'LK', 300, 'EGP', 'LK', repeat('9', 64), NULL, 'EG', 'edge');
  IF (SELECT payer_country_source FROM public.guest_supports WHERE id = _paid) IS DISTINCT FROM 'edge' THEN
    RAISE EXCEPTION 'FAIL — مصدر دولة الكافل لم يُحفظ';
  END IF;
  PERFORM public.attach_guest_checkout(_paid, 'creem', 'ch_paid_egp', 'card_egp', 2);
  PERFORM public.record_guest_payment(_paid, 'creem', 'ch_paid_egp', 'ord_paid_egp', 'cus_eg', NULL,
                                      'payer-eg@example.test', 300, 'EGP', now());

  -- الإيقاف الطارئ يُقرأ في الخادم، ولا يُقرأ لغيره
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(5);
  PERFORM public.admin_payment_provider_stop('creem', true, 'عطل طارئ');
  RESET ROLE;
  _s := public.payment_stopped_providers();
  IF NOT ('creem' = ANY (_s)) THEN RAISE EXCEPTION 'FAIL — الإيقاف لم يظهر للخادم: %', _s; END IF;
  IF public.payment_route_currency_ok('EGP', 'EG') THEN
    RAISE EXCEPTION 'FAIL — عملة مزوّدٍ موقوف بقيت مقبولة للضيف';
  END IF;
  _ok := false;
  BEGIN
    INSERT INTO public.support_pledges (supporter_id, kind, target_type, country_code, amount, currency, payer_country)
    VALUES ('c3b00000-0000-4000-8000-000000000001', 'in_kind', 'country', 'LK', 500, 'EGP', 'EG');
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'currency_not_payable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تعهّدٌ بعملة مزوّدٍ موقوف قُبل'; END IF;
  _ok := false;
  BEGIN
    SET LOCAL ROLE anon;
    PERFORM public.payment_stopped_providers();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المجهول قرأ قائمة الإيقاف'; END IF;
  RAISE NOTICE 'PASS — الإيقاف الطارئ يُقرأ في الخادم ويُسقط عملته';

  -- دعمٌ مدفوع قبل الإيقاف يُربط رغم سقوط عملة طريقته: المال أُخذ فعلاً
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(6);
  _r := public.claim_guest_support(repeat('9', 64));
  RESET ROLE;
  IF _r->>'code' IS DISTINCT FROM 'claimed' THEN RAISE EXCEPTION 'FAIL — رُفض ربط دعمٍ مدفوع: %', _r; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.support_pledges WHERE id = (_r->>'pledge_id')::uuid
                    AND currency = 'EGP' AND amount = 300 AND payer_country = 'EG') THEN
    RAISE EXCEPTION 'FAIL — التعهّد لم يحمل المدفوع';
  END IF;
  -- والاستثناء لا يتسرّب: المال الجديد بالعملة نفسها يبقى مرفوضاً في المعاملة نفسها
  _ok := false;
  BEGIN
    INSERT INTO public.support_pledges (supporter_id, kind, target_type, country_code, amount, currency, payer_country)
    VALUES ('c3b00000-0000-4000-8000-000000000006', 'in_kind', 'country', 'LK', 300, 'EGP', 'EG');
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'currency_not_payable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تعهّدٌ جديد استفاد من استثناء الربط'; END IF;
  _ok := false;
  BEGIN PERFORM public.create_guest_support('in_kind', 'country', 'LK', 300, 'EGP', 'LK', repeat('8', 64), NULL, 'EG');
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'currency_not_payable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — ضيفٌ جديد بعملة مزوّدٍ موقوف قُبل'; END IF;
  RAISE NOTICE 'PASS — ربط المدفوع معفى من قاعدة عملة الطرق، والمال الجديد صارم';
END $$;
ROLLBACK;
