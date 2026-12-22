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

-- ملاحظة المراجع عند الملفّ في مساحة جهته، ولا يقرؤها من لا جهة له فيه.
CREATE FUNCTION pg_temp.noted(_orphan UUID, _kind TEXT, _note TEXT) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _row jsonb;
BEGIN
  PERFORM pg_temp.as_user(4);
  SELECT e->'review_notes'->0 INTO _row FROM jsonb_array_elements(public.org_orphans()) e WHERE e->>'id' = _orphan::text;
  IF _row->>'kind' IS DISTINCT FROM _kind OR _row->>'note' IS DISTINCT FROM _note OR _row->>'at' IS NULL THEN
    RAISE EXCEPTION 'FAIL — الإشعار يقول إنّ الملاحظة في مساحة الجهة، وليست فيها: % بدل %', _row, _note;
  END IF;
  PERFORM pg_temp.as_user(2);
  IF public.org_orphans() <> '[]'::jsonb THEN RAISE EXCEPTION 'FAIL — قرأها من لا جهة له'; END IF;
END $$;

DO $$
DECLARE _id UUID; _ok BOOLEAN; _o1 CONSTANT UUID := 'c2a20000-0000-4000-8000-000000000001';
        _t TEXT;
        -- اسمه، واسم أبيه وحده، ولقبه في الملفّ، وبحرفٍ لاتيني بتهجئةٍ أخرى، واسم التدليل: لا فاحص يعرفها كلّها.
        _names CONSTANT TEXT[] := ARRAY['اكتبوا عن دراسة يوسف', 'اكتبوا اسم مدرسة الحدّاد وصفّه', 'Yousef''s school name is missing',
                                        'صورة هوية ريم غير واضحة', 'صورة الزهراني غير واضحة', 'يا ريّومة'];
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
  -- ملاحظة المراجع لا تخرج في الإشعار أبداً، بأيّ كتابةٍ سمّت الطفل؛ والإشعار يقول أين هي، وهي هناك.
  FOREACH _t IN ARRAY _names LOOP
    PERFORM pg_temp.as_user(1);
    PERFORM public.review_progress_report(_id, 'rejected', _t);
    IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = 'c2a00000-0000-4000-8000-000000000004'
                    AND title = 'أُعيد تقرير' AND body = 'السبب مكتوب في مساحة الجهة.' AND link = '/org') THEN
      RAISE EXCEPTION 'FAIL — إشعار إعادة التقرير يحمل ملاحظة المراجع أو لا يدلّ عليها: %', _t;
    END IF;
    PERFORM pg_temp.settle('إعادة التقرير', 1);
    PERFORM pg_temp.noted(_o1, 'report_returned', _t);
  END LOOP;
  PERFORM pg_temp.as_user(1);
  BEGIN PERFORM public.review_progress_report(_id, 'rejected', '   '); _ok := false;
  EXCEPTION WHEN invalid_parameter_value THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — أُعيد تقريرٌ بلا سببٍ والإشعار يقول إنّه مكتوب'; END IF;
  PERFORM public.review_progress_report(_id, 'approved', NULL);
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE title = 'تقرير جديد عن طفل تكفله'
                  AND link = '/sponsorships/c2a30000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL — إشعار التقرير لا يدلّ الكافل على كفالته';
  END IF;
  PERFORM pg_temp.settle('نشر التقرير', 1);

  -- قرار الملفّ والتعديل: للجهة برمز الملفّ، والسبب في مساحتها وحدها.
  FOREACH _t IN ARRAY _names LOOP
    PERFORM pg_temp.as_user(1);
    PERFORM public.review_orphan(_o3, 'rejected', 'documents_missing', _t);
    IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE title = 'أُعيد الملفّ NNC-3' AND body = 'السبب مكتوب في مساحة الجهة.') THEN
      RAISE EXCEPTION 'FAIL — إشعار إعادة الملفّ يحمل السبب أو لا يدلّ عليه: %', _t;
    END IF;
    PERFORM pg_temp.settle('إعادة الملفّ', 1);
    PERFORM pg_temp.as_user(4);
    IF (SELECT e->>'rejection_reason' FROM jsonb_array_elements(public.org_orphans()) e WHERE e->>'id' = _o3::text) IS DISTINCT FROM _t THEN
      RAISE EXCEPTION 'FAIL — سبب إعادة الملفّ ليس في مساحة الجهة: %', _t;
    END IF;
  END LOOP;
  PERFORM pg_temp.as_user(1);
  INSERT INTO public.orphan_documents (orphan_id, doc_type, kind, storage_path, verified)
  VALUES (_o3, 'death_certificate', 'death_certificate', 'nn/1', true),
         (_o3, 'guardianship_proof', 'guardianship_proof', 'nn/2', true);
  UPDATE public.orphan_documents SET verified = true WHERE orphan_id = _o3;
  PERFORM public.review_orphan(_o3, 'approved');
  PERFORM pg_temp.settle('اعتماد الملفّ', 1);

  INSERT INTO public.orphan_pending_edits (orphan_id, changes, previous) VALUES (_o3, '{"display_name":"ميسون فؤاد"}', '{}');
  PERFORM public.review_orphan_edit(_o3, 'approved', NULL);
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE title = 'نُشر تعديل الملفّ NNC-3' AND body = 'راجعت الإدارة التعديل ونشرته.') THEN
    RAISE EXCEPTION 'FAIL — تعديلٌ بلا ملاحظةٍ يدلّ على ملاحظة';
  END IF;
  PERFORM pg_temp.settle('نشر التعديل', 1);
  FOR _t, _ok IN SELECT v, n % 2 = 1 FROM unnest(_names || ARRAY['غُيّر إلى ميسون', 'طابق الاسم الجديد الوثيقة']) WITH ORDINALITY x(v, n) LOOP
    INSERT INTO public.orphan_pending_edits (orphan_id, changes, previous) VALUES (_o3, '{"city":"جدة"}', '{}');
    PERFORM pg_temp.as_user(1);
    PERFORM public.review_orphan_edit(_o3, CASE WHEN _ok THEN 'approved' ELSE 'rejected' END, _t);
    IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE title LIKE '%NNC-3' AND body = CASE WHEN _ok
         THEN 'راجعت الإدارة التعديل ونشرته. وملاحظتها مكتوبة في مساحة الجهة.'
         ELSE 'راجعت الإدارة التعديل ولم تنشره، وبقي الملفّ كما كان. وملاحظتها مكتوبة في مساحة الجهة.' END) THEN
      RAISE EXCEPTION 'FAIL — إشعار التعديل يحمل الملاحظة أو لا يدلّ عليها: %', _t;
    END IF;
    PERFORM pg_temp.settle('قرار التعديل', 1);
    PERFORM pg_temp.noted(_o3, CASE WHEN _ok THEN 'edit_approved' ELSE 'edit_rejected' END, _t);
    UPDATE public.audit_log SET created_at = created_at - interval '1 minute' WHERE entity_id = _o3;
  END LOOP;

  -- وإيقاف الجهة نفسها: سببه قد يذكر طفلاً، وصفحتها تعرضه من سجلّ تحقّقها.
  PERFORM pg_temp.as_user(1);
  PERFORM public.review_organization('c2a10000-0000-4000-8000-000000000001', 'suspended', _names[1]);
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE kind = 'organization_rejected' AND body = 'يُرجى التواصل مع الإدارة.') THEN
    RAISE EXCEPTION 'FAIL — جهةٌ بلا سجلّ تحقّق يُقال لها إنّ السبب في صفحتها';
  END IF;
  PERFORM pg_temp.settle('إيقاف جهةٍ بلا سجلّ', 1);
  INSERT INTO public.care_org_kyc (org_id, legal_name, registration_number, country_code, address, legal_rep_name, contact_phone)
  VALUES ('c2a10000-0000-4000-8000-000000000001', 'جهة الإشعار', 'NN-0001', 'SD', 'الخرطوم، شارع واحد', 'ممثّل', '+249000000');
  FOREACH _t IN ARRAY _names LOOP
    PERFORM public.review_organization('c2a10000-0000-4000-8000-000000000001', 'suspended', _t);
    IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE kind = 'organization_rejected' AND body = 'السبب مكتوب في مساحة الجهة.')
       OR (SELECT decision_note FROM public.care_org_kyc WHERE org_id = 'c2a10000-0000-4000-8000-000000000001') IS DISTINCT FROM _t THEN
      RAISE EXCEPTION 'FAIL — إشعار إيقاف الجهة يحمل السبب أو لا يدلّ عليه: %', _t;
    END IF;
    PERFORM pg_temp.settle('إيقاف الجهة', 1);
  END LOOP;
  UPDATE public.care_organizations SET status = 'approved' WHERE id = 'c2a10000-0000-4000-8000-000000000001';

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
  -- لا استثناء: كلّ دالّةٍ تُشعر تُفحص.
BEGIN
  SELECT string_agg(f, ', ') INTO _bad FROM pg_temp.naming_notifiers() f;
  IF _bad IS NOT NULL THEN RAISE EXCEPTION 'FAIL — دالّةٌ تُشعر وتقرأ اسم طفل: %', _bad; END IF;
  -- ولا تأخذه من دالّةٍ أخرى. المستثنى: اقتراحٌ يؤخذ منه المعرّف والمبلغ (أُثبت أعلاه).
  SELECT string_agg(n.proname || ' من ' || h.proname, ', ') INTO _bad
    FROM pg_proc n JOIN pg_proc h ON h.pronamespace = n.pronamespace AND h.proname <> n.proname
   WHERE n.pronamespace = 'public'::regnamespace
     AND n.prosrc ~* '\m(notify|cc_enqueue|notify_sponsorship_watchers)\s*\(|insert\s+into\s+public\.notifications'
     AND h.prosrc ~* 'display_name|full_name' AND n.prosrc ~ ('\m' || h.proname || '\s*\(')
     AND h.proname <> 'suggest_orphans_for_amount';
  IF _bad IS NOT NULL THEN RAISE EXCEPTION 'FAIL — دالّةٌ تُشعر وتأخذ اسم طفل: %', _bad; END IF;
  -- ولا إشعار ينقل ما كتبه إنسانٌ بيده في قرار: لا `_note` ولا `_reason` ولا عمودهما في نداء إشعار.
  -- المستثنى: سبب الكافل رمزٌ من قائمة، تُكتب جملته في الدالّة.
  SELECT string_agg(DISTINCT p.proname, ', ') INTO _bad FROM pg_proc p,
         regexp_matches(p.prosrc, '\m(?:notify|cc_enqueue|notify_sponsorship_watchers)\s*\([^;]*;', 'gi') m(call)
   WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.proname <> 'sponsor_cancel_sponsorship'
     AND m.call[1] ~* '_note\M|_reason\M|\mnotes?\M|\mreason\M';
  IF _bad IS NOT NULL THEN RAISE EXCEPTION 'FAIL — إشعارٌ ينقل ملاحظةً كُتبت بيد: %', _bad; END IF;
  -- ولا إشعار يعد بتحويلٍ ولا تقريرٍ ولا رسالةٍ لا يرسلها شيء (وقرينه في الواجهة no-transfer-promise.test.ts)
  SELECT string_agg(p.proname, ', ') INTO _bad FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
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
