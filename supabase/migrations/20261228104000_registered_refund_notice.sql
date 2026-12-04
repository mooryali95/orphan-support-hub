-- إشعار الردّ للكافل المسجّل (مراجعة الإطلاق: المتوسط ٨، إشعار الدائن)
-- كلّ زيادةٍ في `refunded_amount` أو صيرورة الدفعة `refunded` تُصدر إشعاراً واحداً
-- للكافل عبر `notify()` (فيمرّ من بوابة الإرسال والتعليق والإيقاف)، بالمبلغ المردود
-- وعملته ورقم الدفعة فقط، بلا اسم طفلٍ ولا صورته.

CREATE OR REPLACE FUNCTION public.sponsorship_refund_notice()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _back NUMERIC; _full BOOLEAN;
BEGIN
  _full := NEW.status = 'refunded' AND OLD.status IS DISTINCT FROM 'refunded';
  _back := GREATEST(NEW.refunded_amount - OLD.refunded_amount, 0);
  IF _full AND _back = 0 THEN
    _back := GREATEST(NEW.amount - OLD.refunded_amount, 0);
  END IF;
  IF _back <= 0 AND NOT _full THEN RETURN NEW; END IF;
  PERFORM public.notify(
    NEW.sponsor_id, 'other',
    CASE WHEN _full THEN 'رُدّت دفعتك كاملة' ELSE 'رُدّ جزءٌ من دفعتك' END,
    'المبلغ المردود: ' || to_char(_back, 'FM999999990.00') || ' ' || NEW.currency
      || '. هذا إشعار دائن لدفعتك، ويبقى سجلّها في حسابك.',
    '/account', 'sponsorship_payment', NEW.id);
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.sponsorship_refund_notice() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sponsorship_refund_notice ON public.sponsorship_payments;
CREATE TRIGGER trg_sponsorship_refund_notice
  AFTER UPDATE OF refunded_amount, status ON public.sponsorship_payments
  FOR EACH ROW
  WHEN (NEW.refunded_amount > OLD.refunded_amount
        OR (NEW.status = 'refunded' AND OLD.status IS DISTINCT FROM 'refunded'))
  EXECUTE FUNCTION public.sponsorship_refund_notice();
