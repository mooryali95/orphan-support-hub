-- رفع قفل الدفع والبريد بعينين — إثبات: مشرفٌ يطلب وآخر يعتمد، الإعادة فورية، والتدقيق لا يُعدَّل
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email) VALUES
  ('d4a00000-0000-4000-8000-000000000001', 'hold-admin-a@example.test'),
  ('d4a00000-0000-4000-8000-000000000002', 'hold-admin-b@example.test'),
  ('d4a00000-0000-4000-8000-000000000003', 'hold-sponsor@example.test');
INSERT INTO public.user_roles (user_id, role) VALUES
  ('d4a00000-0000-4000-8000-000000000001', 'admin'),
  ('d4a00000-0000-4000-8000-000000000002', 'admin');
UPDATE public.platform_settings SET payments_on_hold = true, email_on_hold = true WHERE id;

DO $$
DECLARE _who TEXT; _ok BOOLEAN; _r JSONB; _req UUID; _n INTEGER;
BEGIN
  FOREACH _who IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    _ok := false;
    BEGIN
      EXECUTE format('SET LOCAL ROLE %I', _who);
      PERFORM 1 FROM public.platform_hold_audit;
    EXCEPTION WHEN insufficient_privilege THEN _ok := true;
    END;
    RESET ROLE;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — % قرأ platform_hold_audit', _who; END IF;
  END LOOP;
  RAISE NOTICE 'PASS — جدولا القفل بلا قراءة مباشرة للعميل';

  -- غير المشرف مرفوض
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"d4a00000-0000-4000-8000-000000000003","role":"authenticated"}', true);
  _ok := false;
  BEGIN PERFORM public.admin_hold_request_lift('payments', 'سببٌ كافٍ للرفع');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غير المشرف طلب رفع القفل'; END IF;
  _ok := false;
  BEGIN PERFORM public.admin_hold_reapply('payments', 'سببٌ كافٍ');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — غير المشرف أعاد القفل'; END IF;
  RAISE NOTICE 'PASS — غير المشرف لا يطلب ولا يعيد';

  -- المشرف أ يطلب؛ السبب مطلوب
  PERFORM set_config('request.jwt.claims', '{"sub":"d4a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  _r := public.admin_hold_request_lift('payments', '  ');
  IF _r->>'code' <> 'reason_required' THEN RAISE EXCEPTION 'FAIL — طلبٌ بلا سبب: %', _r; END IF;
  _r := public.admin_hold_request_lift('payments', 'اكتملت الخطوات 1 إلى 8');
  IF NOT (_r->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — الطلب: %', _r; END IF;
  _req := (_r->>'request_id')::uuid;
  _r := public.admin_hold_request_lift('payments', 'طلبٌ ثانٍ للقفل نفسه');
  IF _r->>'code' <> 'already_pending' THEN RAISE EXCEPTION 'FAIL — طلبان معلّقان: %', _r; END IF;
  -- صاحب الطلب لا يعتمده
  _r := public.admin_hold_approve_lift(_req, 'أعتمد طلبي بنفسي');
  IF _r->>'code' <> 'same_admin' THEN RAISE EXCEPTION 'FAIL — اعتمد صاحب الطلب: %', _r; END IF;
  RESET ROLE;
  IF NOT public.platform_hold_value('payments') THEN RAISE EXCEPTION 'FAIL — رُفع القفل بطلبٍ وحده'; END IF;
  RAISE NOTICE 'PASS — الطلب وحده لا يرفع، وصاحبه لا يعتمده';

  -- المشرف ب يعتمد
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"d4a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  _r := public.admin_hold_overview();
  IF jsonb_array_length(_r->'pending') <> 1 THEN RAISE EXCEPTION 'FAIL — المعلّق في النظرة: %', _r; END IF;
  _r := public.admin_hold_approve_lift(_req, 'راجعت الدليل وأعتمد');
  IF NOT (_r->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — الاعتماد: %', _r; END IF;
  RESET ROLE;
  IF public.platform_hold_value('payments') THEN RAISE EXCEPTION 'FAIL — لم يُرفع القفل بعد الاعتماد'; END IF;
  IF NOT public.platform_hold_value('email') THEN RAISE EXCEPTION 'FAIL — رُفع قفل البريد معه'; END IF;
  RAISE NOTICE 'PASS — مشرفٌ آخر يعتمد فيُرفع قفل الدفع وحده';

  -- إعادة القفل فورية من مشرفٍ واحد، وتسحب طلب البريد المعلّق
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', '{"sub":"d4a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
  _r := public.admin_hold_request_lift('email', 'البريد جاهز للإرسال');
  _req := (_r->>'request_id')::uuid;
  _r := public.admin_hold_reapply('payments', 'مزوّدٌ أوقف الحساب');
  IF NOT (_r->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — الإعادة: %', _r; END IF;
  _r := public.admin_hold_reapply('email', 'نراجع نصوص الرسائل');
  PERFORM set_config('request.jwt.claims', '{"sub":"d4a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
  _r := public.admin_hold_approve_lift(_req, 'أعتمد الطلب القديم');
  IF _r->>'code' <> 'not_pending' THEN RAISE EXCEPTION 'FAIL — اعتُمد طلبٌ بعد إعادة القفل: %', _r; END IF;
  RESET ROLE;
  IF NOT public.platform_hold_value('payments') OR NOT public.platform_hold_value('email') THEN
    RAISE EXCEPTION 'FAIL — لم يعد القفل';
  END IF;
  RAISE NOTICE 'PASS — الإعادة فورية وتسحب الطلب المعلّق';

  SELECT count(*) INTO _n FROM public.platform_hold_audit;
  IF _n <> 5 THEN RAISE EXCEPTION 'FAIL — عدد حركات التدقيق %', _n; END IF;
  _ok := false;
  BEGIN UPDATE public.platform_hold_audit SET reason = 'x';
  EXCEPTION WHEN raise_exception THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — عُدّل التدقيق'; END IF;
  _ok := false;
  BEGIN DELETE FROM public.platform_hold_audit;
  EXCEPTION WHEN raise_exception THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حُذف من التدقيق'; END IF;
  RAISE NOTICE 'PASS — التدقيق للإضافة وحدها';
END $$;
ROLLBACK;
