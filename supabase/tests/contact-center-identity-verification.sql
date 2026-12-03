-- مركز التواصل، المجموعة ١: الجهات والهوية والدمج بعينين والتدقيق ونطاق الدولة — إثبات
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc000000-0000-4000-8000-000000000001', 'cc-admin-a@example.test', now()),
  ('cc000000-0000-4000-8000-000000000002', 'cc-admin-b@example.test', now()),
  ('cc000000-0000-4000-8000-000000000003', 'Payer@Example.test', now()),
  ('cc000000-0000-4000-8000-000000000004', 'cc-lk-staff@example.test', now()),
  ('cc000000-0000-4000-8000-000000000005', 'cc-pk-staff@example.test', now()),
  ('cc000000-0000-4000-8000-000000000006', 'unconfirmed@example.test', NULL);
INSERT INTO public.user_roles (user_id, role) VALUES
  ('cc000000-0000-4000-8000-000000000001', 'admin'),
  ('cc000000-0000-4000-8000-000000000002', 'admin');
INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('LK', 'cc000000-0000-4000-8000-000000000004', 'viewer'),
  ('PK', 'cc000000-0000-4000-8000-000000000005', 'viewer');
UPDATE public.countries SET status = 'active' WHERE code IN ('LK', 'PK');

DO $$
DECLARE _cur TEXT := public.unified_currency(); _g UUID; _g2 UUID; _guest UUID; _member UUID; _other UUID;
        _p UUID; _r JSONB; _ok BOOLEAN; _n INTEGER;
BEGIN
  -- 1) الهاش يطابق التطبيع في الواجهة
  IF public.cc_email_hash('  Payer@Example.TEST ') <> encode(sha256(convert_to('payer@example.test', 'UTF8')), 'hex')
     OR public.cc_email_hash('not-an-email') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — تطبيع البريد';
  END IF;
  RAISE NOTICE 'PASS — هاش البريد المطبّع';

  -- 2) المزامنة من auth.users: جهة عضو بهاش البريد المؤكَّد فقط
  SELECT id INTO _member FROM public.cc_contacts WHERE user_id = 'cc000000-0000-4000-8000-000000000003';
  IF _member IS NULL OR (SELECT kind FROM public.cc_contacts WHERE id = _member) <> 'member'
     OR (SELECT email_hash FROM public.cc_contacts WHERE id = _member) <> public.cc_email_hash('payer@example.test') THEN
    RAISE EXCEPTION 'FAIL — جهة العضو';
  END IF;
  IF (SELECT email_hash FROM public.cc_contacts WHERE user_id = 'cc000000-0000-4000-8000-000000000006') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — هاش بريد غير مؤكَّد';
  END IF;
  RAISE NOTICE 'PASS — جهة لكل حساب، والبريد غير المؤكَّد بلا هاش';

  -- 3) لا نصّ بريد في جداول المركز
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name LIKE 'cc\_%' AND column_name ~ 'email' AND column_name <> 'email_hash') THEN
    RAISE EXCEPTION 'FAIL — عمود بريد نصّي في جداول المركز';
  END IF;
  RAISE NOTICE 'PASS — لا بريد نصّي في cc_';

  -- 4) دعم ضيف ببريد جديد: جهة ضيف واحدة بلد LK وguest_paid؛ ضيف ثانٍ بالبريد نفسه يُربط بها
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', repeat('c1', 32), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_cc1');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_cc1', 'ord_cc1', 'cus_cc1', NULL, 'Guest.One@example.test', 25, _cur, now());
  SELECT contact_id INTO _guest FROM public.cc_identity_links WHERE type = 'guest_support' AND value = _g::text;
  IF _guest IS NULL OR (SELECT row(kind, country, lifecycle)::text FROM public.cc_contacts WHERE id = _guest)
       <> '(guest,LK,guest_paid)' THEN
    RAISE EXCEPTION 'FAIL — جهة الضيف: %', (SELECT row(kind, country, lifecycle)::text FROM public.cc_contacts WHERE id = _guest);
  END IF;
  _g2 := public.create_guest_support('in_kind', 'country', 'LK', 10, _cur, 'LK', repeat('c2', 32), NULL);
  PERFORM public.attach_guest_checkout(_g2, 'creem', 'ch_cc2');
  PERFORM public.record_guest_payment(_g2, 'creem', 'ch_cc2', 'ord_cc2', 'cus_cc2', NULL, 'guest.one@EXAMPLE.test', 10, _cur, now());
  IF (SELECT contact_id FROM public.cc_identity_links WHERE type = 'guest_support' AND value = _g2::text) <> _guest THEN
    RAISE EXCEPTION 'FAIL — البريد نفسه صار جهتين';
  END IF;
  RAISE NOTICE 'PASS — الضيف جهة واحدة بهاش بريده، بلا دمج مع غيره';

  -- 5) ضيف ببريد حسابٍ موجود يُربط بالحساب حتماً (الهاش واحد)، لا جهة جديدة
  _g := public.create_guest_support('in_kind', 'country', 'PK', 15, _cur, 'PK', repeat('c3', 32), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_cc3');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_cc3', 'ord_cc3', 'cus_cc3', NULL, 'payer@example.test', 15, _cur, now());
  IF (SELECT contact_id FROM public.cc_identity_links WHERE type = 'guest_support' AND value = _g::text) <> _member THEN
    RAISE EXCEPTION 'FAIL — دفع بريد الحساب لم يُربط بجهته';
  END IF;
  RAISE NOTICE 'PASS — دفع ببريد حساب مؤكَّد يتبع جهة الحساب';

  -- 6) المطالبة تنقل الدعم وحده إلى جهة المطالِب
  UPDATE public.guest_supports SET status = 'claimed', claimed_by = 'cc000000-0000-4000-8000-000000000006',
         claimed_at = now(), claim_channel = 'email_otp' WHERE id = _g2;
  SELECT id INTO _other FROM public.cc_contacts WHERE user_id = 'cc000000-0000-4000-8000-000000000006';
  IF (SELECT row(contact_id, verified_by)::text FROM public.cc_identity_links WHERE type = 'guest_support' AND value = _g2::text)
       <> row(_other, 'claim')::text
     OR (SELECT lifecycle FROM public.cc_contacts WHERE id = _other) <> 'claimed'
     OR (SELECT merged_into FROM public.cc_contacts WHERE id = _guest) IS NOT NULL
     OR NOT EXISTS (SELECT 1 FROM public.cc_audit WHERE action = 'relink_claim' AND contact_id = _other) THEN
    RAISE EXCEPTION 'FAIL — نقل المطالبة';
  END IF;
  RAISE NOTICE 'PASS — المطالبة تنقل الدعم ولا تدمج الجهتين';

  -- 7) التعبئة idempotent
  _n := (SELECT count(*) FROM public.cc_contacts);
  _r := public.cc_backfill();
  IF (_r->>'created')::int <> 0 OR (SELECT count(*) FROM public.cc_contacts) <> _n THEN
    RAISE EXCEPTION 'FAIL — التعبئة كرّرت: %', _r;
  END IF;
  RAISE NOTICE 'PASS — التعبئة تُعاد بلا تكرار';

  -- 8) لا وصول مباشر للعميل
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"cc000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  _ok := false;
  BEGIN PERFORM 1 FROM public.cc_contacts LIMIT 1; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — قراءة cc_contacts مباشرة'; END IF;
  _ok := false;
  BEGIN PERFORM 1 FROM public.cc_audit LIMIT 1; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — قراءة cc_audit مباشرة'; END IF;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename LIKE 'cc\_%') THEN
    RAISE EXCEPTION 'FAIL — سياسة عميل على جداول المركز';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'public' AND c.relname LIKE 'cc\_%' AND c.relkind = 'r' AND NOT c.relrowsecurity) THEN
    RAISE EXCEPTION 'FAIL — جدول بلا RLS';
  END IF;
  RAISE NOTICE 'PASS — RLS بلا سياسات عميل';

  -- 9) نطاق الدولة: LK يرى جهة الضيف، وPK يتلقى «غير موجود» كالمعدومة
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"cc000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
  _r := public.cc_contact_get(_guest);
  IF _r->>'country' <> 'LK' OR _r->>'email_masked' NOT ILIKE 'g•••@%' OR _r::text ILIKE '%guest.one%' THEN
    RAISE EXCEPTION 'FAIL — بطاقة LK: %', _r;
  END IF;
  _r := public.cc_contact_search('guest.one@example.test');
  IF jsonb_array_length(_r) <> 1 THEN RAISE EXCEPTION 'FAIL — بحث LK: %', _r; END IF;
  PERFORM set_config('request.jwt.claims', '{"sub":"cc000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
  _ok := false;
  BEGIN PERFORM public.cc_contact_get(_guest); EXCEPTION WHEN SQLSTATE 'P0002' THEN _ok := SQLERRM = 'not_found'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — PK رأى جهة LK'; END IF;
  _ok := false;
  BEGIN PERFORM public.cc_contact_get(gen_random_uuid()); EXCEPTION WHEN SQLSTATE 'P0002' THEN _ok := SQLERRM = 'not_found'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المعدومة تختلف'; END IF;
  IF jsonb_array_length(public.cc_contact_search('guest.one@example.test')) <> 0 THEN
    RAISE EXCEPTION 'FAIL — بحث PK كشف جهة LK';
  END IF;
  _ok := false;
  BEGIN PERFORM public.cc_merge_propose(_guest, _member, 'اختبار'); EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — فريق دولة اقترح دمجاً'; END IF;
  PERFORM set_config('request.jwt.claims', '{"sub":"cc000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
  _ok := false;
  BEGIN PERFORM public.cc_contact_search(NULL, 'LK'); EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — كافل بحث في الجهات'; END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — نطاق الدولة عبر country_can، وخارجه «غير موجود»';

  -- 10) الدمج بعينين، ثم التراجع
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"cc000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  _ok := false;
  BEGIN PERFORM public.cc_merge_propose(_member, _guest, 'حساب في ضيف'); EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — دُمج حساب في غيره'; END IF;
  _p := public.cc_merge_propose(_guest, _member, 'الشخص نفسه بحسب اتصال هاتفي');
  _ok := false;
  BEGIN PERFORM public.cc_merge_decide(_p, true); EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المقترح اعتمد دمجه'; END IF;
  PERFORM set_config('request.jwt.claims', '{"sub":"cc000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  IF public.cc_merge_decide(_p, true) <> 'approved' THEN RAISE EXCEPTION 'FAIL — الاعتماد'; END IF;
  RESET ROLE;
  IF (SELECT merged_into FROM public.cc_contacts WHERE id = _guest) <> _member
     OR EXISTS (SELECT 1 FROM public.cc_identity_links WHERE contact_id = _guest) THEN
    RAISE EXCEPTION 'FAIL — الدمج لم ينقل الروابط';
  END IF;
  SET LOCAL ROLE authenticated;
  _r := public.cc_contact_search('guest.one@example.test');
  IF jsonb_array_length(_r) <> 1 OR (_r->0->>'id')::uuid <> _member THEN
    RAISE EXCEPTION 'FAIL — بحث بعد الدمج لا يتبع الوجهة: %', _r;
  END IF;
  IF public.cc_merge_undo(_p, 'تبيّن أنهما شخصان') <> 'undone' THEN RAISE EXCEPTION 'FAIL — التراجع'; END IF;
  RESET ROLE;
  IF (SELECT merged_into FROM public.cc_contacts WHERE id = _guest) IS NOT NULL
     OR (SELECT contact_id FROM public.cc_identity_links WHERE type = 'guest_support'
           AND value = (SELECT value FROM public.cc_identity_links l JOIN public.guest_supports g ON g.id::text = l.value
                         WHERE l.type = 'guest_support' AND lower(g.payer_email) = 'guest.one@example.test' AND g.status = 'paid')) <> _guest THEN
    RAISE EXCEPTION 'FAIL — التراجع لم يُعِد الروابط';
  END IF;
  RAISE NOTICE 'PASS — الدمج يحتاج مشرفاً ثانياً ويمكن التراجع عنه';

  -- 11) cc_audit للإضافة فقط
  IF (SELECT count(*) FROM public.cc_audit WHERE action IN ('merge_propose','merge_approve','merge_undo')) <> 3 THEN
    RAISE EXCEPTION 'FAIL — تدقيق الدمج';
  END IF;
  _ok := false;
  BEGIN UPDATE public.cc_audit SET action = 'x'; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — عُدِّل التدقيق'; END IF;
  _ok := false;
  BEGIN DELETE FROM public.cc_audit; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حُذف التدقيق'; END IF;
  RAISE NOTICE 'PASS — cc_audit للإضافة فقط';
END $$;
ROLLBACK;
