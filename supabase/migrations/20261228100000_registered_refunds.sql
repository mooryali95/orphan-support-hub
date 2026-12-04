-- الردّ والمنازعة على الكفالات المسجّلة (مراجعة الإطلاق: المانعان ١ و٢، والمتوسط ٨)
-- * الردّ الجزئيّ يُسجَّل في `refunded_amount` ولا يجعل الدفعة مردودة، ولا يُغلق بنود المال.
-- * الردّ الكامل (أو بلا مبلغ) وحده يجعلها `refunded` ويُغلق بند التحصيل المتأخّر.
-- * ردٌّ أو منازعةٌ لا تطابق دفعةً تفتح بنداً (`refund_unmatched` / `dispute_unmatched`) بدل الصمت.
-- * المنازعة تحفظ الحالة قبلها، و`dispute_won` يعيدها (يسجّله مشرفٌ بملاحظة).

ALTER TABLE public.sponsorship_payments
  ADD COLUMN IF NOT EXISTS refunded_amount NUMERIC(12,2) NOT NULL DEFAULT 0
    CHECK (refunded_amount >= 0),
  ADD COLUMN IF NOT EXISTS status_before_dispute public.payment_status;

ALTER TABLE public.money_issues DROP CONSTRAINT IF EXISTS money_issues_kind_check;
ALTER TABLE public.money_issues ADD CONSTRAINT money_issues_kind_check CHECK (kind IN
  ('charge_after_end', 'currency_mismatch', 'amount_mismatch', 'provider_cancel_failed',
   'child_exit', 'refund_unmatched', 'dispute_unmatched'));

DROP FUNCTION IF EXISTS public.mark_provider_payment(UUID, TEXT, TEXT, TEXT, TEXT);
CREATE FUNCTION public.mark_provider_payment(
  _sponsorship UUID, _provider TEXT, _payment_ref TEXT, _checkout_id TEXT, _status TEXT,
  _amount NUMERIC DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _p public.sponsorship_payments%ROWTYPE; _issues INTEGER := 0; _full BOOLEAN := false;
        _total NUMERIC; _ref TEXT := COALESCE(NULLIF(_payment_ref, ''), NULLIF(_checkout_id, ''));
BEGIN
  IF _status NOT IN ('refunded', 'disputed', 'dispute_won') THEN
    RAISE EXCEPTION 'mark_provider_payment: unknown status %', _status USING ERRCODE = '22023';
  END IF;
  IF _amount IS NOT NULL AND _amount <= 0 THEN
    RAISE EXCEPTION 'mark_provider_payment: invalid amount' USING ERRCODE = '22023';
  END IF;
  IF NULLIF(_payment_ref, '') IS NOT NULL THEN
    SELECT * INTO _p FROM public.sponsorship_payments
     WHERE sponsorship_id = _sponsorship AND provider_payment_id = _payment_ref
     ORDER BY created_at LIMIT 1 FOR UPDATE;
  END IF;
  IF _p.id IS NULL AND NULLIF(_checkout_id, '') IS NOT NULL THEN
    SELECT * INTO _p FROM public.sponsorship_payments
     WHERE sponsorship_id = _sponsorship AND provider_ref = _checkout_id
     ORDER BY created_at LIMIT 1 FOR UPDATE;
  END IF;

  IF _p.id IS NULL THEN
    IF _status = 'dispute_won' THEN
      RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'ignored');
    END IF;
    -- تحصيلٌ رُفض فلم يُقيَّد (بندٌ مفتوح): ردّه الكامل يُغلق بنده ولا يفتح غيره.
    IF _status = 'refunded' AND _amount IS NULL AND NULLIF(_payment_ref, '') IS NOT NULL THEN
      UPDATE public.money_issues
         SET status = 'resolved', resolved_at = now(),
             resolution_note = 'ردّ المزوّد المبلغ كاملاً (حدث refund)'
       WHERE provider = _provider AND provider_payment_id = _payment_ref
         AND kind IN ('charge_after_end', 'currency_mismatch') AND status = 'open';
      GET DIAGNOSTICS _issues = ROW_COUNT;
      IF _issues > 0 THEN
        RETURN jsonb_build_object('payments', 0, 'issues_resolved', _issues, 'outcome', 'issue_refunded');
      END IF;
    END IF;
    INSERT INTO public.money_issues (kind, sponsorship_id, amount, provider, provider_payment_id, detail)
    VALUES (CASE WHEN _status = 'refunded' THEN 'refund_unmatched' ELSE 'dispute_unmatched' END,
            (SELECT id FROM public.sponsorships WHERE id = _sponsorship), _amount, _provider, _ref,
            jsonb_build_object('payment_ref', _payment_ref, 'checkout_id', _checkout_id))
    ON CONFLICT (provider, provider_payment_id, kind) WHERE provider_payment_id IS NOT NULL DO NOTHING;
    RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'unmatched');
  END IF;

  IF _status = 'dispute_won' THEN
    IF _p.status <> 'disputed' THEN
      RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'ignored');
    END IF;
    UPDATE public.sponsorship_payments
       SET status = COALESCE(status_before_dispute, 'paid'), status_before_dispute = NULL
     WHERE id = _p.id;
    RETURN jsonb_build_object('payments', 1, 'issues_resolved', 0, 'outcome', 'restored');
  END IF;

  IF _status = 'disputed' THEN
    IF _p.status IN ('disputed', 'refunded') THEN
      RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'ignored');
    END IF;
    UPDATE public.sponsorship_payments SET status = 'disputed', status_before_dispute = _p.status
     WHERE id = _p.id;
    RETURN jsonb_build_object('payments', 1, 'issues_resolved', 0, 'outcome', 'disputed');
  END IF;

  -- refunded
  IF _p.status = 'refunded' THEN
    RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'ignored');
  END IF;
  _total := LEAST(_p.amount, _p.refunded_amount + COALESCE(_amount, _p.amount));
  _full := _amount IS NULL OR _total >= _p.amount;
  UPDATE public.sponsorship_payments
     SET refunded_amount = CASE WHEN _full THEN amount ELSE _total END,
         status = CASE WHEN _full THEN 'refunded'::public.payment_status ELSE status END,
         status_before_dispute = CASE WHEN _full THEN NULL ELSE status_before_dispute END
   WHERE id = _p.id;
  IF _full AND _ref IS NOT NULL THEN
    UPDATE public.money_issues
       SET status = 'resolved', resolved_at = now(),
           resolution_note = 'ردّ المزوّد المبلغ كاملاً (حدث refund)'
     WHERE provider = _provider AND provider_payment_id IN (_payment_ref, _p.provider_payment_id)
       AND kind IN ('charge_after_end', 'currency_mismatch') AND status = 'open';
    GET DIAGNOSTICS _issues = ROW_COUNT;
  END IF;
  RETURN jsonb_build_object('payments', 1, 'issues_resolved', _issues,
    'outcome', CASE WHEN _full THEN 'refunded' ELSE 'partial' END,
    'refunded_amount', CASE WHEN _full THEN _p.amount ELSE _total END);
END $fn$;
REVOKE ALL ON FUNCTION public.mark_provider_payment(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_provider_payment(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC) TO service_role;

-- المزوّد لا يرسل حدثاً لمنازعةٍ كسبناها: يسجّلها مشرفٌ بملاحظة، وتُدقَّق.
CREATE OR REPLACE FUNCTION public.admin_sponsorship_dispute_won(_payment UUID, _note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _n TEXT := btrim(COALESCE(_note, '')); _p public.sponsorship_payments%ROWTYPE; _r JSONB;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF length(_n) < 3 OR length(_n) > 1000 THEN
    RAISE EXCEPTION 'admin_sponsorship_dispute_won: a note says what was done' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _p FROM public.sponsorship_payments WHERE id = _payment FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'payment_not_found' USING ERRCODE = 'P0002'; END IF;
  IF _p.status <> 'disputed' THEN RAISE EXCEPTION 'not_disputed' USING ERRCODE = '22023'; END IF;
  UPDATE public.sponsorship_payments
     SET status = COALESCE(status_before_dispute, 'paid'), status_before_dispute = NULL
   WHERE id = _payment;
  UPDATE public.money_issues SET status = 'resolved', resolved_by = auth.uid(), resolved_at = now(),
         resolution_note = _n
   WHERE kind = 'dispute_unmatched' AND status = 'open' AND provider = _p.provider
     AND provider_payment_id IN (_p.provider_payment_id, _p.provider_ref);
  PERFORM public.write_audit('sponsorship_payment.dispute_won', 'sponsorship_payment', _payment,
    jsonb_build_object('note', _n, 'sponsorship', _p.sponsorship_id));
  SELECT jsonb_build_object('ok', true, 'status', status) INTO _r
    FROM public.sponsorship_payments WHERE id = _payment;
  RETURN _r;
END $fn$;
REVOKE ALL ON FUNCTION public.admin_sponsorship_dispute_won(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_sponsorship_dispute_won(UUID, TEXT) TO authenticated;

-- الضيف بعد المطالبة: التحصيلات اللاحقة تمرّ بالمبلغ نفسه، فالجزئيّ يبقى جزئيّاً.
CREATE OR REPLACE FUNCTION public.mark_guest_payment(
  _guest UUID, _status TEXT, _amount NUMERIC DEFAULT NULL, _payment_ref TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _sp UUID; _g public.guest_supports; _r JSONB;
BEGIN
  _sp := public.guest_event_route(_guest, NULLIF(_payment_ref, ''));
  IF _sp IS NOT NULL AND NULLIF(_payment_ref, '') IS NOT NULL AND _status IN ('refunded', 'disputed') THEN
    SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
    _r := public.mark_provider_payment(_sp, _g.provider, _payment_ref, NULL, _status,
            CASE WHEN _status = 'refunded' THEN _amount END);
    RETURN jsonb_build_object('outcome', 'routed', 'sponsorship_id', _sp, 'payment', _r);
  END IF;
  _r := public.mark_guest_payment_base(_guest, _status, _amount);
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  IF FOUND AND _g.kind = 'child_monthly' AND _g.sponsorship_id IS NOT NULL
     AND _g.status IN ('refunded', 'disputed') THEN
    UPDATE public.sponsorships
       SET status = 'cancelled', ended_at = COALESCE(ended_at, now()),
           end_reason = COALESCE(end_reason, 'admin'), paused_until = NULL, next_charge_at = NULL,
           provider_cancel_state = CASE WHEN provider_subscription_id IS NOT NULL THEN 'pending'
                                        ELSE provider_cancel_state END,
           provider_cancel_mode = CASE WHEN provider_subscription_id IS NOT NULL THEN 'immediate'
                                       ELSE provider_cancel_mode END
     WHERE id = _g.sponsorship_id AND status IN ('pending_payment', 'active', 'paused');
    UPDATE public.guest_supports
       SET reserved_until = NULL, reviewed_at = NULL,
           review_reason = COALESCE(review_reason, 'first_payment_' || _status || '_after_claim')
     WHERE id = _guest;
    RETURN COALESCE(_r, '{}'::jsonb) || jsonb_build_object('sponsorship_ended', _g.sponsorship_id);
  END IF;
  RETURN _r;
END $fn$;
REVOKE ALL ON FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC, TEXT) TO service_role;
