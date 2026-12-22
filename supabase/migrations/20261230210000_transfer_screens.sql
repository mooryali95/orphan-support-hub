-- ما تحتاجه شاشات التحويل ولا تقرؤه دوالّ 20261230202000 و20261230203000 — قراءاتٌ إضافية وحدها.
-- Four additive reads for the transfer screens. Nothing here writes, and no earlier function is redefined.
--
--  1) `transfer_batch_screen`: `transfer_batch_get` نفسها، ومعها من عمل كلّ خطوةٍ ومتى، ولِمَ لا يعمل
--     السائل الخطوة التالية، ورمز ملفّ كلّ سطر (قائمة البنك بلا أسماء)، ومعرّفات الحجز للمدير وحده.
--  2) `transfer_turns`: ما ينتظر السائل نفسه الآن في كلّ دوله، خطوةٌ واحدة لكلّ تحويل.
--  3) `admin_transfer_settlements`: الإثبات القائم لمرجع دفعة، ليُلغى حين يخالفه كشفٌ مصحَّح.
--  4) `org_transfer_screen`: `org_transfer_batches` نفسها، ومعها رمز ملفّ كلّ طفل، فلا يختلط اسمان.
-- البريد مُخفى دائماً وللمدير وحده، ولا كافل ولا دعم في أيٍّ منها.

-- لِمَ لا يعمل السائل هذه الخطوة على هذا التحويل: NULL = يعملها. القاعدة نفسها التي تحرسها الدالّة الكاتبة.
CREATE FUNCTION public.transfer_turn_code(_b public.transfer_batches, _step TEXT) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE _step
    WHEN 'submit' THEN public.transfer_step_code(_b.setting_id, 'prepare')
    -- من جهّز، أو أدخل كشف المزوّد لأحد أسطرها، أو طلب إعادة مالٍ يُرسل الآن ثانيةً: يعرف قبل أن يضغط لا بعده.
    WHEN 'authorise' THEN COALESCE(public.transfer_step_code(_b.setting_id, 'approve'),
      CASE WHEN auth.uid() = ANY (_b.editors)
             OR EXISTS (SELECT 1 FROM public.transfer_batch_lines l JOIN public.payment_settlements z ON z.id = l.settlement_id
                         WHERE l.batch_id = _b.id AND z.evidence = 'provider' AND z.recorded_by = auth.uid())
             OR EXISTS (SELECT 1 FROM public.transfer_batch_lines l JOIN public.transfer_batch_lines p
                            ON p.release_reason = 'returned' AND (p.payment_id = l.payment_id OR p.guest_support_id = l.guest_support_id)
                          JOIN public.transfer_returns r ON r.disbursement_id = p.disbursement_id AND r.state = 'confirmed'
                         WHERE l.batch_id = _b.id AND r.proposed_by = auth.uid()) THEN 'same_person' END)
    WHEN 'record' THEN CASE WHEN public.transfer_owns_org(_b.org_id) THEN 'person_is_org'
                            WHEN _b.authorised_by IS DISTINCT FROM auth.uid() OR NOT public.has_role(auth.uid(), 'admin') THEN 'other_approver' END
    WHEN 'confirm' THEN public.transfer_confirmer_code(_b.id, NULL)
  END
$$;

CREATE FUNCTION public.transfer_batch_screen(_batch UUID) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _j JSONB := public.transfer_batch_get(_batch); _b public.transfer_batches; _t public.transfer_settings;
        _admin BOOLEAN := public.has_role(auth.uid(), 'admin'); _me UUID := auth.uid();
BEGIN
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RETURN _j; END IF;
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _batch;
  -- من يعمل الخطوة التالية بحسب الإعداد القائم الآن؛ وإن تغيّر الإعداد فالرمز يقول ذلك.
  SELECT * INTO _t FROM public.transfer_settings WHERE id = COALESCE(public.transfer_active_setting(_b.org_id, _b.country_code), _b.setting_id);
  RETURN _j || jsonb_build_object(
    'steps', (SELECT jsonb_agg(jsonb_build_object('step', s.step, 'at', s.at, 'mine', s.by_id = _me)
                || CASE WHEN _admin AND s.step <> 'received' THEN jsonb_build_object('who', public.transfer_person(s.by_id)->>'email') ELSE '{}'::jsonb END
                ORDER BY s.n)
              FROM (VALUES (1, 'prepared', _b.created_at, _b.prepared_by), (2, 'submitted', _b.submitted_at, _b.submitted_by),
                           (3, 'authorised', _b.authorised_at, _b.authorised_by),
                           (4, 'recorded', _b.recorded_at, CASE WHEN _b.recorded_at IS NOT NULL THEN _b.authorised_by END),
                           (5, 'received', _b.received_at, _b.received_by)) s(n, step, at, by_id)
             WHERE s.at IS NOT NULL),
    'why', jsonb_build_object('submit', public.transfer_turn_code(_b, 'submit'), 'authorise', public.transfer_turn_code(_b, 'authorise'),
                              'record', public.transfer_turn_code(_b, 'record'), 'confirm', public.transfer_turn_code(_b, 'confirm')),
    'named', CASE WHEN _admin THEN jsonb_build_object(
        'prepare', (SELECT jsonb_agg(public.transfer_person(p)->>'email') FROM unnest(_t.preparers) p),
        'approve', (SELECT jsonb_agg(public.transfer_person(p)->>'email') FROM unnest(_t.approvers) p),
        'confirm', (SELECT jsonb_agg(public.transfer_person(p)->>'email') FROM unnest(_t.confirmers) p)) END,
    'refs', COALESCE((SELECT jsonb_object_agg(l.id, jsonb_build_object('code', o.code)
                || CASE WHEN _admin THEN jsonb_build_object('orphan', l.orphan_id, 'payment', l.payment_id, 'guest', l.guest_support_id) ELSE '{}'::jsonb END)
              FROM public.transfer_batch_lines l JOIN public.orphans o ON o.id = l.orphan_id WHERE l.batch_id = _batch), '{}'::jsonb));
END $$;

-- ما ينتظر السائل. من لا خطوة له يقرأ قائمةً فارغة، فلا يعرف منها أنّ تحويلاً موجود.
CREATE FUNCTION public.transfer_turns() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _out JSONB;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501'; END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_agg(jsonb_build_object('id', q.id, 'batch_no', q.batch_no, 'country', q.country_code, 'org', q.org, 'currency', q.currency,
           'month', to_char(q.month, 'YYYY-MM'), 'total', q.total, 'turn', q.turn, 'count', q.n) ORDER BY q.created_at)
    INTO _out
    FROM (SELECT b.id, b.batch_no, b.country_code, c.name AS org, b.currency, b.month, b.total, b.created_at, r.n,
                 CASE b.status
                   WHEN 'draft' THEN CASE WHEN public.transfer_turn_code(b, 'submit') IS NULL THEN 'submit' END
                   WHEN 'submitted' THEN CASE WHEN public.transfer_turn_code(b, 'authorise') IS NULL THEN 'authorise' END
                   WHEN 'authorised' THEN CASE WHEN public.transfer_turn_code(b, 'record') IS NULL THEN 'record' END
                   WHEN 'recorded' THEN CASE WHEN r.n > 0 AND public.transfer_turn_code(b, 'confirm') IS NULL THEN 'confirm' END
                 END AS turn
            FROM public.transfer_batches b JOIN public.care_organizations c ON c.id = b.org_id
            -- صفٌّ سلّمته الجهة كاملاً أو قالت لِمَ لم يُسلَّم، ومالٌ عائدٌ اقترحه غيره. الناقص تكمله الجهة أولاً.
            CROSS JOIN LATERAL (SELECT (SELECT count(*) FROM public.disbursements d WHERE d.batch_id = b.id AND
                     (d.status = 'transferred' AND d.handover_problem IS NOT NULL
                       OR d.status IN ('transferred', 'waiting_family') AND d.handed_amount >= public.transfer_line_due(
                            b.received_currency, b.currency, b.received_amount, d.amount, b.total))
                     AND NOT EXISTS (SELECT 1 FROM public.transfer_returns x WHERE x.disbursement_id = d.id AND x.state = 'proposed'))
                   + (SELECT count(*) FROM public.transfer_returns x WHERE x.batch_id = b.id AND x.state = 'proposed'
                       AND x.proposed_by <> auth.uid()) AS n) r
           WHERE b.status <> 'cancelled' AND b.closed_at IS NULL AND public.transfer_country_member(b.country_code)) q
   WHERE q.turn IS NOT NULL;
  RETURN jsonb_build_object('ok', true, 'turns', COALESCE(_out, '[]'::jsonb));
END $$;

CREATE FUNCTION public.admin_transfer_settlements(_refs TEXT[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.transfer_need_admin();
  IF COALESCE(cardinality(_refs), 0) NOT BETWEEN 1 AND 500 THEN RETURN public.transfer_no('bad_rows'); END IF;
  RETURN jsonb_build_object('ok', true, 'settlements', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', z.id, 'ref', q.ref, 'currency', z.currency, 'gross', z.gross, 'fee', z.fee, 'net', z.net,
             'settled_on', z.settled_on, 'payout_ref', z.payout_ref, 'bank', z.evidence = 'bank',
             'in_batch', EXISTS (SELECT 1 FROM public.transfer_batch_lines l WHERE l.settlement_id = z.id AND l.released_at IS NULL))
             ORDER BY q.ref)
      FROM (SELECT r.ref, p.id AS payment, NULL::uuid AS guest FROM unnest(_refs) r(ref)
              JOIN public.sponsorship_payments p ON p.provider_payment_id = r.ref OR p.invoice_no = r.ref
            UNION
            SELECT r.ref, NULL, g.id FROM unnest(_refs) r(ref)
              JOIN public.guest_supports g ON g.kind = 'child_monthly' AND (g.provider_payment_id = r.ref OR g.receipt_no = r.ref)) q
      JOIN public.payment_settlements z ON z.voided_at IS NULL AND (z.payment_id = q.payment OR z.guest_support_id = q.guest)), '[]'::jsonb));
END $$;

CREATE FUNCTION public.org_transfer_screen() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN (j->>'ok')::boolean IS TRUE THEN j || jsonb_build_object('codes', COALESCE((
           SELECT jsonb_object_agg(d.id, o.code)
             FROM public.care_organizations c JOIN public.transfer_batches b ON b.org_id = c.id AND b.status = 'recorded'
             JOIN public.disbursements d ON d.batch_id = b.id JOIN public.orphans o ON o.id = d.orphan_id
            WHERE c.owner_id = auth.uid() AND c.status = 'approved'), '{}'::jsonb)) ELSE j END
    FROM public.org_transfer_batches() j
$$;

REVOKE ALL ON FUNCTION public.transfer_turn_code(public.transfer_batches, TEXT), public.transfer_batch_screen(UUID),
  public.transfer_turns(), public.admin_transfer_settlements(TEXT[]), public.org_transfer_screen() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_batch_screen(UUID), public.transfer_turns(),
  public.admin_transfer_settlements(TEXT[]), public.org_transfer_screen() TO authenticated;
