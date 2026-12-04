-- مركز التواصل، المرحلة الثالثة، المجموعة ٣: الحملات بالعينين وضوابط الإرسال — إثبات
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc530000-0000-4000-8000-000000000001', 'cc53-a1@example.test', now()),
  ('cc530000-0000-4000-8000-000000000002', 'cc53-a2@example.test', now()),
  ('cc530000-0000-4000-8000-000000000003', 'cc53-a3@example.test', now()),
  ('cc530000-0000-4000-8000-000000000011', 'cc53-m1@example.test', now()),
  ('cc530000-0000-4000-8000-000000000012', 'cc53-m2@example.test', now()),
  ('cc530000-0000-4000-8000-000000000013', 'cc53-m3@example.test', now()),
  ('cc530000-0000-4000-8000-000000000014', 'cc53-m4@example.test', now()),
  ('cc530000-0000-4000-8000-000000000015', 'cc53-m5@example.test', now()),
  ('cc530000-0000-4000-8000-000000000016', 'cc53-m6@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('cc530000-0000-4000-8000-000000000001', 'admin'),
  ('cc530000-0000-4000-8000-000000000002', 'admin'),
  ('cc530000-0000-4000-8000-000000000003', 'admin');
UPDATE public.countries SET status = 'active' WHERE code = 'LK';

CREATE FUNCTION pg_temp.as_user(_uid TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _uid), true)
$$;

DO $$
DECLARE _a1 TEXT := 'cc530000-0000-4000-8000-000000000001';
        _a2 TEXT := 'cc530000-0000-4000-8000-000000000002';
        _a3 TEXT := 'cc530000-0000-4000-8000-000000000003';
        _i INTEGER; _c UUID; _tpl UUID; _seg UUID; _snap UUID; _camp UUID; _c2 UUID; _hash TEXT;
        _r JSONB; _err TEXT; _capped UUID; _sent UUID; _email TEXT;
        _day TIMESTAMPTZ := date_trunc('day', now()) + INTERVAL '2 days';
        _ar TEXT := 'شكراً لك. نفتح هذا الشهر بابَ دعمٍ لبرامج التعليم في {{countryName}} لمن أراد.';
        _en TEXT := 'Thank you. This month we open support for education programmes in {{countryName}} if you wish.';
BEGIN
  -- الجهات: ستة أعضاء في LK بموافقة جمع التبرعات
  INSERT INTO public.cc_consent_texts (purpose, channel, version, body_ar, body_en, created_by, approved_by, approved_at)
  VALUES ('fundraising', 'email', 1, 'أوافق على دعوات الدعم', 'I agree to appeals', _a1::uuid, _a2::uuid, now())
  ON CONFLICT DO NOTHING;
  FOR _i IN 11..16 LOOP
    _c := public.cc_member_contact(('cc530000-0000-4000-8000-0000000000' || _i)::uuid);
    UPDATE public.cc_contacts SET country = 'LK' WHERE id = _c;
    INSERT INTO public.cc_consent_events (contact_id, channel, purpose, action, basis, text_version, source)
    VALUES (_c, 'email', 'fundraising', 'grant', 'consent',
            (SELECT max(version) FROM public.cc_consent_texts WHERE purpose = 'fundraising' AND channel = 'email'
                AND approved_at IS NOT NULL), 'member');
  END LOOP;

  -- 1) وقت الهدوء بتوقيت بلد المستلم، والمناطق ثابتة وصالحة
  IF NOT public.cc_quiet_at('LK', '2026-12-10 16:00Z') OR public.cc_quiet_at('LK', '2026-12-10 05:00Z')
     OR NOT public.cc_quiet_at('US', '2026-12-10 15:00Z')      -- 07:00 في لوس أنجلوس
     OR public.cc_quiet_at('US', '2026-12-10 18:00Z')
     OR NOT public.cc_quiet_at(NULL, '2026-12-10 19:00Z')      -- غير المعروف بتوقيت الرياض
     OR EXISTS (SELECT 1 FROM public.cc_country_zones z, unnest(z.zones) tz
                 WHERE NOT EXISTS (SELECT 1 FROM pg_timezone_names n WHERE n.name = tz)) THEN
    RAISE EXCEPTION 'FAIL — وقت الهدوء';
  END IF;
  BEGIN UPDATE public.cc_country_zones SET zones = '{UTC}' WHERE code = 'LK'; _err := 'none';
  EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — المناطق ثابتة'; END IF;
  RAISE NOTICE 'PASS — وقت الهدوء من 21:00 إلى 08:00 بتوقيت بلد المستلم، وكل مناطق البلد';

  -- قالب معتمد (a1 يكتب، a2 يعتمد) وشريحة مجمّدة
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_a1);
  _tpl := (public.cc_template_save('cc53_appeal', 'fundraising', 'anonymous', '{countryName}',
           'باب دعم للتعليم', _ar, 'Education support', _en))->>'id';
  _hash := (public.cc_template_submit(_tpl))->>'content_hash';
  PERFORM pg_temp.as_user(_a2);
  PERFORM public.cc_template_approve(_tpl, _hash, true);
  PERFORM pg_temp.as_user(_a1);
  _seg := public.cc_segment_save(NULL, 'دعوة LK', NULL, 'fundraising',
          '{"match":"all","conditions":[{"attr":"country","op":"eq","value":"LK"}]}', NULL);
  _snap := (public.cc_segment_freeze(_seg))->>'snapshot_id';

  -- 2) الإعداد: غرض الخدمة والقالب غير المعتمد والنسبة خارج الحد تُرفض
  FOR _i IN 1..3 LOOP
    _err := 'none';
    BEGIN
      PERFORM public.cc_campaign_save(NULL, 'حملة', NULL, _snap,
        CASE WHEN _i = 1 THEN gen_random_uuid() ELSE _tpl END,
        CASE WHEN _i = 2 THEN 80 ELSE 10 END, 1, 15, 0.3, 3,
        CASE WHEN _i = 3 THEN now() - INTERVAL '1 day' ELSE now() + INTERVAL '1 minute' END);
    EXCEPTION WHEN SQLSTATE '22023' THEN _err := SQLERRM; END;
    IF _err IS DISTINCT FROM (ARRAY['template_not_approved','bad_config','bad_schedule'])[_i] THEN
      RAISE EXCEPTION 'FAIL — إعداد سيئ % قُبل (%)', _i, _err;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS — الحملة تحتاج قالباً معتمداً وجدولاً ونسباً في حدودها';

  -- 3) العينان: المنشئ والمحرّر لا يعتمدان، والبصمة القديمة تُرفض
  _camp := (public.cc_campaign_save(NULL, 'دعوة التعليم', 'Education appeal', _snap, _tpl,
            50, 1, 15, 0.30, 3.00, now() + INTERVAL '1 minute'))->>'id';
  PERFORM pg_temp.as_user(_a3);
  PERFORM public.cc_campaign_save(_camp, 'دعوة التعليم', 'Education appeal', _snap, _tpl,
            50, 1, 15, 0.30, 3.00, now() + INTERVAL '1 minute');
  PERFORM pg_temp.as_user(_a1);
  _hash := (public.cc_campaign_submit(_camp))->>'config_hash';
  FOR _i IN 1..3 LOOP
    PERFORM pg_temp.as_user(CASE _i WHEN 1 THEN _a1 WHEN 2 THEN _a3 ELSE _a2 END);
    _err := 'none';
    BEGIN PERFORM public.cc_campaign_approve(_camp, CASE WHEN _i = 3 THEN repeat('0', 64) ELSE _hash END);
    EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
    IF _err IS DISTINCT FROM (ARRAY['four_eyes','four_eyes','stale'])[_i] THEN
      RAISE EXCEPTION 'FAIL — اعتماد % (%)', _i, _err;
    END IF;
  END LOOP;
  PERFORM public.cc_campaign_approve(_camp, _hash);
  RAISE NOTICE 'PASS — المعتمد مدير آخر غير المنشئ والمحرّر، على البصمة التي رآها';

  -- 4) التعديل بعد الاعتماد يبطله، والكتابة المباشرة بعده تُرفض
  PERFORM pg_temp.as_user(_a1);
  _c2 := (public.cc_campaign_save(NULL, 'نسخة', NULL, _snap, _tpl, 0, 10, 15, 0.3, 3,
          now() + INTERVAL '1 hour'))->>'id';
  _hash := (public.cc_campaign_submit(_c2))->>'config_hash';
  PERFORM pg_temp.as_user(_a2);
  PERFORM public.cc_campaign_approve(_c2, _hash);
  RESET ROLE;
  _err := 'none';
  BEGIN UPDATE public.cc_campaigns SET holdout_pct = 0 WHERE id = _camp;
  EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — كتابة مباشرة بعد الاعتماد'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_a1);
  PERFORM public.cc_campaign_save(_c2, 'نسخة معدّلة', NULL, _snap, _tpl, 0, 10, 15, 0.3, 3,
          now() + INTERVAL '1 hour');
  RESET ROLE;
  IF (SELECT status FROM public.cc_campaigns WHERE id = _c2) <> 'draft'
     OR (SELECT approved_by FROM public.cc_campaigns WHERE id = _c2) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — التعديل بعد الاعتماد لم يبطله';
  END IF;
  RAISE NOTICE 'PASS — تعديل حملة معتمدة يعيدها مسودة بلا اعتماد';

  -- 5) وقت الهدوء والتعليق: لا شيء يُدرج
  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  IF NOT (public.cc_campaigns_tick(_day + INTERVAL '5 hours')->>'held')::boolean THEN
    RAISE EXCEPTION 'FAIL — الدفعة أثناء التعليق';
  END IF;
  UPDATE public.platform_settings SET email_on_hold = false WHERE id;
  _r := public.cc_campaigns_tick(_day + INTERVAL '18 hours');   -- 23:30 في كولومبو
  IF (_r->>'enqueued')::int <> 0 OR (SELECT count(*) FROM public.cc_campaign_recipients
                                       WHERE campaign_id = _camp AND state = 'queued') <> 3 THEN
    RAISE EXCEPTION 'FAIL — وقت الهدوء: %', _r;
  END IF;
  RAISE NOTICE 'PASS — لا إرسال أثناء التعليق ولا في وقت الهدوء، والمستلم يبقى في الطابور';

  -- 6) المجموعة الضابطة مسجّلة بالنسبة ولا تُرسل
  IF (SELECT count(*) FROM public.cc_campaign_recipients WHERE campaign_id = _camp AND arm = 'holdout') <> 3 THEN
    RAISE EXCEPTION 'FAIL — حجم المجموعة الضابطة';
  END IF;
  RAISE NOTICE 'PASS — المجموعة الضابطة ٥٠٪ مسجّلة عند البدء';

  -- 7) السقف عبر comm_can_send: الدعوة الثالثة في ثلاثين يوماً تُمنع
  SELECT r.contact_id INTO _capped FROM public.cc_campaign_recipients r
   WHERE r.campaign_id = _camp AND r.arm = 'send' ORDER BY r.contact_id LIMIT 1;
  FOR _i IN 1..2 LOOP
    _r := public.cc_enqueue(_capped, 'fundraising', 'other', 'دعوة سابقة ' || _i);
    IF _r->>'state' <> 'pending' THEN RAISE EXCEPTION 'FAIL — دعوة سابقة: %', _r; END IF;
  END LOOP;

  -- 8) التقييد: دفعة بحجم ١ كل ١٥ دقيقة؛ المحجوب بالسقف لا يُحسب في الدفعة
  _r := public.cc_campaigns_tick(_day + INTERVAL '29 hours');   -- 10:30 في كولومبو
  IF (_r->>'enqueued')::int <> 1 OR (_r->>'skipped')::int <> 1
     OR (SELECT reason FROM public.cc_campaign_recipients WHERE campaign_id = _camp AND contact_id = _capped)
        <> 'cap_fundraising' THEN
    RAISE EXCEPTION 'FAIL — الدفعة الأولى: %', _r;
  END IF;
  IF (public.cc_campaigns_tick(_day + INTERVAL '29 hours 5 minutes')->>'enqueued')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL — التقييد';
  END IF;
  RAISE NOTICE 'PASS — السقف يمنع الدعوة الثالثة، والدفعة بحجمها ومعدّلها';

  -- 9) الإيقاف الآلي عند الشكوى، والاستئناف بالعينين وبسبب
  SELECT r.notification_id, u.email INTO _sent, _email FROM public.cc_campaign_recipients r
    JOIN public.cc_contacts k ON k.id = r.contact_id JOIN auth.users u ON u.id = k.user_id
   WHERE r.campaign_id = _camp AND r.state = 'enqueued';
  IF (SELECT campaign_id FROM public.notifications WHERE id = _sent) IS DISTINCT FROM _camp
     OR (SELECT title FROM public.notifications WHERE id = _sent) <> 'باب دعم للتعليم'
     OR (SELECT body FROM public.notifications WHERE id = _sent) NOT LIKE '%' || (SELECT name_ar FROM public.countries WHERE code = 'LK') || '%' THEN
    RAISE EXCEPTION 'FAIL — الرسالة عبر cc_enqueue';
  END IF;
  PERFORM public.cc_provider_event('test', 'cc53-ev1', 'complaint', _email);
  IF (SELECT status FROM public.cc_campaigns WHERE id = _camp) <> 'paused'
     OR NOT (SELECT auto_paused FROM public.cc_campaigns WHERE id = _camp)
     OR (SELECT paused_reason FROM public.cc_campaigns WHERE id = _camp) <> 'complaints' THEN
    RAISE EXCEPTION 'FAIL — الإيقاف الآلي';
  END IF;
  IF (public.cc_campaigns_tick(_day + INTERVAL '30 hours')->>'enqueued')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL — حملة موقوفة أرسلت';
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_a1);
  _err := 'none';
  BEGIN PERFORM public.cc_campaign_resume(_camp, 'راجعنا القائمة'); EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'four_eyes' THEN RAISE EXCEPTION 'FAIL — استئناف المنشئ (%)', _err; END IF;
  RESET ROLE;
  UPDATE public.cc_campaigns SET submitted_by = _a3::uuid WHERE id = _camp;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_a3);
  _err := 'none';
  BEGIN PERFORM public.cc_campaign_resume(_camp, 'راجعنا القائمة'); EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'four_eyes' THEN RAISE EXCEPTION 'FAIL — استئناف المقدّم (%)', _err; END IF;
  PERFORM pg_temp.as_user(_a2);
  _err := 'none';
  BEGIN PERFORM public.cc_campaign_resume(_camp, ''); EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'note_required' THEN RAISE EXCEPTION 'FAIL — استئناف بلا سبب (%)', _err; END IF;
  PERFORM public.cc_campaign_resume(_camp, 'راجعنا القائمة والشكوى فردية');
  RESET ROLE;
  _r := public.cc_campaigns_tick(_day + INTERVAL '31 hours');
  IF (_r->>'enqueued')::int <> 1 THEN RAISE EXCEPTION 'FAIL — بعد الاستئناف: %', _r; END IF;
  RAISE NOTICE 'PASS — الشكاوى فوق الحد توقف الحملة، والاستئناف لمدير آخر بسبب';

  -- 10) الاكتمال والنتائج أعداد فقط؛ المجموعة الضابطة بلا أي رسالة
  PERFORM public.cc_campaigns_tick(_day + INTERVAL '32 hours');
  IF (SELECT status FROM public.cc_campaigns WHERE id = _camp) <> 'completed'
     OR EXISTS (SELECT 1 FROM public.notifications n JOIN public.cc_campaign_recipients r
                  ON r.contact_id = n.contact_id AND r.campaign_id = _camp
                 WHERE r.arm = 'holdout' AND n.campaign_id = _camp) THEN
    RAISE EXCEPTION 'FAIL — الاكتمال أو المجموعة الضابطة';
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(_a3);
  _r := (SELECT x FROM jsonb_array_elements(public.cc_campaign_list()) x WHERE x->>'id' = _camp::text);
  IF (_r->'counts'->>'enqueued')::int <> 2 OR (_r->'counts'->>'holdout')::int <> 3
     OR (_r->'counts'->'skip_reasons'->>'cap_fundraising')::int <> 1
     OR (_r->'counts'->>'complaints')::int <> 1 OR _r::text ILIKE '%@example%' THEN
    RAISE EXCEPTION 'FAIL — النتائج: %', _r;
  END IF;
  _r := public.cc_campaign_preview(_c2);
  IF (_r->>'members')::int <> 6 OR _r->>'subject_en' <> 'Education support'
     OR _r->>'body_en' NOT LIKE '%Sri Lanka%' OR _r::text ILIKE '%@example%' THEN
    RAISE EXCEPTION 'FAIL — المعاينة: %', _r;
  END IF;
  RAISE NOTICE 'PASS — النتائج والمعاينة أعداد ونصوص بلا عنوان';

  -- 11) الجداول مغلقة، والسجل إلحاقي، وcc_campaigns_tick لدور الخدمة وحده
  _err := 'none';
  BEGIN PERFORM count(*) FROM public.cc_campaign_recipients; EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — قراءة المستلمين'; END IF;
  _err := 'none';
  BEGIN PERFORM public.cc_campaigns_tick(); EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — الدفعة للعميل'; END IF;
  RESET ROLE;
  _err := 'none';
  BEGIN DELETE FROM public.cc_campaign_audit; EXCEPTION WHEN OTHERS THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — حذف السجل'; END IF;
  IF (SELECT count(DISTINCT action) FROM public.cc_campaign_audit WHERE campaign_id = _camp) < 7 THEN
    RAISE EXCEPTION 'FAIL — السجل';
  END IF;
  RAISE NOTICE 'PASS — الجداول مغلقة، والسجل إلحاقي، والدفعة لدور الخدمة وحده';
END $$;
ROLLBACK;
