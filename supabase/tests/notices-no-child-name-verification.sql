-- =====================================================================
-- لا إشعار يحمل اسم طفل — إثبات (20261230120000)
-- =====================================================================
-- ١) كلّ إشعارٍ عن طفلٍ يُنتَج فعلاً هنا، ثم يُقارَن عنوانه ونصّه باسم الطفل بكلّ لغةٍ كُتب بها.
-- ٢) والفهرس يُمسح: لا دالّة تُشعر أحداً تقرأ اسم طفل، فالإشعار الجديد يُكشف وحده.
-- البريد يأخذ عنوانه ونصّه من الصفّ نفسه، فما صحّ في الصفّ صحّ فيه.
\set ON_ERROR_STOP on
BEGIN;

INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
  ('c2a00000-0000-4000-8000-000000000001', 'nn-admin@example.test', now(), '{}'::jsonb),
  ('c2a00000-0000-4000-8000-000000000002', 'nn-sponsor@example.test', now(), '{}'::jsonb),
  ('c2a00000-0000-4000-8000-000000000003', 'nn-second@example.test', now(), '{}'::jsonb),
  ('c2a00000-0000-4000-8000-000000000004', 'nn-owner@example.test', now(), '{"role":"care_org"}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('c2a00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('c2a10000-0000-4000-8000-000000000001', 'c2a00000-0000-4000-8000-000000000004', 'جهة الإشعار', 'approved');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, org_id, created_by, status, approved_at)
VALUES ('c2a20000-0000-4000-8000-000000000001', 'NNC-1', 'يوسف كمال', 300, 'EUR',
        'c2a10000-0000-4000-8000-000000000001', 'c2a00000-0000-4000-8000-000000000004', 'approved', now()),
       ('c2a20000-0000-4000-8000-000000000002', 'NNC-2', 'عبد الله سالم', 100, 'EUR',
        'c2a10000-0000-4000-8000-000000000001', 'c2a00000-0000-4000-8000-000000000004', 'approved', now()),
       ('c2a20000-0000-4000-8000-000000000003', 'NNC-3', 'ريم فؤاد', 100, 'EUR',
        'c2a10000-0000-4000-8000-000000000001', 'c2a00000-0000-4000-8000-000000000004', 'under_review', NULL);
INSERT INTO public.orphan_private (orphan_id, full_name) VALUES
  ('c2a20000-0000-4000-8000-000000000001', 'Yusuf Kamal Haddad'),
  ('c2a20000-0000-4000-8000-000000000002', 'Abdullah Salem Omari'),
  ('c2a20000-0000-4000-8000-000000000003', 'Reem Fouad Zahrani')
ON CONFLICT (orphan_id) DO UPDATE SET full_name = EXCLUDED.full_name;
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, started_at) VALUES
  ('c2a30000-0000-4000-8000-000000000001', 'c2a00000-0000-4000-8000-000000000002',
   'c2a20000-0000-4000-8000-000000000001', 80, 'EUR', 'active', now() - interval '20 days'),
  ('c2a30000-0000-4000-8000-000000000002', 'c2a00000-0000-4000-8000-000000000003',
   'c2a20000-0000-4000-8000-000000000001', 40, 'EUR', 'active', now() - interval '20 days'),
  ('c2a30000-0000-4000-8000-000000000003', 'c2a00000-0000-4000-8000-000000000003',
   'c2a20000-0000-4000-8000-000000000002', 30, 'EUR', 'pending_payment', NULL);
DELETE FROM public.notifications;

CREATE FUNCTION pg_temp.as_user(_n INT) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', format(
    '{"sub":"c2a00000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"aal2"}', _n), true)
$$;
-- ما وصل المستخدم منذ آخر سؤال: يُقارَن بأسماء الأطفال الثلاثة، ثم يُطوى.
CREATE FUNCTION pg_temp.settle(_what TEXT, _expected INT) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _n INT; _bad TEXT; _dash TEXT;
BEGIN
  SELECT count(*),
         string_agg(n.title || ' | ' || COALESCE(n.body, ''), E'\n') FILTER (WHERE
           EXISTS (SELECT 1 FROM public.orphans o LEFT JOIN public.orphan_private p ON p.orphan_id = o.id,
                          regexp_split_to_table(o.display_name || ' ' || COALESCE(p.full_name, ''), '\s+') w
                    WHERE o.id::text LIKE 'c2a20000%' AND w NOT IN ('', 'عبد')
                      AND strpos(lower(n.title || ' ' || COALESCE(n.body, '')), lower(w)) > 0)),
         string_agg(n.title || ' | ' || n.body, E'\n') FILTER (WHERE (n.title || COALESCE(n.body, '')) ~ '[—–]')
    INTO _n, _bad, _dash FROM public.notifications n;
  IF _n <> _expected THEN RAISE EXCEPTION 'FAIL — %: وصل % إشعاراً بدل %', _what, _n, _expected; END IF;
  IF _bad IS NOT NULL THEN RAISE EXCEPTION E'FAIL — %: إشعارٌ يحمل اسم طفل:\n%', _what, _bad; END IF;
  IF _dash IS NOT NULL THEN RAISE EXCEPTION E'FAIL — %: شرطةٌ في نصٍّ يقرؤه الناس:\n%', _what, _dash; END IF;
  DELETE FROM public.notifications;
END $$;

DO $$
DECLARE _r jsonb; _id UUID; _ok BOOLEAN; _o1 CONSTANT UUID := 'c2a20000-0000-4000-8000-000000000001';
        _o3 CONSTANT UUID := 'c2a20000-0000-4000-8000-000000000003'; _s1 CONSTANT UUID := 'c2a30000-0000-4000-8000-000000000001';
BEGIN
  -- الكافل: إيقافٌ واستئنافٌ وتغيير مبلغٍ وإنهاء. الجهة والمدير يقرآن رمز الملفّ، والكافل رابط كفالته.
  PERFORM pg_temp.as_user(2);
  PERFORM public.sponsor_pause_sponsorship(_s1, 2);
  IF (SELECT count(*) FROM public.notifications WHERE title LIKE '%NNC-1%') <> 2 THEN
    RAISE EXCEPTION 'FAIL — إشعار الإيقاف لا يدلّ الجهة والإدارة على الملفّ';
  END IF;
  PERFORM pg_temp.settle('إيقاف الكفالة', 2);
  PERFORM public.sponsor_resume_sponsorship(_s1);
  PERFORM pg_temp.settle('استئناف الكفالة', 2);
  PERFORM public.sponsor_change_amount(_s1, 90);
  PERFORM pg_temp.settle('تغيير المبلغ', 2);
  PERFORM public.sponsor_cancel_sponsorship(_s1, 'other', 'يوسف يعرف السبب');
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = 'c2a00000-0000-4000-8000-000000000002'
                  AND title = 'سُجّل إنهاء كفالتك' AND link = '/sponsorships/' || _s1) THEN
    RAISE EXCEPTION 'FAIL — إشعار الإنهاء لا يدلّ الكافل على كفالته';
  END IF;
  PERFORM pg_temp.settle('إنهاء الكفالة', 3);

  -- المطابقة: إنهاءٌ حلّ موعده وإيقافٌ انتهت مدّته
  UPDATE public.sponsorships SET status = 'active', ended_at = NULL, end_reason = NULL,
         cancel_effective_at = now() - interval '1 minute' WHERE id = _s1;
  UPDATE public.sponsorships SET status = 'paused', paused_until = now() - interval '1 minute'
   WHERE id = 'c2a30000-0000-4000-8000-000000000002';
  PERFORM public.apply_due_sponsorship_transitions();
  IF (SELECT count(*) FROM public.notifications WHERE link = '/sponsorships/' || entity_id
       AND title IN ('انتهت كفالتك', 'استُؤنفت كفالتك')) <> 2 THEN
    RAISE EXCEPTION 'FAIL — إشعارا المطابقة بلا رابط الكفالة';
  END IF;
  PERFORM pg_temp.settle('المطابقة', 2);

  -- التقرير: للكافل عند النشر، وللجهة عند الإعادة
  INSERT INTO public.progress_reports (orphan_id, org_id, period, summary, status, created_by)
  VALUES (_o1, 'c2a10000-0000-4000-8000-000000000001', 'شهر يوسف', 'ملخّص', 'submitted',
          'c2a00000-0000-4000-8000-000000000004') RETURNING id INTO _id;
  PERFORM pg_temp.as_user(1);
  _ok := false;
  BEGIN PERFORM public.review_progress_report(_id, 'rejected', 'اكتبوا عن دراسة يوسف');
  EXCEPTION WHEN invalid_parameter_value THEN _ok := SQLERRM = 'note_names_child'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — ملاحظة إعادة التقرير قُبلت وفيها اسم الطفل'; END IF;
  PERFORM public.review_progress_report(_id, 'rejected', 'اكتبوا عن دراسته هذا الشهر');
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE body = 'اكتبوا عن دراسته هذا الشهر') THEN
    RAISE EXCEPTION 'FAIL — ملاحظة المراجع لم تصل الجهة';
  END IF;
  PERFORM pg_temp.settle('إعادة التقرير', 1);
  PERFORM public.review_progress_report(_id, 'approved', NULL);
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE title = 'تقرير جديد عن طفل تكفله'
                  AND link = '/sponsorships/c2a30000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL — إشعار التقرير لا يدلّ الكافل على كفالته';
  END IF;
  PERFORM pg_temp.settle('نشر التقرير', 1);

  -- قرار الملفّ والتعديل: للجهة برمز الملفّ. وسببٌ يسمّي الطفل يبقى في مساحتها.
  PERFORM public.review_orphan(_o3, 'rejected', 'documents_missing', 'صورة هوية ريم غير واضحة');
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE title LIKE '%NNC-3%' AND body = 'السبب مكتوب في مساحة الجهة.')
     OR (SELECT rejection_reason FROM public.orphans WHERE id = _o3) IS DISTINCT FROM 'صورة هوية ريم غير واضحة' THEN
    RAISE EXCEPTION 'FAIL — سبب الإعادة ضاع أو خرج في الإشعار';
  END IF;
  PERFORM pg_temp.settle('إعادة الملفّ بسببٍ يسمّي الطفل', 1);
  PERFORM public.review_orphan(_o3, 'rejected', 'documents_missing', 'صورة الهوية غير واضحة');
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE body = 'صورة الهوية غير واضحة') THEN
    RAISE EXCEPTION 'FAIL — السبب الخالي من الاسم لم يصل الجهة';
  END IF;
  PERFORM pg_temp.settle('إعادة الملفّ', 1);
  INSERT INTO public.orphan_documents (orphan_id, doc_type, kind, storage_path, verified)
  VALUES (_o3, 'death_certificate', 'death_certificate', 'nn/1', true),
         (_o3, 'guardianship_proof', 'guardianship_proof', 'nn/2', true);
  UPDATE public.orphan_documents SET verified = true WHERE orphan_id = _o3;
  PERFORM public.review_orphan(_o3, 'approved');
  PERFORM pg_temp.settle('اعتماد الملفّ', 1);

  INSERT INTO public.orphan_pending_edits (orphan_id, changes, previous) VALUES (_o3, '{"display_name":"ميسون فؤاد"}', '{}');
  FOREACH _r IN ARRAY ARRAY['"تعديل اسم ريم"', '"اسم لريم"', '"غُيّر إلى ميسون"', '"Reem Fouad Zahrani"']::jsonb[] LOOP
    _ok := false;
    BEGIN PERFORM public.review_orphan_edit(_o3, 'approved', _r #>> '{}');
    EXCEPTION WHEN invalid_parameter_value THEN _ok := SQLERRM = 'note_names_child'; END;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — ملاحظة التعديل قُبلت وفيها اسم الطفل: %', _r; END IF;
  END LOOP;
  PERFORM public.review_orphan_edit(_o3, 'approved', 'طابق الاسم الجديد الوثيقة');
  PERFORM pg_temp.settle('نشر التعديل', 1);
  INSERT INTO public.orphan_pending_edits (orphan_id, changes, previous) VALUES (_o3, '{"city":"جدة"}', '{}');
  PERFORM public.review_orphan_edit(_o3, 'rejected', NULL);
  PERFORM pg_temp.settle('ردّ التعديل', 1);

  -- خروج الطفل: كفالةٌ جارية وطلبٌ لم يكتمل، ثم اقتراح طفلٍ آخر بعد أيام
  -- قفل الملفّ المكفول يُثبَت في مجموعته؛ هنا يُكتب الخروج مباشرةً.
  ALTER TABLE public.orphans DISABLE TRIGGER guard_locked_orphan;
  UPDATE public.orphans SET status = 'archived', exit_reason = 'deceased', exited_at = now() WHERE id = _o1;
  UPDATE public.orphans SET status = 'archived', exit_reason = 'returned_to_family', exited_at = now()
   WHERE id = 'c2a20000-0000-4000-8000-000000000002';
  ALTER TABLE public.orphans ENABLE TRIGGER guard_locked_orphan;
  IF EXISTS (SELECT 1 FROM public.notifications WHERE (title || body) ~ 'توفّي|الحزن|أسرته|رعاية') THEN
    RAISE EXCEPTION 'FAIL — إشعار الخروج يذكر سببه';
  END IF;
  PERFORM pg_temp.settle('خروج الطفل', 2);
  UPDATE public.sponsor_exit_followups SET due_at = now() - interval '1 minute';
  PERFORM public.send_due_exit_followups();
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE link = '/orphans/' || _o3 AND body LIKE '%EUR%') THEN
    RAISE EXCEPTION 'FAIL — المتابعة لم تقترح ملفّاً منتظراً';
  END IF;
  PERFORM pg_temp.settle('المتابعة بعد الخروج', 1);
  RAISE NOTICE 'PASS — كلّ إشعارٍ عن طفلٍ يصل بلا اسمه، بأيّ لغةٍ كُتب';
END $$;

-- حارس الملاحظات: يعرف الاسم بصوره، ولا يرفض كلاماً يشبهه.
DO $$
DECLARE _o UUID := 'c2a20000-0000-4000-8000-000000000002'; _t TEXT;
BEGIN
  FOREACH _t IN ARRAY ARRAY['عبد الله سالم', 'راجعوا ملفّ عبدالله', 'أرسلوا لعبد الله', 'ABDULLAH needs a photo', 'عَبْد الله'] LOOP
    IF NOT public.text_names_child(_t, _o) THEN
      RAISE EXCEPTION 'FAIL — لم يُعرف الاسم في: %', _t;
    END IF;
  END LOOP;
  FOREACH _t IN ARRAY ARRAY['الصورة غير واضحة', 'عبد الرحمن راجع الملفّ', 'الحمد لله اكتمل', '', NULL] LOOP
    IF public.text_names_child(_t, _o) THEN RAISE EXCEPTION 'FAIL — رُفض كلامٌ لا اسم فيه: %', _t; END IF;
  END LOOP;
  RAISE NOTICE 'PASS — الحارس يعرف الاسم بصوره ولا يرفض سواه';
END $$;

-- المسح: دالّةٌ تُشعر أحداً لا تقرأ اسم طفلٍ أصلاً، فلا يبقى لها ما تُلصقه.
-- `review_orphan_edit` تكتب عمود الاسم حين يُنشر التعديل، ولا تقرؤه؛ فيُطرح ذلك السطر وحده.
CREATE FUNCTION pg_temp.naming_notifiers() RETURNS SETOF TEXT LANGUAGE sql AS $$
  SELECT p.proname::text
    FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
     AND p.prosrc ~* '\m(notify|cc_enqueue|notify_sponsorship_watchers)\s*\(|insert\s+into\s+public\.notifications'
     AND replace(p.prosrc, 'display_name = r.display_name', '') ~* 'display_name|full_name|child_name'
$$;
DO $$
DECLARE _bad TEXT;
  -- `announce_payment` وحدها ما زالت تحمل الاسم و«ستصلك تقارير الأثر دورياً»، ويملكها مسار الدفع
  -- (20261230100000). يُحذف هذا الاستثناء بعد دمجه. وبقيّة دوالّ الدفع والتحويل لا تقرأ اسماً اليوم،
  -- فلا تُستثنى: إن قرأته نسخةٌ جديدة منها كُشفت.
  _others CONSTANT TEXT[] := ARRAY['announce_payment'];
BEGIN
  SELECT string_agg(f, ', ') INTO _bad FROM pg_temp.naming_notifiers() f WHERE f <> ALL (_others);
  IF _bad IS NOT NULL THEN RAISE EXCEPTION 'FAIL — دالّةٌ تُشعر وتقرأ اسم طفل: %', _bad; END IF;
  -- ولا تأخذه من دالّةٍ أخرى. المستثنى: حارسٌ يعيد نعم أو لا، واقتراحٌ يؤخذ منه المعرّف والمبلغ (أُثبت أعلاه).
  SELECT string_agg(n.proname || ' من ' || h.proname, ', ') INTO _bad
    FROM pg_proc n JOIN pg_proc h ON h.pronamespace = n.pronamespace AND h.proname <> n.proname
   WHERE n.pronamespace = 'public'::regnamespace AND n.proname <> ALL (_others)
     AND n.prosrc ~* '\m(notify|cc_enqueue|notify_sponsorship_watchers)\s*\(|insert\s+into\s+public\.notifications'
     AND h.prosrc ~* 'display_name|full_name' AND n.prosrc ~ ('\m' || h.proname || '\s*\(')
     AND h.proname NOT IN ('text_names_child', 'suggest_orphans_for_amount');
  IF _bad IS NOT NULL THEN RAISE EXCEPTION 'FAIL — دالّةٌ تُشعر وتأخذ اسم طفل: %', _bad; END IF;
  -- ولا إشعار يعد بتحويلٍ ولا تقريرٍ ولا رسالةٍ لا يرسلها شيء (وقرينه في الواجهة no-transfer-promise.test.ts)
  SELECT string_agg(p.proname, ', ') INTO _bad FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.proname <> ALL (_others)
     AND p.prosrc ~* '\m(notify|cc_enqueue|notify_sponsorship_watchers)\s*\(|insert\s+into\s+public\.notifications'
     AND translate(p.prosrc, 'ًٌٍَُِّْ', '') ~ '[يت]صلك|دورية|دوريا|سنعلمك|سنكتب|نكتب لك|نخبرك|مجدول|خلال أيام';
  IF _bad IS NOT NULL THEN RAISE EXCEPTION 'FAIL — إشعارٌ يعد بما لا يحدث: %', _bad; END IF;
  -- والمسح يرى: دالّةٌ تفعلها تُكشف
  EXECUTE $f$CREATE FUNCTION public.nn_probe(_o uuid) RETURNS uuid LANGUAGE sql AS
    'SELECT public.notify(NULL, ''other'', ''خبر عن '' || display_name) FROM public.orphans WHERE id = _o'$f$;
  IF NOT EXISTS (SELECT 1 FROM pg_temp.naming_notifiers() f WHERE f = 'nn_probe') THEN
    RAISE EXCEPTION 'FAIL — المسح لا يرى دالّةً تُلصق الاسم';
  END IF;
  RAISE NOTICE 'PASS — لا دالّة تُشعر أحداً تقرأ اسم طفل';
END $$;

ROLLBACK;
