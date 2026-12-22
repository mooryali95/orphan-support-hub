-- تحويل جهة الرعاية — الوصول والتسليم بإيصالٍ لكلّ طفل، وتأكيد شخصٍ ثالث، وما عاد من المال.
-- Receipt by the organisation, one slip per child, the third person confirms, returned money in two steps.
--
--  * الجهة تسجّل ما وصلها وما سلّمته، وصاحب حسابها وحده يسجّل؛ والتأكيد لمن سُمّي ولم يشارك في خطوةٍ قبله.
--  * ما سُلّم أقلّ من المستحقّ لا يُؤكَّد. وأسرةٌ لم يُوصل إليها حالةٌ معلنة لا ضغطٌ على إيصالٍ مصنوع.
--  * ما عاد من المال يقترحه المعتمِد ويؤكّد رصيدَ البنك شخصٌ لم يشارك؛ وعندها فقط تعود الدفعة مرشّحة.
--  * لا خبر لكافلٍ من هنا ولا حدثٌ في سجلّه: ذلك قرار مرحلةٍ لاحقة.

-- ═══════════════════════════════════════════════════════════════
-- مساعداتٌ داخلية
-- ═══════════════════════════════════════════════════════════════
-- يقفل تحويل الصفّ (الجهة ثم التحويل) ثم الصفّ نفسه، ويعيده. فارغٌ إن لم يوجد.
CREATE FUNCTION public.transfer_row_lock(_disbursement UUID) RETURNS public.disbursements
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _b UUID := (SELECT batch_id FROM public.disbursements WHERE id = _disbursement);
BEGIN
  IF _b IS NULL THEN RETURN NULL; END IF;
  PERFORM public.transfer_batch_lock(_b);
  SELECT * INTO _d FROM public.disbursements WHERE id = _disbursement FOR UPDATE;
  RETURN _d;
END $$;

-- إعداد الجهة الفعّال الآن: الأشخاص قد يتغيّرون بعد التحويل، والصفوف القديمة يؤكّدها المسمَّون اليوم.
CREATE FUNCTION public.transfer_active_setting(_org UUID, _country TEXT) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.transfer_settings WHERE org_id = _org AND country_code = _country AND status = 'active'
$$;

-- الشخص الثالث: مسمّى للتأكيد، ولم يُعدّ ولم يعتمد ولم يسجّل للجهة ولم يُدخل كشف المزوّد لأحد أسطر التحويل.
CREATE FUNCTION public.transfer_confirmer_code(_batch UUID, _disbursement UUID) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _code TEXT; _uid UUID := auth.uid();
BEGIN
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _batch;
  _code := public.transfer_step_code(public.transfer_active_setting(_b.org_id, _b.country_code), 'confirm');
  IF _code IS NOT NULL THEN RETURN _code; END IF;
  IF _uid = ANY (_b.editors) OR _uid = _b.authorised_by OR _uid IS NOT DISTINCT FROM _b.received_by
     OR EXISTS (SELECT 1 FROM public.disbursements d WHERE d.batch_id = _batch AND d.handed_by = _uid)
     OR EXISTS (SELECT 1 FROM public.transfer_batch_lines l JOIN public.payment_settlements z ON z.id = l.settlement_id
                 WHERE l.batch_id = _batch AND z.evidence = 'provider' AND z.recorded_by = _uid) THEN RETURN 'same_person'; END IF;
  RETURN NULL;
END $$;

-- صفّ الجهة صاحبة الجلسة وحدها، وتحويلها مسجَّل. ومن سُحب اعتماده يُتمّ تسليم ما وصله: المال عنده.
CREATE FUNCTION public.transfer_my_org_batch(_batch UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.transfer_batches b JOIN public.care_organizations c ON c.id = b.org_id
                  WHERE b.id = _batch AND b.status = 'recorded' AND c.owner_id = auth.uid())
$$;

CREATE FUNCTION public.transfer_money_ok(_amount NUMERIC) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT COALESCE(_amount > 0 AND _amount < 1000000000 AND _amount = round(_amount, 2), false)
$$;

CREATE FUNCTION public.transfer_ref_used(_ref TEXT) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.transfer_batches x WHERE lower(btrim(x.bank_ref)) = lower(btrim(_ref)))
      OR EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.state <> 'refused' AND lower(btrim(r.bank_ref)) = lower(btrim(_ref)))
$$;

-- يُغلق التحويل حين لا صفّ معلَّق وما وصل الجهة محسوبٌ كلّه: سُلّم، أو عاد، أو ينتظر أسرته.
CREATE FUNCTION public.transfer_close_check(_batch UUID) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _cc TEXT;
BEGIN
  IF NOT COALESCE((SELECT x.settled FROM public.transfer_batch_balance(_batch) x), false) THEN RETURN false; END IF;
  UPDATE public.transfer_batches SET closed_at = now() WHERE id = _batch AND closed_at IS NULL RETURNING country_code INTO _cc;
  IF FOUND THEN PERFORM public.transfer_log('batch_closed', 'batch', _batch, _cc); END IF;
  RETURN true;
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 1) الجهة: ما وصلها، ثم ما سلّمته طفلاً طفلاً
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.org_transfer_batches() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _org UUID;
BEGIN
  SELECT c.id INTO _org FROM public.care_organizations c WHERE c.owner_id = auth.uid() AND (c.status = 'approved'
     OR EXISTS (SELECT 1 FROM public.transfer_batches b WHERE b.org_id = c.id AND b.status = 'recorded'));
  IF _org IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  -- لا رسم ولا تصحيح ولا كافل: ما تحتاجه الجهة لتسليم المال.
  RETURN jsonb_build_object('ok', true, 'batches', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'batch_no', b.batch_no,
      'month', to_char(b.month, 'YYYY-MM'), 'transferred_on', b.transferred_on, 'total', b.total, 'currency', b.currency,
      'received_on', b.received_on, 'received_amount', b.received_amount, 'received_currency', b.received_currency,
      'undistributed', x.undistributed, 'closed', b.closed_at IS NOT NULL,
      'rows', (SELECT jsonb_agg(jsonb_build_object('id', d.id, 'line_no', l.line_no, 'child', o.display_name,
          'month', to_char(l.month, 'YYYY-MM'), 'amount', l.sent_amount,
          'due', public.transfer_line_due(b.received_currency, b.currency, b.received_amount, l.sent_amount, b.total),
          'status', d.status, 'handed_on', d.handed_on, 'handed_amount', d.handed_amount, 'handed_currency', d.handed_currency,
          'slip', d.slip_path IS NOT NULL, 'problem', d.handover_problem,
          'return_pending', EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = d.id AND r.state = 'proposed'))
          ORDER BY l.line_no)
        FROM public.transfer_batch_lines l JOIN public.disbursements d ON d.id = l.disbursement_id
        JOIN public.orphans o ON o.id = l.orphan_id WHERE l.batch_id = b.id),
      -- الاسم وحده: من لم يدفع كافله، ومن حُجز، ومن لم يصل ماله من المزوّد، سواء.
      'not_in', COALESCE((SELECT jsonb_agg(q.display_name ORDER BY q.display_name) FROM (
          SELECT DISTINCT o.id, o.display_name FROM public.orphans o JOIN public.sponsorships s ON s.orphan_id = o.id AND s.status = 'active'
           WHERE o.org_id = b.org_id AND NOT EXISTS (SELECT 1 FROM public.transfer_batch_lines l
                                                      WHERE l.batch_id = b.id AND l.orphan_id = o.id)) q), '[]'::jsonb))
      ORDER BY b.transferred_on DESC, b.batch_no DESC)
    FROM public.transfer_batches b LEFT JOIN LATERAL public.transfer_batch_balance(b.id) x ON true
   WHERE b.org_id = _org AND b.status = 'recorded'), '[]'::jsonb));
END $$;

CREATE FUNCTION public.org_batch_received(_batch UUID, _received_on DATE, _amount NUMERIC, _currency TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches;
BEGIN
  IF auth.uid() IS NULL OR NOT public.transfer_my_org_batch(_batch) THEN RETURN public.transfer_no('not_found'); END IF;
  _b := public.transfer_batch_lock(_batch);
  IF _received_on IS NULL OR _received_on < _b.transferred_on OR _received_on > public.transfer_today() THEN
    RETURN public.transfer_no('bad_date'); END IF;
  IF COALESCE(_currency, '') !~ '^[A-Z]{3}$' THEN RETURN public.transfer_no('bad_currency'); END IF;
  -- بالعملة نفسها لا يصل أكثر مما أُرسل.
  IF NOT public.transfer_money_ok(_amount) OR (_currency = _b.currency AND _amount > _b.total) THEN RETURN public.transfer_no('bad_amount'); END IF;
  -- بعد أوّل تسليمٍ أو مالٍ عائد: لا يُخفَض ما وصل ولا تتغيّر عملته، فالمستحقّ لكلّ طفلٍ محسوبٌ منه. الزيادة وحدها.
  IF _b.closed_at IS NOT NULL OR (_b.received_on IS NOT NULL
       AND (_currency <> _b.received_currency OR _amount < _b.received_amount)
       AND (EXISTS (SELECT 1 FROM public.disbursements d WHERE d.batch_id = _batch AND (d.handed_on IS NOT NULL OR d.status <> 'transferred'))
            OR EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.batch_id = _batch AND r.state <> 'refused'))) THEN
    RETURN public.transfer_no('locked');
  END IF;
  UPDATE public.transfer_batches SET received_on = _received_on, received_amount = _amount, received_currency = _currency,
         received_by = auth.uid(), received_at = now() WHERE id = _batch;
  PERFORM public.transfer_log('received', 'batch', _batch, _b.country_code, NULL, jsonb_build_object('on', _received_on,
    'amount', _amount, 'currency', _currency, 'before', _b.received_amount));
  PERFORM public.transfer_close_check(_batch);
  RETURN jsonb_build_object('ok', true);
END $$;

-- مسارٌ يصدره الخادم لإيصال صفٍّ بعينه، ويسجَّل قبل الرفع: فلا ملفّ بلا نهاية ولا إيصالٌ لصفٍّ آخر.
CREATE FUNCTION public.org_slip_upload_path(_disbursement UUID, _name TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _ext TEXT; _path TEXT;
BEGIN
  SELECT * INTO _d FROM public.disbursements WHERE id = _disbursement;
  IF auth.uid() IS NULL OR _d.id IS NULL OR NOT public.transfer_my_org_batch(_d.batch_id) THEN RETURN public.transfer_no('not_found'); END IF;
  IF _d.status NOT IN ('transferred', 'waiting_family') THEN RETURN public.transfer_no('bad_state'); END IF;
  _ext := lower(substring(COALESCE(_name, '') FROM '\.([A-Za-z]{3,4})$'));
  _ext := CASE WHEN _ext = 'jpeg' THEN 'jpg' WHEN _ext IN ('jpg', 'png', 'webp', 'pdf') THEN _ext END;
  IF _ext IS NULL THEN RETURN public.transfer_no('slip_type'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('transfer_slip:' || _disbursement::text, 11));
  IF (SELECT count(*) FROM public.transfer_slips WHERE disbursement_id = _disbursement) >= 20 THEN RETURN public.transfer_no('too_many'); END IF;
  _path := _disbursement::text || '/' || gen_random_uuid()::text || '-slip.' || _ext;
  INSERT INTO public.transfer_slips (path, disbursement_id, issued_to) VALUES (_path, _disbursement, auth.uid());
  RETURN jsonb_build_object('ok', true, 'bucket', 'transfer-slips', 'path', _path);
END $$;

CREATE FUNCTION public.org_mark_handover(_disbursement UUID, _handed_on DATE, _amount NUMERIC, _currency TEXT, _slip_path TEXT,
  _problem TEXT DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage AS $$
DECLARE _d public.disbursements; _b public.transfer_batches; _line public.transfer_batch_lines; _obj UUID; _etag TEXT; _used NUMERIC; _cv UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.transfer_my_org_batch((SELECT batch_id FROM public.disbursements WHERE id = _disbursement)) THEN
    RETURN public.transfer_no('not_found'); END IF;
  _d := public.transfer_row_lock(_disbursement);
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _d.batch_id;
  SELECT * INTO _line FROM public.transfer_batch_lines WHERE disbursement_id = _disbursement;
  IF _d.status NOT IN ('transferred', 'waiting_family') THEN RETURN public.transfer_no('bad_state'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.state = 'proposed') THEN
    RETURN public.transfer_no('return_pending'); END IF;
  IF _b.received_on IS NULL THEN RETURN public.transfer_no('received_first'); END IF;

  IF _problem IS NOT NULL THEN
    IF _problem NOT IN ('family_unreachable', 'child_left', 'other') THEN RETURN public.transfer_no('bad_problem'); END IF;
    -- تعذّر التسليم يسحب تسليماً سُجّل خطأً: لا يجتمعان. وما سُحب مكتوبٌ في التدقيق.
    UPDATE public.disbursements SET handover_problem = _problem, problem_at = now(), handed_on = NULL, handed_amount = NULL,
           handed_currency = NULL, handed_by = NULL, handed_at = NULL, slip_path = NULL, slip_object = NULL, slip_etag = NULL
     WHERE id = _disbursement;
    PERFORM public.transfer_log('handover_problem', 'line', _line.id, _b.country_code, _problem,
      CASE WHEN _d.handed_on IS NOT NULL THEN jsonb_build_object('withdrawn', jsonb_build_object('on', _d.handed_on, 'amount', _d.handed_amount, 'slip', _d.slip_path)) END);
    IF _problem = 'child_left' AND NOT EXISTS (SELECT 1 FROM public.transfer_audit a
         WHERE a.action = 'child_left_ticket' AND a.entity_id = _line.id) THEN
      -- لمسؤول الحماية وحده، وفوراً. بلا اسم الطفل: رقم التحويل والسطر يكفيان من يفتحه.
      _cv := public.cc_conversation_open(public.cc_member_contact(auth.uid()), 'form', 'safeguarding', _b.country_code,
                                         'لم يعد الطفل لدى الجهة الميدانية');
      INSERT INTO public.cc_messages (conversation_id, contact_id, direction, channel, body, author)
      SELECT _cv, c.contact_id, 'note', 'internal', 'سجّلت الجهة الميدانية أن الطفل لم يعد عندها. التحويل ' || _b.batch_no
             || '، السطر ' || _line.line_no || '.', auth.uid() FROM public.cc_conversations c WHERE c.id = _cv;
      PERFORM public.transfer_log('child_left_ticket', 'line', _line.id, _b.country_code);
    END IF;
    RETURN jsonb_build_object('ok', true, 'problem', _problem);
  END IF;

  IF _handed_on IS NULL OR _handed_on < _b.received_on OR _handed_on > public.transfer_today() THEN RETURN public.transfer_no('bad_date'); END IF;
  IF NOT public.transfer_money_ok(_amount) THEN RETURN public.transfer_no('bad_amount'); END IF;
  IF _currency IS DISTINCT FROM _b.received_currency THEN RETURN public.transfer_no('bad_currency'); END IF;
  -- مجموع ما سُلّم وما عاد وما ينتظر أسرته لا يتجاوز ما وصل.
  SELECT COALESCE(sum(CASE WHEN d.handed_on IS NOT NULL THEN d.handed_amount WHEN d.status = 'waiting_family'
           THEN public.transfer_line_due(_b.received_currency, _b.currency, _b.received_amount, d.amount, _b.total) END), 0)
         + (SELECT COALESCE(sum(r.amount), 0) FROM public.transfer_returns r WHERE r.batch_id = _b.id AND r.state <> 'refused')
    INTO _used FROM public.disbursements d WHERE d.batch_id = _b.id AND d.id <> _disbursement;
  IF _used + _amount > _b.received_amount THEN RETURN public.transfer_no('over_received'); END IF;
  -- الإيصال: مسارٌ صدر لهذا الصفّ، وملفٌّ موجود، ولم يُستعمل لطفلٍ آخر.
  IF NOT EXISTS (SELECT 1 FROM public.transfer_slips p WHERE p.path = _slip_path AND p.disbursement_id = _disbursement AND p.deleted_at IS NULL) THEN
    RETURN public.transfer_no('slip_missing'); END IF;
  SELECT o.id, NULLIF(btrim(COALESCE(o.metadata->>'eTag', ''), '" '), '') INTO _obj, _etag
    FROM storage.objects o WHERE o.bucket_id = 'transfer-slips' AND o.name = _slip_path;
  IF _obj IS NULL OR _etag IS NULL THEN RETURN public.transfer_no('slip_missing'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('transfer_slip_etag:' || _etag, 11));
  IF EXISTS (SELECT 1 FROM public.disbursements d WHERE d.id <> _disbursement AND (d.slip_object = _obj OR d.slip_etag = _etag)) THEN
    PERFORM public.transfer_log('slip_reused', 'line', _line.id, _b.country_code);
    RETURN public.transfer_no('slip_reused');
  END IF;
  UPDATE public.transfer_slips SET object_id = _obj, etag = _etag, used_at = now() WHERE path = _slip_path;
  UPDATE public.disbursements SET handed_on = _handed_on, handed_amount = _amount, handed_currency = _currency, handed_by = auth.uid(),
         handed_at = now(), slip_path = _slip_path, slip_object = _obj, slip_etag = _etag,
         handover_problem = CASE WHEN status = 'waiting_family' THEN handover_problem END,
         problem_at = CASE WHEN status = 'waiting_family' THEN problem_at END
   WHERE id = _disbursement;
  PERFORM public.transfer_log('handover', 'line', _line.id, _b.country_code, NULL, jsonb_build_object('on', _handed_on,
    'amount', _amount, 'currency', _currency, 'before', _d.handed_amount));
  RETURN jsonb_build_object('ok', true, 'short', _amount < public.transfer_line_due(_b.received_currency, _b.currency,
                                                                                  _b.received_amount, _d.amount, _b.total));
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 2) الإيصال يُفتح من هنا وحده، وكلّ فتحٍ مسجَّل
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.transfer_slip_open(_disbursement UUID) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _cc TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _d FROM public.disbursements WHERE id = _disbursement;
  _cc := (SELECT country_code FROM public.transfer_batches WHERE id = _d.batch_id);
  IF _d.id IS NULL OR NOT (public.has_role(auth.uid(), 'admin') OR EXISTS (SELECT 1 FROM public.country_staff s
        WHERE s.user_id = auth.uid() AND s.country_code = _cc AND s.role = 'supervisor')) THEN RETURN public.transfer_no('not_found'); END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  IF _d.slip_path IS NULL THEN RETURN public.transfer_no('slip_missing'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_slips p WHERE p.path = _d.slip_path AND p.deleted_at IS NOT NULL) THEN
    RETURN public.transfer_no('slip_deleted'); END IF;
  PERFORM public.child_access_record(_d.orphan_id, ARRAY['transfer_slip']);
  PERFORM public.transfer_log('slip_open', 'line', (SELECT id FROM public.transfer_batch_lines WHERE disbursement_id = _disbursement), _cc);
  RETURN jsonb_build_object('ok', true, 'bucket', 'transfer-slips', 'path', _d.slip_path);
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 3) الشخص الثالث
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.transfer_confirm_delivery(_disbursement UUID, _note TEXT DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage AS $$
DECLARE _d public.disbursements; _b public.transfer_batches; _code TEXT; _obj UUID; _etag TEXT;
BEGIN
  IF NOT public.transfer_batch_visible((SELECT batch_id FROM public.disbursements WHERE id = _disbursement)) THEN RETURN public.transfer_no('not_found'); END IF;
  _d := public.transfer_row_lock(_disbursement);
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _d.batch_id;
  _code := public.transfer_confirmer_code(_d.batch_id, _disbursement);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF _d.status = 'delivered' THEN RETURN jsonb_build_object('ok', true, 'status', 'delivered', 'again', true, 'closed', _b.closed_at IS NOT NULL); END IF;
  IF _d.status NOT IN ('transferred', 'waiting_family') THEN RETURN public.transfer_no('bad_state'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.state = 'proposed') THEN
    RETURN public.transfer_no('return_pending'); END IF;
  IF _d.handed_on IS NULL THEN RETURN public.transfer_no('handover_missing'); END IF;
  IF _d.handed_amount < public.transfer_line_due(_b.received_currency, _b.currency, _b.received_amount, _d.amount, _b.total) THEN
    RETURN public.transfer_no('short_handover', jsonb_build_object('handed', _d.handed_amount, 'currency', _d.handed_currency,
      'due', public.transfer_line_due(_b.received_currency, _b.currency, _b.received_amount, _d.amount, _b.total)));
  END IF;
  SELECT o.id, NULLIF(btrim(COALESCE(o.metadata->>'eTag', ''), '" '), '') INTO _obj, _etag
    FROM storage.objects o WHERE o.bucket_id = 'transfer-slips' AND o.name = _d.slip_path;
  IF _obj IS NULL THEN RETURN public.transfer_no('slip_missing'); END IF;
  IF _obj <> _d.slip_object OR _etag IS DISTINCT FROM _d.slip_etag THEN RETURN public.transfer_no('slip_changed'); END IF;
  UPDATE public.disbursements SET status = 'delivered', delivered_at = now(), confirmed_by = auth.uid(), delivery_proof_path = _d.slip_path,
         delivery_proof_object = _obj, delivery_proof_etag = _etag, delivery_note = NULLIF(left(btrim(COALESCE(_note, '')), 1000), '')
   WHERE id = _disbursement;
  PERFORM public.transfer_log('confirm', 'line', (SELECT id FROM public.transfer_batch_lines WHERE disbursement_id = _disbursement), _b.country_code);
  RETURN jsonb_build_object('ok', true, 'status', 'delivered', 'closed', public.transfer_close_check(_d.batch_id));
END $$;

-- أسرةٌ لم يُوصل إليها: يقبل المؤكِّد ما سجّلته الجهة بسببٍ مكتوب. ليست «وصلت»، ولا توقف التحويل كلّه.
CREATE FUNCTION public.transfer_family_wait(_disbursement UUID, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _code TEXT; _cc TEXT;
BEGIN
  IF NOT public.transfer_batch_visible((SELECT batch_id FROM public.disbursements WHERE id = _disbursement)) THEN RETURN public.transfer_no('not_found'); END IF;
  _d := public.transfer_row_lock(_disbursement);
  _code := public.transfer_confirmer_code(_d.batch_id, _disbursement);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF _d.status <> 'transferred' THEN RETURN public.transfer_no('bad_state'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.state = 'proposed') THEN
    RETURN public.transfer_no('return_pending'); END IF;
  IF _d.handed_on IS NOT NULL THEN RETURN public.transfer_no('handover_marked'); END IF;
  IF _d.handover_problem IS NULL THEN RETURN public.transfer_no('problem_missing'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  UPDATE public.disbursements SET status = 'waiting_family', waiting_by = auth.uid(), waiting_reason = btrim(_reason) WHERE id = _disbursement;
  _cc := (SELECT country_code FROM public.transfer_batches WHERE id = _d.batch_id);
  PERFORM public.transfer_log('family_wait', 'line', (SELECT id FROM public.transfer_batch_lines WHERE disbursement_id = _disbursement), _cc, btrim(_reason));
  RETURN jsonb_build_object('ok', true, 'status', 'waiting_family', 'closed', public.transfer_close_check(_d.batch_id));
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 4) المال العائد: يقترحه المعتمِد، ويؤكّد وصوله إلى البنك من لم يشارك
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.transfer_return_code(_b public.transfer_batches, _returned_on DATE, _bank_ref TEXT, _reason TEXT) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN _returned_on IS NULL OR _returned_on < _b.transferred_on OR _returned_on > public.transfer_today() THEN 'bad_date'
    WHEN length(btrim(COALESCE(_bank_ref, ''))) NOT BETWEEN 3 AND 120 THEN 'bad_bank_ref'
    WHEN public.transfer_ref_used(_bank_ref) THEN 'bank_ref_used'
    WHEN NOT public.transfer_reason_ok(_reason) THEN 'reason_required' END
$$;

CREATE FUNCTION public.transfer_return_propose(_disbursement UUID, _returned_on DATE, _bank_ref TEXT, _amount NUMERIC, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _b public.transfer_batches; _code TEXT; _id UUID;
BEGIN
  PERFORM public.transfer_need_admin();
  _d := public.transfer_row_lock(_disbursement);
  IF _d.id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _d.batch_id;
  _code := public.transfer_step_code(public.transfer_active_setting(_b.org_id, _b.country_code), 'approve');
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF _d.status NOT IN ('transferred', 'waiting_family') THEN RETURN public.transfer_no('bad_state'); END IF;
  -- سُجّل أنه سُلّم بإيصال: لا يُرسل للطفل نفسه مرّتين.
  IF _d.handed_on IS NOT NULL THEN RETURN public.transfer_no('handover_marked'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.state = 'proposed') THEN
    RETURN public.transfer_no('return_pending'); END IF;
  IF NOT public.transfer_money_ok(_amount) OR _amount > COALESCE(public.transfer_line_due(_b.received_currency, _b.currency,
       _b.received_amount, _d.amount, _b.total), _d.amount) THEN RETURN public.transfer_no('bad_amount'); END IF;
  _code := public.transfer_return_code(_b, _returned_on, _bank_ref, _reason);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  INSERT INTO public.transfer_returns (batch_id, disbursement_id, amount, currency, returned_on, bank_ref, reason, proposed_by)
  VALUES (_b.id, _disbursement, _amount, COALESCE(_b.received_currency, _b.currency), _returned_on, btrim(_bank_ref), btrim(_reason), auth.uid())
  RETURNING id INTO _id;
  PERFORM public.transfer_log('return_propose', 'return', _id, _b.country_code, btrim(_reason), jsonb_build_object('batch', _b.batch_no, 'amount', _amount));
  RETURN jsonb_build_object('ok', true, 'id', _id);
END $$;

-- باقي ما وصل الجهة بعد أن استقرّ كلّ صفّ: يحسبه الخادم ولا يكتبه أحد.
CREATE FUNCTION public.transfer_remainder_propose(_batch UUID, _returned_on DATE, _bank_ref TEXT, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _code TEXT; _id UUID; _x RECORD;
BEGIN
  PERFORM public.transfer_need_admin();
  _b := public.transfer_batch_lock(_batch);
  IF _b.id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  _code := public.transfer_step_code(public.transfer_active_setting(_b.org_id, _b.country_code), 'approve');
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF _b.status <> 'recorded' OR _b.closed_at IS NOT NULL THEN RETURN public.transfer_no('bad_state'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.batch_id = _batch AND r.state = 'proposed') THEN RETURN public.transfer_no('return_pending'); END IF;
  SELECT * INTO _x FROM public.transfer_batch_balance(_batch);
  IF _x.open_rows > 0 THEN RETURN public.transfer_no('rows_open', jsonb_build_object('count', _x.open_rows)); END IF;
  IF COALESCE(_x.undistributed - _x.waiting, 0) <= 0 THEN RETURN public.transfer_no('nothing_left'); END IF;
  _code := public.transfer_return_code(_b, _returned_on, _bank_ref, _reason);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  INSERT INTO public.transfer_returns (batch_id, amount, currency, returned_on, bank_ref, reason, proposed_by)
  VALUES (_batch, _x.undistributed - _x.waiting, _b.received_currency, _returned_on, btrim(_bank_ref), btrim(_reason), auth.uid()) RETURNING id INTO _id;
  PERFORM public.transfer_log('return_propose', 'return', _id, _b.country_code, btrim(_reason),
    jsonb_build_object('batch', _b.batch_no, 'amount', _x.undistributed - _x.waiting, 'remainder', true));
  RETURN jsonb_build_object('ok', true, 'id', _id, 'amount', _x.undistributed - _x.waiting, 'currency', _b.received_currency);
END $$;

CREATE FUNCTION public.transfer_return_decide(_return UUID, _confirm BOOLEAN, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r public.transfer_returns; _b public.transfer_batches; _code TEXT;
BEGIN
  IF NOT public.transfer_batch_visible((SELECT batch_id FROM public.transfer_returns WHERE id = _return)) THEN RETURN public.transfer_no('not_found'); END IF;
  _b := public.transfer_batch_lock((SELECT batch_id FROM public.transfer_returns WHERE id = _return));
  SELECT * INTO _r FROM public.transfer_returns WHERE id = _return FOR UPDATE;
  IF _r.proposed_by = auth.uid() THEN RETURN public.transfer_no('same_person'); END IF;
  _code := public.transfer_confirmer_code(_b.id, _r.disbursement_id);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF _r.state <> 'proposed' THEN RETURN public.transfer_no('bad_state'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  UPDATE public.transfer_returns SET state = CASE WHEN _confirm IS TRUE THEN 'confirmed' ELSE 'refused' END,
         decided_by = auth.uid(), decided_at = now(), decide_reason = btrim(_reason) WHERE id = _return;
  IF _confirm IS TRUE AND _r.disbursement_id IS NOT NULL THEN
    UPDATE public.disbursements SET status = 'returned', returned_on = _r.returned_on, returned_ref = _r.bank_ref WHERE id = _r.disbursement_id;
    -- الآن فقط تعود الدفعة مرشّحة، وعلى سطرها القادم «أُرسلت من قبل وعادت».
    UPDATE public.transfer_batch_lines SET released_at = now(), release_reason = 'returned' WHERE disbursement_id = _r.disbursement_id;
  END IF;
  PERFORM public.transfer_log(CASE WHEN _confirm IS TRUE THEN 'return_confirm' ELSE 'return_refuse' END, 'return', _return, _b.country_code, btrim(_reason));
  RETURN jsonb_build_object('ok', true, 'state', CASE WHEN _confirm IS TRUE THEN 'confirmed' ELSE 'refused' END,
                            'closed', _confirm IS TRUE AND public.transfer_close_check(_b.id));
END $$;

-- ═══════════════════════════════════════════════════════════════
-- الصلاحيات
-- ═══════════════════════════════════════════════════════════════
REVOKE ALL ON FUNCTION
  public.transfer_row_lock(UUID), public.transfer_active_setting(UUID, TEXT), public.transfer_confirmer_code(UUID, UUID),
  public.transfer_my_org_batch(UUID), public.transfer_money_ok(NUMERIC), public.transfer_ref_used(TEXT), public.transfer_close_check(UUID),
  public.transfer_return_code(public.transfer_batches, DATE, TEXT, TEXT),
  public.org_transfer_batches(), public.org_batch_received(UUID, DATE, NUMERIC, TEXT), public.org_slip_upload_path(UUID, TEXT),
  public.org_mark_handover(UUID, DATE, NUMERIC, TEXT, TEXT, TEXT), public.transfer_slip_open(UUID),
  public.transfer_confirm_delivery(UUID, TEXT), public.transfer_family_wait(UUID, TEXT),
  public.transfer_return_propose(UUID, DATE, TEXT, NUMERIC, TEXT), public.transfer_remainder_propose(UUID, DATE, TEXT, TEXT),
  public.transfer_return_decide(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.org_transfer_batches(), public.org_batch_received(UUID, DATE, NUMERIC, TEXT), public.org_slip_upload_path(UUID, TEXT),
  public.org_mark_handover(UUID, DATE, NUMERIC, TEXT, TEXT, TEXT), public.transfer_slip_open(UUID),
  public.transfer_confirm_delivery(UUID, TEXT), public.transfer_family_wait(UUID, TEXT),
  public.transfer_return_propose(UUID, DATE, TEXT, NUMERIC, TEXT), public.transfer_remainder_propose(UUID, DATE, TEXT, TEXT),
  public.transfer_return_decide(UUID, BOOLEAN, TEXT) TO authenticated;
