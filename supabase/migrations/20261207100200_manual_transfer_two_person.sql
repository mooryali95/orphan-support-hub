-- =====================================================================
-- LB-TRANSFER: تأكيد التحويل البنكي بشخصين
-- ---------------------------------------------------------------------
-- كان مديرٌ واحد يُدخل ما في كشف البنك ويفعّل الكفالة في الخطوة نفسها.
-- الآن `confirm_manual_transfer` بتوقيعه نفسه يمرّ مرّتين:
--   • المرّة الأولى تُسجّل المطابقة في `manual_transfer_recordings`
--     (من سجّل ومتى وبماذا) وتكتب الأثر، ولا تفعّل شيئاً.
--   • المرّة الثانية من شخصٍ غير المسجِّل، بالمبلغ والعملة وتاريخ القيد
--     والمرجع أنفسها، تفعّل الكفالة وتحفظ المسجِّل والمؤكِّد معاً.
-- المدير ليس مستثنى: من سجّل لا يؤكّد، وإن كان مديراً.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.manual_transfer_recordings (
  sponsorship_id   UUID PRIMARY KEY REFERENCES public.sponsorships(id) ON DELETE CASCADE,
  received_amount  NUMERIC(12,2) NOT NULL CHECK (received_amount > 0),
  currency         TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  value_date       DATE NOT NULL,
  bank_reference   TEXT NOT NULL CHECK (length(btrim(bank_reference)) BETWEEN 3 AND 120),
  accept_mismatch  BOOLEAN NOT NULL DEFAULT false,
  note             TEXT,
  recorded_by      UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recorded_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.manual_transfer_recordings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.manual_transfer_recordings FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.manual_transfer_recordings TO service_role;

ALTER TABLE public.manual_transfer_reconciliations
  ADD COLUMN IF NOT EXISTS recorded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.confirm_manual_transfer(
  _sponsorship UUID, _received_amount NUMERIC, _currency TEXT, _value_date DATE,
  _bank_reference TEXT, _accept_mismatch BOOLEAN DEFAULT false, _note TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _s        public.sponsorships%ROWTYPE;
  _cur      TEXT := upper(btrim(COALESCE(_currency, '')));
  _ref      TEXT := btrim(COALESCE(_bank_reference, ''));
  _mismatch BOOLEAN;
  _fee_pct  NUMERIC;
  _fee      NUMERIC(12,2);
  _payment  UUID;
  _rec      public.manual_transfer_recordings%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'confirm_manual_transfer: not authorised' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO _s FROM public.sponsorships WHERE id = _sponsorship FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'confirm_manual_transfer: no sponsorship %', _sponsorship USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.awaits_manual_transfer(_sponsorship) THEN
    RAISE EXCEPTION 'confirm_manual_transfer: sponsorship is not awaiting a bank transfer (%)', _s.status
      USING ERRCODE = '55000';
  END IF;

  -- لا تفعيل بلا ما وصل فعلاً: المبلغ وعملته وتاريخ القيد والمرجع.
  IF _received_amount IS NULL OR _received_amount <= 0 THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the received amount is required' USING ERRCODE = '22023';
  END IF;
  IF _cur !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the received currency is required' USING ERRCODE = '22023';
  END IF;
  IF _value_date IS NULL OR _value_date > current_date
     OR _value_date < (_s.created_at AT TIME ZONE 'UTC')::date - 7 THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the value date must fall between the pledge and today'
      USING ERRCODE = '22023';
  END IF;
  IF length(_ref) < 3 THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the bank reference is required' USING ERRCODE = '22023';
  END IF;
  -- عملةٌ أخرى ليست «فرقاً»: هي تحويلٌ لا يُقيَّد على هذه الكفالة.
  IF _cur <> _s.currency THEN
    RAISE EXCEPTION 'confirm_manual_transfer: received % but the sponsorship is in %', _cur, _s.currency
      USING ERRCODE = '22023';
  END IF;
  _mismatch := _received_amount <> _s.amount;
  IF _mismatch AND (NOT COALESCE(_accept_mismatch, false) OR length(btrim(COALESCE(_note, ''))) < 3) THEN
    RAISE EXCEPTION 'confirm_manual_transfer: received % but expected % — confirm the difference with a note',
      _received_amount, _s.amount USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.manual_transfer_reconciliations
              WHERE lower(btrim(bank_reference)) = lower(_ref)) THEN
    RAISE EXCEPTION 'confirm_manual_transfer: bank reference % is already reconciled', _ref
      USING ERRCODE = '23505';
  END IF;

  -- شخصان لا شخص (LB-TRANSFER): الأوّل يُسجّل ما في كشف البنك، والثاني
  -- يؤكّد بالقيم نفسها. المدير ليس مستثنى: من سجّل لا يؤكّد.
  SELECT * INTO _rec FROM public.manual_transfer_recordings
   WHERE sponsorship_id = _sponsorship FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.manual_transfer_recordings
      (sponsorship_id, received_amount, currency, value_date, bank_reference,
       accept_mismatch, note, recorded_by)
    VALUES (_sponsorship, _received_amount, _cur, _value_date, _ref,
            COALESCE(_accept_mismatch, false), NULLIF(btrim(COALESCE(_note, '')), ''), auth.uid());
    PERFORM public.write_audit('payment.manual_recorded', 'sponsorship', _sponsorship,
      jsonb_build_object('received', _received_amount, 'currency', _cur,
                         'value_date', _value_date, 'bank_reference', _ref,
                         'mismatch', _mismatch, 'note', _note));
    RETURN jsonb_build_object('state', 'recorded', 'mismatch', _mismatch);
  END IF;
  IF _rec.recorded_by IS NOT DISTINCT FROM auth.uid() OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the recorder cannot confirm their own transfer'
      USING ERRCODE = '42501', HINT = 'second_approver_required';
  END IF;
  IF _rec.received_amount <> _received_amount OR _rec.currency <> _cur
     OR _rec.value_date <> _value_date OR lower(_rec.bank_reference) <> lower(_ref) THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the confirmation does not match the recorded transfer'
      USING ERRCODE = '22000';
  END IF;

  SELECT fee_percent INTO _fee_pct FROM public.platform_settings WHERE id;
  _fee := round(_received_amount * COALESCE(_fee_pct, 0) / 100, 2);

  -- الدفعة المعلّقة التي أنشأها «ادفع بتحويل» تصير هي المدفوعة.
  SELECT id INTO _payment FROM public.sponsorship_payments
   WHERE sponsorship_id = _sponsorship AND status = 'pending'
     AND COALESCE(provider, 'manual') = 'manual'
   ORDER BY created_at DESC LIMIT 1;

  IF _payment IS NOT NULL THEN
    UPDATE public.sponsorship_payments
       SET status = 'paid', amount = _received_amount, currency = _cur, provider = 'manual',
           provider_ref = _ref, fee_amount = _fee, net_amount = _received_amount - _fee,
           paid_at = _value_date::timestamptz
     WHERE id = _payment;
  ELSE
    INSERT INTO public.sponsorship_payments
      (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_ref,
       fee_amount, net_amount, paid_at)
    VALUES (_sponsorship, _s.sponsor_id, _received_amount, _cur, 'paid', 'manual', _ref,
            _fee, _received_amount - _fee, _value_date::timestamptz)
    RETURNING id INTO _payment;
  END IF;

  UPDATE public.sponsorships
     SET status = 'active', provider = 'manual', started_at = _value_date::timestamptz
   WHERE id = _sponsorship;

  INSERT INTO public.manual_transfer_reconciliations
    (sponsorship_id, payment_id, expected_amount, received_amount, currency, value_date,
     bank_reference, amount_mismatch, note, confirmed_by, recorded_by)
  VALUES (_sponsorship, _payment, _s.amount, _received_amount, _cur, _value_date, _ref,
          _mismatch, COALESCE(NULLIF(btrim(COALESCE(_note, '')), ''), _rec.note), auth.uid(),
          _rec.recorded_by);

  DELETE FROM public.manual_transfer_recordings WHERE sponsorship_id = _sponsorship;

  PERFORM public.write_audit('payment.manual_confirmed', 'sponsorship', _sponsorship,
    jsonb_build_object('payment', _payment, 'expected', _s.amount, 'received', _received_amount,
                       'currency', _cur, 'value_date', _value_date, 'bank_reference', _ref,
                       'mismatch', _mismatch, 'note', _note, 'recorded_by', _rec.recorded_by));

  PERFORM public.announce_payment(_sponsorship, true, _received_amount, _cur);

  RETURN jsonb_build_object('state', 'confirmed', 'payment_id', _payment, 'mismatch', _mismatch);
END $fn$;
REVOKE ALL ON FUNCTION public.confirm_manual_transfer(UUID, NUMERIC, TEXT, DATE, TEXT, BOOLEAN, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_manual_transfer(UUID, NUMERIC, TEXT, DATE, TEXT, BOOLEAN, TEXT)
  TO authenticated;
