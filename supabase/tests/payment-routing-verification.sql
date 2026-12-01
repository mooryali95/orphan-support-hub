-- توجيه الدفع حسب دولة الكافل — إثبات: لا قراءة للجداول، والعامّة بلا أسرار، والمنشئ لا ينشر، والتدقيق لا يُعدَّل
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email) VALUES
  ('c3a00000-0000-4000-8000-000000000001', 'pay-admin-a@example.test'),
  ('c3a00000-0000-4000-8000-000000000002', 'pay-admin-b@example.test'),
  ('c3a00000-0000-4000-8000-000000000003', 'pay-sponsor@example.test');
INSERT INTO public.user_roles (user_id, role) VALUES
  ('c3a00000-0000-4000-8000-000000000001', 'admin'),
  ('c3a00000-0000-4000-8000-000000000002', 'admin');

DO $$
DECLARE _who TEXT; _ok BOOLEAN; _r JSONB; _set UUID; _v INTEGER;
BEGIN
  -- لا يقرأ الجداول مجهولٌ ولا مستخدم
  FOREACH _who IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _who);
      PERFORM 1 FROM public.payment_providers;
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % قرأ payment_providers', _who; END IF;
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _who);
      PERFORM 1 FROM public.payment_routes;
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % قرأ payment_routes', _who; END IF;
  END LOOP;
  RAISE NOTICE 'PASS — جداول الدفع بلا قراءة مباشرة للعميل';

  -- الدالة العامة: المنشور وحده، DEFAULT عند الغياب، بلا مراجع أسرار
  SET LOCAL ROLE anon;
  _r := public.public_checkout_options('EG');
  RESET ROLE;
  IF _r->>'scope' <> 'DEFAULT' OR jsonb_array_length(_r->'methods') <> 2
     OR _r->'methods'->0->>'provider' <> 'creem' THEN
    RAISE EXCEPTION 'FAIL — الافتراضي غير صحيح: %', _r;
  END IF;
  IF _r::text ~ 'CREEM_|secret|env' THEN RAISE EXCEPTION 'FAIL — الدالة العامة سرّبت: %', _r; END IF;
  RAISE NOTICE 'PASS — الدالة العامة تعيد المنشور بلا أسرار وترث DEFAULT';

  -- الكافل لا يفتح مسودة
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"c3a00000-0000-4000-8000-000000000003","role":"authenticated"}', true);
  _ok := false;
  BEGIN PERFORM public.admin_payment_draft_open();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — كافلٌ فتح مسودة دفع'; END IF;

  -- المشرف أ يفتح مسودة ويضيف قاعدة لمصر
  PERFORM set_config('request.jwt.claims', '{"sub":"c3a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  _set := public.admin_payment_draft_open();
  IF public.admin_payment_draft_open() <> _set THEN RAISE EXCEPTION 'FAIL — مسودتان مفتوحتان'; END IF;
  PERFORM public.admin_payment_routes_save(_set, 'EG', '[
    {"provider":"manual","method":"instapay","label_ar":"إنستاباي","label_en":"InstaPay","currency":"EGP","min":100,"max":50000,"recurring":false,"enabled":true,"env":"live"},
    {"provider":"creem","method":"card","label_ar":"بطاقة","label_en":"Card","currency":"USD","recurring":true,"enabled":true,"env":"live"}
  ]'::jsonb);
  -- المزوّد التجريبي لا يكون live
  _ok := false;
  BEGIN
    PERFORM public.admin_payment_routes_save(_set, 'US', '[{"provider":"fake","method":"card","label_ar":"تجربة","label_en":"Test","currency":"USD","env":"live"}]'::jsonb);
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'test_provider_in_live';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المزوّد التجريبي صار live'; END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — المسودة واحدة، والمزوّد التجريبي لا يُوجَّه إليه مالٌ حقيقي';

  -- المسودة لا تظهر للعامّة قبل النشر
  IF public.public_checkout_options('EG')->>'scope' <> 'DEFAULT' THEN
    RAISE EXCEPTION 'FAIL — المسودة ظهرت قبل النشر';
  END IF;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"c3a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  PERFORM public.admin_payment_draft_submit(_set);
  _ok := false;
  BEGIN PERFORM public.admin_payment_publish(_set, 'نشر مصر');
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'same_approver';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المنشئ نشر بنفسه'; END IF;

  PERFORM set_config('request.jwt.claims', '{"sub":"c3a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  _ok := false;
  BEGIN PERFORM public.admin_payment_publish(_set, '');
  EXCEPTION WHEN OTHERS THEN _ok := SQLERRM = 'note_required';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — نُشر بلا ملاحظة'; END IF;
  _v := public.admin_payment_publish(_set, 'اعتماد قاعدة مصر');
  RESET ROLE;
  IF _v <> 2 THEN RAISE EXCEPTION 'FAIL — رقم النسخة %', _v; END IF;
  IF (SELECT count(*) FROM public.payment_route_sets WHERE status = 'published') <> 1
     OR (SELECT status FROM public.payment_route_sets WHERE version = 1) <> 'archived' THEN
    RAISE EXCEPTION 'FAIL — أكثر من نسخة منشورة';
  END IF;
  RAISE NOTICE 'PASS — المنشئ لا يعتمد، والنشر بملاحظة، ونسخة منشورة واحدة';

  _r := public.public_checkout_options('eg');
  IF _r->>'scope' <> 'EG' OR _r->'methods'->0->>'method' <> 'instapay'
     OR (_r->'methods'->0->>'min')::numeric <> 100 OR _r->'methods'->0->>'currency' <> 'EGP' THEN
    RAISE EXCEPTION 'FAIL — قاعدة مصر لم تُنشر بترتيبها: %', _r;
  END IF;
  IF public.public_checkout_options('PK')->>'scope' <> 'DEFAULT' THEN
    RAISE EXCEPTION 'FAIL — دولة بلا قاعدة لم ترث DEFAULT';
  END IF;
  RAISE NOTICE 'PASS — الدولة ترى طرقها بالترتيب، وغيرها يرث DEFAULT';

  -- الإيقاف الطارئ يُخفي المزوّد فوراً ويُسجَّل
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"c3a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  PERFORM public.admin_payment_provider_stop('manual', true, 'عطل في الحساب');
  RESET ROLE;
  _r := public.public_checkout_options('EG');
  IF _r::text ~ 'instapay' OR _r->>'scope' <> 'EG' THEN
    RAISE EXCEPTION 'FAIL — المزوّد الموقوف ظهر: %', _r;
  END IF;
  RAISE NOTICE 'PASS — الإيقاف الطارئ يُخفي المزوّد بلا نشر';

  -- التدقيق إضافةٌ فقط
  IF (SELECT count(*) FROM public.payment_config_audit) < 5 THEN RAISE EXCEPTION 'FAIL — التدقيق ناقص'; END IF;
  _ok := false;
  BEGIN DELETE FROM public.payment_config_audit;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حُذف التدقيق'; END IF;
  _ok := false;
  BEGIN UPDATE public.payment_config_audit SET action = 'x';
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — عُدّل التدقيق'; END IF;
  RAISE NOTICE 'PASS — سجلّ الإعدادات إضافةٌ فقط حتى للمالك';
END $$;
ROLLBACK;
