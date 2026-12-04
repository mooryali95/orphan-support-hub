-- مركز التواصل، المرحلة الثالثة، المجموعة ٢: قوالب الحملات ومدقّق النبرة — إثبات
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc520000-0000-4000-8000-000000000001', 'cc52-a1@example.test', now()),
  ('cc520000-0000-4000-8000-000000000002', 'cc52-a2@example.test', now()),
  ('cc520000-0000-4000-8000-000000000003', 'cc52-a3@example.test', now()),
  ('cc520000-0000-4000-8000-000000000004', 'cc52-lk@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('cc520000-0000-4000-8000-000000000001', 'admin'),
  ('cc520000-0000-4000-8000-000000000002', 'admin'),
  ('cc520000-0000-4000-8000-000000000003', 'admin');
UPDATE public.countries SET status = 'active' WHERE code = 'LK';
INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('LK', 'cc520000-0000-4000-8000-000000000004', 'supervisor');

CREATE FUNCTION pg_temp.as_user(_uid TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _uid), true)
$$;

DO $$
DECLARE _a1 TEXT := 'cc520000-0000-4000-8000-000000000001';
        _a2 TEXT := 'cc520000-0000-4000-8000-000000000002';
        _a3 TEXT := 'cc520000-0000-4000-8000-000000000003';
        _lk TEXT := 'cc520000-0000-4000-8000-000000000004';
        _r JSONB; _id UUID; _id2 UUID; _hash TEXT; _err TEXT; _i INTEGER;
        _good_ar TEXT := 'شكراً لك، وصل دعمك إلى {{countryName}} وهذا تقرير قصير عن أثره.';
        _good_en TEXT := 'Thank you. Your support reached {{countryName}} and here is a short note on its effect.';
BEGIN
  -- 1) مدقّق النبرة بالعربية والإنجليزية، بعد التطبيع
  IF cardinality(public.cc_tone_flags('تبرّعْ الآن، إنها الفُرصة الأخيرة!')) <> 1
     OR cardinality(public.cc_tone_flags('ACT NOW, time is running out')) <> 2
     OR cardinality(public.cc_tone_flags('عارٌ عليك، سيموت الطفل')) <> 2
     OR cardinality(public.cc_tone_flags('Don’t wait, a starving child needs you')) <> 2
     OR cardinality(public.cc_tone_flags(_good_ar || ' ' || _good_en)) <> 0 THEN
    RAISE EXCEPTION 'FAIL — مدقّق النبرة';
  END IF;
  BEGIN INSERT INTO public.cc_tone_rules VALUES (99, 'xyz', 'guilt'); _err := 'none';
  EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — قائمة النبرة ثابتة'; END IF;
  RAISE NOTICE 'PASS — مدقّق النبرة بالعربية والإنجليزية وقائمته ثابتة';

  SET LOCAL ROLE authenticated;

  -- 2) غير المدير، ولو مشرف دولة، لا يكتب قالباً
  PERFORM pg_temp.as_user(_lk);
  BEGIN PERFORM public.cc_template_save('thanks_lk', 'impact', 'anonymous', '{countryName}',
          'شكر', _good_ar, 'Thanks', _good_en); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'forbidden' THEN RAISE EXCEPTION 'FAIL — غير المدير: %', _err; END IF;
  BEGIN PERFORM count(*) FROM public.cc_campaign_templates; _err := 'none';
  EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — الجدول مقروء للعميل'; END IF;
  RAISE NOTICE 'PASS — المدير وحده يكتب القوالب، والجدول مغلق';

  -- 3) المتغيرات ومستويات الإفصاح
  PERFORM pg_temp.as_user(_a1);
  FOR _i IN 1..6 LOOP
    BEGIN
      PERFORM public.cc_template_save('bad_vars', CASE WHEN _i IN (3, 6) THEN 'fundraising' ELSE 'impact' END,
        CASE _i WHEN 4 THEN 'anonymous' WHEN 5 THEN 'partner' WHEN 6 THEN 'authorized_sponsor' ELSE 'anonymous' END,
        CASE _i WHEN 1 THEN '{secretField}' WHEN 2 THEN '{}' WHEN 3 THEN '{childName}'
                WHEN 4 THEN '{childPhoto}' WHEN 5 THEN '{recipientName}' ELSE '{}' END::text[],
        'موضوع', CASE _i WHEN 2 THEN _good_ar ELSE 'نص عربي بلا متغيرات كافٍ للطول' END,
        'Subject', 'An English body long enough');
      _err := 'none';
    EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
    IF _err <> (ARRAY['unknown_var','undeclared_var','child_var_purpose','level_too_low','level_too_low','bad_level'])[_i] THEN
      RAISE EXCEPTION 'FAIL — المتغيرات %: %', _i, _err;
    END IF;
  END LOOP;
  _r := public.cc_template_save('child_update', 'impact', 'authorized_sponsor', '{childName,reportLink}',
    'تحديث', 'وصل تقرير جديد عن {{childName}}، اقرأه من {{reportLink}}.',
    'Update', 'A new report about {{childName}} is ready at {{reportLink}}.');
  IF _r->>'status' <> 'draft' THEN RAISE EXCEPTION 'FAIL — قالب طفل صحيح'; END IF;
  RAISE NOTICE 'PASS — متغير خارج القائمة أو غير معلن أو فوق المستوى أو متغير طفل في طلب دعم يُرفض';

  -- 4) مدقّق النبرة يمنع الإرسال للاعتماد
  _r := public.cc_template_save('pressure', 'fundraising', 'anonymous', '{countryName}',
    'آخر فرصة', 'تبرّع الآن قبل فوات الأوان لأطفال {{countryName}}.',
    'Last chance', 'Give to {{countryName}} before it is too late.');
  _id := (_r->>'id')::uuid;
  BEGIN PERFORM public.cc_template_submit(_id); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'tone_flagged' OR (SELECT status FROM public.cc_template_list() j,
       jsonb_to_recordset(j) x(id UUID, status TEXT) WHERE x.id = _id) <> 'draft' THEN
    RAISE EXCEPTION 'FAIL — النبرة عند الإرسال: %', _err;
  END IF;
  RAISE NOTICE 'PASS — الإرسال للاعتماد يُرفض حين يجد مدقّق النبرة عبارة ضغط';

  -- 5) العينان: المنشئ والمحرّر والمرسِل لا يعتمدون
  _r := public.cc_template_save('thanks', 'impact', 'anonymous', '{countryName}',
    'شكراً لك', _good_ar, 'Thank you', _good_en);
  _id := (_r->>'id')::uuid;
  PERFORM pg_temp.as_user(_a2);   -- محرّر ثانٍ على المسودة نفسها
  _r := public.cc_template_save('thanks', 'impact', 'anonymous', '{countryName}',
    'شكراً لك من القلب', _good_ar, 'Thank you', _good_en);
  IF (_r->>'id')::uuid <> _id OR (_r->>'version')::int <> 1 THEN RAISE EXCEPTION 'FAIL — تعديل المسودة'; END IF;
  _hash := (public.cc_template_submit(_id))->>'content_hash';
  FOREACH _err IN ARRAY ARRAY[_a1, _a2] LOOP
    PERFORM pg_temp.as_user(_err);
    BEGIN PERFORM public.cc_template_approve(_id, _hash, true); _err := 'none';
    EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
    IF _err <> 'four_eyes' THEN RAISE EXCEPTION 'FAIL — العينان: %', _err; END IF;
  END LOOP;
  PERFORM pg_temp.as_user(_a3);
  BEGIN PERFORM public.cc_template_approve(_id, _hash, false); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'ethics_ack_required' THEN RAISE EXCEPTION 'FAIL — الإقرار الأخلاقي: %', _err; END IF;
  BEGIN PERFORM public.cc_template_approve(_id, repeat('0', 64), true); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'stale' THEN RAISE EXCEPTION 'FAIL — بصمة قديمة: %', _err; END IF;
  PERFORM public.cc_template_approve(_id, _hash, true);
  RAISE NOTICE 'PASS — يعتمد مدير ثالث ليس منشئاً ولا محرّراً، على البصمة التي رآها وبإقرار أخلاقي';

  -- 6) تعديل بعد الاعتماد يُبطله ويفتح نسخة ٢، والمعدِّل يصير محرّراً
  _r := public.cc_template_save('thanks', 'impact', 'anonymous', '{countryName}',
    'شكراً لك', _good_ar || ' ', 'Thank you', _good_en || ' Warm regards.');
  _id2 := (_r->>'id')::uuid;
  IF (_r->>'version')::int <> 2 OR _id2 = _id THEN RAISE EXCEPTION 'FAIL — نسخة جديدة'; END IF;
  RESET ROLE;
  IF (SELECT status FROM public.cc_campaign_templates WHERE id = _id) <> 'void'
     OR (public.cc_template_approved('thanks')).id IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — الإبطال';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_campaign_templates
                  WHERE id = _id2 AND 'cc520000-0000-4000-8000-000000000003'::uuid = ANY (editors)) THEN
    RAISE EXCEPTION 'FAIL — المحرّرون يُحملون';
  END IF;
  -- المبطل لا يتغيّر ولا يُحذف، حتى بكتابة مباشرة
  BEGIN UPDATE public.cc_campaign_templates SET body_en = body_en || ' x' WHERE id = _id; _err := 'none';
  EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — المبطل مجمّد'; END IF;
  BEGIN DELETE FROM public.cc_campaign_templates WHERE id = _id; _err := 'none';
  EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — المبطل لا يُحذف'; END IF;
  -- ولا كتابة مباشرة تتجاوز النبرة أو تعتمد بلا عينين
  BEGIN UPDATE public.cc_campaign_templates SET body_en = 'Act now or never, ' || body_en,
          status = 'in_review', submitted_by = created_by, submitted_hash = 'x' WHERE id = _id2; _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — الكتابة المباشرة'; END IF;
  RAISE NOTICE 'PASS — التعديل بعد الاعتماد يبطله ويفتح نسخة جديدة، والمبطل مجمّد';

  -- 7) المعتمِد السابق صار محرّراً، فلا يعتمد النسخة ٢؛ والمدير الأول (محرّر) كذلك
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_a1);
  _hash := (public.cc_template_submit(_id2))->>'content_hash';
  FOREACH _err IN ARRAY ARRAY[_a1, _a2, _a3] LOOP
    PERFORM pg_temp.as_user(_err);
    BEGIN PERFORM public.cc_template_approve(_id2, _hash, true); _err := 'none';
    EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
    IF _err <> 'four_eyes' THEN RAISE EXCEPTION 'FAIL — لا معتمد بقي: %', _err; END IF;
  END LOOP;
  -- الإعادة بملاحظة تُرجعها مسودة
  BEGIN PERFORM public.cc_template_return(_id2, ''); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'note_required' THEN RAISE EXCEPTION 'FAIL — ملاحظة الإعادة: %', _err; END IF;
  PERFORM public.cc_template_return(_id2, 'نحتاج معتمداً لم يحرّر');
  RAISE NOTICE 'PASS — من حرّر أي نسخة لا يعتمد التالية، والإعادة تحتاج ملاحظة';

  RESET ROLE;
  IF (SELECT count(*) FROM public.cc_audit WHERE action IN
        ('template_save','template_submit','template_approve','template_void','template_return','template_tone_refused')) < 8 THEN
    RAISE EXCEPTION 'FAIL — التدقيق';
  END IF;
  RAISE NOTICE 'PASS — كل خطوة مدقّقة في cc_audit';
END $$;
ROLLBACK;
