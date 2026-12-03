-- =====================================================================
-- التحصيلات اللاحقة تحمل دولة الكافل ولقطة العرض وطريقة الدفع من أصل الكفالة
-- ---------------------------------------------------------------------
-- قيد التحصيل الشهري التالي (`record_provider_charge` وغيره) كان يُكتب بلا
-- `payer_country` ولا `display_*` ولا `route_method`، فيظهر إيصال الشهر الثاني
-- بلا المقابل المحلي الذي رآه الكافل أول مرة.
--
-- قبل كتابة أيّ دفعةٍ بلا هذه الحقول كلها، تُنسخ من أصل الكفالة:
--   ١) دعم الضيف الذي صارت منه الكفالة (`guest_supports.sponsorship_id`)، وإلا
--   ٢) أوّل دفعةٍ للكفالة تحمل شيئاً منها (جلسة الدفع الأولى للكافل المسجّل).
-- لقطة العرض تُنسخ فقط إن طابق المبلغ والعملة الأصل: هي ما رآه الكافل لذلك المبلغ،
-- ولا يُعاد تحويل كفالةٍ شهرية. دفعةٌ تحمل أيّاً من الحقول تبقى كما كُتبت.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.fill_payment_origin()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _pc TEXT; _pcs TEXT; _rm TEXT; _rv INTEGER; _amt NUMERIC; _cur TEXT;
  _dc TEXT; _da NUMERIC; _dr NUMERIC; _dd DATE; _found BOOLEAN := false;
BEGIN
  IF NEW.sponsorship_id IS NULL OR NEW.payer_country IS NOT NULL OR NEW.route_method IS NOT NULL
     OR NEW.display_currency IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT g.payer_country, g.payer_country_source, g.route_method, g.route_version,
         g.paid_amount, g.paid_currency, g.display_currency, g.display_amount, g.display_rate, g.display_as_of
    INTO _pc, _pcs, _rm, _rv, _amt, _cur, _dc, _da, _dr, _dd
    FROM public.guest_supports g
   WHERE g.sponsorship_id = NEW.sponsorship_id
   ORDER BY g.paid_at NULLS LAST, g.created_at
   LIMIT 1;
  _found := FOUND;

  IF NOT _found THEN
    SELECT p.payer_country, p.payer_country_source, p.route_method, p.route_version,
           p.amount, p.currency, p.display_currency, p.display_amount, p.display_rate, p.display_as_of
      INTO _pc, _pcs, _rm, _rv, _amt, _cur, _dc, _da, _dr, _dd
      FROM public.sponsorship_payments p
     WHERE p.sponsorship_id = NEW.sponsorship_id
       AND (p.payer_country IS NOT NULL OR p.route_method IS NOT NULL OR p.display_currency IS NOT NULL)
     ORDER BY p.created_at
     LIMIT 1;
    _found := FOUND;
  END IF;
  IF NOT _found THEN RETURN NEW; END IF;

  NEW.payer_country := _pc;
  NEW.payer_country_source := _pcs;
  NEW.route_method := _rm;
  NEW.route_version := _rv;
  IF _dc IS NOT NULL AND NEW.currency = _cur AND NEW.amount = _amt THEN
    NEW.display_currency := _dc;
    NEW.display_amount := _da;
    NEW.display_rate := _dr;
    NEW.display_as_of := _dd;
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.fill_payment_origin() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS fill_payment_origin ON public.sponsorship_payments;
CREATE TRIGGER fill_payment_origin BEFORE INSERT ON public.sponsorship_payments
  FOR EACH ROW EXECUTE FUNCTION public.fill_payment_origin();
