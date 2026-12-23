-- ثغرات الإطلاق (مركز التواصل، المرحلة الرابعة، المجموعة ١) — إثبات
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc610000-0000-4000-8000-000000000001', 'cc61-admin@example.test', now()),
  ('cc610000-0000-4000-8000-000000000002', 'cc61-admin2@example.test', now()),
  ('cc610000-0000-4000-8000-000000000003', 'cc61-member@example.test', now()),
  ('cc610000-0000-4000-8000-000000000004', 'cc61-other@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('cc610000-0000-4000-8000-000000000001', 'admin'),
  ('cc610000-0000-4000-8000-000000000002', 'admin');
UPDATE public.countries SET status = 'active' WHERE code = 'LK';

CREATE FUNCTION pg_temp.as_user(_uid TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _uid), true)
$$;

DO $$
DECLARE _cur TEXT := public.unified_currency(); _g UUID; _gf UUID; _real UUID; _fake UUID;
        _member UUID; _seg UUID; _r JSONB; _ok BOOLEAN;
BEGIN
  -- 1) مسؤول الحماية: المدير وحده يقرأ الجاهزية، والعدد يتبع المنح والسحب
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc610000-0000-4000-8000-000000000003');
  _ok := false;
  BEGIN PERFORM public.admin_safeguarding_officer_ready();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غير المدير قرأ جاهزية الحماية'; END IF;
  PERFORM pg_temp.as_user('cc610000-0000-4000-8000-000000000001');
  IF (public.admin_safeguarding_officer_ready()->>'active')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL — مسؤول قبل المنح';
  END IF;
  PERFORM public.admin_safeguarding_officer_set('cc610000-0000-4000-8000-000000000002', true, 'تسمية مسؤول الحماية');
  _r := public.admin_safeguarding_officer_ready();
  IF (_r->>'active')::int <> 1 OR _r::text ILIKE '%cc61-admin2@%' OR _r::text ILIKE '%cc610000%' THEN
    RAISE EXCEPTION 'FAIL — جاهزية الحماية: %', _r;
  END IF;
  RESET ROLE;
  UPDATE public.cc_safeguarding_officers SET revoked_at = now() WHERE user_id = 'cc610000-0000-4000-8000-000000000002';
  SET LOCAL ROLE authenticated;
  IF (public.admin_safeguarding_officer_ready()->>'active')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL — المسحوب ما زال فعّالاً';
  END IF;
  RAISE NOTICE 'PASS — جاهزية مسؤول الحماية للمدير وحده، ببريد مقنّع، وتتبع المنح والسحب';

  -- 2) دولة الدافع على الحساب: صفّ صاحبها وحده، وتُمسح بـ null، وتُرفض القيمة الفاسدة
  PERFORM pg_temp.as_user('cc610000-0000-4000-8000-000000000003');
  IF public.set_my_payer_country(' lk ') <> 'LK' OR public.my_payer_country() <> 'LK' THEN
    RAISE EXCEPTION 'FAIL — حفظ دولة الدافع';
  END IF;
  _ok := false;
  BEGIN PERFORM public.set_my_payer_country('LKA');
  EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok OR public.my_payer_country() <> 'LK' THEN RAISE EXCEPTION 'FAIL — قيمة فاسدة'; END IF;
  PERFORM pg_temp.as_user('cc610000-0000-4000-8000-000000000004');
  IF public.my_payer_country() IS NOT NULL THEN RAISE EXCEPTION 'FAIL — حساب آخر يرى الدولة'; END IF;
  PERFORM public.set_my_payer_country('PK');
  PERFORM pg_temp.as_user('cc610000-0000-4000-8000-000000000003');
  IF public.my_payer_country() <> 'LK' THEN RAISE EXCEPTION 'FAIL — حساب آخر غيّر الصف'; END IF;
  PERFORM public.set_my_payer_country(NULL);
  IF public.my_payer_country() IS NOT NULL THEN RAISE EXCEPTION 'FAIL — المسح'; END IF;
  PERFORM set_config('request.jwt.claims', '', true);
  _ok := false;
  BEGIN PERFORM public.set_my_payer_country('LK');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — كتابة بلا دخول'; END IF;
  RESET ROLE;
  IF has_function_privilege('anon', 'public.set_my_payer_country(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — anon يكتب';
  END IF;
  RAISE NOTICE 'PASS — دولة الدافع تُكتب لصفّ صاحبها وحده عبر الدالة وتُقرأ له';

  -- 3) جهات العيّنة خارج الشرائح والحملات
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', repeat('a6', 32), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_cc61');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_cc61', 'ord_cc61', 'cus_cc61', NULL,
                                      'Guest.Real61@example.test', 25, _cur, now());
  _gf := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', repeat('b6', 32), NULL);
  PERFORM public.attach_guest_checkout(_gf, 'fake', 'ch_cc61f');
  PERFORM public.record_guest_payment(_gf, 'fake', 'ch_cc61f', 'ord_cc61f', 'cus_cc61f', NULL,
                                      'Guest.Fake61@example.test', 25, _cur, now());
  SELECT contact_id INTO _real FROM public.cc_identity_links WHERE type = 'guest_support' AND value = _g::text;
  SELECT contact_id INTO _fake FROM public.cc_identity_links WHERE type = 'guest_support' AND value = _gf::text;
  SELECT id INTO _member FROM public.cc_contacts WHERE user_id = 'cc610000-0000-4000-8000-000000000003';
  IF _real IS NULL OR _fake IS NULL OR _member IS NULL THEN RAISE EXCEPTION 'FAIL — الجهات'; END IF;
  UPDATE public.cc_contacts SET country = 'LK' WHERE id IN (_real, _fake, _member);
  IF public.cc_is_sample(_real) OR NOT public.cc_is_sample(_fake) THEN
    RAISE EXCEPTION 'FAIL — قاعدة المزوّد التجريبي';
  END IF;
  IF public.cc_segment_gate(_fake, 'service', 'anonymous') <> 'sample'
     OR public.cc_segment_gate(_real, 'service', 'anonymous') <> 'ok' THEN
    RAISE EXCEPTION 'FAIL — البوابة';
  END IF;

  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc610000-0000-4000-8000-000000000003');
  _ok := false;
  BEGIN PERFORM public.cc_contact_mark_sample(_member, true, 'حساب تجربة');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غير المدير وسم جهة'; END IF;
  PERFORM pg_temp.as_user('cc610000-0000-4000-8000-000000000001');
  _ok := false;
  BEGIN PERFORM public.cc_contact_mark_sample(_member, true, '');
  EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — وسم بلا سبب'; END IF;
  PERFORM public.cc_contact_mark_sample(_member, true, 'حساب عرض تجريبي');

  _seg := public.cc_segment_save(NULL, 'خدمة LK ٦١', 'LK service 61', 'service',
          '{"match":"all","conditions":[{"attr":"country","op":"eq","value":"LK"}]}', ARRAY['LK']);
  _r := public.cc_segment_preview(_seg);
  IF (_r->'excluded'->>'sample')::int <> 2 OR (_r->>'eligible')::int < 1 THEN
    RAISE EXCEPTION 'FAIL — معاينة الشريحة: %', _r;
  END IF;
  _r := public.cc_segment_freeze(_seg);
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.cc_segment_members WHERE contact_id IN (_fake, _member))
     OR NOT EXISTS (SELECT 1 FROM public.cc_segment_members WHERE contact_id = _real) THEN
    RAISE EXCEPTION 'FAIL — جهة عيّنة في اللقطة';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_audit WHERE action = 'mark_sample' AND contact_id = _member) THEN
    RAISE EXCEPTION 'FAIL — تدقيق الوسم';
  END IF;
  RAISE NOTICE 'PASS — جهات العيّنة (وسم مدقّق أو المزوّد التجريبي) خارج المعاينة واللقطة، وبوابة الحملة ترفضها';
END $$;
ROLLBACK;
