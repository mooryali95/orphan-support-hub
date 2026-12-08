-- اتّساق الدولة (20261228116000) — إثبات: التعهّد بدولة الطفل لا بدولة العميل، ولا خلط بين
-- دولة الطفل وصرفه وتسليم تعهّده ودعم الضيف، ولا تتغيّر دولة طفلٍ له كفالةٌ مفتوحة،
-- و`my_office_report_months` يطابق على الرمز، و`my_pledges` يحمل مكان التسليم من سجلّه.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('cc100000-0000-4000-8000-000000000001', 'cc-sponsor@example.test', '{}'::jsonb),
  ('cc100000-0000-4000-8000-000000000002', 'cc-org@example.test', '{"role":"care_org"}'::jsonb),
  ('cc100000-0000-4000-8000-000000000003', 'cc-org2@example.test', '{"role":"care_org"}'::jsonb);
INSERT INTO public.countries (code, name_ar, status) VALUES
  ('EG', 'مصر', 'active'), ('AL', 'ألبانيا', 'active')
  ON CONFLICT (code) DO UPDATE SET status = 'active';
INSERT INTO public.care_organizations (id, owner_id, name, status, country_code) VALUES
  ('cc200000-0000-4000-8000-00000000000e', 'cc100000-0000-4000-8000-000000000002', 'جهة مصر', 'approved', 'EG'),
  ('cc200000-0000-4000-8000-00000000000a', 'cc100000-0000-4000-8000-000000000003', 'جهة ألبانيا', 'approved', 'AL');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, org_id, created_by, status,
                            approved_at, country, country_code)
VALUES ('cc300000-0000-4000-8000-000000000001', 'CC-1', 'مريم الاختبار', 100, 'USD',
        'cc200000-0000-4000-8000-00000000000e', 'cc100000-0000-4000-8000-000000000002', 'approved', now(),
        'مصر', 'EG');
INSERT INTO public.offices (id, name, country_code) VALUES
  ('cc400000-0000-4000-8000-00000000000e', 'مكتب مصر', 'EG'),
  ('cc400000-0000-4000-8000-00000000000a', 'مكتب ألبانيا', 'AL');
INSERT INTO public.office_reports (office_id, author_id, title, body, status, published_at) VALUES
  ('cc400000-0000-4000-8000-00000000000e', 'cc100000-0000-4000-8000-000000000002', 'تقرير المكتب الشهري', 'نصّ التقرير المنشور للشهر', 'published', '2026-11-15T10:00:00Z'),
  ('cc400000-0000-4000-8000-00000000000a', 'cc100000-0000-4000-8000-000000000002', 'تقرير المكتب الشهري', 'نصّ التقرير المنشور للشهر', 'published', '2026-11-15T10:00:00Z');

DO $$
DECLARE _id UUID; _cc TEXT; _j JSONB; _ok BOOLEAN;
BEGIN
  -- ١) التعهّد لطفل: الدولة من الطفل ولو أرسل العميل غيرها
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"cc100000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  _id := public.create_support_pledge('in_kind', 'orphan', 'cc300000-0000-4000-8000-000000000001',
                                      25, 'AL', NULL, 'USD', NULL);
  RESET ROLE;
  SELECT country_code INTO _cc FROM public.support_pledges WHERE id = _id;
  IF _cc <> 'EG' THEN RAISE EXCEPTION 'FAIL — التعهّد أخذ دولة العميل: %', _cc; END IF;
  RAISE NOTICE 'PASS — التعهّد لطفلٍ يأخذ دولة الطفل لا دولة العميل';

  -- ٢) إدراجٌ مباشر بدولةٍ غير دولة الطفل يُرفض
  _ok := false;
  BEGIN
    INSERT INTO public.support_pledges (supporter_id, kind, target_type, orphan_id, country_code, amount, currency)
    VALUES ('cc100000-0000-4000-8000-000000000001', 'in_kind', 'orphan',
            'cc300000-0000-4000-8000-000000000001', 'AL', 10, 'USD');
  EXCEPTION WHEN check_violation THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تعهّدٌ بدولةٍ غير دولة الطفل قُبل'; END IF;
  _ok := false;
  BEGIN
    INSERT INTO public.support_pledges (supporter_id, kind, target_type, org_id, country_code, amount, currency)
    VALUES ('cc100000-0000-4000-8000-000000000001', 'in_kind', 'institution',
            'cc200000-0000-4000-8000-00000000000e', 'AL', 10, 'USD');
  EXCEPTION WHEN check_violation THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تعهّدٌ لجهةٍ بغير دولتها قُبل'; END IF;
  RAISE NOTICE 'PASS — التعهّد بدولةٍ غير دولة هدفه يُرفض';

  -- ٣) تسليم التعهّد من مكتبٍ في دولةٍ أخرى يُرفض، ومن مكتب دولته يُقبل بمكانه
  _ok := false;
  BEGIN
    INSERT INTO public.pledge_deliveries (pledge_id, office_id, stage, proof_path, created_by)
    VALUES (_id, 'cc400000-0000-4000-8000-00000000000a', 'delivered', 'p/x.pdf',
            'cc100000-0000-4000-8000-000000000002');
  EXCEPTION WHEN check_violation THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تسليمٌ من مكتب دولةٍ أخرى قُبل'; END IF;
  INSERT INTO public.pledge_deliveries (pledge_id, office_id, stage, proof_path, created_by)
  VALUES (_id, 'cc400000-0000-4000-8000-00000000000e', 'delivered', 'p/y.pdf',
          'cc100000-0000-4000-8000-000000000002');
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"cc100000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  _j := public.my_pledges();
  RESET ROLE;
  IF _j->0->>'country_code' <> 'EG' OR _j->0->'deliveries'->0->>'place' <> 'مصر'
     OR _j->0->'deliveries'->0->>'place_code' <> 'EG' THEN
    RAISE EXCEPTION 'FAIL — مكان التسليم ليس من سجلّه: %', _j;
  END IF;
  RAISE NOTICE 'PASS — التسليم من مكتب دولة التعهّد وحدها، ومكانه من سجلّه';

  -- ٤) الصرف: جهةٌ وطفلٌ من دولتين يُرفض
  _ok := false;
  BEGIN
    INSERT INTO public.disbursements (org_id, orphan_id, amount, currency)
    VALUES ('cc200000-0000-4000-8000-00000000000a', 'cc300000-0000-4000-8000-000000000001', 10, 'USD');
  EXCEPTION WHEN check_violation THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — صرفٌ بين جهةٍ وطفلٍ من دولتين قُبل'; END IF;
  RAISE NOTICE 'PASS — الصرف بين جهةٍ وطفلٍ من دولتين يُرفض';

  -- ٦) دعم الضيف لطفلٍ بغير دولته يُرفض
  _ok := false;
  BEGIN
    INSERT INTO public.guest_supports (kind, support_kind, target_type, orphan_id, country_code, amount, currency)
    VALUES ('child_once', 'in_kind', 'orphan', 'cc300000-0000-4000-8000-000000000001', 'AL', 10, 'USD');
  EXCEPTION WHEN check_violation THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — دعم ضيفٍ بغير دولة الطفل قُبل'; END IF;
  RAISE NOTICE 'PASS — دعم الضيف بدولة الطفل وحدها';

  -- ٧) لا تتغيّر دولة طفلٍ له كفالةٌ مفتوحة (ولو بانتظار الدفع، قبل أن يُقفَل الملفّ)
  INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, started_at)
  VALUES ('cc100000-0000-4000-8000-000000000001', 'cc300000-0000-4000-8000-000000000001', 50, 'USD',
          'pending_payment', now() - interval '40 days');
  _ok := false;
  BEGIN
    UPDATE public.orphans SET country = 'ألبانيا', org_id = 'cc200000-0000-4000-8000-00000000000a'
     WHERE id = 'cc300000-0000-4000-8000-000000000001';
  EXCEPTION WHEN check_violation THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — دولة طفلٍ مكفولٍ تغيّرت'; END IF;
  RAISE NOTICE 'PASS — دولة الطفل مقفلةٌ ما دامت كفالته مفتوحة';

  -- ٨) الهالة على الرمز: رمز دولة الطفل EG يجلب مصر وحدها، لا ألبانيا
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"cc100000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  SELECT jsonb_agg(r.code) INTO _j FROM public.my_office_report_months() r;
  RESET ROLE;
  IF _j IS DISTINCT FROM '["EG"]'::jsonb THEN
    RAISE EXCEPTION 'FAIL — أشهر التقارير لا تطابق على الرمز: %', _j;
  END IF;
  RAISE NOTICE 'PASS — أشهر تقارير المكاتب تطابق رمز دولة الطفل لا اسمها';

  -- ٩) السجلّ يحمل رمز الدولة، والدوال المساعدة لا تُمنح لعميل
  IF has_function_privilege('authenticated', 'public.target_country_code(uuid,uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.guard_support_country()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — دالةٌ مساعدة ممنوحةٌ للعميل';
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"cc100000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  SELECT public.sponsorship_ledger(s.id) INTO _j FROM public.sponsorships s
   WHERE s.orphan_id = 'cc300000-0000-4000-8000-000000000001';
  RESET ROLE;
  IF _j->'orphan'->>'country_code' <> 'EG' THEN
    RAISE EXCEPTION 'FAIL — السجلّ بلا رمز دولة الطفل: %', _j->'orphan';
  END IF;
  RAISE NOTICE 'PASS — السجلّ يحمل رمز الدولة، والمساعدات غير ممنوحة';

  -- ١٠) والصرف بين جهةٍ وطفلٍ من دولةٍ واحدة يمرّ
  INSERT INTO public.disbursements (org_id, orphan_id, amount, currency)
  VALUES ('cc200000-0000-4000-8000-00000000000e', 'cc300000-0000-4000-8000-000000000001', 10, 'USD');
  RAISE NOTICE 'PASS — الصرف بين جهةٍ وطفلٍ من دولةٍ واحدة يمرّ';
END $$;
ROLLBACK;
