-- مبلغ الكفالة الشهرية — إثبات: المسودّة والإرسال والنشر بعينين وبجلسة aal2 وسببٍ مكتوب،
-- والتدقيق إضافةٌ فقط، والقراءة العامة الساري وحده (الدولة ثم DEFAULT) بلا بيانات إدارة،
-- والبدء لا يقبل أقلّ من المنشور ولا عملةً لم يُنشر بها، والكفالة القائمة لا تتغيّر.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('5a000000-0000-4000-8000-000000000001', 'amt-a1@example.test', now()),
  ('5a000000-0000-4000-8000-000000000002', 'amt-a2@example.test', now()),
  ('5a000000-0000-4000-8000-000000000003', 'amt-a3@example.test', now()),
  ('5a000000-0000-4000-8000-000000000004', 'amt-sponsor@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('5a000000-0000-4000-8000-000000000001', 'admin'),
  ('5a000000-0000-4000-8000-000000000002', 'admin'),
  ('5a000000-0000-4000-8000-000000000003', 'admin');
UPDATE public.countries SET status = 'active' WHERE code = 'SN';
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code) VALUES
  ('5ac00000-0000-4000-8000-000000000001', 'AMT-1', 'طفل المبلغ', 100, 'USD', 'approved', now(), 'SN', 'SN');
SELECT pg_temp.tf_open('SN');
-- كفالةٌ قائمة بمبلغها وعملتها قبل أيّ نشر
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, started_at) VALUES
  ('5ad00000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000004',
   '5ac00000-0000-4000-8000-000000000001', 20, 'USD', 'active', now());

CREATE OR REPLACE FUNCTION pg_temp.as_admin(_n INTEGER, _aal TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object(
    'sub', '5a000000-0000-4000-8000-00000000000' || _n, 'role', 'authenticated', 'aal', _aal)::text, true);
END $$;

DO $$
DECLARE _id UUID; _id2 UUID; _ok BOOLEAN; _j JSONB; _n INTEGER;
BEGIN
  -- الصلاحيات: القراءة العامة مفتوحة، والجداول والحكم مغلقة على العموم
  IF NOT has_function_privilege('anon', 'public.public_sponsorship_amount(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.admin_sponsorship_amount_overview()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.sponsorship_amount_check(text,text,numeric)', 'EXECUTE')
     OR has_table_privilege('authenticated', 'public.sponsorship_amounts', 'SELECT')
     OR has_table_privilege('anon', 'public.sponsorship_amount_audit', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL — منحٌ غير مقصود على مبالغ الكفالة';
  END IF;

  -- بلا منشور: السلوك القديم
  IF public.sponsorship_amount_check('SN', 'USD', 7) <> 'none'
     OR jsonb_array_length(public.public_sponsorship_amount('SN')->'amounts') <> 0 THEN
    RAISE EXCEPTION 'FAIL — حكمٌ قبل أيّ نشر';
  END IF;

  -- الكتابة تحتاج aal2
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated; PERFORM pg_temp.as_admin(1, 'aal1');
    PERFORM public.admin_sponsorship_amount_draft('SN', 'USD', 40, NULL, NULL, 'minimum');
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'mfa_required';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مسودّةٌ بلا عاملٍ ثانٍ'; END IF;

  -- غير المشرف مرفوض
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claims',
      '{"sub":"5a000000-0000-4000-8000-000000000004","role":"authenticated","aal":"aal2"}', true);
    PERFORM public.admin_sponsorship_amount_overview();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true;
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — كافلٌ قرأ لوحة المبالغ'; END IF;

  -- نطاقٌ خارج الدول الأساسية مرفوض
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated; PERFORM pg_temp.as_admin(1, 'aal2');
    PERFORM public.admin_sponsorship_amount_draft('AL', 'USD', 40, NULL, NULL, 'minimum');
  EXCEPTION WHEN invalid_parameter_value THEN _ok := SQLERRM = 'invalid_scope';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مبلغٌ لدولةٍ غير أساسية'; END IF;

  -- المشرف ١ ينشئ، والمشرف ٢ يعدّل ويرسل: لا هذا ولا ذاك يعتمد
  SET LOCAL ROLE authenticated; PERFORM pg_temp.as_admin(1, 'aal2');
  _id := public.admin_sponsorship_amount_draft('SN', 'USD', 40, NULL, 'أوّل مبلغ', 'minimum');
  PERFORM pg_temp.as_admin(2, 'aal2');
  PERFORM public.admin_sponsorship_amount_edit(_id, 45, NULL, 'تعديل', 'minimum');
  PERFORM public.admin_sponsorship_amount_submit(_id);
  RESET ROLE;
  FOREACH _n IN ARRAY ARRAY[1, 2] LOOP
    _ok := false;
    BEGIN
      SET LOCAL ROLE authenticated; PERFORM pg_temp.as_admin(_n, 'aal2');
      PERFORM public.admin_sponsorship_amount_publish(_id, 'اعتماد');
    EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'same_approver';
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المشرف % اعتمد ما كتبه', _n; END IF;
  END LOOP;

  -- المشرف ٣ بلا سبب، ثم بلا aal2، ثم بسببٍ وaal2
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated; PERFORM pg_temp.as_admin(3, 'aal2');
    PERFORM public.admin_sponsorship_amount_publish(_id, ' ');
  EXCEPTION WHEN invalid_parameter_value THEN _ok := SQLERRM = 'reason_required';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — نشرٌ بلا سبب'; END IF;
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated; PERFORM pg_temp.as_admin(3, 'aal1');
    PERFORM public.admin_sponsorship_amount_publish(_id, 'اعتماد المالك');
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'mfa_required';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — نشرٌ بلا عاملٍ ثانٍ'; END IF;

  SET LOCAL ROLE authenticated; PERFORM pg_temp.as_admin(3, 'aal2');
  PERFORM public.admin_sponsorship_amount_publish(_id, 'اعتماد المالك');
  _j := public.admin_sponsorship_amount_overview();
  RESET ROLE;
  IF (_j->'live'->'SN'->0->>'amount')::numeric <> 45
     OR _j::text LIKE '%amt-a1@example.test%'
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'rows') r
                     WHERE r->>'id' = _id::text AND r->>'approved_by' IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL — اللوحة لا تعرض الساري أو كشفت بريداً: %', _j;
  END IF;
  SELECT count(*) INTO _n FROM public.sponsorship_amount_audit WHERE amount_id = _id;
  IF _n <> 4 THEN RAISE EXCEPTION 'FAIL — التدقيق لم يسجّل كلّ حركة (%)', _n; END IF;

  -- القراءة العامة: الساري وحده، بلا كاتب
  SET LOCAL ROLE anon;
  _j := public.public_sponsorship_amount('sn');
  RESET ROLE;
  IF _j->>'scope' <> 'SN' OR (_j->'amounts'->0->>'amount')::numeric <> 45 OR _j->'amounts'->0->>'currency' <> 'USD'
     OR _j::text ~ '(created_by|approved_by|note|version|@)' THEN
    RAISE EXCEPTION 'FAIL — القراءة العامة خاطئة أو كشفت بيانات إدارة: %', _j;
  END IF;

  -- الحكم: أقلّ مرفوض، وعملةٌ لم يُنشر بها مرفوضة، ولا تحويل
  IF public.sponsorship_amount_check('SN', 'USD', 44) <> 'below'
     OR public.sponsorship_amount_check('SN', 'USD', 45) <> 'ok'
     OR public.sponsorship_amount_check('SN', 'USD', 60) <> 'ok'
     OR public.sponsorship_amount_check('SN', 'EUR', 500) <> 'currency' THEN
    RAISE EXCEPTION 'FAIL — حكم المبلغ خاطئ';
  END IF;
  _ok := false;
  BEGIN
    PERFORM public.create_guest_child_support('5ac00000-0000-4000-8000-000000000001', 20, 'USD', repeat('a', 64));
  EXCEPTION WHEN raise_exception THEN _ok := SQLERRM = 'sponsorship_amount_below';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — بدء ضيفٍ بأقلّ من المنشور'; END IF;

  -- الكفالة القائمة تبقى بمبلغها وعملتها
  IF NOT EXISTS (SELECT 1 FROM public.sponsorships WHERE id = '5ad00000-0000-4000-8000-000000000001'
                  AND amount = 20 AND currency = 'USD' AND status = 'active') THEN
    RAISE EXCEPTION 'FAIL — النشر غيّر كفالةً قائمة';
  END IF;

  -- المنشور لا يُعدَّل، والتدقيق لا يُمحى
  _ok := false;
  BEGIN UPDATE public.sponsorship_amounts SET monthly_amount = 10 WHERE id = _id;
  EXCEPTION WHEN raise_exception THEN _ok := SQLERRM = 'sponsorship_amount_immutable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المنشور عُدّل'; END IF;
  _ok := false;
  BEGIN DELETE FROM public.sponsorship_amount_audit WHERE amount_id = _id;
  EXCEPTION WHEN raise_exception THEN _ok := true;
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — التدقيق مُحي'; END IF;

  -- DEFAULT لدولةٍ بلا مبلغ؛ ونسخةٌ مستقبلية لا تسري قبل تاريخها
  SET LOCAL ROLE authenticated; PERFORM pg_temp.as_admin(1, 'aal2');
  _id2 := public.admin_sponsorship_amount_draft('DEFAULT', 'USD', 35, NULL, NULL, 'minimum');
  PERFORM public.admin_sponsorship_amount_submit(_id2);
  PERFORM pg_temp.as_admin(2, 'aal2');
  PERFORM public.admin_sponsorship_amount_publish(_id2, 'افتراضي');
  PERFORM pg_temp.as_admin(1, 'aal2');
  _id2 := public.admin_sponsorship_amount_draft('SN', 'USD', 60, current_date + 30, NULL, 'minimum');
  PERFORM public.admin_sponsorship_amount_submit(_id2);
  PERFORM pg_temp.as_admin(3, 'aal2');
  PERFORM public.admin_sponsorship_amount_publish(_id2, 'زيادة لاحقة');
  RESET ROLE;
  IF (public.public_sponsorship_amount('LK')->'amounts'->0->>'amount')::numeric <> 35
     OR public.public_sponsorship_amount('LK')->>'scope' <> 'DEFAULT'
     OR (public.public_sponsorship_amount('SN')->'amounts'->0->>'amount')::numeric <> 45 THEN
    RAISE EXCEPTION 'FAIL — الرجوع إلى DEFAULT أو السريان المستقبلي خاطئ';
  END IF;

  -- السحب بسبب: يوقف الساري والأقدم، فيرجع النطاق إلى DEFAULT؛ والكفالة القائمة كما هي
  SET LOCAL ROLE authenticated; PERFORM pg_temp.as_admin(1, 'aal2');
  PERFORM public.admin_sponsorship_amount_retire(_id, 'مراجعة');
  RESET ROLE;
  IF public.public_sponsorship_amount('SN')->>'scope' <> 'DEFAULT'
     OR NOT EXISTS (SELECT 1 FROM public.sponsorships WHERE id = '5ad00000-0000-4000-8000-000000000001'
                     AND amount = 20 AND currency = 'USD') THEN
    RAISE EXCEPTION 'FAIL — السحب لم يوقف الساري أو مسّ كفالةً قائمة';
  END IF;
  -- النمط الثابت (20261228115000): نمطٌ خاطئ مرفوض، والمسودّة تسجّل النمط، والمعتمِد يرى النمط،
  -- والقراءة العامة تعيده، والحكم يرفض الأكثر والأقلّ، والبدء للضيف يرفض غير المبلغ نفسه.
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated; PERFORM pg_temp.as_admin(1, 'aal2');
    PERFORM public.admin_sponsorship_amount_draft('SN', 'USD', 50, NULL, NULL, 'exact');
  EXCEPTION WHEN invalid_parameter_value THEN _ok := SQLERRM = 'invalid_mode';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — نمطٌ غير معروف قُبل'; END IF;

  SET LOCAL ROLE authenticated; PERFORM pg_temp.as_admin(1, 'aal2');
  _id2 := public.admin_sponsorship_amount_draft('SN', 'USD', 50, NULL, NULL, 'minimum');
  PERFORM public.admin_sponsorship_amount_edit(_id2, 50, NULL, NULL, 'fixed');
  PERFORM public.admin_sponsorship_amount_submit(_id2);
  PERFORM pg_temp.as_admin(3, 'aal2');
  _j := public.admin_sponsorship_amount_overview();
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'rows') r
                  WHERE r->>'id' = _id2::text AND r->>'mode' = 'fixed' AND (r->>'can_publish')::boolean) THEN
    RESET ROLE;
    RAISE EXCEPTION 'FAIL — المعتمِد لا يرى النمط: %', _j->'rows';
  END IF;
  PERFORM public.admin_sponsorship_amount_publish(_id2, 'مبلغ ثابت');
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.sponsorship_amount_audit WHERE amount_id = _id2 AND action = 'edit'
                  AND detail->>'mode' = 'fixed' AND detail->>'was_mode' = 'minimum')
     OR NOT EXISTS (SELECT 1 FROM public.sponsorship_amount_audit WHERE amount_id = _id2 AND action = 'publish'
                     AND detail->>'mode' = 'fixed') THEN
    RAISE EXCEPTION 'FAIL — التدقيق لم يسجّل النمط';
  END IF;
  SET LOCAL ROLE anon;
  _j := public.public_sponsorship_amount('SN');
  RESET ROLE;
  IF _j->>'scope' <> 'SN' OR _j->'amounts'->0->>'mode' <> 'fixed'
     OR (_j->'amounts'->0->>'amount')::numeric <> 50 THEN
    RAISE EXCEPTION 'FAIL — القراءة العامة لا تعيد النمط الثابت: %', _j;
  END IF;
  IF public.sponsorship_amount_check('SN', 'USD', 50) <> 'ok'
     OR public.sponsorship_amount_check('SN', 'USD', 51) <> 'above'
     OR public.sponsorship_amount_check('SN', 'USD', 49) <> 'below'
     OR public.sponsorship_amount_check('SN', 'EUR', 50) <> 'currency' THEN
    RAISE EXCEPTION 'FAIL — حكم المبلغ الثابت خاطئ';
  END IF;
  _ok := false;
  BEGIN
    PERFORM public.create_guest_child_support('5ac00000-0000-4000-8000-000000000001', 60, 'USD', repeat('b', 64));
  EXCEPTION WHEN raise_exception THEN _ok := SQLERRM = 'sponsorship_amount_fixed';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — بدء ضيفٍ بغير المبلغ الثابت'; END IF;
  -- المنشور لا يتغيّر نمطه
  _ok := false;
  BEGIN UPDATE public.sponsorship_amounts SET mode = 'minimum' WHERE id = _id2;
  EXCEPTION WHEN raise_exception THEN _ok := SQLERRM = 'sponsorship_amount_immutable';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — نمط المنشور عُدّل'; END IF;
  RAISE NOTICE 'PASS — مبالغ الكفالة: عينان وaal2 وسبب، تدقيقٌ للإضافة، قراءةٌ عامة للساري، حدٌّ أدنى أو مبلغٌ ثابت عند البدء، والقائمة لا تتغيّر';
END $$;
ROLLBACK;
