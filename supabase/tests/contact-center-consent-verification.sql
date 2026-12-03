-- مركز التواصل، المجموعة ٢: الأغراض والموافقة والإيقاف ورمز الإلغاء المجزّأ — إثبات
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc200000-0000-4000-8000-000000000001', 'cc2-admin-a@example.test', now()),
  ('cc200000-0000-4000-8000-000000000002', 'cc2-admin-b@example.test', now()),
  ('cc200000-0000-4000-8000-000000000003', 'cc2-member@example.test', now()),
  ('cc200000-0000-4000-8000-000000000004', 'cc2-bounce@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('cc200000-0000-4000-8000-000000000001', 'admin'),
  ('cc200000-0000-4000-8000-000000000002', 'admin');

DO $$
DECLARE _r JSONB; _t UUID; _txt UUID; _ok BOOLEAN; _n INTEGER; _c UUID;
        _m UUID := 'cc200000-0000-4000-8000-000000000003';
        _h TEXT := public.cc_email_hash('cc2-member@example.test');
BEGIN
  -- 1) ستة أغراض، والإلزامي وحده transactional، والجدول ثابت
  SELECT count(*) INTO _n FROM public.cc_purposes;
  IF _n <> 6 OR (SELECT array_agg(key) FROM public.cc_purposes WHERE legal_mandatory) <> ARRAY['transactional'] THEN
    RAISE EXCEPTION 'FAIL — الأغراض';
  END IF;
  BEGIN
    UPDATE public.cc_purposes SET legal_mandatory = false WHERE key = 'transactional';
    RAISE EXCEPTION 'FAIL — الأغراض تغيّرت';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'PASS — ستة أغراض ثابتة';

  -- 2) العمود النصي حُذف، والرمز يُصكّ ويُحفظ هاشه فقط
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'notification_prefs'
                AND column_name = 'unsubscribe_token') THEN
    RAISE EXCEPTION 'FAIL — الرمز النصي باقٍ';
  END IF;
  _t := public.cc_unsubscribe_mint(_m);
  IF NOT EXISTS (SELECT 1 FROM public.cc_unsubscribe_tokens
                  WHERE token_hash = public.cc_token_hash(_t) AND user_id = _m)
     OR EXISTS (SELECT 1 FROM public.cc_unsubscribe_tokens WHERE token_hash = _t::text) THEN
    RAISE EXCEPTION 'FAIL — صكّ الرمز';
  END IF;
  RAISE NOTICE 'PASS — رمز الإلغاء هاش فقط';

  -- 3) الإلغاء بالرمز يطفئ البريد ويكتب إيقافاً بهاش العنوان
  SET LOCAL ROLE anon;
  SELECT public.unsubscribe_by_token(_t) INTO _ok;
  RESET ROLE;
  IF NOT _ok OR (SELECT email_enabled FROM public.notification_prefs WHERE user_id = _m)
     OR NOT EXISTS (SELECT 1 FROM public.cc_suppressions WHERE address_hash = _h AND scope = 'all'
                     AND reason = 'optout_all' AND source = 'unsubscribe') THEN
    RAISE EXCEPTION 'FAIL — الإلغاء لم يُزامَن';
  END IF;
  RAISE NOTICE 'PASS — الإلغاء يكتب إيقافاً';

  -- 4) العضو يعيد التفعيل: يُمحى إيقافه هو فقط
  UPDATE public.notification_prefs SET email_enabled = true WHERE user_id = _m;
  IF EXISTS (SELECT 1 FROM public.cc_suppressions WHERE address_hash = _h) THEN
    RAISE EXCEPTION 'FAIL — إعادة التفعيل لم تمحُ الإيقاف';
  END IF;
  RAISE NOTICE 'PASS — إعادة التفعيل تمحو إيقاف العضو';

  -- 5) الارتداد يغلب: إيقاف شامل يطفئ التفضيل، وإعادة التفعيل لا تفلح
  PERFORM set_config('request.jwt.claim.sub', 'cc200000-0000-4000-8000-000000000001', true);
  _r := public.cc_suppression_add('CC2-Bounce@example.test', 'hard_bounce', 'all', 'ارتداد دائم');
  IF NOT (_r->>'ok')::boolean
     OR (SELECT email_enabled FROM public.notification_prefs WHERE user_id = 'cc200000-0000-4000-8000-000000000004') THEN
    RAISE EXCEPTION 'FAIL — الارتداد لم يصل للتفضيلات %', _r;
  END IF;
  UPDATE public.notification_prefs SET email_enabled = true WHERE user_id = 'cc200000-0000-4000-8000-000000000004';
  IF (SELECT email_enabled FROM public.notification_prefs WHERE user_id = 'cc200000-0000-4000-8000-000000000004')
     OR (SELECT count(*) FROM public.cc_suppressions
          WHERE address_hash = public.cc_email_hash('cc2-bounce@example.test')) <> 1 THEN
    RAISE EXCEPTION 'FAIL — إعادة التفعيل تجاوزت الارتداد';
  END IF;
  RAISE NOTICE 'PASS — الإيقاف الأشمل يغلب';

  -- 6) إيقاف الضيف يصير إيقافاً تسويقياً، والعكس من cc_suppressions إلى قائمة الضيف
  INSERT INTO public.guest_mail_optouts (email) VALUES ('cc2-guest@example.test');
  IF NOT EXISTS (SELECT 1 FROM public.cc_suppressions
                  WHERE address_hash = public.cc_email_hash('cc2-guest@example.test')
                    AND scope = 'marketing' AND source = 'guest_stop') THEN
    RAISE EXCEPTION 'FAIL — إيقاف الضيف لم يُزامَن';
  END IF;
  DELETE FROM public.guest_mail_optouts WHERE email = 'cc2-guest@example.test';
  IF EXISTS (SELECT 1 FROM public.cc_suppressions
              WHERE address_hash = public.cc_email_hash('cc2-guest@example.test')) THEN
    RAISE EXCEPTION 'FAIL — حذف إيقاف الضيف لم يُزامَن';
  END IF;
  RAISE NOTICE 'PASS — المزامنة مع إيقاف الضيف في الاتجاهين';

  -- 7) نص الموافقة: يكتبه مشرف ويعتمده آخر، ولا يتغيّر بعد الاعتماد
  _r := public.cc_consent_text_draft('fundraising', 'email',
          'أوافق على تلقّي دعوات الدعم بالبريد', 'I agree to receive fundraising emails');
  _txt := (_r->>'id')::uuid;
  IF (public.cc_consent_text_approve(_txt)->>'error') <> 'same_admin' THEN
    RAISE EXCEPTION 'FAIL — الكاتب اعتمد نصه';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', 'cc200000-0000-4000-8000-000000000002', true);
  IF NOT (public.cc_consent_text_approve(_txt)->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — الاعتماد'; END IF;
  BEGIN
    UPDATE public.cc_consent_texts SET body_ar = 'نص آخر مختلف تماماً' WHERE id = _txt;
    RAISE EXCEPTION 'FAIL — نص معتمد تغيّر';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'PASS — نص الموافقة بعينين ولا يتغيّر';

  -- 8) العضو: منح fundraising يحتاج النسخة المعتمدة، والإلزامي لا يُسحب
  PERFORM set_config('request.jwt.claim.sub', _m::text, true);
  IF (public.set_my_comm_prefs('fundraising', true, NULL)->>'error') <> 'text_required' THEN
    RAISE EXCEPTION 'FAIL — منح بلا نص';
  END IF;
  IF (public.set_my_comm_prefs('transactional', false)->>'error') <> 'mandatory' THEN
    RAISE EXCEPTION 'FAIL — سحب الإلزامي';
  END IF;
  _r := public.set_my_comm_prefs('fundraising', true, 1);
  IF NOT (_r->>'ok')::boolean OR NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(_r->'purposes') e
        WHERE e->>'purpose' = 'fundraising' AND (e->>'granted')::boolean AND (e->>'text_version')::int = 1) THEN
    RAISE EXCEPTION 'FAIL — منح العضو %', _r;
  END IF;
  _r := public.set_my_comm_prefs('fundraising', false);
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_r->'purposes') e
              WHERE e->>'purpose' = 'fundraising' AND (e->>'granted')::boolean) THEN
    RAISE EXCEPTION 'FAIL — السحب';
  END IF;
  RAISE NOTICE 'PASS — موافقة العضو بنسخة النص';

  -- 9) السجل للإضافة فقط، والأدلة هاشات فقط
  _c := public.cc_resolve(public.cc_member_contact(_m));
  BEGIN
    DELETE FROM public.cc_consent_events WHERE contact_id = _c;
    RAISE EXCEPTION 'FAIL — حُذف حدث';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.cc_consent_events (contact_id, purpose, action, basis, source, evidence)
    VALUES (_c, 'impact', 'grant', 'legitimate_interest', 'admin', '{"ip":"1.2.3.4"}');
    RAISE EXCEPTION 'FAIL — دليل نصي';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  RAISE NOTICE 'PASS — السجل ثابت والأدلة هاشات';

  -- 10) المشرف يحتاج ملاحظة، وغير المشرف ممنوع
  PERFORM set_config('request.jwt.claim.sub', 'cc200000-0000-4000-8000-000000000001', true);
  IF (public.cc_consent_set(_c, 'survey', 'withdraw', NULL, '')->>'error') <> 'note_required' THEN
    RAISE EXCEPTION 'FAIL — بلا ملاحظة';
  END IF;
  IF NOT (public.cc_contact_consent(_c)->>'ok')::boolean THEN RAISE EXCEPTION 'FAIL — قراءة المشرف'; END IF;
  PERFORM set_config('request.jwt.claim.sub', _m::text, true);
  BEGIN
    PERFORM public.cc_consent_set(_c, 'survey', 'withdraw', NULL, 'محاولة');
    RAISE EXCEPTION 'FAIL — عضو سجّل موافقة غيره';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF (public.cc_contact_consent(_c)->>'error') <> 'not_found' THEN RAISE EXCEPTION 'FAIL — قراءة العضو'; END IF;
  RAISE NOTICE 'PASS — الصلاحيات';
END $$;

-- 11) لا وصول مباشر للعميل
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM 1 FROM public.cc_suppressions;
  RAISE EXCEPTION 'FAIL — قراءة مباشرة';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS — لا قراءة مباشرة'; END $$;
RESET ROLE;

ROLLBACK;
