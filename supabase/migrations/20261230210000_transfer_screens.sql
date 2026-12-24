-- ما تحتاجه شاشات التحويل ولا تقرؤه دوالّ 20261230202000 و20261230203000 — قراءاتٌ إضافية وحدها.
-- Four additive reads for the transfer screens. Nothing here writes, and no earlier function is redefined.
--
--  1) `transfer_batch_screen`: `transfer_batch_get` نفسها، ومعها من عمل كلّ خطوةٍ ومتى، ولِمَ لا يعمل
--     السائل الخطوة التالية، ورمز ملفّ كلّ سطر (قائمة البنك بلا أسماء)، ومعرّفات الحجز للمدير وحده،
--     ومن قال إنه لم يُرسل ومن قبل المبلغ الواصل، بسببه، للمدير وحده.
--  2) `transfer_turns`: ما ينتظر السائل نفسه الآن في كلّ دوله، خطوةٌ واحدة لكلّ تحويل.
--  3) `admin_transfer_settlements`: الإثبات القائم لمرجع دفعة، ليُلغى حين يخالفه كشفٌ مصحَّح.
--  4) `org_transfer_screen`: `org_transfer_batches` نفسها، ومعها رمز ملفّ كلّ طفل، فلا يختلط اسمان.
-- البريد مُخفى دائماً وللمدير وحده، ولا كافل ولا دعم في أيٍّ منها. ومديرٌ يملك الجهة كأيّ فردٍ من الفريق:
-- لا خطوة له في مالها ولا أسماء.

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
    -- والحكم في القاعدة نفسها: من اعتمده، أو مسمّى آخر حين لم يعد المعتمِد مديراً. وقد يُسجَّل بعد أن قيل إنه لم يُرسل.
    WHEN 'record' THEN CASE WHEN public.has_role(auth.uid(), 'admin') THEN public.transfer_recorder_code(_b.id) ELSE 'other_approver' END
    WHEN 'confirm' THEN public.transfer_confirmer_code(_b.id, NULL)
  END
$$;

CREATE FUNCTION public.transfer_batch_screen(_batch UUID) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _j JSONB := public.transfer_batch_get(_batch); _b public.transfer_batches; _t public.transfer_settings;
        _admin BOOLEAN := public.has_role(auth.uid(), 'admin'); _me UUID := auth.uid(); _no public.transfer_audit;
BEGIN
  IF (_j->>'ok')::boolean IS NOT TRUE THEN RETURN _j; END IF;
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _batch;
  _admin := _admin AND NOT public.transfer_owns_org(_b.org_id);
  -- آخر من قال إنّ المال لم يخرج، ما لم يُسجَّل بعده ولم يُعد إلى مسوّدة.
  IF _admin AND _b.status IN ('submitted', 'authorised') THEN
    SELECT * INTO _no FROM public.transfer_audit a WHERE a.entity = 'batch' AND a.entity_id = _batch AND a.action IN ('not_sent', 'return')
     ORDER BY a.id DESC LIMIT 1;
  END IF;
  -- من يعمل الخطوة التالية بحسب الإعداد القائم الآن؛ وإن تغيّر الإعداد فالرمز يقول ذلك.
  SELECT * INTO _t FROM public.transfer_settings WHERE id = COALESCE(public.transfer_active_setting(_b.org_id, _b.country_code), _b.setting_id);
  RETURN _j || jsonb_build_object(
    'steps', (SELECT jsonb_agg(jsonb_build_object('step', s.step, 'at', s.at, 'mine', s.by_id = _me)
                || CASE WHEN _admin AND s.step <> 'received' THEN jsonb_build_object('who', public.transfer_signature(s.by_id)) ELSE '{}'::jsonb END
                ORDER BY s.n)
              FROM (VALUES (1, 'prepared', _b.created_at, _b.prepared_by), (2, 'submitted', _b.submitted_at, _b.submitted_by),
                           (3, 'authorised', _b.authorised_at, _b.authorised_by),
                           -- من سجّل قد يكون غير من اعتمد: يُقرأ ممّا كُتب يومها.
                           (4, 'recorded', _b.recorded_at, (SELECT d.created_by FROM public.disbursements d WHERE d.batch_id = _batch LIMIT 1)),
                           (5, 'received', _b.received_at, _b.received_by)) s(n, step, at, by_id)
             WHERE s.at IS NOT NULL),
    'not_sent', CASE WHEN _no.action = 'not_sent' THEN jsonb_build_object('at', _no.at, 'mine', _no.actor = _me,
        'who', public.transfer_signature(_no.actor), 'reason', _no.reason) END,
    -- أكثر ما قد يصل الجهة: المُرسل ناقصاً ما أعاده البنك قبل أن يصلها.
    'expected', CASE WHEN _b.status = 'recorded' THEN public.transfer_effective_total(_batch) END,
    'accepted', CASE WHEN _admin AND _b.received_ok_at IS NOT NULL THEN jsonb_build_object('at', _b.received_ok_at, 'mine', _b.received_ok_by = _me,
        'who', public.transfer_signature(_b.received_ok_by), 'reason', _b.received_ok_reason) END,
    'why', jsonb_build_object('submit', public.transfer_turn_code(_b, 'submit'), 'authorise', public.transfer_turn_code(_b, 'authorise'),
                              'record', public.transfer_turn_code(_b, 'record'), 'confirm', public.transfer_turn_code(_b, 'confirm')),
    'named', CASE WHEN _admin THEN jsonb_build_object(
        'prepare', (SELECT jsonb_agg(public.transfer_signature(p)) FROM unnest(_t.preparers) p),
        'approve', (SELECT jsonb_agg(public.transfer_signature(p)) FROM unnest(_t.approvers) p),
        'confirm', (SELECT jsonb_agg(public.transfer_signature(p)) FROM unnest(_t.confirmers) p)) END,
    -- كاتب السعر الذي قيس به ما وصل، للمدير: يعرف من يسأل.
    'rate_by', CASE WHEN _admin THEN (SELECT public.transfer_signature(x.created_by) FROM public.fx_rates x WHERE x.id = _b.received_fx_id) END,
    'refs', COALESCE((SELECT jsonb_object_agg(l.id, jsonb_build_object('code', o.code,
                  -- فتحه القارئ نفسه بعد آخر رفع: به وحده يُؤكَّد أو يُردّ.
                  'seen', l.disbursement_id IS NOT NULL AND public.transfer_slip_seen(l.disbursement_id))
                || CASE WHEN _admin THEN jsonb_build_object('orphan', l.orphan_id, 'payment', l.payment_id, 'guest', l.guest_support_id,
                     'confirmed_by', public.transfer_signature(d.confirmed_by)) ELSE '{}'::jsonb END)
              FROM public.transfer_batch_lines l JOIN public.orphans o ON o.id = l.orphan_id
              LEFT JOIN public.disbursements d ON d.id = l.disbursement_id WHERE l.batch_id = _batch), '{}'::jsonb));
END $$;

-- سجلّ تحويلٍ واحد لمديرٍ بعاملين: من فعل ماذا ومتى وبأيّ مبلغٍ وسبب، من التدقيق نفسه. وما كُتب للحماية (`child_left_ticket`)
-- لا يظهر: وجوده وحده يقول إنّ بلاغاً فُتح.
CREATE FUNCTION public.transfer_batch_log(_batch UUID) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _batch;
  IF _b.id IS NULL OR public.transfer_owns_org(_b.org_id) THEN RETURN public.transfer_no('not_found'); END IF;
  RETURN jsonb_build_object('ok', true, 'rows', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', q.id, 'at', q.at, 'action', q.action, 'who', public.transfer_signature(q.actor), 'line_no', q.line_no,
             'reason', CASE WHEN q.action NOT IN ('authorise_refused', 'record_refused', 'handover_problem') THEN q.reason END,
             'problem', CASE WHEN q.action = 'handover_problem' THEN q.reason END,
             'amount', round(q.amount, 2), 'currency', CASE WHEN q.amount IS NOT NULL THEN COALESCE(q.detail->>'currency', q.cur, _b.currency) END,
             'on', COALESCE(q.detail->>'on', q.detail->>'transferred_on', q.back_on::text), 'bank_ref', COALESCE(q.detail->>'bank_ref', q.ref),
             'for', public.transfer_signature((q.detail->>'for')::uuid)) ORDER BY q.id)
      FROM (SELECT a.id, a.at, a.action, a.actor, a.reason, a.detail, NULL::int AS line_no, NULL::text AS cur, NULL::date AS back_on, NULL::text AS ref,
                   COALESCE(a.detail->>'amount', a.detail->>'bank_amount', a.detail->>'total')::numeric AS amount
              FROM public.transfer_audit a WHERE a.entity = 'batch' AND a.entity_id = _batch
            UNION ALL
            SELECT a.id, a.at, a.action, a.actor, a.reason, a.detail, l.line_no, NULL, NULL, NULL,
                   COALESCE(a.detail->>'amount', a.detail->'withdrawn'->>'amount')::numeric
              FROM public.transfer_batch_lines l JOIN public.transfer_audit a ON a.entity = 'line' AND a.entity_id = l.id
             WHERE l.batch_id = _batch AND a.action <> 'child_left_ticket'
            UNION ALL
            SELECT a.id, a.at, a.action, a.actor, a.reason, a.detail, l.line_no, r.currency, r.returned_on, r.bank_ref, r.amount
              FROM public.transfer_returns r JOIN public.transfer_audit a ON a.entity = 'return' AND a.entity_id = r.id
              LEFT JOIN public.transfer_batch_lines l ON l.disbursement_id = r.disbursement_id
             WHERE r.batch_id = _batch) q), '[]'::jsonb));
END $$;

-- كشف التحويلات سطراً سطراً لمدّةٍ من يوم خروج المال: ما يحتاجه من يغلق الشهر من الدفتر إلى كشف البنك. برمز ملفّ الطفل
-- لا باسمه، ومن عمل كلّ خطوةٍ ومتى. وتصديره مكتوبٌ في السجلّ.
CREATE FUNCTION public.admin_transfer_export(_country TEXT, _from DATE, _to DATE) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET jit = off AS $$
DECLARE _rows JSONB;
BEGIN
  PERFORM public.transfer_need_admin();
  IF _from IS NULL OR _to IS NULL OR _from > _to OR _to - _from > 400 THEN RETURN public.transfer_no('bad_date'); END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('batch_no', b.batch_no, 'organization', c.name, 'country', b.country_code, 'line', l.line_no,
           'child_file', o.code, 'month', to_char(l.month, 'YYYY-MM'), 'invoice_no', COALESCE(p.invoice_no, g.receipt_no),
           'currency', l.currency, 'paid', l.paid, 'refunded_before', l.refunded, 'fee', l.fee, 'sent', l.sent_amount,
           'provider_payout_ref', z.payout_ref, 'bank_ref', b.bank_ref, 'transferred_on', b.transferred_on,
           'received_on', b.received_on, 'received_currency', b.received_currency, 'batch_total', b.total, 'batch_received', b.received_amount,
           'platform_rate', b.received_fx, 'platform_rate_by', public.transfer_signature(x.created_by),
           'status', d.status, 'handed_on', d.handed_on, 'handed_amount', d.handed_amount, 'handed_currency', d.handed_currency)
         || jsonb_build_object('returned_on', d.returned_on, 'returned_ref', d.returned_ref, 'returned_amount', y.back, 'returned_currency', y.cur,
           'lost_amount', y.lost, 'refunded_after', f.amount,
           'prepared_by', public.transfer_signature(b.prepared_by), 'prepared_at', b.created_at,
           'authorised_by', public.transfer_signature(b.authorised_by), 'authorised_at', b.authorised_at,
           'recorded_by', public.transfer_signature(d.created_by), 'recorded_at', b.recorded_at,
           'received_by', public.transfer_signature(b.received_by), 'received_at', b.received_at,
           'received_accepted_by', public.transfer_signature(b.received_ok_by), 'received_accepted_at', b.received_ok_at,
           'confirmed_by', public.transfer_signature(d.confirmed_by), 'confirmed_at', d.delivered_at,
           'closed_at', b.closed_at) ORDER BY b.transferred_on, b.batch_no, l.line_no), '[]'::jsonb) INTO _rows
    FROM public.transfer_batches b JOIN public.care_organizations c ON c.id = b.org_id
    JOIN public.transfer_batch_lines l ON l.batch_id = b.id JOIN public.disbursements d ON d.id = l.disbursement_id
    JOIN public.orphans o ON o.id = l.orphan_id JOIN public.payment_settlements z ON z.id = l.settlement_id
    LEFT JOIN public.fx_rates x ON x.id = b.received_fx_id
    LEFT JOIN public.sponsorship_payments p ON p.id = l.payment_id LEFT JOIN public.guest_supports g ON g.id = l.guest_support_id
    LEFT JOIN LATERAL public.transfer_corrections(b.id) f ON f.line_no = l.line_no
    LEFT JOIN LATERAL (SELECT sum(r.amount) FILTER (WHERE r.kind = 'return') AS back, sum(r.amount) FILTER (WHERE r.kind = 'shortfall') AS lost,
                              max(r.currency) AS cur FROM public.transfer_returns r
                        WHERE r.disbursement_id = d.id AND r.state = 'confirmed') y ON true
   WHERE b.country_code = _country AND b.status = 'recorded' AND b.transferred_on BETWEEN _from AND _to AND NOT public.transfer_owns_org(b.org_id);
  PERFORM public.transfer_log('export', 'country', NULL, _country, NULL, jsonb_build_object('from', _from, 'to', _to, 'rows', jsonb_array_length(_rows)));
  RETURN jsonb_build_object('ok', true, 'rows', _rows);
END $$;

-- ما ينتظر السائل. من لا خطوة له يقرأ قائمةً فارغة، فلا يعرف منها أنّ تحويلاً موجود. (`jit` مغلق: ترجمتُه وحدها ثانيتان
-- في كلّ فتحٍ للصفحة، والقراءة نفسها ملّي ثوانٍ.)
CREATE FUNCTION public.transfer_turns() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET jit = off AS $$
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
                   -- قال غيره إنه لم يُرسل، وهو من اعتمده: كشف البنك معه، فيُسأل هو أخرج المال.
                   WHEN 'submitted' THEN CASE WHEN public.transfer_turn_code(b, 'record') IS NULL THEN 'recheck'
                                              WHEN public.transfer_turn_code(b, 'authorise') IS NULL THEN 'authorise' END
                   WHEN 'authorised' THEN CASE WHEN public.transfer_turn_code(b, 'record') IS NULL THEN 'record' END
                   WHEN 'recorded' THEN CASE WHEN r.n > 0 AND public.transfer_turn_code(b, 'confirm') IS NULL THEN 'confirm'
                     -- ما وصل على غير سعره أو ناقصاً: مديرٌ لم يشارك.
                     WHEN g.state IN ('unverified', 'short') AND public.has_role(auth.uid(), 'admin') AND NOT public.transfer_took_part(b.id) THEN 'accept'
                     -- استقرّ كلّ صفّ وبقي في الحساب ما ينقص: يحسمه المعتمِد.
                     WHEN g.gap AND public.transfer_step_code(public.transfer_active_setting(b.org_id, b.country_code), 'approve') IS NULL THEN 'gap' END
                 END AS turn
            FROM public.transfer_batches b JOIN public.care_organizations c ON c.id = b.org_id
            CROSS JOIN LATERAL (SELECT CASE WHEN b.status = 'recorded' THEN public.transfer_received_state(b.id) END AS state,
                   EXISTS (SELECT 1 FROM public.transfer_returns x WHERE x.batch_id = b.id AND x.state = 'proposed') AS pending) s
            LEFT JOIN LATERAL (SELECT s.state, NOT s.pending AND s.state IS DISTINCT FROM 'unverified' AND x.open_rows = 0
                   AND (x.leftover > 0 OR x.before_gap > 0)
                   -- وصل ناقصاً ولم يُقبل، ونصيبُ طفلٍ عاد ناقصاً: لا يُعرف نقصُه حتى يُقبل، فلا يُدعى المعتمِد إلى رفض.
                   AND NOT (s.state = 'short' AND EXISTS (SELECT 1 FROM public.disbursements d WHERE d.batch_id = b.id AND d.status = 'returned'
                              AND public.transfer_row_due(d.id) IS NOT NULL AND public.transfer_row_missing(d.id) > 0)) AS gap
                   FROM public.transfer_batch_balance(b.id) x) g ON b.status = 'recorded'
            -- صفٌّ سلّمته الجهة كاملاً أو قالت لِمَ لم يُسلَّم، ومالٌ عائدٌ اقترحه غيره. الناقص تكمله الجهة أولاً، وما حُسب من
            -- مبلغٍ لم يُصدَّق ينتظر من يقبله، فلا يُدعى المؤكِّد إلى رفض.
            CROSS JOIN LATERAL (SELECT (SELECT count(*) FROM public.disbursements d LEFT JOIN public.transfer_batch_dues(b.id) u ON u.id = d.id WHERE d.batch_id = b.id AND
                     (d.status = 'transferred' AND d.handover_problem IS NOT NULL
                       OR s.state <> 'unverified' AND d.status IN ('transferred', 'waiting_family') AND d.handed_amount >= u.due)
                     AND NOT EXISTS (SELECT 1 FROM public.transfer_returns x WHERE x.disbursement_id = d.id AND x.state = 'proposed'))
                   + (SELECT count(*) FROM public.transfer_returns x WHERE x.batch_id = b.id AND x.state = 'proposed'
                       AND x.proposed_by <> auth.uid() AND (x.before_receipt OR s.state <> 'unverified')) AS n) r
           -- والمُغلق يعود إلى القائمة حين يُقترح عائدٌ من نصيب أسرةٍ كانت تنتظر.
           WHERE b.status <> 'cancelled' AND (b.closed_at IS NULL OR s.pending)
             AND public.transfer_country_member(b.country_code) AND NOT public.transfer_owns_org(b.org_id)) q
   WHERE q.turn IS NOT NULL;
  -- أشهرُ من انتقل لا تُرسل ولا تُردّ حتى يقول مديرٌ أسُوّيت باليد: خطوةٌ تنتظره كغيرها، سطرٌ لكلّ جهةٍ وعملة. ولا تُعرض على
  -- صاحب أيٍّ من الجهتين: جوابُه يُرفض. فإن لم يبقَ مديرٌ يجيب قيل لهم كلّهم إنّ مديراً جديداً يلزم (`moved_nobody`).
  IF public.has_role(auth.uid(), 'admin') THEN
    SELECT COALESCE(_out, '[]'::jsonb) || COALESCE(jsonb_agg(jsonb_build_object('id', q.org_id, 'batch_no', NULL, 'country', q.country_code, 'org', c.name,
             'currency', q.currency, 'month', to_char(q.month, 'YYYY-MM'), 'total', q.total, 'turn', CASE WHEN q.judged THEN 'moved' ELSE 'moved_nobody' END, 'count', q.n) ORDER BY q.month, q.org_id, q.currency, q.judged), '[]'::jsonb)
      INTO _out
      FROM (SELECT m.org_id, o.country_code, m.currency, j.judged, min(m.month) AS month, sum(m.amount) AS total, count(*) AS n
              FROM public.transfer_moved_open(NULL) m JOIN public.orphans o ON o.id = m.orphan_id
             CROSS JOIN LATERAL (SELECT public.transfer_moved_has_judge(m.org_id, m.from_org) AS judged) j
             WHERE m.decision IS NULL AND (NOT j.judged OR NOT public.transfer_owns_org(m.org_id) AND NOT public.transfer_owns_org(m.from_org)) GROUP BY 1, 2, 3, 4) q
      JOIN public.care_organizations c ON c.id = q.org_id;
  END IF;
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
      JOIN public.payment_settlements z ON z.voided_at IS NULL AND (z.payment_id = q.payment OR z.guest_support_id = q.guest)
     WHERE NOT public.transfer_owns_org(public.transfer_source_org(q.payment, q.guest))), '[]'::jsonb));
END $$;

CREATE FUNCTION public.org_transfer_screen() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN (j->>'ok')::boolean IS TRUE THEN j || jsonb_build_object('codes', COALESCE((
           SELECT jsonb_object_agg(d.id, o.code)
             FROM public.care_organizations c JOIN public.transfer_batches b ON b.org_id = c.id AND b.status = 'recorded'
             JOIN public.disbursements d ON d.batch_id = b.id JOIN public.orphans o ON o.id = d.orphan_id
            WHERE c.owner_id = auth.uid()), '{}'::jsonb)) ELSE j END
    FROM public.org_transfer_batches() j
$$;

REVOKE ALL ON FUNCTION public.transfer_turn_code(public.transfer_batches, TEXT), public.transfer_batch_screen(UUID),
  public.transfer_turns(), public.admin_transfer_settlements(TEXT[]), public.org_transfer_screen(),
  public.transfer_batch_log(UUID), public.admin_transfer_export(TEXT, DATE, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_batch_screen(UUID), public.transfer_turns(),
  public.admin_transfer_settlements(TEXT[]), public.org_transfer_screen(),
  public.transfer_batch_log(UUID), public.admin_transfer_export(TEXT, DATE, DATE) TO authenticated;
