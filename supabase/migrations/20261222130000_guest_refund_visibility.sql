-- =====================================================================
-- الردّ للضيف: يراه في إيصاله، ويصله بريدٌ واحدٌ لكلّ حدث ردّ
--
-- ١) `public_guest_receipt` يُعيد `refunded_amount` و`refund_state`
--    (none | partial | full)، فتقول صفحة الشكر ما رُدّ وما بقي.
--    و`receipt_emailed` لا يحسب بريد الردّ: لا يَعِد النصّ بإيصالٍ لم يُرسل.
-- ٢) بريد إشعار الردّ عبر طابور `notifications`: مرّةً لكلّ حدث ردّ (مفتاحه
--    المبلغ المردود بعده ونوعه)، بلا طفلٍ ولا اسمٍ ولا صورة، ولا شيء أثناء حجب
--    البريد، ولا لبريدٍ في `guest_mail_optouts`. رسالةُ مالٍ لا تذكير: لا يمنعها
--    حدّ الرسائل الثلاث، لكنّها تُحسب فيه فتقلّ التذكيرات بعدها لا تزيد.
-- =====================================================================

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_guest_mail_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_guest_mail_check
  CHECK (guest_mail IS NULL OR guest_mail IN ('first_report', 'day7', 'before_second', 'refund'));

-- مفتاح حدث الردّ: تفرّدٌ لكلّ حدث، لا لكلّ دعم.
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS guest_mail_key TEXT;
DROP INDEX IF EXISTS public.uq_notifications_guest_mail;
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_guest_mail
  ON public.notifications(entity_id, guest_mail)
  WHERE guest_mail IS NOT NULL AND guest_mail <> 'refund';
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_guest_refund
  ON public.notifications(entity_id, guest_mail_key)
  WHERE guest_mail = 'refund';

-- ---------------------------------------------------------------------
-- ١) الإيصال: حالة الردّ ومبلغه
-- ---------------------------------------------------------------------
DO $do$ BEGIN
  IF to_regprocedure('public.public_guest_receipt_monthly(uuid, text)') IS NULL THEN
    ALTER FUNCTION public.public_guest_receipt(UUID, TEXT) RENAME TO public_guest_receipt_monthly;
  END IF;
END $do$;
REVOKE ALL ON FUNCTION public.public_guest_receipt_monthly(UUID, TEXT)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.public_guest_receipt(_guest UUID, _token_hash TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _r JSONB; _g public.guest_supports; _held BOOLEAN;
BEGIN
  _r := public.public_guest_receipt_monthly(_guest, _token_hash);
  IF _r IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
  RETURN _r || jsonb_build_object(
    'refunded_amount', _g.refunded_amount,
    'refund_state', CASE
      WHEN _g.status = 'refunded' THEN 'full'
      WHEN _g.refunded_amount > 0 THEN 'partial'
      ELSE 'none' END,
    'receipt_emailed', NOT COALESCE(_held, true) AND EXISTS (
      SELECT 1 FROM public.notifications n
       WHERE n.entity = 'guest_support' AND n.entity_id = _guest AND n.user_id IS NULL
         AND n.guest_mail IS DISTINCT FROM 'refund'
         AND n.email_state IN ('pending', 'sent')));
END $fn$;
REVOKE ALL ON FUNCTION public.public_guest_receipt(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_guest_receipt(UUID, TEXT) TO service_role;

-- ---------------------------------------------------------------------
-- ٢) بريد الردّ: محفَّزٌ بتغيّر المبلغ المردود أو الحالة إلى مردود
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guest_refund_notice()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _held BOOLEAN; _full BOOLEAN; _cur TEXT; _back TEXT; _left TEXT; _ar TEXT; _en TEXT;
BEGIN
  IF NOT (NEW.refunded_amount > OLD.refunded_amount
          OR (NEW.status = 'refunded' AND OLD.status IS DISTINCT FROM 'refunded')) THEN
    RETURN NEW;
  END IF;
  -- لم يُدفع شيءٌ بعد (ردٌّ سبق النجاح) أو لا بريد: لا رسالة.
  IF NEW.paid_at IS NULL OR NEW.payer_email IS NULL THEN RETURN NEW; END IF;
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
  IF COALESCE(_held, true) THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.guest_mail_optouts o
              WHERE o.email = lower(btrim(NEW.payer_email))) THEN
    RETURN NEW;
  END IF;

  _full := NEW.status = 'refunded';
  _cur := COALESCE(NEW.paid_currency, NEW.currency);
  _back := to_char(NEW.refunded_amount - CASE WHEN _full THEN 0 ELSE OLD.refunded_amount END,
                   'FM999999990.00') || ' ' || _cur;
  IF _full THEN
    _back := to_char(NEW.refunded_amount, 'FM999999990.00') || ' ' || _cur;
    _ar := 'رددنا إليك دفعتك كاملة (' || _back || '، إيصال ' || COALESCE(NEW.receipt_no, '-')
           || '). انتهى هذا الدعم ولن نحصّل عنه شيئاً. يصل المبلغ حسابك بحسب مزوّد الدفع ومصرفك.';
    _en := 'We refunded your payment in full (' || _back || ', receipt ' || COALESCE(NEW.receipt_no, '-')
           || '). This support has ended and nothing more will be charged for it. The money reaches your account on your payment provider''s and bank''s timing.';
  ELSE
    _left := to_char(COALESCE(NEW.paid_amount, NEW.amount) - NEW.refunded_amount, 'FM999999990.00')
             || ' ' || _cur;
    _ar := 'رددنا إليك جزءاً من دفعتك (' || _back || '، إيصال ' || COALESCE(NEW.receipt_no, '-')
           || '). يبقى ' || _left || ' دعماً قائماً. يصل المبلغ حسابك بحسب مزوّد الدفع ومصرفك.';
    _en := 'We refunded part of your payment (' || _back || ', receipt ' || COALESCE(NEW.receipt_no, '-')
           || '). ' || _left || ' stays as active support. The money reaches your account on your payment provider''s and bank''s timing.';
  END IF;

  INSERT INTO public.notifications
    (user_id, recipient_email, recipient_locale, kind, title, body, link, entity, entity_id,
     guest_mail, guest_mail_key)
  VALUES (NULL, NEW.payer_email, 'ar', 'other',
          CASE WHEN _full THEN 'رُدّت دفعتك · Your payment was refunded'
               ELSE 'رُدّ جزءٌ من دفعتك · Part of your payment was refunded' END,
          _ar || E'\n\n' || _en,
          '/support/thanks?g=' || NEW.id::text, 'guest_support', NEW.id,
          'refund', 'refund:' || to_char(NEW.refunded_amount, 'FM999999990.00')
                    || ':' || CASE WHEN _full THEN 'full' ELSE 'partial' END)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_refund_notice() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guest_refund_notice ON public.guest_supports;
CREATE TRIGGER trg_guest_refund_notice
  AFTER UPDATE OF refunded_amount, status ON public.guest_supports
  FOR EACH ROW EXECUTE FUNCTION public.guest_refund_notice();
