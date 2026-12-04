-- =====================================================================
-- سجلّ الردود والمنازعات على الكفالات المسجّلة، وإشعار الدائن، وكسب المنازعة
-- (أحكام مراجعة 20261228100000)
-- ---------------------------------------------------------------------
-- * كلّ ردٍّ أو منازعةٍ أو كسبِ منازعة سطرٌ في `sponsorship_refund_events`
--   (إلحاقٌ فقط)، مفتاحه معرّف حدث المزوّد: إعادة الحدث نفسه لا تُضيف المبلغ
--   مرّتين. مبلغ ردّ Creem (`refund_amount`) هو مبلغ هذا الردّ وحده، فيُجمع.
-- * كلّ ردٍّ يصدر برقم إشعار دائن (`CN-سنة-تسلسل`) يبقى في السجلّ مع الدفعة.
-- * ردّ تحصيلٍ رُفض (بندٌ مفتوح) يُقارن بمبلغ البند لا بغياب المبلغ: يُغلق
--   البند حين يبلغ مجموع ردوده مبلغه، ولا يفتح بند `refund_unmatched`.
-- * المنازعة على دفعةٍ تُنهي الكفالة وتوقف الاشتراك لدى المزوّد، وتفتح بند
--   `payment_disputed` في صندوق القرارات؛ كسبها يسجّله مشرفٌ من البند نفسه.
-- * الردّ الكامل يفتح بند `payment_refunded`: الكفالة باقية والمشرف يقرّر.
-- * الصلاحيات الافتراضية تُسحب أيضاً للدور الذي يطبّق الهجرات (لا postgres وحده).
-- =====================================================================

ALTER TABLE public.money_issues DROP CONSTRAINT IF EXISTS money_issues_kind_check;
ALTER TABLE public.money_issues ADD CONSTRAINT money_issues_kind_check CHECK (kind IN
  ('charge_after_end', 'currency_mismatch', 'amount_mismatch', 'provider_cancel_failed',
   'child_exit', 'refund_unmatched', 'dispute_unmatched', 'payment_disputed', 'payment_refunded'));

CREATE SEQUENCE IF NOT EXISTS public.sponsorship_credit_note_seq;
REVOKE ALL ON SEQUENCE public.sponsorship_credit_note_seq FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.sponsorship_refund_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind              TEXT NOT NULL CHECK (kind IN ('refund', 'dispute', 'dispute_won')),
  payment_id        UUID REFERENCES public.sponsorship_payments(id) ON DELETE RESTRICT,
  sponsorship_id    UUID REFERENCES public.sponsorships(id) ON DELETE SET NULL,
  sponsor_id        UUID,
  provider          TEXT NOT NULL,
  payment_ref       TEXT,
  provider_event_id TEXT,
  amount            NUMERIC(12,2) CHECK (amount IS NULL OR amount >= 0),
  currency          TEXT,
  credit_note_no    TEXT UNIQUE,
  recorded_by       UUID,
  note              TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'refund') = (credit_note_no IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_sponsorship_refund_events_event
  ON public.sponsorship_refund_events (provider, provider_event_id) WHERE provider_event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sponsorship_refund_events_ref
  ON public.sponsorship_refund_events (provider, payment_ref);
CREATE INDEX IF NOT EXISTS idx_sponsorship_refund_events_sponsor
  ON public.sponsorship_refund_events (sponsor_id, created_at);
ALTER TABLE public.sponsorship_refund_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sponsorship_refund_events_read ON public.sponsorship_refund_events;
CREATE POLICY sponsorship_refund_events_read ON public.sponsorship_refund_events
  FOR SELECT TO authenticated USING (sponsor_id = auth.uid() OR public.is_admin());
REVOKE ALL ON TABLE public.sponsorship_refund_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.sponsorship_refund_events TO authenticated;
GRANT ALL ON TABLE public.sponsorship_refund_events TO service_role;

CREATE OR REPLACE FUNCTION public.sponsorship_refund_events_append_only()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  RAISE EXCEPTION 'sponsorship_refund_events is append only' USING ERRCODE = '42501';
END $fn$;
REVOKE ALL ON FUNCTION public.sponsorship_refund_events_append_only() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_sponsorship_refund_events_append_only ON public.sponsorship_refund_events;
CREATE TRIGGER trg_sponsorship_refund_events_append_only
  BEFORE UPDATE OR DELETE ON public.sponsorship_refund_events
  FOR EACH ROW EXECUTE FUNCTION public.sponsorship_refund_events_append_only();

CREATE OR REPLACE FUNCTION public.sponsorship_credit_note_no()
RETURNS TEXT LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT 'CN-' || to_char(now() AT TIME ZONE 'Asia/Riyadh', 'YYYY') || '-'
         || lpad(nextval('public.sponsorship_credit_note_seq')::text, 6, '0');
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_credit_note_no() FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.mark_provider_payment(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC);
CREATE FUNCTION public.mark_provider_payment(
  _sponsorship UUID, _provider TEXT, _payment_ref TEXT, _checkout_id TEXT, _status TEXT,
  _amount NUMERIC DEFAULT NULL, _event_id TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _p public.sponsorship_payments%ROWTYPE; _issues INTEGER := 0; _full BOOLEAN := false;
        _total NUMERIC; _back NUMERIC; _cn TEXT; _issue_amount NUMERIC; _sum NUMERIC;
        _ev TEXT := NULLIF(btrim(COALESCE(_event_id, '')), '');
        _ref TEXT := COALESCE(NULLIF(_payment_ref, ''), NULLIF(_checkout_id, ''));
        _ended INTEGER := 0;
BEGIN
  IF _status NOT IN ('refunded', 'disputed', 'dispute_won') THEN
    RAISE EXCEPTION 'mark_provider_payment: unknown status %', _status USING ERRCODE = '22023';
  END IF;
  IF _amount IS NOT NULL AND _amount <= 0 THEN
    RAISE EXCEPTION 'mark_provider_payment: invalid amount' USING ERRCODE = '22023';
  END IF;
  -- الحدث نفسه مرّةً واحدة: إعادة الإرسال لا تضيف مبلغاً ولا بنداً.
  IF _ev IS NOT NULL AND EXISTS (SELECT 1 FROM public.sponsorship_refund_events
                                  WHERE provider = _provider AND provider_event_id = _ev) THEN
    RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'replayed');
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
    -- تحصيلٌ رُفض فلم يُقيَّد (بندٌ مفتوح): ردوده تُقارن بمبلغ البند.
    IF _status = 'refunded' AND NULLIF(_payment_ref, '') IS NOT NULL THEN
      SELECT amount INTO _issue_amount FROM public.money_issues
       WHERE provider = _provider AND provider_payment_id = _payment_ref
         AND kind IN ('charge_after_end', 'currency_mismatch') AND status = 'open'
       ORDER BY created_at LIMIT 1 FOR UPDATE;
      IF FOUND THEN
        _cn := public.sponsorship_credit_note_no();
        INSERT INTO public.sponsorship_refund_events
          (kind, sponsorship_id, sponsor_id, provider, payment_ref, provider_event_id, amount, credit_note_no)
        VALUES ('refund', (SELECT id FROM public.sponsorships WHERE id = _sponsorship),
                (SELECT sponsor_id FROM public.sponsorships WHERE id = _sponsorship),
                _provider, _payment_ref, _ev, COALESCE(_amount, _issue_amount), _cn);
        SELECT COALESCE(sum(amount), 0) INTO _sum FROM public.sponsorship_refund_events
         WHERE provider = _provider AND payment_ref = _payment_ref AND kind = 'refund' AND payment_id IS NULL;
        IF _amount IS NULL OR _issue_amount IS NULL OR _sum >= _issue_amount THEN
          UPDATE public.money_issues
             SET status = 'resolved', resolved_at = now(),
                 resolution_note = 'ردّ المزوّد المبلغ كاملاً (حدث refund) · ' || _cn
           WHERE provider = _provider AND provider_payment_id = _payment_ref
             AND kind IN ('charge_after_end', 'currency_mismatch') AND status = 'open';
          GET DIAGNOSTICS _issues = ROW_COUNT;
          RETURN jsonb_build_object('payments', 0, 'issues_resolved', _issues,
            'outcome', 'issue_refunded', 'credit_note_no', _cn);
        END IF;
        RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0,
          'outcome', 'issue_partial', 'refunded_amount', _sum, 'credit_note_no', _cn);
      END IF;
    END IF;
    INSERT INTO public.money_issues (kind, sponsorship_id, amount, provider, provider_payment_id, provider_event_id, detail)
    VALUES (CASE WHEN _status = 'refunded' THEN 'refund_unmatched' ELSE 'dispute_unmatched' END,
            (SELECT id FROM public.sponsorships WHERE id = _sponsorship), _amount, _provider, _ref, _ev,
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
    INSERT INTO public.sponsorship_refund_events
      (kind, payment_id, sponsorship_id, sponsor_id, provider, payment_ref, provider_event_id, amount, currency)
    VALUES ('dispute_won', _p.id, _p.sponsorship_id, _p.sponsor_id, _provider, _ref, _ev, _p.amount, _p.currency);
    UPDATE public.money_issues SET status = 'resolved', resolved_at = now(),
           resolution_note = 'كسبنا المنازعة (حدث المزوّد)'
     WHERE kind = 'payment_disputed' AND status = 'open' AND provider = _p.provider
       AND provider_payment_id IN (_p.provider_payment_id, _p.provider_ref);
    GET DIAGNOSTICS _issues = ROW_COUNT;
    RETURN jsonb_build_object('payments', 1, 'issues_resolved', _issues, 'outcome', 'restored');
  END IF;

  IF _status = 'disputed' THEN
    IF _p.status IN ('disputed', 'refunded') THEN
      RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'ignored');
    END IF;
    UPDATE public.sponsorship_payments SET status = 'disputed', status_before_dispute = _p.status
     WHERE id = _p.id;
    INSERT INTO public.sponsorship_refund_events
      (kind, payment_id, sponsorship_id, sponsor_id, provider, payment_ref, provider_event_id, amount, currency)
    VALUES ('dispute', _p.id, _p.sponsorship_id, _p.sponsor_id, _provider, _ref, _ev, _p.amount, _p.currency);
    -- الكافل نازع دفعته: لا تحصيل بعدها. تنتهي الكفالة ويُلغى الاشتراك لدى المزوّد.
    UPDATE public.sponsorships
       SET status = 'cancelled', ended_at = COALESCE(ended_at, now()),
           end_reason = COALESCE(end_reason, 'admin'), paused_until = NULL, next_charge_at = NULL,
           provider_cancel_state = CASE WHEN provider_subscription_id IS NOT NULL THEN 'pending'
                                        ELSE provider_cancel_state END,
           provider_cancel_mode = CASE WHEN provider_subscription_id IS NOT NULL THEN 'immediate'
                                       ELSE provider_cancel_mode END
     WHERE id = _p.sponsorship_id AND status IN ('pending_payment', 'active', 'paused');
    GET DIAGNOSTICS _ended = ROW_COUNT;
    INSERT INTO public.money_issues (kind, sponsorship_id, amount, currency, provider, provider_payment_id, provider_event_id, detail)
    VALUES ('payment_disputed', _p.sponsorship_id, _p.amount, _p.currency, _p.provider,
            COALESCE(_p.provider_payment_id, _p.provider_ref), _ev,
            jsonb_build_object('payment_id', _p.id, 'sponsorship_ended', _ended > 0))
    ON CONFLICT (provider, provider_payment_id, kind) WHERE provider_payment_id IS NOT NULL DO NOTHING;
    RETURN jsonb_build_object('payments', 1, 'issues_resolved', 0, 'outcome', 'disputed',
      'sponsorship_ended', _ended > 0);
  END IF;

  -- refunded
  IF _p.status = 'refunded' THEN
    RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'ignored');
  END IF;
  _total := LEAST(_p.amount, _p.refunded_amount + COALESCE(_amount, _p.amount));
  _full := _amount IS NULL OR _total >= _p.amount;
  _back := CASE WHEN _full THEN _p.amount ELSE _total END - _p.refunded_amount;
  _cn := public.sponsorship_credit_note_no();
  INSERT INTO public.sponsorship_refund_events
    (kind, payment_id, sponsorship_id, sponsor_id, provider, payment_ref, provider_event_id, amount, currency, credit_note_no)
  VALUES ('refund', _p.id, _p.sponsorship_id, _p.sponsor_id, _provider, _ref, _ev,
          GREATEST(_back, 0), _p.currency, _cn);
  UPDATE public.sponsorship_payments
     SET refunded_amount = CASE WHEN _full THEN amount ELSE _total END,
         status = CASE WHEN _full THEN 'refunded'::public.payment_status ELSE status END,
         status_before_dispute = CASE WHEN _full THEN NULL ELSE status_before_dispute END
   WHERE id = _p.id;
  IF _full AND _ref IS NOT NULL THEN
    UPDATE public.money_issues
       SET status = 'resolved', resolved_at = now(),
           resolution_note = 'ردّ المزوّد المبلغ كاملاً (حدث refund) · ' || _cn
     WHERE provider = _provider AND provider_payment_id IN (_payment_ref, _p.provider_payment_id)
       AND kind IN ('charge_after_end', 'currency_mismatch') AND status = 'open';
    GET DIAGNOSTICS _issues = ROW_COUNT;
  END IF;
  -- ردٌّ كامل لا يُنهي الكفالة وحده (قد يكون تحصيلاً مكرّراً): يقرّر المشرف.
  IF _full AND EXISTS (SELECT 1 FROM public.sponsorships
                        WHERE id = _p.sponsorship_id AND status IN ('pending_payment', 'active', 'paused')) THEN
    INSERT INTO public.money_issues (kind, sponsorship_id, amount, currency, provider, provider_payment_id, provider_event_id, detail)
    VALUES ('payment_refunded', _p.sponsorship_id, _p.amount, _p.currency, _p.provider,
            COALESCE(_p.provider_payment_id, _p.provider_ref), _ev,
            jsonb_build_object('payment_id', _p.id, 'credit_note_no', _cn))
    ON CONFLICT (provider, provider_payment_id, kind) WHERE provider_payment_id IS NOT NULL DO NOTHING;
  END IF;
  RETURN jsonb_build_object('payments', 1, 'issues_resolved', _issues,
    'outcome', CASE WHEN _full THEN 'refunded' ELSE 'partial' END,
    'refunded_amount', CASE WHEN _full THEN _p.amount ELSE _total END,
    'credit_note_no', _cn);
END $fn$;
REVOKE ALL ON FUNCTION public.mark_provider_payment(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_provider_payment(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT) TO service_role;

-- كسب المنازعة بيد مشرف: يعيد الدفعة، ويُغلق بندها، ويُسجَّل في السجلّ والتدقيق.
-- الكفالة التي أنهتها المنازعة لا تعود وحدها: الكافل يبدأ من جديد إن شاء.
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
  INSERT INTO public.sponsorship_refund_events
    (kind, payment_id, sponsorship_id, sponsor_id, provider, payment_ref, amount, currency, recorded_by, note)
  VALUES ('dispute_won', _p.id, _p.sponsorship_id, _p.sponsor_id, COALESCE(_p.provider, 'manual'),
          COALESCE(_p.provider_payment_id, _p.provider_ref), _p.amount, _p.currency, auth.uid(), _n);
  UPDATE public.money_issues SET status = 'resolved', resolved_by = auth.uid(), resolved_at = now(),
         resolution_note = _n
   WHERE kind IN ('dispute_unmatched', 'payment_disputed') AND status = 'open' AND provider = _p.provider
     AND provider_payment_id IN (_p.provider_payment_id, _p.provider_ref);
  PERFORM public.write_audit('sponsorship_payment.dispute_won', 'sponsorship_payment', _payment,
    jsonb_build_object('note', _n, 'sponsorship', _p.sponsorship_id));
  SELECT jsonb_build_object('ok', true, 'status', status) INTO _r
    FROM public.sponsorship_payments WHERE id = _payment;
  RETURN _r;
END $fn$;
REVOKE ALL ON FUNCTION public.admin_sponsorship_dispute_won(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_sponsorship_dispute_won(UUID, TEXT) TO authenticated;

-- من بند صندوق القرارات: المنازعة على دفعةٍ معروفة تُكسب بالبند نفسه.
CREATE OR REPLACE FUNCTION public.admin_money_issue_dispute_won(_issue UUID, _note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _m public.money_issues%ROWTYPE; _pay UUID;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _m FROM public.money_issues WHERE id = _issue;
  IF NOT FOUND OR _m.kind <> 'payment_disputed' OR _m.status <> 'open' THEN
    RAISE EXCEPTION 'not_an_open_dispute' USING ERRCODE = '22023';
  END IF;
  _pay := NULLIF(_m.detail->>'payment_id', '')::uuid;
  IF _pay IS NULL THEN
    SELECT id INTO _pay FROM public.sponsorship_payments
     WHERE sponsorship_id = _m.sponsorship_id AND provider = _m.provider
       AND _m.provider_payment_id IN (provider_payment_id, provider_ref)
     ORDER BY created_at LIMIT 1;
  END IF;
  RETURN public.admin_sponsorship_dispute_won(_pay, _note);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_money_issue_dispute_won(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_money_issue_dispute_won(UUID, TEXT) TO authenticated;

-- الضيف بعد المطالبة: معرّف الحدث يمرّ إلى السجلّ نفسه.
DROP FUNCTION IF EXISTS public.mark_guest_payment(UUID, TEXT, NUMERIC, TEXT);
CREATE FUNCTION public.mark_guest_payment(
  _guest UUID, _status TEXT, _amount NUMERIC DEFAULT NULL, _payment_ref TEXT DEFAULT NULL,
  _event_id TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _sp UUID; _g public.guest_supports; _r JSONB;
BEGIN
  _sp := public.guest_event_route(_guest, NULLIF(_payment_ref, ''));
  IF _sp IS NOT NULL AND NULLIF(_payment_ref, '') IS NOT NULL AND _status IN ('refunded', 'disputed') THEN
    SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
    _r := public.mark_provider_payment(_sp, _g.provider, _payment_ref, NULL, _status,
            CASE WHEN _status = 'refunded' THEN _amount END, _event_id);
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
REVOKE ALL ON FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC, TEXT, TEXT) TO service_role;

-- صندوق القرارات: بنود المال الجديدة بعنوانٍ يقول ما حدث وما يُقرَّر.
CREATE OR REPLACE FUNCTION public.admin_decision_inbox()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(i)::jsonb ORDER BY i.created_at)
      FROM (
        SELECT 'orphan' AS kind, o.id, o.display_name AS title,
               'ملف ' || o.code || COALESCE(' · ' || o.region, '') AS subtitle, o.created_at
          FROM public.orphans o WHERE o.status IN ('submitted', 'under_review')
        UNION ALL
        SELECT 'orphan_edit', o.id, o.display_name,
               'تعديلٌ على ملفٍّ منشور · ' || o.code,
               COALESCE(pe.updated_at,
                        (SELECT min(n.created_at) FROM public.orphan_needs n
                          WHERE n.orphan_id = o.id AND NOT n.text_reviewed))
          FROM public.orphans o
          LEFT JOIN public.orphan_pending_edits pe ON pe.orphan_id = o.id
         WHERE o.status IN ('approved', 'fully_sponsored')
           AND (pe.orphan_id IS NOT NULL
                OR EXISTS (SELECT 1 FROM public.orphan_needs n
                            WHERE n.orphan_id = o.id AND NOT n.text_reviewed))
        UNION ALL
        SELECT 'org', c.id, c.name, COALESCE(c.city, '') || COALESCE(' · ' || c.region, ''), c.created_at
          FROM public.care_organizations c WHERE c.status = 'pending'
        UNION ALL
        SELECT 'transfer', s.id, o.display_name,
               'تحويل بنكي · ' || s.amount::text || ' ' || s.currency
                 || ' · مرجع ' || upper(left(s.id::text, 8)),
               s.created_at
          FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
         WHERE s.status = 'pending_payment' AND public.awaits_manual_transfer(s.id)
        UNION ALL
        SELECT 'access', a.id, o.display_name, 'طلب اطّلاع · ' || left(a.reason, 80), a.created_at
          FROM public.orphan_access_requests a JOIN public.orphans o ON o.id = a.orphan_id
         WHERE a.status = 'pending'
        UNION ALL
        SELECT 'circle_role', r.id, o.display_name,
               'دورٌ في دائرة الطفل · ' || r.role::text || COALESCE(' · ' || r.person_name, ''),
               r.assigned_at
          FROM public.enrollment_roles r
          JOIN public.program_enrollments e ON e.id = r.enrollment_id
          JOIN public.orphans o ON o.id = e.orphan_id
         WHERE r.approval = 'pending' AND r.ended_at IS NULL
        UNION ALL
        SELECT 'circle_role_renewal', r.id, o.display_name,
               'تجديد دورٍ في دائرة الطفل · ' || r.role::text || COALESCE(' · ' || r.person_name, '')
                 || CASE WHEN r.expires_at <= now() THEN ' · انقضى' ELSE ' · ينقضي قريباً' END,
               r.expires_at
          FROM public.enrollment_roles r
          JOIN public.program_enrollments e ON e.id = r.enrollment_id
          JOIN public.orphans o ON o.id = e.orphan_id
         WHERE r.approval = 'approved' AND r.ended_at IS NULL AND r.person_id IS NOT NULL
           AND r.expires_at < now() + public.circle_role_renewal_window()
        UNION ALL
        SELECT 'donor', e.id, e.name, 'جهة مانحة · ' || e.entity_type, e.created_at
          FROM public.donor_entities e WHERE e.status = 'pending'
        UNION ALL
        SELECT 'progress_report', r.id, o.display_name, 'تقرير جهة · ' || r.period, r.created_at
          FROM public.progress_reports r JOIN public.orphans o ON o.id = r.orphan_id
         WHERE r.status = 'submitted'
        UNION ALL
        SELECT 'office_report', r.id, r.title, 'تقرير ' || f.name, r.created_at
          FROM public.office_reports r JOIN public.offices f ON f.id = r.office_id
         WHERE r.status = 'submitted'
        UNION ALL
        SELECT 'pledge', p.id,
               CASE p.kind WHEN 'in_kind' THEN 'دعم عيني' ELSE 'بناء أهلية' END,
               p.amount::text || ' ' || p.currency || ' · ' || p.target_type, p.created_at
          FROM public.support_pledges p WHERE p.status = 'pending'
        UNION ALL
        SELECT 'unlock', r.id, o.display_name,
               'طلب فكّ · ' || r.op || ' · ' || cardinality(r.approvals) || '/' || public.unlock_quorum(),
               r.created_at
          FROM public.unlock_requests r JOIN public.orphans o ON o.id = r.orphan_id
         WHERE r.status = 'pending' AND r.requested_by <> auth.uid() AND auth.uid() <> ALL (r.approvals)
        UNION ALL
        SELECT 'discrepancy', d.id, o.display_name, 'اختلافٌ من ' || COALESCE(d.source, 'المصدر'), d.created_at
          FROM public.integrity_discrepancies d JOIN public.orphans o ON o.id = d.orphan_id
         WHERE d.status = 'open'
        UNION ALL
        -- بنود المال: ما لم يُقيَّد صامتاً، وخروج طفلٍ وما أنهاه من كفالات.
        SELECT 'money_issue', m.id, COALESCE(o.display_name, 'دفعة'),
               CASE m.kind
                 WHEN 'child_exit' THEN 'خروج طفل · ' || public.child_exit_label(m.detail->>'reason')
                   || ' · أُنهيت ' || COALESCE(m.detail->>'ended', '0') || ' كفالة · تحقّق من إيقاف التحصيل'
                 WHEN 'charge_after_end' THEN 'تحصيلٌ بعد انتهاء الكفالة · '
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || ' · يُردّ للكافل'
                 WHEN 'currency_mismatch' THEN 'تحصيلٌ بعملةٍ مخالفة · '
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || ' بدل ' || COALESCE(m.detail->>'expected_currency', '')
                 WHEN 'amount_mismatch' THEN 'مبلغٌ غير المتّفق عليه · '
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || ' بدل ' || COALESCE(m.detail->>'expected_amount', '')
                 WHEN 'refund_unmatched' THEN 'ردٌّ لا يطابق دفعة · '
                   || COALESCE(m.amount::text, 'كامل') || ' · ' || COALESCE(m.provider_payment_id, '')
                 WHEN 'dispute_unmatched' THEN 'منازعةٌ لا تطابق دفعة · ' || COALESCE(m.provider_payment_id, '')
                 WHEN 'payment_disputed' THEN 'منازعةٌ على دفعة · '
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || ' · أُنهيت الكفالة وأُوقف التحصيل؛ إن كسبتموها فسجّلوا ذلك'
                 WHEN 'payment_refunded' THEN 'رُدّت دفعةٌ كاملة · '
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || ' · الكفالة باقية: قرّروا إبقاءها أو إنهاءها'
                 ELSE 'تعذّر إلغاء الاشتراك لدى المزوّد · أُلغِه من لوحته'
               END,
               m.created_at
          FROM public.money_issues m LEFT JOIN public.orphans o ON o.id = m.orphan_id
         WHERE m.status = 'open'
      ) i), '[]'::jsonb);
END $fn$;


-- الصلاحيات الافتراضية للدور الذي يطبّق الهجرات أيضاً، أيّاً كان (Lovable أو غيره).
DO $do$
DECLARE _r TEXT;
BEGIN
  FOREACH _r IN ARRAY ARRAY[current_user::text, 'supabase_admin'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = _r) AND _r <> 'postgres' THEN
      BEGIN
        EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated', _r);
        EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC', _r);
        EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role', _r);
      EXCEPTION WHEN insufficient_privilege THEN
        RAISE NOTICE 'default privileges for % left to its owner', _r;
      END;
    END IF;
  END LOOP;
END $do$;

-- إشعار الردّ يحمل رقم إشعار الدائن من السجلّ.
CREATE OR REPLACE FUNCTION public.sponsorship_refund_notice()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _back NUMERIC; _full BOOLEAN; _cn TEXT;
BEGIN
  _full := NEW.status = 'refunded' AND OLD.status IS DISTINCT FROM 'refunded';
  _back := GREATEST(NEW.refunded_amount - OLD.refunded_amount, 0);
  IF _full AND _back = 0 THEN
    _back := GREATEST(NEW.amount - OLD.refunded_amount, 0);
  END IF;
  IF _back <= 0 AND NOT _full THEN RETURN NEW; END IF;
  SELECT credit_note_no INTO _cn FROM public.sponsorship_refund_events
   WHERE payment_id = NEW.id AND kind = 'refund' ORDER BY created_at DESC, credit_note_no DESC LIMIT 1;
  PERFORM public.notify(
    NEW.sponsor_id, 'other',
    CASE WHEN _full THEN 'رُدّت دفعتك كاملة' ELSE 'رُدّ جزءٌ من دفعتك' END,
    'المبلغ المردود: ' || to_char(_back, 'FM999999990.00') || ' ' || NEW.currency
      || CASE WHEN _cn IS NOT NULL THEN '. رقم إشعار الدائن: ' || _cn ELSE '' END
      || '. هذا إشعار دائن لدفعتك، ويبقى سجلّها في حسابك.',
    '/account', 'sponsorship_payment', NEW.id);
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.sponsorship_refund_notice() FROM PUBLIC, anon, authenticated;
