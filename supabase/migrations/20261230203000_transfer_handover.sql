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
  SELECT * INTO _d FROM public.disbursements WHERE id = _disbursement FOR NO KEY UPDATE;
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
DECLARE _b public.transfer_batches; _code TEXT;
BEGIN
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _batch;
  _code := public.transfer_step_code(public.transfer_active_setting(_b.org_id, _b.country_code), 'confirm');
  IF _code IS NOT NULL THEN RETURN _code; END IF;
  RETURN CASE WHEN public.transfer_took_part(_batch) THEN 'same_person' END;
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

-- ومبلغٌ يُكتب كما في كشف البنك: بكسور عملته، فعُشرُ الألف في الدينار ليس خطأً.
CREATE FUNCTION public.transfer_bank_money_ok(_amount NUMERIC, _currency TEXT) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT COALESCE(_amount > 0 AND _amount < 1000000000 AND _amount = round(_amount, public.money_scale(_currency)), false)
$$;

-- أكثرُ ما يخرج لصفٍّ من تحويلٍ عُرفت أنصبتُه (وصل كاملاً، أو قُبل): ما وصل ناقصاً ما خرج لغيره، وما يحقّ لمن لم يُسلَّم له
-- بعد، وما اقتُرحت إعادتُه. فالزيادةُ لأسرةٍ تكون من باقي التقريب وحده. فارغٌ ما لم تُعرف الأنصبة.
CREATE FUNCTION public.transfer_row_room(_disbursement UUID) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT GREATEST((SELECT u.due FROM public.transfer_batch_dues(b.id) u WHERE u.id = _disbursement),
           b.received_amount - (SELECT COALESCE(public.transfer_claims(b.id, array_agg(u.id), array_agg(u.due), true), 0)
                                  FROM public.transfer_batch_dues(b.id) u WHERE u.id <> _disbursement))
    FROM public.transfer_batches b
   WHERE b.id = (SELECT x.batch_id FROM public.disbursements x WHERE x.id = _disbursement) AND public.transfer_received_state(b.id) IN ('ok', 'accepted')
$$;
REVOKE ALL ON FUNCTION public.transfer_bank_money_ok(NUMERIC, TEXT), public.transfer_row_room(UUID) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.transfer_ref_used(_ref TEXT) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.transfer_batches x WHERE lower(btrim(x.bank_ref)) = lower(btrim(_ref)))
      OR EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.state <> 'refused' AND lower(btrim(r.bank_ref)) = lower(btrim(_ref)))
$$;

-- يُغلق التحويل حين لا صفّ معلَّق وما وصل الجهة محسوبٌ كلّه: سُلّم، أو عاد، أو ينتظر أسرته. ويُفتح ثانيةً إن اختلّ
-- حسابه بعد الإغلاق: أسرةٌ كانت تنتظر سُلّم لها بعضُ نصيبها، أو عاد بعضُه.
-- ولا يعود سطرُ طفلٍ مرشّحاً حتى يُحسب نصيبه كلّه: عاد، أو قُبل نقصه، أو استقرّ التحويل كلّه.
CREATE FUNCTION public.transfer_close_check(_batch UUID) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _cc TEXT; _back UUID[]; _ok BOOLEAN := COALESCE((SELECT x.settled FROM public.transfer_batch_balance(_batch) x), false);
BEGIN
  UPDATE public.transfer_batches SET closed_at = CASE WHEN _ok THEN now() END
   WHERE id = _batch AND (closed_at IS NULL) = _ok RETURNING country_code INTO _cc;
  IF FOUND THEN PERFORM public.transfer_log(CASE WHEN _ok THEN 'batch_closed' ELSE 'batch_reopened' END, 'batch', _batch, _cc); END IF;
  WITH back AS (
    UPDATE public.transfer_batch_lines l SET released_at = now(), release_reason = 'returned'
     WHERE l.batch_id = _batch AND l.released_at IS NULL AND (public.transfer_row_missing(l.disbursement_id) <= 0
        OR (_ok AND EXISTS (SELECT 1 FROM public.disbursements d WHERE d.id = l.disbursement_id AND d.status = 'returned')))
    RETURNING l.sponsorship_id)
  SELECT array_agg(DISTINCT q.sponsorship_id) INTO _back FROM back q;
  -- عاد مالُ كفالةٍ لن يصل مالها من نفسه: يُسأل عنه الآن، لا في الدور التالي.
  IF _back IS NOT NULL THEN PERFORM public.charge_hold_touch(_back); END IF;
  RETURN _ok;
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
      -- أكثر ما قد يصلها بعملة التحويل: المُرسل ناقصاً ما أعاده البنك قبل أن يصلها.
      'expected', public.transfer_effective_total(b.id),
      'undistributed', x.undistributed, 'leftover', x.leftover, 'closed', b.closed_at IS NOT NULL,
      'rows', (SELECT jsonb_agg(jsonb_build_object('id', d.id, 'line_no', l.line_no, 'child', o.display_name,
          'month', to_char(l.month, 'YYYY-MM'), 'amount', l.sent_amount,
          'due', u.due,
          'status', d.status, 'handed_on', d.handed_on, 'handed_amount', d.handed_amount, 'handed_currency', d.handed_currency,
          'slip', d.slip_path IS NOT NULL, 'slip_refused', d.slip_refused_reason, 'problem', d.handover_problem,
          'return_pending', EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = d.id AND r.state = 'proposed'))
          ORDER BY l.line_no)
        FROM public.transfer_batch_lines l JOIN public.disbursements d ON d.id = l.disbursement_id
        JOIN public.orphans o ON o.id = l.orphan_id LEFT JOIN public.transfer_batch_dues(b.id) u ON u.id = d.id WHERE l.batch_id = b.id),
      -- الاسم وحده: من لم يدفع كافله، ومن حُجز أو أُوقف خصمه، ومن لم يصل ماله من المزوّد، سواء.
      -- والموقوفة كالجارية: اسمٌ يختفي من القائمة يقول للجهة إنّنا أوقفنا التحصيل.
      'not_in', COALESCE((SELECT jsonb_agg(q.display_name ORDER BY q.display_name) FROM (
          SELECT DISTINCT o.id, o.display_name FROM public.orphans o JOIN public.sponsorships s ON s.orphan_id = o.id AND s.status IN ('active', 'paused')
           WHERE o.org_id = b.org_id AND NOT EXISTS (SELECT 1 FROM public.transfer_batch_lines l
                                                      WHERE l.batch_id = b.id AND l.orphan_id = o.id)) q), '[]'::jsonb))
      ORDER BY b.transferred_on DESC, b.batch_no DESC)
    FROM public.transfer_batches b LEFT JOIN LATERAL public.transfer_batch_balance(b.id) x ON true
   WHERE b.org_id = _org AND b.status = 'recorded'), '[]'::jsonb));
END $$;

CREATE FUNCTION public.org_batch_received(_batch UUID, _received_on DATE, _amount NUMERIC, _currency TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _total NUMERIC; _same BOOLEAN; _fx NUMERIC; _fx_on DATE; _fx_id UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.transfer_my_org_batch(_batch) THEN RETURN public.transfer_no('not_found'); END IF;
  _b := public.transfer_batch_lock(_batch);
  -- مالٌ يُقال إنه عاد قبل أن يصل: يُحسم أوّلاً، فمنه يُعرف كم كان في الطريق.
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.batch_id = _batch AND r.before_receipt AND r.state = 'proposed') THEN
    RETURN public.transfer_no('return_pending'); END IF;
  _total := public.transfer_effective_total(_batch);
  IF _received_on IS NULL OR _received_on < _b.transferred_on OR _received_on > public.transfer_today() THEN
    RETURN public.transfer_no('bad_date'); END IF;
  IF COALESCE(_currency, '') !~ '^[A-Z]{3}$' THEN RETURN public.transfer_no('bad_currency'); END IF;
  -- بالعملة نفسها لا يصل أكثر مما أُرسل ولم يعد.
  IF NOT public.transfer_bank_money_ok(_amount, _currency) OR (_currency = _b.currency AND _amount > _total) THEN RETURN public.transfer_no('bad_amount'); END IF;
  _amount := round(_amount, public.money_scale(_currency));
  -- بعد أوّل تسليمٍ أو مالٍ عائد: لا يُخفَض ما وصل ولا تتغيّر عملته، فالمستحقّ لكلّ طفلٍ محسوبٌ منه. الزيادة وحدها.
  IF _b.closed_at IS NOT NULL OR _total <= 0 OR (_b.received_on IS NOT NULL
       AND (_currency <> _b.received_currency OR _amount < _b.received_amount)
       AND (EXISTS (SELECT 1 FROM public.disbursements d WHERE d.batch_id = _batch
                     AND (d.handed_on IS NOT NULL OR d.status IN ('delivered', 'waiting_family')))
            OR EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.batch_id = _batch AND r.state <> 'refused' AND NOT r.before_receipt))) THEN
    RETURN public.transfer_no('locked');
  END IF;
  -- بعملةٍ أخرى: يُحفظ سعر المنصّة يوم سُجّل. وسعرُ المثال المزروع ليس سعراً. ومبلغٌ تغيّر يُسقط قبولاً سبقه.
  _same := _amount IS NOT DISTINCT FROM _b.received_amount AND _currency IS NOT DISTINCT FROM _b.received_currency;
  IF _currency <> _b.currency THEN
    SELECT (q->>'rate')::numeric, (q->>'as_of')::date, x.id INTO _fx, _fx_on, _fx_id FROM public.public_fx_quote(_b.currency, _currency) q
      JOIN public.fx_rates x ON x.id = (q->>'id')::uuid AND NOT public.fx_source_is_seed(x.source);
  END IF;
  UPDATE public.transfer_batches SET received_on = _received_on, received_amount = _amount, received_currency = _currency,
         received_by = auth.uid(), received_at = now(), received_fx = _fx, received_fx_on = _fx_on, received_fx_id = _fx_id,
         received_ok_by = CASE WHEN _same THEN received_ok_by END, received_ok_at = CASE WHEN _same THEN received_ok_at END,
         received_ok_reason = CASE WHEN _same THEN received_ok_reason END WHERE id = _batch;
  PERFORM public.transfer_log('received', 'batch', _batch, _b.country_code, NULL, jsonb_build_object('on', _received_on,
    'amount', _amount, 'currency', _currency, 'before', _b.received_amount, 'platform_rate', _fx, 'state', public.transfer_received_state(_batch),
    'doubt', public.transfer_rate_doubt(_batch)));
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
DECLARE _d public.disbursements; _b public.transfer_batches; _line public.transfer_batch_lines; _obj UUID; _etag TEXT; _used NUMERIC; _room NUMERIC; _cv UUID;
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
           handed_currency = NULL, handed_by = NULL, handed_at = NULL, slip_path = NULL, slip_object = NULL, slip_etag = NULL,
           slip_refused_reason = NULL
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
    PERFORM public.transfer_close_check(_b.id);
    RETURN jsonb_build_object('ok', true, 'problem', _problem);
  END IF;

  IF _handed_on IS NULL OR _handed_on < _b.received_on OR _handed_on > public.transfer_today() THEN RETURN public.transfer_no('bad_date'); END IF;
  IF NOT public.transfer_money_ok(_amount) THEN RETURN public.transfer_no('bad_amount'); END IF;
  IF _currency IS DISTINCT FROM _b.received_currency THEN RETURN public.transfer_no('bad_currency'); END IF;
  -- عُرفت الأنصبة: نصيبُ كلّ طفلٍ محفوظٌ له، لا يأخذ غيره منه سنتاً فلا يبقى له ما يُؤكَّد.
  _room := public.transfer_row_room(_disbursement);
  IF _amount > _room THEN RETURN public.transfer_no('over_received'); END IF;
  -- ولم تُعرف بعد: مجموع ما سُلّم وما عاد وما ينتظر أسرته لا يتجاوز ما وصل.
  SELECT COALESCE(sum(CASE WHEN d.handed_on IS NOT NULL THEN d.handed_amount WHEN d.status = 'waiting_family' THEN u.due END), 0)
         + (SELECT COALESCE(sum(r.amount), 0) FROM public.transfer_returns r
             WHERE r.batch_id = _b.id AND r.state <> 'refused' AND NOT r.before_receipt)
    INTO _used FROM public.disbursements d LEFT JOIN public.transfer_batch_dues(_b.id) u ON u.id = d.id
   WHERE d.batch_id = _b.id AND d.id <> _disbursement;
  IF _room IS NULL AND _used + _amount > _b.received_amount THEN RETURN public.transfer_no('over_received'); END IF;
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
  -- والصورة نفسها لهذا الطفل: لا تشهد لمبلغٍ غير الذي سُجّل بها، ولا تعود بعد أن ردّها من يؤكّد.
  IF EXISTS (SELECT 1 FROM public.transfer_slips p WHERE p.disbursement_id = _disbursement AND p.etag = _etag
               AND (p.refused_at IS NOT NULL OR p.used_amount <> _amount)) THEN
    PERFORM public.transfer_log('slip_same', 'line', _line.id, _b.country_code);
    RETURN public.transfer_no('slip_same');
  END IF;
  UPDATE public.transfer_slips SET object_id = _obj, etag = _etag, used_at = now(), used_amount = _amount WHERE path = _slip_path;
  UPDATE public.disbursements SET handed_on = _handed_on, handed_amount = _amount, handed_currency = _currency, handed_by = auth.uid(),
         handed_at = now(), slip_path = _slip_path, slip_object = _obj, slip_etag = _etag, slip_refused_reason = NULL,
         handover_problem = CASE WHEN status = 'waiting_family' THEN handover_problem END,
         problem_at = CASE WHEN status = 'waiting_family' THEN problem_at END
   WHERE id = _disbursement;
  PERFORM public.transfer_log('handover', 'line', _line.id, _b.country_code, NULL, jsonb_build_object('on', _handed_on,
    'amount', _amount, 'currency', _currency, 'before', _d.handed_amount));
  -- أسرةٌ كانت تنتظر في تحويلٍ أُغلق: يُفتح حتى يُؤكَّد ما سُلّم لها.
  PERFORM public.transfer_close_check(_b.id);
  RETURN jsonb_build_object('ok', true, 'short', _amount < public.transfer_row_due(_disbursement));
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

-- فتح السائل نفسه الإيصال القائم الآن: فتحُ صورةٍ استُبدلت بعده لا يُحسب.
CREATE FUNCTION public.transfer_slip_seen(_disbursement UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT max(a.id) FILTER (WHERE a.action = 'slip_open' AND a.actor = auth.uid()) > max(a.id) FILTER (WHERE a.action = 'handover')
    FROM public.transfer_audit a JOIN public.transfer_batch_lines l ON l.id = a.entity_id
   WHERE a.entity = 'line' AND l.disbursement_id = _disbursement), false)
$$;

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
  -- المستحقّ محسوبٌ ممّا قالت الجهة إنه وصلها: لا يُؤكَّد عليه تسليمٌ قبل أن يُصدَّق.
  IF public.transfer_received_state(_b.id) = 'unverified' THEN RETURN public.transfer_no('received_unverified'); END IF;
  IF _d.handed_amount < public.transfer_row_due(_disbursement) THEN
    RETURN public.transfer_no('short_handover', jsonb_build_object('handed', _d.handed_amount, 'currency', _d.handed_currency,
      'due', public.transfer_row_due(_disbursement)));
  END IF;
  SELECT o.id, NULLIF(btrim(COALESCE(o.metadata->>'eTag', ''), '" '), '') INTO _obj, _etag
    FROM storage.objects o WHERE o.bucket_id = 'transfer-slips' AND o.name = _d.slip_path;
  IF _obj IS NULL THEN RETURN public.transfer_no('slip_missing'); END IF;
  IF _obj <> _d.slip_object OR _etag IS DISTINCT FROM _d.slip_etag THEN RETURN public.transfer_no('slip_changed'); END IF;
  IF NOT public.transfer_slip_seen(_disbursement) THEN RETURN public.transfer_no('slip_not_opened'); END IF;
  UPDATE public.disbursements SET status = 'delivered', delivered_at = now(), confirmed_by = auth.uid(), delivery_proof_path = _d.slip_path,
         delivery_proof_object = _obj, delivery_proof_etag = _etag, delivery_note = NULLIF(left(btrim(COALESCE(_note, '')), 1000), '')
   WHERE id = _disbursement;
  PERFORM public.transfer_log('confirm', 'line', (SELECT id FROM public.transfer_batch_lines WHERE disbursement_id = _disbursement), _b.country_code);
  RETURN jsonb_build_object('ok', true, 'status', 'delivered', 'closed', public.transfer_close_check(_d.batch_id));
END $$;

-- الإيصال لا يطابق ما كُتب: يردّه من يؤكّد بسببٍ تقرؤه الجهة، فيعود الصفّ إليها ينتظر إيصالاً آخر.
CREATE FUNCTION public.transfer_slip_refuse(_disbursement UUID, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _b public.transfer_batches; _code TEXT;
BEGIN
  IF NOT public.transfer_batch_visible((SELECT batch_id FROM public.disbursements WHERE id = _disbursement)) THEN RETURN public.transfer_no('not_found'); END IF;
  _d := public.transfer_row_lock(_disbursement);
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _d.batch_id;
  _code := public.transfer_confirmer_code(_d.batch_id, _disbursement);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF _d.status NOT IN ('transferred', 'waiting_family') THEN RETURN public.transfer_no('bad_state'); END IF;
  IF _d.handed_on IS NULL THEN RETURN public.transfer_no('handover_missing'); END IF;
  IF NOT public.transfer_slip_seen(_disbursement) THEN RETURN public.transfer_no('slip_not_opened'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  UPDATE public.transfer_slips SET refused_at = now() WHERE disbursement_id = _disbursement AND etag = _d.slip_etag;
  UPDATE public.disbursements SET handed_on = NULL, handed_amount = NULL, handed_currency = NULL, handed_by = NULL, handed_at = NULL,
         slip_path = NULL, slip_object = NULL, slip_etag = NULL, slip_refused_reason = btrim(_reason) WHERE id = _disbursement;
  PERFORM public.transfer_log('slip_refuse', 'line', (SELECT id FROM public.transfer_batch_lines WHERE disbursement_id = _disbursement), _b.country_code,
    btrim(_reason), jsonb_build_object('on', _d.handed_on, 'amount', _d.handed_amount, 'currency', _d.handed_currency, 'slip', _d.slip_path));
  PERFORM public.transfer_close_check(_d.batch_id);
  RETURN jsonb_build_object('ok', true);
END $$;

-- وصل بعملةٍ أخرى بسعرٍ بعيدٍ عن سعر المنصّة، أو لا سعر لها عندها، أو وصل بعملته أقلّ ممّا أُرسل: يقبله بسببٍ مديرٌ لم
-- يشارك في التحويل، بعد أن يرى إشعار البنك. قبله لا يُغلق التحويل، ولا يُؤكَّد على مبلغٍ بعملةٍ أخرى تسليمٌ ولا عائد.
CREATE FUNCTION public.transfer_received_accept(_batch UUID, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches;
BEGIN
  PERFORM public.transfer_need_admin();
  _b := public.transfer_batch_lock(_batch);
  IF _b.id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  IF public.transfer_owns_org(_b.org_id) THEN RETURN public.transfer_no('person_is_org'); END IF;
  IF COALESCE(public.transfer_received_state(_batch), 'none') NOT IN ('unverified', 'short') THEN RETURN public.transfer_no('bad_state'); END IF;
  IF public.transfer_took_part(_batch) THEN RETURN public.transfer_no('same_person'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  UPDATE public.transfer_batches SET received_ok_by = auth.uid(), received_ok_at = now(), received_ok_reason = btrim(_reason) WHERE id = _batch;
  PERFORM public.transfer_log('received_accept', 'batch', _batch, _b.country_code, btrim(_reason), jsonb_build_object(
    'amount', _b.received_amount, 'currency', _b.received_currency, 'platform_rate', _b.received_fx));
  RETURN jsonb_build_object('ok', true, 'closed', public.transfer_close_check(_batch));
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
  UPDATE public.disbursements SET status = 'waiting_family', waiting_by = auth.uid(), waiting_at = now(), waiting_reason = btrim(_reason) WHERE id = _disbursement;
  _cc := (SELECT country_code FROM public.transfer_batches WHERE id = _d.batch_id);
  PERFORM public.transfer_log('family_wait', 'line', (SELECT id FROM public.transfer_batch_lines WHERE disbursement_id = _disbursement), _cc, btrim(_reason));
  RETURN jsonb_build_object('ok', true, 'status', 'waiting_family', 'closed', public.transfer_close_check(_d.batch_id));
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 4) المال العائد: يقترحه المعتمِد، ويؤكّد وصوله إلى البنك من لم يشارك
-- ═══════════════════════════════════════════════════════════════
-- ما عاد أقلّ من النصيب لا يُعيد الدفعة مرشّحة: يعود باقيه، أو يُقبل نقصه بسببٍ وشخصين (`transfer_shortfall_propose`).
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
  -- يُكتب كما في كشف البنك بكسره: نصيبُه قبل التقريب لا ما يُسلَّم في اليد. ولا يعود من الجهة أكثرُ ممّا بقي عندها ممّا قالت
  -- إنه وصلها، ولا شيءٌ من نصيب غيره.
  IF NOT public.transfer_bank_money_ok(_amount, COALESCE(_b.received_currency, _b.currency))
     OR _amount > COALESCE((SELECT u.share FROM public.transfer_batch_dues(_b.id) u WHERE u.id = _disbursement), _d.amount)
     OR _amount > public.transfer_row_room(_disbursement)
     OR (_b.received_on IS NOT NULL AND _amount > (SELECT x.undistributed FROM public.transfer_batch_balance(_b.id) x)) THEN
    RETURN public.transfer_no('bad_amount'); END IF;
  _code := public.transfer_return_code(_b, _returned_on, _bank_ref, _reason);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  INSERT INTO public.transfer_returns (batch_id, disbursement_id, before_receipt, amount, currency, returned_on, bank_ref, reason, proposed_by)
  VALUES (_b.id, _disbursement, _b.received_on IS NULL, round(_amount, public.money_scale(COALESCE(_b.received_currency, _b.currency))), COALESCE(_b.received_currency, _b.currency), _returned_on, btrim(_bank_ref), btrim(_reason), auth.uid())
  RETURNING id INTO _id;
  PERFORM public.transfer_log('return_propose', 'return', _id, _b.country_code, btrim(_reason), jsonb_build_object('batch', _b.batch_no, 'amount', _amount));
  RETURN jsonb_build_object('ok', true, 'id', _id);
END $$;

-- ما ينقص الآن من نصيب صفٍّ عاد ناقصاً: لا يزيد على ما ينقص الحساب نفسه، فقد يكون باقيه عاد مع غيره. يقرؤه من يقترح ومن يؤكّد.
CREATE FUNCTION public.transfer_shortfall_gap(_disbursement UUID) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT LEAST(public.transfer_row_missing(_disbursement), CASE WHEN r.before_receipt THEN x.before_gap ELSE LEAST(x.undistributed - x.waiting, x.leftover) END)
    FROM public.transfer_returns r CROSS JOIN LATERAL public.transfer_batch_balance(r.batch_id) x
   WHERE r.disbursement_id = _disbursement AND r.kind = 'return' AND r.state = 'confirmed'
$$;
REVOKE ALL ON FUNCTION public.transfer_shortfall_gap(UUID) FROM PUBLIC, anon, authenticated;

-- عاد نصيب طفلٍ ناقصاً ولن يعود باقيه (رسم بنكٍ مثلاً): يحسب الخادم النقص، ويقترحه المعتمِد بسبب، ويقرّه من لم يشارك
-- بـ`transfer_return_decide`. عندها تتحمّله الندوة، وتعود دفعة الطفل مرشّحةً كاملة.
CREATE FUNCTION public.transfer_shortfall_propose(_disbursement UUID, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _b public.transfer_batches; _code TEXT; _id UUID; _r public.transfer_returns; _n NUMERIC;
BEGIN
  PERFORM public.transfer_need_admin();
  _d := public.transfer_row_lock(_disbursement);
  IF _d.id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _d.batch_id;
  _code := public.transfer_step_code(public.transfer_active_setting(_b.org_id, _b.country_code), 'approve');
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF public.transfer_row_missing(_disbursement) IS NULL THEN RETURN public.transfer_no('bad_state'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.batch_id = _b.id AND r.state = 'proposed'
              AND (r.disbursement_id = _disbursement OR r.disbursement_id IS NULL)) THEN RETURN public.transfer_no('return_pending'); END IF;
  SELECT * INTO _r FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.kind = 'return' AND r.state = 'confirmed';
  -- وصل ناقصاً ولم يُقبل: لا يُعرف بعدُ كم نصيبُ كلّ طفلٍ ممّا وصل، فنقصُ أحدهم يؤخذ من نصيب غيره.
  IF NOT _r.before_receipt AND public.transfer_received_state(_b.id) IN ('unverified', 'short')
     AND EXISTS (SELECT 1 FROM public.transfer_batch_balance(_b.id) x WHERE x.undistributed > x.waiting) THEN RETURN public.transfer_no('received_unverified'); END IF;
  _n := public.transfer_shortfall_gap(_disbursement);
  IF _n <= 0 THEN RETURN public.transfer_no('nothing_left'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  INSERT INTO public.transfer_returns (batch_id, disbursement_id, kind, before_receipt, amount, currency, returned_on, reason, proposed_by)
  VALUES (_b.id, _disbursement, 'shortfall', _r.before_receipt, _n, _r.currency, public.transfer_today(), btrim(_reason), auth.uid()) RETURNING id INTO _id;
  PERFORM public.transfer_log('shortfall_propose', 'return', _id, _b.country_code, btrim(_reason), jsonb_build_object('batch', _b.batch_no, 'amount', _n));
  RETURN jsonb_build_object('ok', true, 'id', _id, 'amount', _n, 'currency', _r.currency);
END $$;

-- باقي ما وصل الجهة بعد أن استقرّ كلّ صفّ، ثم باقي ما أعاده البنك قبل أن يصلها: يحسبه الخادم ولا يكتبه أحد.
CREATE FUNCTION public.transfer_remainder_propose(_batch UUID, _returned_on DATE, _bank_ref TEXT, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _code TEXT; _id UUID; _x RECORD; _n NUMERIC; _before BOOLEAN; _cur TEXT;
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
  _n := COALESCE(_x.leftover, 0); _before := _n <= 0;
  IF _before THEN _n := _x.before_gap; END IF;
  _cur := CASE WHEN _before THEN _b.currency ELSE _b.received_currency END;
  IF COALESCE(_n, 0) <= 0 THEN RETURN public.transfer_no('nothing_left'); END IF;
  _code := public.transfer_return_code(_b, _returned_on, _bank_ref, _reason);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  INSERT INTO public.transfer_returns (batch_id, before_receipt, amount, currency, returned_on, bank_ref, reason, proposed_by)
  VALUES (_batch, _before, _n, _cur, _returned_on, btrim(_bank_ref), btrim(_reason), auth.uid()) RETURNING id INTO _id;
  PERFORM public.transfer_log('return_propose', 'return', _id, _b.country_code, btrim(_reason),
    jsonb_build_object('batch', _b.batch_no, 'amount', _n, 'remainder', true));
  RETURN jsonb_build_object('ok', true, 'id', _id, 'amount', _n, 'currency', _cur);
END $$;

CREATE FUNCTION public.transfer_return_decide(_return UUID, _confirm BOOLEAN, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r public.transfer_returns; _b public.transfer_batches; _code TEXT; _closed BOOLEAN := false;
BEGIN
  IF NOT public.transfer_batch_visible((SELECT batch_id FROM public.transfer_returns WHERE id = _return)) THEN RETURN public.transfer_no('not_found'); END IF;
  _b := public.transfer_batch_lock((SELECT batch_id FROM public.transfer_returns WHERE id = _return));
  SELECT * INTO _r FROM public.transfer_returns WHERE id = _return FOR UPDATE;
  IF _r.proposed_by = auth.uid() THEN RETURN public.transfer_no('same_person'); END IF;
  _code := public.transfer_confirmer_code(_b.id, _r.disbursement_id);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF _r.state <> 'proposed' THEN RETURN public.transfer_no('bad_state'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  IF _confirm IS TRUE AND NOT _r.before_receipt AND (public.transfer_received_state(_b.id) = 'unverified'
       OR (_r.kind = 'shortfall' AND public.transfer_received_state(_b.id) = 'short')) THEN RETURN public.transfer_no('received_unverified'); END IF;
  -- وبين الاقتراح والتأكيد قد يُصحَّح ما وصل أو يُقبل أو يُسلَّم غيرُه. نقصٌ حسبه الخادم ولم يعد كما هو لا يُؤكَّد: يُرفض ويُقترح بمبلغه اليوم.
  IF _confirm IS TRUE AND _r.kind = 'shortfall' AND _r.amount IS DISTINCT FROM public.transfer_shortfall_gap(_r.disbursement_id) THEN
    RETURN public.transfer_no('gap_changed'); END IF;
  -- ولا يُؤكَّد عائدٌ لا يسعه الحساب.
  IF _confirm IS TRUE AND _r.kind = 'return' AND (NOT _r.before_receipt OR _r.disbursement_id IS NULL)
     AND _r.amount > (SELECT CASE WHEN _r.before_receipt THEN x.before_gap ELSE x.undistributed END FROM public.transfer_batch_balance(_b.id) x) THEN
    RETURN public.transfer_no('bad_amount'); END IF;
  UPDATE public.transfer_returns SET state = CASE WHEN _confirm IS TRUE THEN 'confirmed' ELSE 'refused' END,
         decided_by = auth.uid(), decided_at = now(), decide_reason = btrim(_reason) WHERE id = _return;
  IF _confirm IS TRUE THEN
    IF _r.kind = 'return' AND _r.disbursement_id IS NOT NULL THEN
      UPDATE public.disbursements SET status = 'returned', returned_on = _r.returned_on, returned_ref = _r.bank_ref WHERE id = _r.disbursement_id;
    END IF;
    -- هنا فقط تعود الدفعة مرشّحة إن حُسب نصيبها كلّه، وعلى سطرها القادم «أُرسلت من قبل وعادت».
    _closed := public.transfer_close_check(_b.id);
  END IF;
  PERFORM public.transfer_log(CASE WHEN _confirm IS TRUE THEN 'return_confirm' ELSE 'return_refuse' END, 'return', _return, _b.country_code, btrim(_reason));
  RETURN jsonb_build_object('ok', true, 'state', CASE WHEN _confirm IS TRUE THEN 'confirmed' ELSE 'refused' END,
                            'closed', _closed, 'released', _confirm IS TRUE AND EXISTS (SELECT 1 FROM public.transfer_batch_lines l
                              WHERE l.disbursement_id = _r.disbursement_id AND l.released_at IS NOT NULL));
END $$;

-- ═══════════════════════════════════════════════════════════════
-- الصلاحيات
-- ═══════════════════════════════════════════════════════════════
REVOKE ALL ON FUNCTION
  public.transfer_slip_seen(UUID), public.transfer_row_lock(UUID), public.transfer_active_setting(UUID, TEXT), public.transfer_confirmer_code(UUID, UUID),
  public.transfer_my_org_batch(UUID), public.transfer_money_ok(NUMERIC), public.transfer_ref_used(TEXT), public.transfer_close_check(UUID),
  public.transfer_return_code(public.transfer_batches, DATE, TEXT, TEXT),
  public.org_transfer_batches(), public.org_batch_received(UUID, DATE, NUMERIC, TEXT), public.org_slip_upload_path(UUID, TEXT),
  public.org_mark_handover(UUID, DATE, NUMERIC, TEXT, TEXT, TEXT), public.transfer_slip_open(UUID),
  public.transfer_confirm_delivery(UUID, TEXT), public.transfer_family_wait(UUID, TEXT), public.transfer_slip_refuse(UUID, TEXT),
  public.transfer_return_propose(UUID, DATE, TEXT, NUMERIC, TEXT), public.transfer_remainder_propose(UUID, DATE, TEXT, TEXT),
  public.transfer_received_accept(UUID, TEXT), public.transfer_shortfall_propose(UUID, TEXT),
  public.transfer_return_decide(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.org_transfer_batches(), public.org_batch_received(UUID, DATE, NUMERIC, TEXT), public.org_slip_upload_path(UUID, TEXT),
  public.org_mark_handover(UUID, DATE, NUMERIC, TEXT, TEXT, TEXT), public.transfer_slip_open(UUID),
  public.transfer_confirm_delivery(UUID, TEXT), public.transfer_family_wait(UUID, TEXT), public.transfer_slip_refuse(UUID, TEXT),
  public.transfer_return_propose(UUID, DATE, TEXT, NUMERIC, TEXT), public.transfer_remainder_propose(UUID, DATE, TEXT, TEXT),
  public.transfer_received_accept(UUID, TEXT), public.transfer_shortfall_propose(UUID, TEXT),
  public.transfer_return_decide(UUID, BOOLEAN, TEXT) TO authenticated;
