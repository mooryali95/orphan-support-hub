-- =====================================================================
-- تذكيرٌ واحد على الأكثر لكل دعم ضيفٍ في تشغيل المطابقة الواحد
-- ---------------------------------------------------------------------
-- كان التشغيل الواحد ينادي `guest_enqueue_reminders` ثم
-- `guest_enqueue_monthly_reminders`، فقد يصل البريدَ نفسه تذكيران في دقيقةٍ واحدة:
-- «أوّل تقرير» و«اليوم السابع» معاً، أو «اليوم السابع» و«قبل الشهر الثاني» معاً.
--
--   • `guest_enqueue_reminders` يختار تذكيراً واحداً لكل دعمٍ في النداء الواحد
--     (أوّل تقريرٍ أولاً، ثم اليوم السابع)، والباقي ينتظر تشغيلاً لاحقاً.
--   • `guest_enqueue_guest_reminders` هو ما تناديه المطابقة: تذكير ما قبل الشهر
--     الثاني أولاً لأنه يسبق المال، ثم التذكيرات الأخرى لما لم يُذكَّر في هذا التشغيل.
--     يُعرف التشغيل بمعاملته: ما كُتب بـ`created_at = now()` كُتب في هذا النداء.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.guest_enqueue_reminders(_limit INTEGER DEFAULT 200)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _held BOOLEAN; _n INTEGER := 0; _r RECORD; _amount TEXT;
  -- داخل `guest_enqueue_guest_reminders` وحدها: لا تذكير ثانٍ لدعمٍ ذُكِّر في التشغيل نفسه.
  _one_run BOOLEAN := COALESCE(NULLIF(current_setting('kahatayn.guest_reminder_run', true), ''), 'off') = 'on';
BEGIN
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
  IF COALESCE(_held, true) THEN RETURN 0; END IF;

  FOR _r IN
    SELECT * FROM (
      SELECT DISTINCT ON (g.id)
             g.id, g.paid_at, g.paid_amount, g.paid_currency, g.receipt_no, g.payer_email, m.kind
        FROM public.guest_supports g
        CROSS JOIN LATERAL (
          SELECT 'first_report'::text AS kind, 1 AS rank
           WHERE EXISTS (SELECT 1 FROM public.office_reports r
                           JOIN public.offices o ON o.id = r.office_id
                          WHERE o.country_code = g.country_code
                            AND r.status = 'published'
                            AND r.published_at > g.paid_at)
             AND g.kind IS DISTINCT FROM 'child_monthly'
          UNION ALL
          SELECT 'day7', 2 WHERE g.paid_at <= now() - interval '7 days'
        ) m
       WHERE g.status = 'paid'
         AND g.claimed_by IS NULL
         AND g.payer_email IS NOT NULL
         AND g.paid_at > now() - interval '23 days'
         AND NOT EXISTS (SELECT 1 FROM public.guest_mail_optouts o WHERE o.email = g.payer_email)
         AND NOT EXISTS (SELECT 1 FROM public.notifications n
                          WHERE n.entity_id = g.id AND n.guest_mail = m.kind)
         AND NOT (_one_run AND EXISTS (
               SELECT 1 FROM public.notifications n
                WHERE n.entity = 'guest_support' AND n.entity_id = g.id
                  AND n.guest_mail IN ('first_report', 'day7', 'before_second')
                  AND n.created_at = now()))
       ORDER BY g.id, m.rank
    ) d
    ORDER BY d.paid_at
    LIMIT GREATEST(_limit, 0)
  LOOP
    IF (SELECT count(*) FROM public.notifications n
         WHERE n.entity = 'guest_support' AND n.entity_id = _r.id AND n.user_id IS NULL)
       >= public.guest_mail_cap() THEN
      CONTINUE;
    END IF;
    _amount := to_char(_r.paid_amount, 'FM999999990.00') || ' ' || _r.paid_currency;
    INSERT INTO public.notifications
      (user_id, recipient_email, recipient_locale, kind, title, body, link, entity, entity_id, guest_mail)
    VALUES (NULL, _r.payer_email, 'ar', 'other',
            CASE _r.kind
              WHEN 'first_report' THEN 'وصل تقريرٌ جديد من الميدان · A new field report is in'
              ELSE 'أثر دعمك ينتظرك · Your impact is waiting' END,
            CASE _r.kind
              WHEN 'first_report' THEN
                'نشر مكتبٌ في البلد الذي دعمته تقريراً جديداً بعد دعمك (إيصال ' || COALESCE(_r.receipt_no, '-')
                || '، ' || _amount || '). سجّل لتقرأه على المنصّة؛ لا نرسل محتواه بالبريد.'
                || E'\n\n'
                || 'An office in the country you supported published a new report after your gift (receipt '
                || COALESCE(_r.receipt_no, '-') || ', ' || _amount || '). Sign up to read it on the platform; we never send its content by email.'
              ELSE
                'مرّ أسبوعٌ على دعمك (إيصال ' || COALESCE(_r.receipt_no, '-') || '، ' || _amount
                || '). سجّل برمزٍ يصل بريدك لترى أثرك وإيصالاتك في مكانٍ واحد. لا حاجة لكلمة مرور.'
                || E'\n\n'
                || 'It has been a week since your gift (receipt ' || COALESCE(_r.receipt_no, '-') || ', ' || _amount
                || '). Sign up with a code sent to your email to see your impact and receipts in one place. No password needed.'
            END,
            '/claim', 'guest_support', _r.id, _r.kind)
    ON CONFLICT DO NOTHING;
    IF FOUND THEN _n := _n + 1; END IF;
  END LOOP;
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_enqueue_reminders(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_enqueue_reminders(INTEGER) TO service_role;

/* تشغيل المطابقة الواحد: تذكير ما قبل الشهر الثاني أولاً، ثم غيره لما لم يُذكَّر. */
CREATE OR REPLACE FUNCTION public.guest_enqueue_guest_reminders(_limit INTEGER DEFAULT 200)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _monthly INTEGER; _other INTEGER;
BEGIN
  _monthly := public.guest_enqueue_monthly_reminders(_limit);
  PERFORM set_config('kahatayn.guest_reminder_run', 'on', true);
  _other := public.guest_enqueue_reminders(_limit);
  PERFORM set_config('kahatayn.guest_reminder_run', 'off', true);
  RETURN jsonb_build_object('monthly', _monthly, 'reminders', _other);
END $fn$;
REVOKE ALL ON FUNCTION public.guest_enqueue_guest_reminders(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_enqueue_guest_reminders(INTEGER) TO service_role;
