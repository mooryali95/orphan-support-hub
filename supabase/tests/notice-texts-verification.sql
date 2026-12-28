-- =====================================================================
-- كيف يُكتب اليوم والشهر في إشعار — إثبات (20261230430000)
-- =====================================================================
-- NT-1 اليوم «5 نوفمبر 2026» (`notice_day`) والشهر «نوفمبر 2026» (`notice_month`)، بيوم الرياض، في كلّ إشعارٍ يذكر موعداً.
-- NT-2 ولا دالّةٌ تكتب إشعاراً تصوغ تاريخاً بيدها: لا `to_char` لتاريخ، ولا عمودَ وقتٍ يُلصق بنصّ. يقرأ الدوالّ من
--      pg_proc، ويُثبت أوّلاً أنّه يمسك الأخطاء الثلاثة التي وُجدت.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql

DO $$
DECLARE _paid UUID; _s UUID; _seen TEXT; _r UUID; _day TEXT; _back TIMESTAMPTZ;
BEGIN
  IF public.notice_day('2026-11-05') IS DISTINCT FROM '5 نوفمبر 2026' OR public.notice_day(NULL) IS NOT NULL OR public.notice_month('2026-11-05') <> 'نوفمبر 2026' THEN
    RAISE EXCEPTION 'FAIL — اليوم أو الشهر يُكتب كذا: % / %', public.notice_day('2026-11-05'), public.notice_month('2026-11-05'); END IF;
  _paid := pg_temp.tf_paid(pg_temp.child(1), 80, 'USD', public.transfer_today() - 3, pg_temp.who('sponsor'));
  SELECT sponsorship_id INTO _s FROM public.sponsorship_payments WHERE id = _paid;
  UPDATE public.sponsorships SET status = 'active', ended_at = NULL WHERE id = _s;
  DELETE FROM public.notifications;
  -- الإيقاف المؤقّت، ثم تقريرٌ يُنشر وآخر يُعاد، ثم الإنهاء بعد آخر شهرٍ مدفوع.
  PERFORM pg_temp.as_user('sponsor', format('sponsor_pause_sponsorship(%L, 2)', _s), 'aal1');
  SELECT paused_until INTO _back FROM public.sponsorships WHERE id = _s;
  UPDATE public.sponsorships SET status = 'active', paused_until = NULL WHERE id = _s;
  INSERT INTO public.progress_reports (orphan_id, org_id, period, summary) VALUES (pg_temp.child(1), pg_temp.org_a(), '2026-10', 'ملخّص') RETURNING id INTO _r;
  PERFORM pg_temp.as_user('plain', format('review_progress_report(%L, %L, NULL)', _r, 'approved'));
  INSERT INTO public.progress_reports (orphan_id, org_id, period, summary) VALUES (pg_temp.child(1), pg_temp.org_a(), '2026-09', 'ملخّص') RETURNING id INTO _r;
  PERFORM pg_temp.as_user('plain', format('review_progress_report(%L, %L, %L)', _r, 'rejected', 'ينقصه الختم'));
  PERFORM pg_temp.as_user('sponsor', format('sponsor_cancel_sponsorship(%L, %L, NULL)', _s, 'financial'), 'aal1');
  SELECT string_agg(concat_ws(' ', title, body), ' | ' ORDER BY created_at, title) INTO _seen FROM public.notifications;
  IF _seen ~ '\d{4}-\d\d' THEN RAISE EXCEPTION 'FAIL — إشعارٌ يكتب التاريخ خاماً: %', _seen; END IF;
  _day := public.notice_day(public.cc_local_day((SELECT cancel_effective_at FROM public.sponsorships WHERE id = _s)));
  IF _seen !~ 'تقرير أكتوبر 2026' OR _seen !~ 'تقرير سبتمبر 2026' OR _seen NOT LIKE '%تبقى الكفالة جاريةً حتى ' || _day || '%' OR _seen NOT LIKE '%تنتهي الكفالة في ' || _day || '%'
     OR _seen NOT LIKE '%' || public.notice_day(public.cc_local_day(_back)) || '%' THEN
    RAISE EXCEPTION 'FAIL — إشعارٌ لا يسمّي يومه أو شهره كما يُقرأ: %', _seen; END IF;
  RAISE NOTICE 'PASS — NT-1: الإيقاف والإنهاء والتقرير تسمّي اليوم والشهر بالكلام';
END $$;

-- ما تصوغه دالّةٌ بيدها من تاريخ. `to_char` للمبالغ مسموحة، و'FMMonth YYYY' للجزء الإنجليزي من رسالة الضيف ذات اللغتين:
-- أسماءُ الشهور فيها إنجليزية دائماً (`TM` وحدها تتبع لغة الخادم).
CREATE FUNCTION pg_temp.raw_dates(_src TEXT) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(m, ' / ') FROM (SELECT regexp_replace(regexp_replace(_src, '--[^\n]*', '', 'g'), 'notice_(day|month)\((?:[^()]|\([^()]*\))*\)', 'X', 'g') AS s) c,
    LATERAL (SELECT x[1] AS m FROM regexp_matches(c.s, '(to_char\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*''[^'']*(?:YY|MM|DD|Mon|Day)[^'']*''\))', 'g') x WHERE x[1] !~ '''FMMonth YYYY'''
      UNION ALL SELECT x[1] FROM regexp_matches(c.s, '(\|\|\s*(?:[a-z_]+\.)?(?:_?[a-z_]*(?:_at|_on|_until|_date|deadline|effective|period|period_start|period_end)|_day|_until|now\(\)|current_date)\M[^|;,\n]{0,30})', 'gi') x) y
$$;
DO $$
DECLARE _bad TEXT; _n INTEGER; _one TEXT;
BEGIN
  -- الأخطاء الثلاثة كما كانت، يمسكها الفحص.
  FOREACH _one IN ARRAY ARRAY['''ينتهي في '' || to_char(_effective AT TIME ZONE ''UTC'', ''YYYY-MM-DD'')', '''نُشر تقرير '' || _period || ''.''', '''حتى '' || s.paused_until::date'] LOOP
    IF pg_temp.raw_dates(_one) IS NULL THEN RAISE EXCEPTION 'FAIL — الفحص لا يمسك: %', _one; END IF;
  END LOOP;
  IF pg_temp.raw_dates('''في '' || public.notice_day(public.cc_local_day(_effective)) || to_char(_a, ''FM9990.00'')') IS NOT NULL THEN RAISE EXCEPTION 'FAIL — الفحص يرفض المكتوب كما ينبغي'; END IF;
  -- الدوالّ التي تكتب إشعاراً أو نصّاً يدخله. رقمُ الإيصال رمزٌ لا تاريخ، وشهرُ بند المال قيمةٌ تقرؤها الشاشة.
  SELECT string_agg(p.proname || ': ' || d, E'\n' ORDER BY p.proname), count(*) INTO _bad, _n FROM pg_proc p, LATERAL pg_temp.raw_dates(replace(replace(p.prosrc,
      'receipt_no = ''G-'' || to_char(COALESCE(_paid_at, now()), ''YYYYMM'')', ''), 'jsonb_build_object(''month'', to_char(n.month, ''YYYY-MM'')', '')) d
   WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc ~ 'notify(_sponsorship_watchers)?\(|cc_enqueue\(|INTO public\.notifications|safeguarding_officer_notice\(' AND d IS NOT NULL;
  IF _bad IS NOT NULL THEN RAISE EXCEPTION E'FAIL — دالّةٌ تكتب إشعاراً وتصوغ تاريخاً بيدها (notice_day وnotice_month):\n%', _bad; END IF;
  RAISE NOTICE 'PASS — NT-2: كلّ دالّةٍ تكتب إشعاراً تأخذ اليوم والشهر من notice_day وnotice_month';
END $$;
ROLLBACK;
