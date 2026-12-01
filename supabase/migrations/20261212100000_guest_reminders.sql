-- =====================================================================
-- الدعم بلا حساب، المرحلة ٣: تذكيرا التسجيل ورابط الإيقاف
-- ---------------------------------------------------------------------
-- بعد بريد الإيصال يصل الدافعَ تذكيران على الأكثر، فلا يتجاوز مجموع رسائل
-- الدعم الواحد ثلاثاً:
--   • first_report: أوّل تقريرٍ منشور من مكتبٍ في دولة الدعم بعد الدفع؛
--   • day7: بعد سبعة أيامٍ من الدفع إن لم يُربط.
-- كلاهما يمرّ بطابور `notifications` نفسه، فيتبع حجب بريد المنصّة، ورابطه
-- `/claim` بلا رمز: المُصرِّف يصكّ `#t=` لحظة الإرسال (guest_receipt_mail_token)
-- ويحفظ تجزئته وحدها. لا اسم طفلٍ ولا صورة ولا محتوى تقرير في أيّ رسالة.
--
-- كلّ رسالةٍ للضيف تحمل رابط إيقاف: رمزٌ يُصكّ لحظة الإرسال أيضاً وتُحفظ تجزئته
-- (guest_mail_stop_token). الإيقاف بالبريد لا بالدعم، فيشمل كلّ دعمٍ لاحق.
-- =====================================================================

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS guest_mail TEXT
    CHECK (guest_mail IS NULL OR guest_mail IN ('first_report', 'day7'));
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_guest_mail
  ON public.notifications(entity_id, guest_mail) WHERE guest_mail IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.guest_mail_optouts (
  email TEXT PRIMARY KEY CHECK (email = lower(btrim(email))),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.guest_mail_stop_tokens (
  token_hash TEXT PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.guest_mail_optouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_mail_stop_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guest_mail_optouts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.guest_mail_stop_tokens FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guest_mail_optouts TO service_role;
GRANT ALL ON public.guest_mail_stop_tokens TO service_role;

-- الحدّ: ثلاث رسائل لكلّ دعم، الإيصال منها.
CREATE OR REPLACE FUNCTION public.guest_mail_cap() RETURNS INTEGER
LANGUAGE sql IMMUTABLE AS $$ SELECT 3 $$;

-- يضع التذكيرات المستحقّة في الطابور. يناديه المجدول مع المطابقة الدورية.
-- لا شيء أثناء حجب البريد (فلا يُستهلك تذكيرٌ في رسالةٍ لن تخرج)، ولا شيء
-- لبريدٍ أوقف التذكيرات، ولا شيء بعد ٢٣ يوماً من الدفع (رمز الرابط يصلح ٣٠ يوماً
-- من الدفع، فيبقى للتذكير أسبوعٌ على الأقلّ).
CREATE OR REPLACE FUNCTION public.guest_enqueue_reminders(_limit INTEGER DEFAULT 200)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _held BOOLEAN; _n INTEGER := 0; _r RECORD; _amount TEXT;
BEGIN
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
  IF COALESCE(_held, true) THEN RETURN 0; END IF;

  FOR _r IN
    SELECT g.id, g.paid_amount, g.paid_currency, g.receipt_no, g.payer_email, m.kind
      FROM public.guest_supports g
      CROSS JOIN LATERAL (
        SELECT 'first_report'::text AS kind
         WHERE EXISTS (SELECT 1 FROM public.office_reports r
                         JOIN public.offices o ON o.id = r.office_id
                        WHERE o.country_code = g.country_code
                          AND r.status = 'published'
                          AND r.published_at > g.paid_at)
        UNION ALL
        SELECT 'day7' WHERE g.paid_at <= now() - interval '7 days'
      ) m
     WHERE g.status = 'paid'
       AND g.claimed_by IS NULL
       AND g.payer_email IS NOT NULL
       AND g.paid_at > now() - interval '23 days'
       AND NOT EXISTS (SELECT 1 FROM public.guest_mail_optouts o WHERE o.email = g.payer_email)
       AND NOT EXISTS (SELECT 1 FROM public.notifications n
                        WHERE n.entity_id = g.id AND n.guest_mail = m.kind)
     ORDER BY g.paid_at
     LIMIT GREATEST(_limit, 0)
  LOOP
    -- العدّ داخل الحلقة: تذكيران مستحقّان معاً لا يتجاوزان الحدّ.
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

-- رمز رابط الإيقاف يُصكّ لحظة الإرسال كرمز المطالبة: تُحفظ تجزئته مع البريد.
CREATE OR REPLACE FUNCTION public.guest_mail_stop_token(_notification UUID, _token_hash TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _email TEXT;
BEGIN
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
  SELECT n.recipient_email INTO _email FROM public.notifications n
   WHERE n.id = _notification AND n.user_id IS NULL AND n.entity = 'guest_support'
     AND n.email_state = 'pending' AND n.email_claimed_at IS NOT NULL;
  IF _email IS NULL THEN RETURN false; END IF;
  INSERT INTO public.guest_mail_stop_tokens (token_hash, email)
  VALUES (_token_hash, lower(btrim(_email)))
  ON CONFLICT (token_hash) DO NOTHING;
  RETURN FOUND;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_mail_stop_token(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_mail_stop_token(UUID, TEXT) TO service_role;

-- الإيقاف: يُسجَّل البريد، وما ينتظر في الطابور لهذا البريد من تذكيرات يخرج فوراً.
-- بريد الإيصال الذي سبق لا يُستعاد، وما خرج لا يعود.
CREATE OR REPLACE FUNCTION public.guest_mail_stop(_token_hash TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _email TEXT;
BEGIN
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
  SELECT email INTO _email FROM public.guest_mail_stop_tokens WHERE token_hash = _token_hash;
  IF _email IS NULL THEN RETURN false; END IF;
  INSERT INTO public.guest_mail_optouts (email) VALUES (_email) ON CONFLICT DO NOTHING;
  UPDATE public.notifications
     SET email_state = 'skipped', email_skip_reason = 'guest_stopped'
   WHERE user_id IS NULL AND entity = 'guest_support' AND guest_mail IS NOT NULL
     AND email_state = 'pending' AND lower(recipient_email) = _email;
  RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_mail_stop(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_mail_stop(TEXT) TO service_role;

-- `/claim#t=…`: يعرف الدعم من الرمز وحده، ثم تكمل صفحة الشكر المسار المعتاد.
-- لا يكشف شيئاً غير المعرّف، ولا يُرجع لرمزٍ منتهٍ أو مستعمل أو مقفل.
CREATE OR REPLACE FUNCTION public.guest_claim_resolve(_token_hash TEXT)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT t.guest_support_id FROM public.guest_claim_tokens t
   WHERE _token_hash ~ '^[0-9a-f]{64}$'
     AND t.token_hash = _token_hash
     AND t.used_at IS NULL
     AND t.expires_at > now()
     AND t.attempts < 5
$fn$;
REVOKE ALL ON FUNCTION public.guest_claim_resolve(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_claim_resolve(TEXT) TO service_role;
