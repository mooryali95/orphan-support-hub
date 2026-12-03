-- حدّ مبلغ الضيف بكلّ عملة: 1000 روبية ليست 1000 دولار، فالحدّ الثابت كان يرفض
-- المبالغ المحلية المقترحة (PKR، LKR …). يطابق GUEST_CAPS في src/lib/guest-cap.ts.
-- لا تحويل لمبلغ: حدٌّ مستديرٌ بالعملة نفسها، وغير المذكور يبقى 1000.

CREATE OR REPLACE FUNCTION public.guest_amount_cap(_currency TEXT)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $fn$
  SELECT COALESCE((jsonb_build_object(
    'USD',1000,'EUR',1000,'GBP',800,'CAD',1400,'AUD',1500,'SAR',4000,'AED',4000,
    'QAR',4000,'KWD',300,'BHD',400,'OMR',400,'JOD',700,'EGP',50000,'TRY',35000,
    'MYR',4500,'GHS',15000,'PKR',280000,'LKR',300000,'THB',35000,'XOF',600000,
    'SDG',600000) ->> upper(btrim(COALESCE(_currency, ''))))::NUMERIC, 1000::NUMERIC)
$fn$;

-- الدوال القائمة تفحص guest_amount_cap() قبل معرفة الحدّ بالعملة؛ فيصير الفحص
-- العامّ سقفاً أعلى، والحكم الفعليّ لمشغّلٍ على كلّ إدراج بالعملة المخزّنة.
CREATE OR REPLACE FUNCTION public.guest_amount_cap()
RETURNS NUMERIC LANGUAGE sql IMMUTABLE AS $fn$ SELECT 600000::NUMERIC $fn$;

CREATE OR REPLACE FUNCTION public.guest_supports_cap_check()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF NEW.amount > public.guest_amount_cap(NEW.currency) THEN
    RAISE EXCEPTION 'guest_amount_cap';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_supports_cap_check() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guest_supports_cap ON public.guest_supports;
CREATE TRIGGER guest_supports_cap BEFORE INSERT ON public.guest_supports
  FOR EACH ROW EXECUTE FUNCTION public.guest_supports_cap_check();
