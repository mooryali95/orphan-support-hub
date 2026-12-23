-- تحويل جهة الرعاية دفعةً دفعة — القرّاء: كلٌّ يقرأ صفّ كفالته ودفعته.
-- Readers matched by sponsorship and payment, never by child and month.
--
--  * قبل اليوم كان كافلان لطفلٍ واحد يريان تسليم بعضهما؛ الآن لكلٍّ صفّه.
--  * ما دامت الدولة لم تُفتح لا يُقال لكافلٍ شيءٌ عن تحويل: «none» لكلّ دفعة، والمدير
--    يرى الحقيقة في شاشة التحويل لا في سجلّ الكافل.
--  * لا حقل يقول للكافل إنّ دفعةً محجوزة أو مستبعدة أو عادت.
--  * إيصالات الأشهر الصادرة قبل اليوم تبقى ببصمتها.
--  * ما رُدّ من دفعةٍ يُقرأ بجوارها (`refunded_amount`)، والمجموع صافيه. و`paid` في الشهر يبقى ما دُفع
--    كاملاً، لأنّ بصمة الإيصال منه: ردٌّ جزئيّ لا يُسقط إيصالاً صدر.

DROP FUNCTION public.org_pending_deliveries();
DROP FUNCTION public.admin_pending_deliveries();
DROP FUNCTION public.confirm_disbursement_delivery(UUID, TEXT, TEXT);

CREATE INDEX IF NOT EXISTS idx_guest_supports_sponsorship ON public.guest_supports (sponsorship_id)
  WHERE sponsorship_id IS NOT NULL;

-- يوم الرياض: التواريخ يكتبها ناسٌ هناك، ويوم UTC يتأخّر عنهم ثلاث ساعات.
CREATE FUNCTION public.transfer_today() RETURNS date LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date
$$;

-- تُفتح الدولة للكافلين حين يُغلق فيها شهرٌ بعد سؤال الأسر. لا إغلاق بعدُ، فلا فتح.
CREATE FUNCTION public.transfer_country_open(_country TEXT) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$ SELECT false AND _country IS NOT NULL $$;

-- فيها جهةٌ لها أشخاصٌ وسياسة رسومٍ معتمدة.
CREATE FUNCTION public.pilot_country_ready(_country TEXT) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.transfer_settings t WHERE t.country_code = _country AND t.status = 'active')
$$;

CREATE FUNCTION public.owns_sponsorship(_sponsorship UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.id = _sponsorship AND s.sponsor_id = auth.uid())
$$;

-- أوّل شهرٍ دُفع بلا حساب ثم رُبط بكفالة: لا صفّ له في sponsorship_payments.
CREATE FUNCTION public.claimed_first_month(_sponsorship UUID) RETURNS SETOF public.guest_supports
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.* FROM public.guest_supports g
   WHERE g.sponsorship_id = _sponsorship AND g.kind = 'child_monthly'
     AND g.status IN ('claimed', 'refunded', 'disputed')
     AND g.paid_at IS NOT NULL AND g.paid_amount IS NOT NULL AND g.paid_currency IS NOT NULL
   ORDER BY g.paid_at LIMIT 1
$$;

-- كلّ مالٍ دُفع لطفلٍ بعينه، دفعةً دفعة، بشهره هو. منه يُبنى التحويل والتنبيه والتغطية.
-- شهر الضيف يومُ الرياض: من دفع الواحدة صباحاً أوّلَ الشهر دفع لهذا الشهر لا لما قبله.
CREATE VIEW public.paid_sums WITH (security_invoker = true) AS
  SELECT q.kind, q.source_id, q.sponsorship_id, q.sponsor_id, o.id AS orphan_id, o.org_id, o.country_code, o.exited_at,
         date_trunc('month', q.month_day)::date AS month, q.paid_on, q.paid,
         CASE WHEN q.state = 'refunded' THEN q.paid ELSE LEAST(q.refunded, q.paid) END AS refunded, upper(btrim(q.currency)) AS currency,
         CASE WHEN q.state = 'refunded' OR q.refunded >= q.paid THEN 'refunded' ELSE q.state END AS state
    FROM (
      SELECT 'payment'::text AS kind, p.id AS source_id, p.sponsorship_id, s.sponsor_id, s.orphan_id,
             COALESCE(p.period_start, p.paid_at::date, p.created_at::date) AS month_day,
             public.cc_local_day(COALESCE(p.paid_at, p.created_at)) AS paid_on,
             p.amount AS paid, p.refunded_amount AS refunded, p.currency, p.status::text AS state
        FROM public.sponsorship_payments p JOIN public.sponsorships s ON s.id = p.sponsorship_id
       WHERE p.status IN ('paid', 'refunded', 'disputed') AND p.amount > 0
      UNION ALL
      SELECT 'guest_support', g.id, g.sponsorship_id, s.sponsor_id, s.orphan_id, public.cc_local_day(g.paid_at), public.cc_local_day(g.paid_at),
             g.paid_amount, g.refunded_amount, g.paid_currency,
             CASE g.status WHEN 'claimed' THEN 'paid' ELSE g.status END
        FROM public.guest_supports g JOIN public.sponsorships s ON s.id = g.sponsorship_id
       WHERE g.kind = 'child_monthly' AND g.status IN ('claimed', 'refunded', 'disputed')
         AND g.paid_at IS NOT NULL AND g.paid_amount > 0 AND g.paid_currency IS NOT NULL
    ) q JOIN public.orphans o ON o.id = q.orphan_id;
REVOKE ALL ON public.paid_sums FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.transfer_sources(_country TEXT DEFAULT NULL, _org UUID DEFAULT NULL, _sponsorship UUID DEFAULT NULL)
RETURNS TABLE (kind TEXT, source_id UUID, sponsorship_id UUID, orphan_id UUID, org_id UUID, country_code TEXT,
               month DATE, paid_on DATE, paid NUMERIC, refunded NUMERIC, currency TEXT, state TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT q.kind, q.source_id, q.sponsorship_id, q.orphan_id, q.org_id, q.country_code, q.month, q.paid_on, q.paid, q.refunded,
         q.currency, q.state
    FROM public.paid_sums q
   WHERE (_country IS NULL OR q.country_code = _country) AND (_org IS NULL OR q.org_id = _org)
     AND (_sponsorship IS NULL OR q.sponsorship_id = _sponsorship)
$$;

-- كفالاتٌ قال مديرٌ «نردّ» عمّا لم يُرسل منها. القرار قائم: كلّ ما يظهر فيها بعده يُردّ كذلك.
CREATE VIEW public.refund_decided WITH (security_invoker = true) AS
  SELECT DISTINCT m.sponsorship_id FROM public.money_issues m WHERE m.kind = 'charge_held_month' AND m.detail->>'decision' = 'refund';
REVOKE ALL ON public.refund_decided FROM PUBLIC, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════
-- أين كلّ سنتٍ من كلّ دفعةٍ الآن؟ جوابٌ واحد يقرؤه كلّ من يسأل: يُرسل؟ يُنفق؟ يُردّ؟ يُنبَّه عليه؟ يُعدّ؟
-- ═══════════════════════════════════════════════════════════════
--  * الأماكن: مردود، موعودٌ بردّه (بندُ ردٍّ قائم، أو ردٌّ بنكيٌّ مسجَّل، أو قال مديرٌ «نردّ» عن كفالته ولم يخرج منها ولم
--    يُرفع وعده)، متنازَعٌ عليه، في سجلّ الدعم (معتمد)، رسمٌ خُصم،
--    في تحويلٍ مفتوح، أُرسل، وصل الجهة، سُلّم، ينتظر أسرته، عاد ناقصاً، ضاع في الطريق وقُبل، وحرٌّ لم يخرج.
--    مجموعها ناقصاً `correction` هو المدفوع تماماً. و`correction` ما ردّه المزوّد أو نازعه صاحبه بعد أن خرج: تتحمّله الندوة.
--  * الحرّ مكانه `place`: `sendable` يُرسل الآن، أو `blocked` بسببه `reason`، أو `outside` سُوّي قبل شهر البدء.
--  * `draft` مسوّداتُ سجلّ الدعم: لا مكان لها وحدها، فهي من الحرّ.
--  * `road` من يملك باقيه: `transfer` ما يستطيع إعداد جهته إرساله، و`fund` كلّ ما عداه وكلّ شهرٍ بدأ فيه تخصيص.
--    وما وُعد بردّه أو رُدّ أو نُوزع لا طريق له.
--  * شهر البدء يحكم به إعدادُ الجهة التي كانت للطفل حين دُفع (`transfer_carried`)، ثم يُرسل تحت جهته اليوم. وما عاد من
--    جهةٍ لا يصير خارج النظام أبداً (`kept`).
--  * `undecided`: ما دُفع عند جهةٍ لم يكن لها إعدادٌ يوماً لا يعرف أحدٌ أسُوّي باليد أم لا، أيّاً كان شهره وأيّاً كان شهر
--    بدء جهةٍ انتقل إليها الطفل بعدها. لا يُرسل ولا يُوعد بردّه من نفسه، ولو أُنفق بعضه من سجلّ الدعم، ويبقى في التنبيه.
--    يُجيب عنه أوّلُ إعدادٍ لجهته بشهر بدئه، أو قولُ مديرٍ عمّا دُفع قبل انتقال الطفل.
--  * `_unsent`: ما لم يخرج في تحويلٍ مسجَّل، أو خرج وعاد. يُطرح ما أُرسل قبل كلّ ربط، فيبقى الدور سريعاً مهما طال السجلّ.
--    و`_before` ما دُفع قبل يومٍ وحده.
CREATE FUNCTION public.payment_places(_country TEXT DEFAULT NULL, _org UUID DEFAULT NULL, _sponsorships UUID[] DEFAULT NULL,
                                      _unsent BOOLEAN DEFAULT false, _before DATE DEFAULT NULL)
RETURNS TABLE (kind TEXT, source_id UUID, sponsorship_id UUID, orphan_id UUID, org_id UUID, country_code TEXT, month DATE, paid_on DATE,
               currency TEXT, state TEXT, paid NUMERIC, refunded NUMERIC, promised NUMERIC, disputed NUMERIC, in_fund NUMERIC,
               fee NUMERIC, in_batch NUMERIC, sent NUMERIC, received NUMERIC, handed NUMERIC, waiting NUMERIC, returned_short NUMERIC,
               lost NUMERIC, free NUMERIC, correction NUMERIC, draft NUMERIC, place TEXT, reason TEXT, hold TEXT, hold_note TEXT,
               road TEXT, fund_state TEXT, outside BOOLEAN, came_back BOOLEAN, kept BOOLEAN, undecided BOOLEAN, setting_id UUID, unbatched_days INTEGER,
               settlement_id UUID, settled_fee NUMERIC, to_send NUMERIC, batch_id UUID)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET plan_cache_mode = force_custom_plan SET jit = off AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH parts AS (
    SELECT f.source, sum(f.amount) FILTER (WHERE f.status = 'approved') AS approved, sum(f.amount) FILTER (WHERE f.status <> 'approved') AS draft
      FROM (SELECT a.status, i.payment_id AS source, i.amount FROM public.fund_allocations a JOIN public.fund_allocation_parts i ON i.allocation_id = a.id
             WHERE a.voided_at IS NULL AND a.source_kind = 'sponsorship' AND (_sponsorships IS NULL OR a.source_id = ANY (_sponsorships))
            UNION ALL
            SELECT a.status, g.id, a.amount FROM public.fund_allocations a JOIN public.guest_supports g ON g.id = a.source_id
             WHERE a.voided_at IS NULL AND a.source_kind = 'guest_support' AND g.sponsorship_id IS NOT NULL
               AND (_sponsorships IS NULL OR g.sponsorship_id = ANY (_sponsorships))
            UNION ALL
            SELECT a.status, g.id, a.amount FROM public.fund_allocations a JOIN public.guest_supports g ON g.pledge_id = a.source_id
             WHERE a.voided_at IS NULL AND a.source_kind = 'pledge' AND g.sponsorship_id IS NOT NULL
               AND (_sponsorships IS NULL OR g.sponsorship_id = ANY (_sponsorships))) f GROUP BY 1)
  SELECT x.kind, x.source_id, x.sponsorship_id, x.orphan_id, x.org_id, x.country_code, x.month, x.paid_on, x.currency, x.state, x.paid,
         x.refunded, m.promised, m.disputed, v.approved, m.fee, m.in_batch, CASE WHEN r.at = 'sent' THEN m.out - m.lost ELSE 0 END,
         CASE WHEN r.at = 'received' THEN m.out - m.lost ELSE 0 END, CASE WHEN r.at = 'handed' THEN m.out - m.lost ELSE 0 END,
         CASE WHEN r.at = 'waiting' THEN m.out - m.lost ELSE 0 END, CASE WHEN r.at = 'returned' THEN m.out ELSE 0 END, m.lost, m.free,
         GREATEST(x.refunded + m.promised + m.disputed + v.approved + m.fee + m.in_batch + m.out + m.free - x.paid, 0), v.draft,
         CASE WHEN m.free <= 0 THEN NULL WHEN c.outside THEN 'outside' WHEN j.reason IS NULL THEN 'sendable' ELSE 'blocked' END,
         j.reason, h.reason, h.note,
         CASE WHEN l.id IS NOT NULL THEN 'transfer' WHEN x.state <> 'paid' OR v.promise THEN NULL
              WHEN v.approved + v.draft > 0 THEN 'fund' WHEN c.can_send THEN 'transfer' ELSE 'fund' END,
         j.fund_state, c.outside, c.came, c.came OR k.outside IS FALSE, c.undecided, t.id, COALESCE(t.unbatched_days, w.days, 35),
         z.id, COALESCE(z.fee, 0), v.net - v.due_fee, l.batch_id
    FROM public.paid_sums x
    LEFT JOIN public.care_organizations co ON co.id = x.org_id
    LEFT JOIN public.transfer_settings t ON t.org_id = x.org_id AND t.country_code = x.country_code AND t.status = 'active'
    LEFT JOIN (SELECT a.country_code, min(a.unbatched_days) AS days FROM public.transfer_settings a
                WHERE a.status = 'active' GROUP BY 1) w ON w.country_code = x.country_code
    LEFT JOIN public.transfer_carried k ON k.source_id = x.source_id
    LEFT JOIN public.transfer_batch_lines l ON l.released_at IS NULL AND COALESCE(l.payment_id, l.guest_support_id) = x.source_id
    LEFT JOIN public.transfer_batches b ON b.id = l.batch_id
    LEFT JOIN public.disbursements d ON d.id = l.disbursement_id
    -- أنصبة ما وصل ناقصاً وقُبل، تحويلاً تحويلاً لا صفّاً صفّاً.
    LEFT JOIN (SELECT y.id, y.due FROM public.transfer_batches a CROSS JOIN LATERAL public.transfer_batch_dues(a.id) y
                WHERE NOT _unsent AND a.received_ok_at IS NOT NULL AND a.received_currency = a.currency
                  AND (_country IS NULL OR a.country_code = _country)
                  AND (_sponsorships IS NULL OR a.id IN (SELECT n.batch_id FROM public.transfer_batch_lines n
                                                          WHERE n.sponsorship_id = ANY (_sponsorships)))) u ON u.id = d.id
    LEFT JOIN (SELECT DISTINCT COALESCE(n.payment_id, n.guest_support_id) AS source FROM public.transfer_batch_lines n
                WHERE n.release_reason = 'returned') back ON back.source = x.source_id
    LEFT JOIN public.payment_settlements z ON z.voided_at IS NULL AND COALESCE(z.payment_id, z.guest_support_id) = x.source_id
    LEFT JOIN parts f ON f.source = x.source_id
    LEFT JOIN public.transfer_exclusions rd ON rd.lifted_at IS NULL AND COALESCE(rd.payment_id, rd.guest_support_id) = x.source_id
          AND rd.reason = 'refund_due'
    LEFT JOIN public.bank_refunds br ON br.payment_id = x.source_id AND br.status = 'recorded'
    LEFT JOIN public.refund_decided rf ON rf.sponsorship_id = x.sponsorship_id
    LEFT JOIN public.transfer_exclusions e1 ON e1.lifted_at IS NULL AND COALESCE(e1.payment_id, e1.guest_support_id) = x.source_id
          AND e1.reason <> 'refund_due'
    LEFT JOIN public.transfer_exclusions e2 ON e2.lifted_at IS NULL AND e2.orphan_id = x.orphan_id
    LEFT JOIN public.transfer_exclusions e3 ON e3.lifted_at IS NULL AND e3.org_id = x.org_id
    LEFT JOIN public.orphan_freezes fz ON fz.orphan_id = x.orphan_id
    -- ما قبل شهر البدء وقد دُفع قبل أن يقرّره مديران: سُوّي خارج النظام. وما دُفع بعد قرارهما لم يُسوَّ في أيّ مكان.
    CROSS JOIN LATERAL (SELECT back.source IS NOT NULL AS came, back.source IS NULL
        AND COALESCE(CASE WHEN k.source_id IS NULL THEN x.month < t.start_month AND x.paid_on < public.cc_local_day(t.decided_at)
                          ELSE k.outside END, false) AS outside) c0
    CROSS JOIN LATERAL (SELECT c0.came, c0.outside,
        NOT c0.came AND CASE WHEN k.source_id IS NULL THEN t.id IS NULL ELSE k.outside IS NULL END AS undecided) c1
    CROSS JOIN LATERAL (SELECT c1.*,
        t.id IS NOT NULL AND NOT c1.outside AND NOT c1.undecided AND (x.month >= t.start_month OR c1.came OR k.outside IS FALSE) AS can_send) c
    CROSS JOIN LATERAL (SELECT x.paid - x.refunded AS net, COALESCE(f.approved, 0) AS approved, COALESCE(f.draft, 0) AS draft,
        rd.id IS NOT NULL OR br.id IS NOT NULL
          OR (rf.sponsorship_id IS NOT NULL AND l.id IS NULL AND NOT c.came AND NOT c.outside AND NOT c.undecided AND NOT EXISTS (
              SELECT 1 FROM public.transfer_exclusions e WHERE e.reason = 'refund_due' AND x.source_id IN (e.payment_id, e.guest_support_id))) AS promise,
        CASE WHEN t.fee_policy = 'deducted' THEN COALESCE(z.fee, 0) ELSE 0 END AS due_fee) v
    -- أقوى سببٍ يُعرض: لا يحجب حجزُ مبلغٍ حجزَ حماية.
    LEFT JOIN LATERAL (SELECT e.reason, e.note FROM (VALUES (e1.reason, e1.note, e1.created_at), (e2.reason, e2.note, e2.created_at),
          (e3.reason, e3.note, e3.created_at)) e(reason, note, at) WHERE e.reason IS NOT NULL
           AND COALESCE(e1.id, e2.id, e3.id) IS NOT NULL
         ORDER BY array_position(ARRAY['safeguarding', 'review', 'amount', 'family'], e.reason), e.at LIMIT 1) h ON true
    CROSS JOIN LATERAL (SELECT CASE WHEN v.approved + v.draft = 0 THEN NULL WHEN v.approved >= v.net THEN 'in_fund' ELSE 'part_in_fund' END AS fund_state) s
    CROSS JOIN LATERAL (SELECT s.fund_state, CASE
        WHEN c.outside THEN 'before_start'
        WHEN t.id IS NULL THEN 'no_setting'
        WHEN NOT c.can_send AND NOT c.undecided THEN 'before_start'
        WHEN x.state = 'refunded' THEN 'refunded'
        WHEN x.state = 'disputed' THEN 'disputed'
        WHEN h.reason IS NOT NULL THEN 'held'
        WHEN v.promise THEN 'refund_due'
        WHEN c.undecided AND s.fund_state IS DISTINCT FROM 'in_fund' THEN 'moved_unsettled'
        WHEN co.status IS DISTINCT FROM 'approved' THEN 'org_not_approved'
        WHEN fz.orphan_id IS NOT NULL THEN 'child_frozen'
        WHEN x.exited_at IS NOT NULL THEN 'child_left'
        WHEN s.fund_state = 'in_fund' THEN 'in_fund'
        WHEN s.fund_state = 'part_in_fund' THEN 'part_in_fund'
        WHEN z.id IS NULL THEN 'not_settled'
        WHEN v.net - v.due_fee <= 0 THEN 'nothing_left' END AS reason) j
    CROSS JOIN LATERAL (SELECT CASE WHEN l.id IS NULL OR b.status <> 'recorded' THEN NULL WHEN d.status = 'delivered' THEN 'handed'
        WHEN d.status = 'returned' THEN 'returned' WHEN d.status = 'waiting_family' THEN 'waiting'
        WHEN b.received_on IS NULL THEN 'sent' ELSE 'received' END AS at) r
    CROSS JOIN LATERAL (SELECT CASE WHEN x.state = 'disputed' THEN v.net ELSE 0 END AS disputed,
        CASE WHEN x.state = 'paid' AND v.promise AND l.id IS NULL THEN GREATEST(v.net - v.approved, 0) ELSE 0 END AS promised,
        CASE WHEN r.at IS NOT NULL OR b.status = 'authorised' THEN l.paid - l.refunded - l.sent_amount
             WHEN x.state <> 'paid' THEN 0 WHEN l.id IS NOT NULL THEN LEAST(l.paid - l.refunded - l.sent_amount, v.net)
             WHEN NOT v.promise AND c.can_send AND v.approved + v.draft = 0 THEN LEAST(v.due_fee, v.net) ELSE 0 END AS fee,
        CASE WHEN r.at IS NOT NULL THEN l.sent_amount ELSE 0 END AS out,
        -- وصل بعملته ناقصاً وقُبل: ما نقص من نصيب هذا الطفل ضاع في الطريق.
        CASE WHEN r.at IN ('received', 'handed', 'waiting') AND b.received_ok_at IS NOT NULL AND b.received_currency = b.currency
             THEN GREATEST(l.sent_amount - COALESCE(u.due, l.sent_amount), 0) ELSE 0 END AS lost) m1
    CROSS JOIN LATERAL (SELECT m1.*,
        -- قبل الاعتماد: ما رُدّ يُنقص المسوّدة حين تُبنى من جديد. وبعده يُسجَّل التحويل بما اعتُمد، والمردود تصحيح.
        CASE WHEN l.id IS NULL OR r.at IS NOT NULL THEN 0 WHEN b.status = 'authorised' THEN l.sent_amount
             ELSE GREATEST(LEAST(l.sent_amount, v.net - m1.disputed - m1.fee), 0) END AS in_batch,
        CASE WHEN x.state = 'paid' AND l.id IS NULL AND NOT v.promise THEN GREATEST(v.net - v.approved - m1.fee, 0) ELSE 0 END AS free) m
   WHERE (_country IS NULL OR x.country_code = _country) AND (_org IS NULL OR x.org_id = _org)
     AND (_sponsorships IS NULL OR x.sponsorship_id = ANY (_sponsorships))
     AND (_before IS NULL OR x.paid_on < _before)
     AND (NOT _unsent OR NOT (EXISTS (SELECT 1 FROM public.disbursements n WHERE n.payment_id = x.source_id AND n.status <> 'returned')
                              OR EXISTS (SELECT 1 FROM public.disbursements n WHERE n.guest_support_id = x.source_id AND n.status <> 'returned')));
END $$;

-- انتقل الطفل إلى جهةٍ أخرى: يُحفظ حكم شهر البدء على ما دُفع له قبل أن ينتقل. وإن لم يكن للقديمة إعدادٌ فلا أحد قال أسُوّيت
-- أشهره عندها: يُحفظ ذلك فراغاً (`outside`) لا يملؤه إلا قولُ مدير، مهما انتقل الطفل بعدها وأيّاً كان إعداد الجديدة.
-- وأوّل شهرٍ دفعه ضيفٌ ولم يربطه بعد من هذا المال.
CREATE FUNCTION public.transfer_carry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.transfer_settings;
BEGIN
  SELECT * INTO _t FROM public.transfer_settings WHERE org_id = OLD.org_id AND country_code = OLD.country_code AND status = 'active';
  INSERT INTO public.transfer_carried (source_id, orphan_id, from_org, outside)
  SELECT q.source_id, NEW.id, OLD.org_id, q.month < _t.start_month AND q.paid_on < public.cc_local_day(_t.decided_at)
    FROM (SELECT x.source_id, x.month, x.paid_on FROM public.paid_sums x WHERE x.orphan_id = NEW.id
          UNION ALL
          SELECT g.id, date_trunc('month', public.cc_local_day(g.paid_at))::date, public.cc_local_day(g.paid_at) FROM public.guest_supports g
           WHERE g.orphan_id = NEW.id AND g.kind = 'child_monthly' AND g.sponsorship_id IS NULL AND g.paid_at IS NOT NULL) q
  ON CONFLICT (source_id) DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_transfer_carry AFTER UPDATE OF org_id ON public.orphans
  FOR EACH ROW WHEN (NEW.org_id IS DISTINCT FROM OLD.org_id) EXECUTE FUNCTION public.transfer_carry();

-- تخصيصُ كفالةٍ لا يسمّي دفعة: يُثبَّت على ما يملكه سجلّ الدعم من دفعاتها، الأقدم أوّلاً، فلا يُنفق سنتٌ مرّتين.
CREATE FUNCTION public.fund_allocation_pin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _x RECORD; _left NUMERIC := NEW.amount;
BEGIN
  FOR _x IN SELECT q.source_id, q.paid - q.refunded - q.in_fund - q.draft AS room FROM public.payment_places(NULL, NULL, ARRAY[NEW.source_id]) q
              JOIN public.sponsorship_payments p ON p.id = q.source_id
             WHERE q.kind = 'payment' AND q.road = 'fund' AND q.currency = NEW.currency AND q.paid - q.refunded - q.in_fund - q.draft > 0
             ORDER BY COALESCE(p.paid_at, p.created_at), p.id LOOP
    INSERT INTO public.fund_allocation_parts (allocation_id, payment_id, amount) VALUES (NEW.id, _x.source_id, LEAST(_left, _x.room));
    _left := _left - LEAST(_left, _x.room);
    EXIT WHEN _left <= 0;
  END LOOP;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_fund_allocation_pin AFTER INSERT ON public.fund_allocations
  FOR EACH ROW WHEN (NEW.source_kind = 'sponsorship' AND NEW.voided_at IS NULL) EXECUTE FUNCTION public.fund_allocation_pin();
-- وما خُصّص قبل اليوم، بترتيب تسجيله.
DO $do$
DECLARE _a RECORD; _x RECORD; _left NUMERIC;
BEGIN
  FOR _a IN SELECT * FROM public.fund_allocations WHERE source_kind = 'sponsorship' AND voided_at IS NULL ORDER BY recorded_at, id LOOP
    _left := _a.amount;
    FOR _x IN SELECT p.id, p.amount - p.refunded_amount - COALESCE((SELECT sum(i.amount) FROM public.fund_allocation_parts i WHERE i.payment_id = p.id), 0) AS room
                FROM public.sponsorship_payments p WHERE p.sponsorship_id = _a.source_id AND p.status = 'paid' AND p.currency = _a.currency
               ORDER BY COALESCE(p.paid_at, p.created_at), p.id LOOP
      CONTINUE WHEN _x.room <= 0;
      INSERT INTO public.fund_allocation_parts (allocation_id, payment_id, amount) VALUES (_a.id, _x.id, LEAST(_left, _x.room));
      _left := _left - LEAST(_left, _x.room);
      EXIT WHEN _left <= 0;
    END LOOP;
  END LOOP;
END $do$;

-- دفعاتٌ مضت مهلتها ولم تدخل تحويلاً: محجوزةً كانت أو بلا إثباتٍ أو في جهةٍ بلا إعداد.
-- ما قبل شهر البدء الذي أقرّه مديران سُوّي خارج النظام، فلا يُعدّ هنا. وما دُفع بعد قرارهما يُعدّ ولو كان
-- شهره قبل البدء: لم يكن موجوداً حين قرّرا، فلم يُسوَّ في أيّ مكان. وتحويلٌ لم يُسجَّل بعد لم يُرسل شيئاً، وما عاد لم
-- يصل. وما أُنفق كلّه من سجلّ الدعم، أو أكل الرسمُ باقيه، انتهى. ومسوّدةُ تخصيصٍ لا تُسكت شيئاً.
CREATE FUNCTION public.transfer_unbatched(_country TEXT DEFAULT NULL)
RETURNS TABLE (kind TEXT, source_id UUID, country_code TEXT, paid_on DATE, days INTEGER)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  -- أقصر مهلةٍ عند أيّ جهةٍ تكفي لترك الأحدث قبل كلّ شيء، ثم مهلةُ كلّ جهةٍ على دفعاتها. واليوم يُسأل عنه مرّةً لا مع كلّ دفعة.
  SELECT x.kind, x.source_id, x.country_code, x.paid_on, x.unbatched_days
    FROM public.payment_places(_country, NULL, NULL, true, public.transfer_today()
           - LEAST(35, (SELECT min(t.unbatched_days) FROM public.transfer_settings t WHERE t.status = 'active'))) x
   WHERE x.state = 'paid' AND NOT x.outside AND x.paid_on < (SELECT public.transfer_today()) - x.unbatched_days
     AND x.free + x.promised + x.in_batch + x.returned_short > 0
$$;

-- حال دفعةٍ بعينها كما يراها دافعها. لا صفّ = لم يُقل عنها شيء بعد.
CREATE FUNCTION public.payment_transfer(_payment UUID, _guest UUID)
RETURNS TABLE (state TEXT, sent_on DATE, delivered_on DATE, handed_amount NUMERIC, handed_currency TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE d.status WHEN 'delivered' THEN 'delivered' ELSE 'sent' END, d.transferred_on,
         CASE d.status WHEN 'delivered' THEN d.handed_on END,
         -- ما سُلّم للأسرة حقّاً، لا ما أُرسل: قد يصل أقلّ منه.
         CASE d.status WHEN 'delivered' THEN d.handed_amount END, CASE d.status WHEN 'delivered' THEN d.handed_currency END
    FROM public.disbursements d JOIN public.transfer_batches b ON b.id = d.batch_id
   WHERE (d.payment_id = _payment OR d.guest_support_id = _guest)
     AND d.status <> 'returned' AND public.transfer_country_open(b.country_code)
$$;

-- الشهر «وصل» حين يصل كلّ ما دُفع فيه وما زال مدفوعاً، دفعةً دفعة لا عدداً بعدد.
CREATE FUNCTION public.sponsorship_month_transfer(_sponsorship UUID, _month DATE)
RETURNS TABLE (status TEXT, delivered_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH own AS (
    SELECT d.payment_id, d.guest_support_id, d.status, d.handed_on
      FROM public.disbursements d JOIN public.transfer_batches b ON b.id = d.batch_id
     WHERE d.sponsorship_id = _sponsorship AND d.period_start = _month AND d.status <> 'returned'
       AND public.transfer_country_open(b.country_code)),
  due AS (
    SELECT count(*) FILTER (WHERE NOT EXISTS (
             SELECT 1 FROM own w WHERE w.status = 'delivered' AND w.handed_on IS NOT NULL
                AND x.source_id = CASE x.kind WHEN 'payment' THEN w.payment_id ELSE w.guest_support_id END)) AS missing
      FROM public.transfer_sources(NULL, NULL, _sponsorship) x
     WHERE x.month = _month AND x.state = 'paid')
  SELECT v.s, CASE WHEN v.s = 'delivered' THEN v.d::timestamptz END
    FROM (SELECT CASE WHEN bool_and(own.status = 'delivered') AND (SELECT missing FROM due) = 0
                      THEN 'delivered' ELSE 'transferred' END AS s, max(own.handed_on) AS d
            FROM own HAVING count(*) > 0) v
$$;

-- حدثٌ يخصّ كفالةً بعينها يقرؤه صاحبها، لا كلّ من يكفل الطفل.
DROP POLICY IF EXISTS timeline_read ON public.timeline_events;
CREATE POLICY timeline_read ON public.timeline_events FOR SELECT TO authenticated
  USING (public.is_admin() OR public.can_manage_orphan(orphan_id)
         OR (public.sponsors_orphan(orphan_id)
             AND (sponsorship_id IS NULL OR public.owns_sponsorship(sponsorship_id))));

CREATE OR REPLACE FUNCTION public.month_payments(_sponsorship uuid, _month text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'invoice_no', p.invoice_no, 'provider', p.provider,
           'provider_payment_id', p.provider_payment_id,
           'amount', p.amount, 'refunded_amount', p.refunded, 'currency', p.currency, 'status', p.status, 'paid_at', p.paid_at,
           'receipt_url', p.receipt_url, 'refunded_on', r.on_day, 'credit_note_no', r.note,
           'transfer', COALESCE(t.state, 'none'), 'sent_on', t.sent_on, 'delivered_on', t.delivered_on,
           'handed_amount', t.handed_amount, 'handed_currency', t.handed_currency)
           ORDER BY p.paid_at NULLS LAST, p.created_at), '[]'::jsonb)
    FROM (
      SELECT x.id AS payment_id, NULL::uuid AS guest_support_id, x.invoice_no, x.provider, x.provider_payment_id,
             x.amount, CASE WHEN x.status = 'refunded' THEN x.amount ELSE LEAST(x.refunded_amount, x.amount) END AS refunded,
             x.currency, x.status::text AS status, x.paid_at, x.receipt_url, x.created_at
        FROM public.sponsorship_payments x
       WHERE x.sponsorship_id = _sponsorship AND x.invoice_no IS NOT NULL
         AND to_char(COALESCE(x.period_start, x.paid_at::date), 'YYYY-MM') = _month
      UNION ALL
      -- أوّل شهرٍ دفعه ضيفاً قبل أن يربط كفالته بحسابه: رقم إيصاله G بدل رقم الفاتورة.
      SELECT NULL, g.id, g.receipt_no, g.provider, g.provider_payment_id,
             g.paid_amount, CASE WHEN g.status = 'refunded' THEN g.paid_amount ELSE LEAST(g.refunded_amount, g.paid_amount) END,
             g.paid_currency, CASE g.status WHEN 'claimed' THEN 'paid' ELSE g.status END,
             g.paid_at, NULL, g.created_at
        FROM public.claimed_first_month(_sponsorship) g
       WHERE to_char(public.cc_local_day(g.paid_at), 'YYYY-MM') = _month
    ) p LEFT JOIN LATERAL public.payment_transfer(p.payment_id, p.guest_support_id) t ON true
        -- متى رُدّ ورقم إشعاره: سطرُ المردود في كشف السنة بيوم ردّه، لا بيوم دفعه.
        LEFT JOIN LATERAL (
          SELECT public.cc_local_day(max(z.at)) AS on_day, string_agg(z.note, ' · ' ORDER BY z.at) AS note
            FROM (SELECT e.created_at AS at, e.credit_note_no AS note FROM public.sponsorship_refund_events e
                   WHERE e.payment_id = p.payment_id AND e.kind = 'refund'
                  UNION ALL
                  SELECT e.at, NULL FROM public.guest_refund_events e WHERE e.guest_id = p.guest_support_id) z) r ON true;
$function$
;

CREATE OR REPLACE FUNCTION public.month_payment_refs(_sponsorship uuid, _month text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(string_agg(concat_ws(':', p.invoice_no, COALESCE(p.provider, ''),
                    COALESCE(p.provider_payment_id, ''), trim(to_char(p.amount, 'FM999999990.00')), p.status),
                  ',' ORDER BY p.invoice_no), '')
    FROM (
      SELECT x.invoice_no, x.provider, x.provider_payment_id, x.amount, x.status::text AS status
        FROM public.sponsorship_payments x
       WHERE x.sponsorship_id = _sponsorship AND x.invoice_no IS NOT NULL
         AND to_char(COALESCE(x.period_start, x.paid_at::date), 'YYYY-MM') = _month
      UNION ALL
      SELECT g.receipt_no, g.provider, g.provider_payment_id, g.paid_amount,
             CASE g.status WHEN 'claimed' THEN 'paid' ELSE g.status END
        FROM public.claimed_first_month(_sponsorship) g
       WHERE to_char(public.cc_local_day(g.paid_at), 'YYYY-MM') = _month
    ) p;
$function$
;

CREATE OR REPLACE FUNCTION public.sponsorship_ledger(_sponsorship uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
 SET jit TO off
AS $function$
DECLARE _s public.sponsorships; _o public.orphans; _months JSONB; _from DATE; _to DATE;
        _g public.guest_supports; _gm DATE; _cur TEXT; _amount NUMERIC;
BEGIN
  SELECT * INTO _s FROM public.sponsorships WHERE id = _sponsorship;
  -- السجلّ مالُ الكافل: عملته ما يُخصم منه، لا عملة حاجة الطفل. 54 دولاراً لا تُقرأ 54 يورو.
  _cur := COALESCE(_s.charge_currency, _s.currency);
  _amount := COALESCE(_s.charge_amount, _s.amount);
  IF _s.id IS NULL OR NOT (_s.sponsor_id = auth.uid() OR public.is_admin()) THEN
    RAISE EXCEPTION 'ledger_denied' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO _o FROM public.orphans WHERE id = _s.orphan_id;

  _from := date_trunc('month', public.cc_local_day(COALESCE(_s.started_at, _s.created_at)))::date;
  -- أوّل شهرٍ دُفع ضيفاً يُحسب مدفوعاً في شهره، كما هو في إيصاله.
  SELECT * INTO _g FROM public.claimed_first_month(_s.id);
  _gm := date_trunc('month', public.cc_local_day(_g.paid_at))::date;
  -- ودفعةٌ بلا شهرٍ مكتوب صدر إيصالها قبل هذه الهجرة بيوم UTC: يبقى شهرها ورقمه، ولا تسقط من أوّل السجلّ.
  -- وكلُّ شهرٍ مدفوعٍ يظهر، ولو سبق شهرَ البدء أو رُدّ بعدها: مجموعُ الشهور هو المجموع.
  _from := LEAST(_from, _gm, (SELECT date_trunc('month', min(COALESCE(p.period_start, p.paid_at::date)))::date FROM public.sponsorship_payments p
                               WHERE p.sponsorship_id = _s.id AND p.status IN ('paid', 'refunded', 'disputed')));
  _to := CASE WHEN _s.status IN ('cancelled', 'completed')
              THEN date_trunc('month', public.cc_local_day(COALESCE(_s.ended_at, now())))::date
              ELSE (date_trunc('month', public.transfer_today()) + interval '1 month')::date END;

  SELECT COALESCE(jsonb_agg(row_to_json(m)::jsonb || jsonb_build_object(
           'payments', public.month_payments(_s.id, m.month),
           'receipt', CASE WHEN m.upcoming OR (m.paid = 0 AND m.delivery_status IS NULL) THEN NULL
                           ELSE public.ledger_receipt_v2(_s.id, m.month, m.paid, m.payment_status,
                                                         m.delivery_status, m.delivered_at,
                                                         public.month_payment_refs(_s.id, m.month)) END)
         ORDER BY m.month DESC), '[]'::jsonb) INTO _months
    FROM (
      SELECT to_char(g.m, 'YYYY-MM') AS month,
             g.m > date_trunc('month', public.transfer_today()) AS upcoming,
             _amount AS due, _cur AS currency,
             (SELECT COALESCE(sum(p.amount), 0) FROM public.sponsorship_payments p
               WHERE p.sponsorship_id = _s.id AND p.status = 'paid' AND upper(btrim(p.currency)) = _cur
                 AND date_trunc('month', COALESCE(p.period_start, p.paid_at::date)) = g.m)
               + CASE WHEN g.m = _gm AND _g.status = 'claimed' AND _g.paid_currency = _cur THEN _g.paid_amount ELSE 0 END AS paid,
             (SELECT q.status FROM (
                SELECT p.status::text AS status, p.created_at FROM public.sponsorship_payments p
                 WHERE p.sponsorship_id = _s.id
                   AND date_trunc('month', COALESCE(p.period_start, p.paid_at::date, p.created_at::date)) = g.m
                UNION ALL
                SELECT CASE _g.status WHEN 'claimed' THEN 'paid' ELSE _g.status END, _g.created_at WHERE g.m = _gm) q
               ORDER BY (q.status = 'paid') DESC, q.created_at DESC LIMIT 1) AS payment_status,
             -- ما رُدّ في الشهر، وما بقي ممّا دُفع: من المصدر الذي يُبنى منه التحويل نفسه.
             COALESCE(n.back, 0) AS refunded_amount, COALESCE(n.net, 0) AS net,
             -- الإرسال والوصول من صفّ هذه الكفالة وحدها، لا من صفٍّ يخصّ كافلاً آخر للطفل نفسه.
             t.status AS delivery_status, t.delivered_at
        FROM generate_series(_from, _to, interval '1 month') AS g(m)
        LEFT JOIN (SELECT x.month, sum(x.refunded) AS back, sum(x.paid - x.refunded) FILTER (WHERE x.state = 'paid') AS net
                     FROM public.transfer_sources(NULL, NULL, _s.id) x WHERE x.currency = _cur GROUP BY 1) n ON n.month = g.m::date
        LEFT JOIN LATERAL public.sponsorship_month_transfer(_s.id, g.m::date) t ON true
    ) m;

  RETURN jsonb_build_object(
    'country_open', public.transfer_country_open(_o.country_code),
    'sponsorship', jsonb_build_object(
      'id', _s.id, 'amount', _amount, 'currency', _cur, 'status', _s.status,
      'type', _s.type, 'started_at', _s.started_at,
      -- وما يُقيَّد منه لحاجة الطفل بعملتها، حين تختلفان.
      'credited_amount', CASE WHEN _s.charge_currency IS NOT NULL THEN _s.amount END,
      'credited_currency', CASE WHEN _s.charge_currency IS NOT NULL THEN _s.currency END,
      -- الخصم التالي من حيث يُعرف (sponsorship_next_charge)، لا من عمود الكفالة الذي لا يكتبه المزوّد:
      -- لاشتراكٍ جارٍ لم يُنهَ ولم يتعثّر، ولموعدٍ لم يمضِ.
      'next_charge_at', (SELECT n FROM public.sponsorship_next_charge(_s.id) n
                          WHERE n > now() AND _s.status = 'active' AND _s.cancel_effective_at IS NULL
                            AND _s.provider_subscription_id IS NOT NULL
                            AND NOT EXISTS (SELECT 1 FROM public.sponsorship_billing b
                              WHERE b.sponsorship_id = _s.id AND b.provider_status IN ('past_due', 'unpaid'))),
      -- إلى متى دُفع: منه تاريخ الإنهاء والإيقاف نفسه، فلا يعد الحوار بتاريخٍ ويكتب الخادم غيره.
      'paid_through', public.sponsorship_paid_through(_s.id),
      'is_anonymous', _s.is_anonymous, 'message', _s.message, 'message_status', _s.message_status,
      'created_at', _s.created_at),
    'orphan', jsonb_build_object('id', _o.id, 'code', _o.code, 'display_name', _o.display_name,
      'country', _o.country,
      'country_code', _o.country_code,
      -- الحشد الصغير يُحجب كما في البطاقة؛ والكافل الحاليّ يراه كما يرى الملفّ.
      'region', CASE WHEN public.can_view_orphan_detail(_o.id) OR public.cohort_is_safe(_o.id)
                     THEN _o.region END,
      'age_band', public.age_band_of(_o.birth_date),
      'locked', public.orphan_is_locked(_o.id)),
    'months', _months,
    -- `paid` صافي ما رُدّ، و`refunded_amount` ما رُدّ كلّه: كاملاً كان أو بعضه. و`other` ما قُبض بعملةٍ غيرها قديماً: لا يُجمع إليه.
    'totals', (SELECT jsonb_build_object('paid', COALESCE(sum(x.paid - x.refunded) FILTER (WHERE x.state = 'paid' AND x.currency = _cur), 0),
                        'refunded_amount', COALESCE(sum(x.refunded) FILTER (WHERE x.currency = _cur), 0))
                 FROM public.transfer_sources(NULL, NULL, _s.id) x)
      || COALESCE((SELECT jsonb_build_object('other', jsonb_agg(jsonb_build_object('currency', z.currency, 'paid', z.paid, 'refunded_amount', z.back) ORDER BY z.currency))
                     FROM (SELECT x.currency, COALESCE(sum(x.paid - x.refunded) FILTER (WHERE x.state = 'paid'), 0) AS paid, sum(x.refunded) AS back
                             FROM public.transfer_sources(NULL, NULL, _s.id) x WHERE x.currency <> _cur GROUP BY 1) z HAVING count(*) > 0), '{}'::jsonb)
      || jsonb_build_object(
      'months_paid', (SELECT count(*) FROM jsonb_array_elements(_months) x WHERE (x->>'paid')::numeric > 0),
      'months_delivered', (SELECT count(*) FROM jsonb_array_elements(_months) x
                            WHERE x->>'delivery_status' = 'delivered')));
END $function$
;

-- وأوّل شهرٍ دفعه ضيفٌ ثم ربطه بكفالته دفعةٌ من دفعاتها: يُبحث عنه برقم إيصاله ورقم عمليته كغيره.
CREATE OR REPLACE FUNCTION public.lookup_payment(_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _p RECORD; _month TEXT; _t RECORD; _l JSONB; _m JSONB; _anchor TEXT; _q TEXT := btrim(COALESCE(_ref, '')); _no TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'auth_required' USING ERRCODE = '42501'; END IF;
  IF length(_q) < 6 THEN RETURN jsonb_build_object('found', false); END IF;
  -- رمز التحقّق المطبوع بجوار الإيصال رقمٌ في يد الكافل أيضاً: يُبحث عنه في كفالاته وحدها.
  IF _q ~* '^[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}$' THEN
    SELECT x.v->'payments'->0->>'invoice_no' INTO _no
      FROM public.sponsorships s CROSS JOIN LATERAL jsonb_array_elements(public.sponsorship_ledger(s.id)->'months') x(v)
     WHERE s.sponsor_id = auth.uid() AND replace(x.v->>'receipt', '-', '') = upper(replace(_q, '-', ''))
     LIMIT 1;
    _q := COALESCE(_no, _q);
  END IF;
  SELECT * INTO _p FROM (
    SELECT p.id AS payment_id, NULL::uuid AS guest_id, p.invoice_no, p.provider, p.provider_payment_id, p.amount, p.refunded_amount, p.currency,
           p.status::text AS status, p.paid_at, p.sponsorship_id, COALESCE(p.period_start, p.paid_at::date) AS day
      FROM public.sponsorship_payments p
     WHERE p.invoice_no IS NOT NULL
       AND (upper(p.invoice_no) = upper(_q) OR p.provider_payment_id = _q OR p.provider_ref = _q)
       AND (p.sponsor_id = auth.uid() OR public.is_admin())
    UNION ALL
    SELECT NULL, g.id, g.receipt_no, g.provider, g.provider_payment_id, g.paid_amount, g.refunded_amount, g.paid_currency,
           CASE g.status WHEN 'claimed' THEN 'paid' ELSE g.status END, g.paid_at, s.id, public.cc_local_day(g.paid_at)
      FROM public.guest_supports g JOIN public.sponsorships s ON s.id = g.sponsorship_id
     WHERE g.kind = 'child_monthly' AND g.status IN ('claimed', 'refunded', 'disputed') AND g.paid_at IS NOT NULL AND g.paid_amount IS NOT NULL
       AND (upper(g.receipt_no) = upper(_q) OR g.provider_payment_id = _q)
       AND (s.sponsor_id = auth.uid() OR public.is_admin())) q
   ORDER BY q.paid_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  _month := to_char(_p.day, 'YYYY-MM');
  _l := public.sponsorship_ledger(_p.sponsorship_id);
  SELECT x INTO _m FROM jsonb_array_elements(_l->'months') x WHERE x->>'month' = _month;
  -- حال هذه الدفعة نفسها، لا حال الشهر: قد يكون فيه دفعتان وصلت إحداهما.
  SELECT * INTO _t FROM public.payment_transfer(_p.payment_id, _p.guest_id);
  SELECT l.hash INTO _anchor FROM public.integrity_log l
   WHERE l.kind = 'payment_invoiced' AND l.detail->>'invoice' = _p.invoice_no ORDER BY l.id LIMIT 1;
  RETURN jsonb_build_object('found', true,
    'invoice_no', _p.invoice_no, 'provider', _p.provider, 'provider_payment_id', _p.provider_payment_id,
    'amount', _p.amount, 'refunded_amount', CASE WHEN _p.status = 'refunded' THEN _p.amount ELSE LEAST(_p.refunded_amount, _p.amount) END,
    'currency', _p.currency, 'status', _p.status, 'paid_at', _p.paid_at,
    'sponsorship_id', _p.sponsorship_id, 'month', _month,
    'orphan', _l->'orphan'->>'display_name', 'orphan_code', _l->'orphan'->>'code',
    'month_receipt', _m->>'receipt', 'country_open', COALESCE((_l->>'country_open')::boolean, false), 'delivery_status', CASE _t.state WHEN 'delivered' THEN 'delivered' WHEN 'sent' THEN 'transferred' END,
    'anchor', left(_anchor, 16));
END $function$
;

CREATE OR REPLACE FUNCTION public.my_journey_feed(_limit integer DEFAULT 40)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _uid UUID := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'auth_required' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(f)::jsonb ORDER BY f.at DESC)
      FROM (
        -- ما كُتب في الخطّ الزمني لمن يكفلهم — بالمهلة نفسها التي تحكم الملفّ
        SELECT 'timeline' AS kind, t.event_type AS type, t.created_at AS at,
               o.display_name AS orphan, o.id AS orphan_id, t.detail AS text
          FROM public.timeline_events t
          JOIN public.orphans o ON o.id = t.orphan_id
         WHERE public.sponsors_orphan(t.orphan_id)
           AND (t.sponsorship_id IS NULL OR public.owns_sponsorship(t.sponsorship_id))
        UNION ALL
        -- مراحل تسليم تعهّداته
        SELECT 'pledge', 'pledge.' || d.stage, d.created_at,
               NULL, NULL,
               CASE p.kind WHEN 'in_kind' THEN 'تبرع عيني' ELSE 'تبرع تأهيل' END
          FROM public.pledge_deliveries d
          JOIN public.support_pledges p ON p.id = d.pledge_id
         WHERE p.supporter_id = _uid
        UNION ALL
        -- الجلسات المقبولة — حيث له نطاق «الرحلة»
        SELECT 'unit', 'unit.accepted', u.decided_at, o.display_name, o.id, pu.title
          FROM public.enrollment_units u
          JOIN public.program_enrollments e ON e.id = u.enrollment_id
          JOIN public.program_units pu ON pu.id = u.unit_id
          JOIN public.orphans o ON o.id = e.orphan_id
         WHERE u.status = 'accepted' AND u.decided_at IS NOT NULL
           AND public.has_orphan_scope(o.id, 'journey')
        UNION ALL
        -- قياسات السمات — حيث له نطاق «السمات»؛ بلا ملاحظة المشرف
        SELECT 'trait', 'trait.measured', s.observed_at, o.display_name, o.id, t.name_ar
          FROM public.orphan_trait_scores s
          JOIN public.trait_definitions t ON t.id = s.trait_id
          JOIN public.orphans o ON o.id = s.orphan_id
         WHERE s.deleted_at IS NULL AND public.has_orphan_scope(o.id, 'traits')
         ORDER BY 3 DESC
         LIMIT LEAST(GREATEST(COALESCE(_limit, 40), 1), 200)
      ) f), '[]'::jsonb);
END $function$
;

-- مال الكفالات بعملاته، حسابٌ واحد يقرؤه رأس النظرة العامّة ولوحة كلّ عملة: ما دُفع لطفلٍ بعينه، ومنه أوّل شهر الضيف
-- المربوط، ناقصاً ما رُدّ وما نوزع فيه ورسمَ المزوّد من كشفه وما أُرسل إلى الجهات وما خُصّص من سجلّ الدعم، ومضافاً ما عاد.
-- لا يُحوَّل بين عملتين، وليس رصيد البنك: بعضه ما زال عند مزوّد الدفع. و`unsettled` دفعاتٌ لم يُرفع كشفها، فرسمها مجهول.
-- وما عاد بعملة الجهة يُحسب بنسبته ممّا أُرسل. وصفٌّ عاد ناقصاً: ما لم يعد منه يبقى في المرسَل، أقرّه اثنان أو لم يُقرّاه بعد.
-- والناتج سالبٌ حين تحمّلت الندوة رسماً أو نقصاً من مالها: يُقرأ كما هو، ولا يُصفَّر.
-- وأجزاؤه هي أماكن `payment_places` نفسها، يُفحص ذلك بعد كلّ خطوةٍ في اختبار حفظ المال: الأماكن ما يستحقّه الطفل، وهذا ما بقي
-- من المال فعلاً، والفرق ما تتحمّله الندوة من رسمٍ أو نقصٍ في الطريق.
CREATE FUNCTION public.sponsorship_balance()
RETURNS TABLE (currency TEXT, received NUMERIC, refunded NUMERIC, disputed NUMERIC, fees NUMERIC, sent NUMERIC, came_back NUMERIC,
               allocated NUMERIC, allocated_draft NUMERIC, unsettled NUMERIC, undisbursed NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  WITH src AS (
    SELECT x.kind, x.source_id, x.currency AS cur, x.paid, x.refunded AS back, x.state, z.id AS proof, COALESCE(z.fee, 0) AS fee
      FROM public.transfer_sources() x
      LEFT JOIN public.payment_settlements z ON z.voided_at IS NULL AND COALESCE(z.payment_id, z.guest_support_id) = x.source_id),
  -- ما يسمّيه سجلّ الدعم من هذا المال: الكفالة، وأوّل شهر ضيفٍ دخل كفالة، وتعهّده.
  own AS (
    SELECT 'guest_support'::text AS kind, s.source_id AS id FROM src s WHERE s.kind = 'guest_support'
    UNION SELECT 'pledge', g.pledge_id FROM src s JOIN public.guest_supports g ON g.id = s.source_id
           WHERE s.kind = 'guest_support' AND g.pledge_id IS NOT NULL),
  part AS (
    SELECT s.cur, s.paid AS p_in, s.back AS p_ref, CASE WHEN s.state = 'disputed' THEN s.paid - s.back ELSE 0 END AS p_dis, s.fee AS p_fee,
           0::numeric AS p_sent, 0::numeric AS p_back, 0::numeric AS p_all, 0::numeric AS p_draft,
           CASE WHEN s.state = 'paid' AND s.proof IS NULL THEN s.paid - s.back ELSE 0 END AS p_open
      FROM src s
    UNION ALL
    -- كلّ ما خرج، ثم ما عاد منه: صفُّ طفلٍ عاد، بقدر ما وصل منه حسابَ الندوة.
    SELECT upper(btrim(d.currency)), 0, 0, 0, 0, d.amount,
           CASE WHEN d.status <> 'returned' THEN 0 ELSE COALESCE((
             SELECT CASE WHEN r.currency = d.currency THEN r.amount WHEN r.amount >= public.transfer_row_due(d.id) THEN d.amount
                         ELSE round(r.amount * public.transfer_effective_total(b.id) / b.received_amount, 2) END
               FROM public.transfer_returns r JOIN public.transfer_batches b ON b.id = r.batch_id
              WHERE r.disbursement_id = d.id AND r.kind = 'return' AND r.state = 'confirmed'), d.amount) END, 0, 0, 0
      FROM public.disbursements d
    UNION ALL
    -- وباقي تحويلٍ لم يُسلَّم فأعادته الجهة، ولا طفل له.
    SELECT upper(btrim(b.currency)), 0, 0, 0, 0, 0, round(CASE WHEN r.currency = b.currency THEN r.amount
             ELSE r.amount * public.transfer_effective_total(b.id) / b.received_amount END, 2), 0, 0, 0
      FROM public.transfer_returns r JOIN public.transfer_batches b ON b.id = r.batch_id
     WHERE r.disbursement_id IS NULL AND r.kind = 'return' AND r.state = 'confirmed'
    UNION ALL
    -- سجلّ الدعم: ما خُصّص ولم يُلغَ. المسوّدة تحجز كالمعتمد، ويُذكر قدرها.
    SELECT upper(btrim(f.currency)), 0, 0, 0, 0, 0, 0, f.amount, CASE WHEN f.status = 'approved' THEN 0 ELSE f.amount END, 0
      FROM public.fund_allocations f LEFT JOIN own w ON w.kind = f.source_kind AND w.id = f.source_id
     WHERE f.voided_at IS NULL AND (f.source_kind = 'sponsorship' OR w.id IS NOT NULL))
  SELECT q.cur, sum(q.p_in), sum(q.p_ref), sum(q.p_dis), sum(q.p_fee), sum(q.p_sent), sum(q.p_back), sum(q.p_all), sum(q.p_draft), sum(q.p_open),
         sum(q.p_in - q.p_ref - q.p_dis - q.p_fee - q.p_sent + q.p_back - q.p_all)
    FROM part q GROUP BY q.cur;
END $$;

-- ما على الندوة لأطفالٍ دُفع لهم ولم يصلهم، بكلّ عملةٍ وحدها، ولِمَ لا يكفيه ما لم يُصرف. من `payment_places` نفسها، فيُغلق
-- الحساب: undisbursed = children + promised + outside − fees − refunds − lost.
--   children: ما زال يُرسل للأطفال (جاهزٌ أو محجوزٌ أو في تحويلٍ لم يخرج أو عاد ولم يُحسم). promised: وُعد بردّه. outside: سُوّي
--   خارج النظام ولم يُكتب في سجلّ الدعم. fees: رسومٌ تتحمّلها الندوة. refunds: رُدّ للكافل بعد أن أُرسل. lost: خرج ولم يصل ولم يعد.
CREATE FUNCTION public.sponsorship_owed()
RETURNS TABLE (currency TEXT, children NUMERIC, promised NUMERIC, outside NUMERIC, fees NUMERIC, refunds NUMERIC, lost NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET jit = off AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH p AS (SELECT x.currency AS cur,
               sum(CASE WHEN x.place = 'outside' THEN 0 ELSE x.free - x.draft END + x.in_batch + x.returned_short) AS children,
               sum(x.promised) AS promised, sum(CASE WHEN x.place = 'outside' THEN x.free - x.draft ELSE 0 END) AS outside,
               sum(x.settled_fee - x.fee) AS fees, sum(x.correction) AS refunds
               FROM public.payment_places() x GROUP BY 1),
  g AS (SELECT upper(btrim(d.currency)) AS cur, sum(d.amount) AS gone FROM public.disbursements d WHERE d.status = 'returned' GROUP BY 1)
  SELECT p.cur, p.children, p.promised, p.outside, p.fees, p.refunds, COALESCE(g.gone, 0) - COALESCE(b.came_back, 0)
    FROM p LEFT JOIN g ON g.cur = p.cur LEFT JOIN public.sponsorship_balance() b ON b.currency = p.cur;
END $$;

CREATE OR REPLACE FUNCTION public.admin_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _out JSONB; _orphans JSONB; _sponsors JSONB; _money JSONB;
BEGIN
  IF NOT public.is_admin() OR COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'admin_overview: not authorised' USING ERRCODE = '42501';
  END IF;

  _orphans := public.admin_list('orphans', NULL, 100, 0);
  _sponsors := public.admin_list('sponsors', NULL, 100, 0);
  -- الأجزاء كلّها بجوار حاصلها: received − refunded − disputed − fees − sent + came_back − allocated = undisbursed.
  -- يُحسب مرّةً، ويُقرأ منه رأسُ النظرة العامّة ولوحةُ كلّ عملة.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'currency', COALESCE(x.currency, p.cur),
           'received', COALESCE(x.received, 0), 'refunded', COALESCE(x.refunded, 0), 'disputed', COALESCE(x.disputed, 0),
           'fees', COALESCE(x.fees, 0), 'sent', COALESCE(x.sent, 0), 'came_back', COALESCE(x.came_back, 0),
           'allocated', COALESCE(x.allocated, 0), 'allocated_draft', COALESCE(x.allocated_draft, 0),
           'undisbursed', COALESCE(x.undisbursed, 0), 'unsettled', COALESCE(x.unsettled, 0),
           'owed', CASE WHEN w.currency IS NOT NULL THEN to_jsonb(w) - 'currency' END,
           'collected', COALESCE(x.received - x.refunded - x.disputed, 0), 'disbursed', COALESCE(x.sent - x.came_back, 0),
           'pending', COALESCE(p.pending, 0), 'failed', COALESCE(p.failed, 0)) ORDER BY COALESCE(x.currency, p.cur)), '[]'::jsonb)
    INTO _money
    FROM public.sponsorship_balance() x LEFT JOIN public.sponsorship_owed() w ON w.currency = x.currency
    FULL JOIN (SELECT upper(btrim(currency)) AS cur,
                      SUM(amount) FILTER (WHERE status = 'pending') AS pending,
                      SUM(amount) FILTER (WHERE status = 'failed') AS failed
                 FROM public.sponsorship_payments GROUP BY 1) p ON p.cur = x.currency;

  SELECT jsonb_build_object(
    'currency', (SELECT currency FROM public.platform_settings WHERE id),

    'orphans', (
      SELECT jsonb_build_object(
        'total', count(*),
        'published', count(*) FILTER (WHERE status IN ('approved','fully_sponsored')),
        'fully_sponsored', count(*) FILTER (WHERE status = 'fully_sponsored'),
        'awaiting_review', count(*) FILTER (WHERE status IN ('submitted','under_review')),
        'monthly_need', COALESCE(SUM(monthly_need) FILTER (WHERE status IN ('approved','fully_sponsored')), 0),
        'monthly_funded', COALESCE(SUM(funded_monthly) FILTER (WHERE status IN ('approved','fully_sponsored')), 0),
        'monthly_gap', GREATEST(COALESCE(SUM(monthly_need - funded_monthly)
                        FILTER (WHERE status = 'approved'), 0), 0)
      ) FROM public.orphans
    ),

    'organizations', (
      SELECT jsonb_build_object(
        'total', count(*),
        'approved', count(*) FILTER (WHERE status = 'approved'),
        'pending', count(*) FILTER (WHERE status = 'pending')
      ) FROM public.care_organizations
    ),

    'sponsors', (
      SELECT jsonb_build_object(
        'total', count(DISTINCT sponsor_id),
        'with_active', count(DISTINCT sponsor_id) FILTER (WHERE status = 'active'),
        'sponsorships', count(*),
        'active', count(*) FILTER (WHERE status = 'active'),
        'awaiting_payment', count(*) FILTER (WHERE status = 'pending_payment'),
        'monthly_committed', COALESCE(SUM(amount) FILTER (WHERE status = 'active'), 0)
      ) FROM public.sponsorships
    ),

    -- عددٌ واحد من عملاتٍ شتّى لمن يقرؤه من قبل، وليس رصيداً: ما لم يُصرف يُقرأ بعملته وحدها أدناه.
    'money', (
      SELECT jsonb_build_object(
        'collected', COALESCE(SUM(x.collected), 0), 'fees', COALESCE(SUM(x.fees), 0), 'pending', COALESCE(SUM(x.pending), 0),
        'failed', COALESCE(SUM(x.failed), 0), 'disputed', COALESCE(SUM(x.disputed), 0), 'disbursed', COALESCE(SUM(x.disbursed), 0))
        FROM jsonb_to_recordset(_money) x(collected NUMERIC, fees NUMERIC, pending NUMERIC, failed NUMERIC, disputed NUMERIC, disbursed NUMERIC)
    ),

    -- لكلّ عملةٍ مجاميعها (PRD-14 / UX-07). الحقول أعلاه باقيةٌ لمن يقرؤها،
    -- والواجهة لا تعرض إلا هذه.
    'orphans_by_currency', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'currency', q.currency, 'monthly_need', q.need, 'monthly_funded', q.funded,
               'monthly_gap', q.gap) ORDER BY q.currency), '[]'::jsonb)
        FROM (SELECT currency,
                     COALESCE(SUM(monthly_need), 0) AS need,
                     COALESCE(SUM(funded_monthly), 0) AS funded,
                     GREATEST(COALESCE(SUM(monthly_need - funded_monthly) FILTER (WHERE status = 'approved'), 0), 0) AS gap
                FROM public.orphans WHERE status IN ('approved', 'fully_sponsored')
               GROUP BY currency) q
    ),
    'committed_by_currency', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', q.currency, 'amount', q.amount)
                                ORDER BY q.currency), '[]'::jsonb)
        FROM (SELECT currency, SUM(amount) AS amount FROM public.sponsorships
               WHERE status = 'active' GROUP BY currency) q
    ),
    'money_by_currency', _money,

    'orphan_rows', _orphans->'rows',
    'orphan_rows_total', (_orphans->>'total')::integer,
    'sponsor_rows', _sponsors->'rows',
    'sponsor_rows_total', (_sponsors->>'total')::integer,

    'pending_orphans', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', id, 'code', code, 'name', display_name, 'city', city,
        'region', region, 'need', monthly_need, 'currency', currency, 'status', status,
        'created_at', created_at
      ) ORDER BY created_at), '[]'::jsonb)
      FROM (SELECT * FROM public.orphans WHERE status IN ('submitted','under_review')
             ORDER BY created_at LIMIT 200) q
    ),

    'pending_orgs', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'city', city, 'region', region,
        'license', license_number, 'email', contact_email, 'created_at', created_at
      ) ORDER BY created_at), '[]'::jsonb)
      FROM (SELECT * FROM public.care_organizations WHERE status = 'pending'
             ORDER BY created_at LIMIT 200) q
    )
  ) INTO _out;

  RETURN _out;
END; $function$
;

-- ما دفعه كلّ كافلٍ لكفالاته بكلّ عملة، صافي ما رُدّ وبلا ما نُوزع فيه، ومعه أوّل شهرٍ دفعه ضيفاً: من المصدر نفسه الذي يُبنى
-- منه المحصَّل والتحويل. تقرؤه قائمة الكفلاء عند الإدارة وملخّص الكافل، فلا يقول أحدهما 100 والآخر 115.
CREATE FUNCTION public.sponsor_given(_sponsor UUID DEFAULT NULL, _since DATE DEFAULT NULL)
RETURNS TABLE (sponsor_id UUID, currency TEXT, amount NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET plan_cache_mode = force_custom_plan SET jit = off AS $$
-- خطّةٌ لكلّ سؤالٍ بما سُئل: كافلٌ واحد، أو كلّهم. وخطّةٌ واحدة للاثنين تمرّ على الجدول مع كلّ دفعة: خمس ثوانٍ لخمسة آلاف كفالة.
BEGIN
  RETURN QUERY SELECT x.sponsor_id, x.currency, sum(x.paid - x.refunded) FROM public.paid_sums x
   WHERE x.state = 'paid' AND (_sponsor IS NULL OR x.sponsor_id = _sponsor) AND (_since IS NULL OR x.paid_on >= _since)
   GROUP BY 1, 2;
END $$;

CREATE OR REPLACE FUNCTION public.admin_list(_list text, _q text DEFAULT NULL::text, _limit integer DEFAULT 50, _offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _lim INTEGER := LEAST(GREATEST(COALESCE(_limit, 50), 1), 200);
  _off INTEGER := GREATEST(COALESCE(_offset, 0), 0);
  _pat TEXT := CASE WHEN NULLIF(btrim(COALESCE(_q, '')), '') IS NULL THEN NULL
                    ELSE '%' || replace(replace(replace(btrim(_q), '\', '\\'), '%', '\%'), '_', '\_') || '%' END;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_list: not authorised' USING ERRCODE = '42501';
  END IF;

  IF _list = 'orphans' THEN
    RETURN (
      WITH base AS (
        SELECT o.id, o.code, o.display_name, o.city, o.status, co.name AS org,
               o.monthly_need, o.funded_monthly, o.currency
          FROM public.orphans o
          LEFT JOIN public.care_organizations co ON co.id = o.org_id
         WHERE o.status IN ('approved', 'fully_sponsored')
           AND (_pat IS NULL OR o.code ILIKE _pat OR o.display_name ILIKE _pat
                OR co.name ILIKE _pat OR o.city ILIKE _pat)
      )
      SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM base),
        'rows', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                    'id', b.id, 'code', b.code, 'name', b.display_name, 'city', b.city,
                    'status', b.status, 'org', b.org, 'need', b.monthly_need,
                    'funded', b.funded_monthly, 'currency', b.currency,
                    'gap', GREATEST(b.monthly_need - b.funded_monthly, 0),
                    'sponsors', (SELECT count(*) FROM public.sponsorships s
                                  WHERE s.orphan_id = b.id AND s.status IN ('active', 'paused')))
                    ORDER BY GREATEST(b.monthly_need - b.funded_monthly, 0) DESC, b.code)
                  FROM (SELECT * FROM base
                         ORDER BY GREATEST(monthly_need - funded_monthly, 0) DESC, code
                         LIMIT _lim OFFSET _off) b), '[]'::jsonb)));
  ELSIF _list = 'sponsors' THEN
    RETURN (
      WITH agg AS (
        SELECT u.id, u.email, p.full_name,
               count(s.id) AS sponsorships,
               count(s.id) FILTER (WHERE s.status = 'active') AS active,
               COALESCE(SUM(COALESCE(s.charge_amount, s.amount)) FILTER (WHERE s.status = 'active'), 0) AS monthly,
               min(s.created_at) AS since,
               -- لكلّ عملةٍ مجموعها (PRD-14): لا يُجمع يورو مع دولار. وبعملة ما يدفعه، كما في `paid`.
               (SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', m.currency, 'amount', m.amount)
                                          ORDER BY m.currency), '[]'::jsonb)
                  FROM (SELECT COALESCE(s2.charge_currency, s2.currency) AS currency, SUM(COALESCE(s2.charge_amount, s2.amount)) AS amount
                          FROM public.sponsorships s2 WHERE s2.sponsor_id = u.id AND s2.status = 'active' GROUP BY 1) m)
                 AS monthly_by_currency
          FROM public.sponsorships s
          JOIN auth.users u ON u.id = s.sponsor_id
          LEFT JOIN public.profiles p ON p.id = u.id
         WHERE _pat IS NULL OR u.email ILIKE _pat OR p.full_name ILIKE _pat
         GROUP BY u.id, u.email, p.full_name
      ),
      paid AS (
        SELECT a.*, COALESCE(g.paid, 0) AS paid, COALESCE(g.by_currency, '[]'::jsonb) AS paid_by_currency
          FROM agg a LEFT JOIN (SELECT m.sponsor_id, sum(m.amount) AS paid,
                                       jsonb_agg(jsonb_build_object('currency', m.currency, 'amount', m.amount) ORDER BY m.currency) AS by_currency
                                  FROM public.sponsor_given() m GROUP BY 1) g ON g.sponsor_id = a.id
      )
      SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM agg),
        'rows', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                    'id', x.id, 'email', x.email, 'name', x.full_name,
                    'sponsorships', x.sponsorships, 'active', x.active, 'monthly', x.monthly,
                    'paid', x.paid, 'since', x.since, 'monthly_by_currency', x.monthly_by_currency,
                    'paid_by_currency', x.paid_by_currency) ORDER BY x.paid DESC, x.email)
                  FROM (SELECT * FROM paid ORDER BY paid DESC, email LIMIT _lim OFFSET _off) x),
                 '[]'::jsonb)));
  END IF;
  RAISE EXCEPTION 'admin_list: unknown list %', _list USING ERRCODE = '22023';
END $function$;

CREATE OR REPLACE FUNCTION public.my_monthly_digest()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _feed JSONB; _since TIMESTAMPTZ := now() - interval '30 days';
BEGIN
  _feed := public.my_journey_feed(200);
  RETURN jsonb_build_object(
    'since', _since,
    'brand', public.brand_name(),
    -- كلّ عملةٍ وحدها: لا جمع بين عملتين.
    'gave', (SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', g.currency, 'amount', g.amount) ORDER BY g.currency), '[]'::jsonb)
               FROM public.sponsor_given(auth.uid(), public.cc_local_day(_since)) g WHERE g.amount > 0),
    'delivered_months', (SELECT count(*) FROM jsonb_array_elements(_feed) x
                          WHERE x->>'type' = 'disbursement_delivered' AND (x->>'at')::timestamptz >= _since),
    'reports', (SELECT count(*) FROM jsonb_array_elements(_feed) x
                 WHERE x->>'type' = 'report.published' AND (x->>'at')::timestamptz >= _since),
    'units', (SELECT count(*) FROM jsonb_array_elements(_feed) x
               WHERE x->>'type' = 'unit.accepted' AND (x->>'at')::timestamptz >= _since),
    'traits', (SELECT count(*) FROM jsonb_array_elements(_feed) x
                WHERE x->>'type' = 'trait.measured' AND (x->>'at')::timestamptz >= _since),
    'pledges_delivered', (SELECT count(*) FROM jsonb_array_elements(_feed) x
                           WHERE x->>'type' = 'pledge.delivered' AND (x->>'at')::timestamptz >= _since),
    'highlights', COALESCE((SELECT jsonb_agg(x) FROM (
                    SELECT x FROM jsonb_array_elements(_feed) x
                     WHERE (x->>'at')::timestamptz >= _since LIMIT 5) h), '[]'::jsonb));
END $function$;

-- والقيمة الدائمة في تحليلات التواصل تُسمّى صافي ما رُدّ: ردٌّ جزئيٌّ من دفعة كافلٍ مسجَّل كان يسقط منها.
DO $$
DECLARE _d TEXT := pg_get_functiondef('public.cc_analytics(text, integer)'::regprocedure);
        _a TEXT := $a$'u:' || p.sponsor_id::text, p.amount$a$;
BEGIN
  IF position(_a IN _d) = 0 THEN RAISE EXCEPTION 'cc_analytics: unexpected body'; END IF;
  EXECUTE replace(_d, _a, _a || ' - LEAST(p.refunded_amount, p.amount)');
END $$;

CREATE OR REPLACE FUNCTION public.admin_support_summary(_months integer DEFAULT 12)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET jit TO off
AS $function$
DECLARE
  _m     INTEGER := LEAST(GREATEST(COALESCE(_months, 12), 1), 24);
  _u     TEXT := public.unified_currency();
  _min   INTEGER := public.cohort_min();
  _now   TIMESTAMPTZ := now();
  _first DATE := (date_trunc('month', public.transfer_today())
                  - make_interval(months => _m - 1))::date;
  _new_days  CONSTANT INTEGER := 30;
  _grace     CONSTANT INTEGER := 14;
  _kinds JSONB; _trend JSONB; _money JSONB; _rates JSONB;
  _donors JSONB; _due JSONB; _country JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_support_summary: not authorised' USING ERRCODE = '42501';
  END IF;

  -- ── الدعم بنوعه وحالته وعملته ──────────────────────────────────────
  WITH cells AS (
    SELECT 'sponsorship'::text AS kind, s.status::text AS status,
           upper(btrim(COALESCE(s.charge_currency, s.currency))) AS currency, count(*) AS n, SUM(COALESCE(s.charge_amount, s.amount)) AS amount
      FROM public.sponsorships s GROUP BY 2, 3
    UNION ALL
    SELECT p.kind, p.status, upper(btrim(p.currency)), count(*), SUM(p.amount)
      FROM public.support_pledges p GROUP BY 1, 2, 3
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'kind', c.kind, 'status', c.status, 'currency', c.currency,
           'count', c.n, 'amount', c.amount,
           'unified', (SELECT CASE WHEN f.inverse THEN round(c.amount / f.rate, 2)
                                   ELSE round(c.amount * f.rate, 2) END
                         FROM public.admin_fx_firm(c.currency, _u) f))
           ORDER BY c.kind, c.status, c.currency), '[]'::jsonb)
    INTO _kinds FROM cells c;

  -- ── السلسلة الشهرية ────────────────────────────────────────────────
  WITH cells AS (
    -- مال الكفالة كما في المحصَّل: صافي ما رُدّ، ومعه أوّل شهر الضيف، بشهر الدفع في الرياض.
    SELECT 'sponsorship'::text AS kind, to_char(x.paid_on, 'YYYY-MM') AS month, x.currency,
           count(*) AS n, SUM(x.paid - x.refunded) AS amount
      FROM public.transfer_sources() x
     WHERE x.state = 'paid' AND x.paid_on >= _first
     GROUP BY 2, 3
    UNION ALL
    SELECT p.kind, to_char(public.cc_local_day(p.created_at), 'YYYY-MM'),
           upper(btrim(p.currency)), count(*), SUM(p.amount)
      FROM public.support_pledges p
     WHERE p.status IN ('active', 'fulfilled')
       AND public.cc_local_day(p.created_at) >= _first
     GROUP BY 1, 2, 3
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'kind', c.kind, 'month', c.month, 'currency', c.currency,
           'count', c.n, 'amount', c.amount,
           'unified', (SELECT CASE WHEN f.inverse THEN round(c.amount / f.rate, 2)
                                   ELSE round(c.amount * f.rate, 2) END
                         FROM public.admin_fx_firm(c.currency, _u) f))
           ORDER BY c.month, c.kind, c.currency), '[]'::jsonb)
    INTO _trend FROM cells c;

  -- ── المال بعملاته ومعادله المعتمد ──────────────────────────────────
  WITH cells AS (
    SELECT 'committed'::text AS measure, upper(btrim(currency)) AS currency, SUM(amount) AS amount
      FROM public.sponsorships WHERE status = 'active' GROUP BY 2
    UNION ALL
    SELECT 'pending', upper(btrim(currency)), SUM(amount)
      FROM public.sponsorship_payments WHERE status = 'pending' GROUP BY 2
    UNION ALL
    -- المحصَّل صافي الردّ والنزاع ومعه أوّل شهر الضيف، والمصروف صافي ما عاد: من الحساب نفسه (sponsorship_balance).
    SELECT m.k, x.currency, m.amount FROM public.sponsorship_balance() x
      CROSS JOIN LATERAL (VALUES ('collected', x.received - x.refunded - x.disputed), ('disbursed', x.sent - x.came_back)) m(k, amount)
     WHERE m.amount <> 0
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'measure', c.measure, 'currency', c.currency, 'amount', c.amount,
           'unified', (SELECT CASE WHEN f.inverse THEN round(c.amount / f.rate, 2)
                                   ELSE round(c.amount * f.rate, 2) END
                         FROM public.admin_fx_firm(c.currency, _u) f))
           ORDER BY c.measure, c.currency), '[]'::jsonb)
    INTO _money FROM cells c;

  -- ── الأسعار المعتمدة لكلّ عملةٍ مستعملة ─────────────────────────────
  WITH used AS (
    SELECT upper(btrim(currency)) AS currency FROM public.sponsorships
    UNION SELECT upper(btrim(currency)) FROM public.sponsorship_payments
    UNION SELECT upper(btrim(currency)) FROM public.support_pledges
    UNION SELECT upper(btrim(currency)) FROM public.disbursements
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'currency', u.currency, 'firm', f.rate IS NOT NULL,
           'rate', f.rate, 'inverse', f.inverse, 'as_of', f.as_of, 'source', f.source)
           ORDER BY u.currency), '[]'::jsonb)
    INTO _rates
    FROM used u LEFT JOIN LATERAL public.admin_fx_firm(u.currency, _u) f ON true
   WHERE u.currency IS DISTINCT FROM _u;

  -- ── الداعمون ───────────────────────────────────────────────────────
  WITH live AS (
    SELECT s.sponsor_id, s.status, s.type,
           CASE WHEN s.status = 'pending_payment' THEN s.created_at
                ELSE COALESCE(s.next_charge_at,
                              (SELECT max(sp.paid_at) FROM public.sponsorship_payments sp
                                WHERE sp.sponsorship_id = s.id AND sp.status = 'paid')
                                + interval '1 month',
                              COALESCE(s.started_at, s.created_at) + interval '1 month') END AS due_at
      FROM public.sponsorships s
     WHERE s.status IN ('pending_payment', 'active', 'paused')
  ),
  per AS (
    SELECT s.sponsor_id, min(s.created_at) AS since,
           bool_or(s.status = 'active') AS active
      FROM public.sponsorships s GROUP BY 1
  )
  SELECT jsonb_build_object(
           'total', count(*),
           'active', count(*) FILTER (WHERE p.active),
           'new', count(*) FILTER (WHERE p.since >= _now - make_interval(days => _new_days)),
           'at_risk', count(*) FILTER (WHERE EXISTS (
                        SELECT 1 FROM live l WHERE l.sponsor_id = p.sponsor_id
                           AND (l.status = 'paused'
                                OR (l.status = 'active' AND l.type <> 'one_time'
                                    AND l.due_at < _now - make_interval(days => _grace))))),
           'lapsed', count(*) FILTER (WHERE NOT EXISTS (
                        SELECT 1 FROM live l WHERE l.sponsor_id = p.sponsor_id)
                      AND EXISTS (SELECT 1 FROM public.sponsorship_payments sp
                                   WHERE sp.sponsor_id = p.sponsor_id AND sp.status = 'paid')),
           'rule', jsonb_build_object('new_days', _new_days, 'grace_days', _grace))
    INTO _donors FROM per p;

  -- ── المستحقّات بتاريخها ────────────────────────────────────────────
  WITH live AS (
    SELECT s.status,
           upper(btrim(COALESCE(s.charge_currency, s.currency))) AS currency,
           COALESCE(s.charge_amount, s.amount) AS amount,
           CASE WHEN s.status = 'pending_payment' THEN s.created_at
                ELSE COALESCE(s.next_charge_at,
                              (SELECT max(sp.paid_at) FROM public.sponsorship_payments sp
                                WHERE sp.sponsorship_id = s.id AND sp.status = 'paid')
                                + interval '1 month',
                              COALESCE(s.started_at, s.created_at) + interval '1 month') END AS due_at
      FROM public.sponsorships s
     WHERE s.status = 'pending_payment' OR (s.status = 'active' AND s.type <> 'one_time')
  ),
  cells AS (
    SELECT CASE WHEN l.status = 'pending_payment' THEN 'first'
                WHEN l.due_at < _now THEN 'overdue'
                WHEN l.due_at < _now + interval '7 days' THEN 'week'
                ELSE 'month' END AS bucket,
           l.currency, count(*) AS n, SUM(l.amount) AS amount, min(l.due_at) AS oldest
      FROM live l
     WHERE l.status = 'pending_payment' OR l.due_at < _now + interval '30 days'
     GROUP BY 1, 2
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'bucket', c.bucket, 'currency', c.currency, 'count', c.n, 'amount', c.amount,
           'oldest', c.oldest,
           'unified', (SELECT CASE WHEN f.inverse THEN round(c.amount / f.rate, 2)
                                   ELSE round(c.amount * f.rate, 2) END
                         FROM public.admin_fx_firm(c.currency, _u) f))
           ORDER BY c.bucket, c.currency), '[]'::jsonb)
    INTO _due FROM cells c;

  -- ── التأهيل والعيني بدولة الوجهة — بحدّ الحشد ──────────────────────
  WITH open AS (
    SELECT upper(btrim(p.country_code)) AS cc, upper(btrim(p.currency)) AS currency,
           p.amount, p.orphan_id
      FROM public.support_pledges p
     WHERE p.status IN ('pending', 'active', 'fulfilled')
  ),
  pub AS (
    SELECT upper(btrim(o.country)) AS cc, count(*) AS n
      FROM public.orphans o WHERE o.status IN ('approved', 'fully_sponsored') GROUP BY 1
  ),
  flag AS (
    SELECT g.cc, g.n,
           (COALESCE(pub.n, 0) BETWEEN 1 AND _min - 1) OR (g.kids BETWEEN 1 AND _min - 1) AS small
      FROM (SELECT cc, count(*) AS n, count(DISTINCT orphan_id) AS kids FROM open GROUP BY 1) g
      LEFT JOIN pub ON pub.cc = g.cc
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'country', f.cc, 'small', f.small,
           'count', CASE WHEN f.small THEN NULL ELSE f.n END,
           'amounts', CASE WHEN f.small THEN NULL ELSE (
               SELECT jsonb_agg(jsonb_build_object('currency', q.currency, 'amount', q.amount)
                                ORDER BY q.currency)
                 FROM (SELECT currency, SUM(amount) AS amount FROM open o2
                        WHERE o2.cc = f.cc GROUP BY 1) q) END)
           ORDER BY f.small, f.n DESC, f.cc), '[]'::jsonb)
    INTO _country FROM flag f;

  RETURN jsonb_build_object(
    'version', 1,
    'generated_at', _now,
    'unified', _u,
    'cohort_min', _min,
    'months', (SELECT jsonb_agg(to_char(d, 'YYYY-MM') ORDER BY d)
                 FROM generate_series(_first::timestamp,
                                      date_trunc('month', public.transfer_today())::timestamp,
                                      interval '1 month') d),
    'kinds', _kinds, 'trend', _trend, 'money', _money, 'rates', _rates,
    'donors', _donors, 'due', _due, 'by_country', _country);
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_weekly_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _since TIMESTAMPTZ := now() - interval '7 days';
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_weekly_summary: not authorised' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'since', _since,
    'new_sponsorships', (SELECT count(*) FROM public.sponsorships s
                          WHERE COALESCE(s.started_at, s.created_at) >= _since
                            AND s.status NOT IN ('pending_payment')),
    'awaiting_verification', (SELECT count(*) FROM public.orphans o
                               WHERE o.status IN ('submitted', 'under_review')),
    -- العدّ بالتحويل لا بالطفل، والتأخّر من يوم التحويل في البنك.
    'pending_transfers', (SELECT count(*) FROM public.transfer_batches b
                           WHERE EXISTS (SELECT 1 FROM public.disbursements d
                                          WHERE d.batch_id = b.id AND d.status = 'transferred')),
    'overdue_transfers', (SELECT count(*) FROM public.transfer_batches b
                           WHERE b.transferred_on < public.transfer_today() - public.delivery_overdue_days()
                             AND EXISTS (SELECT 1 FROM public.disbursements d
                                          WHERE d.batch_id = b.id AND d.status = 'transferred')),
    'unbatched_payments', (SELECT count(*) FROM public.transfer_unbatched()),
    -- نصيبُ أسرةٍ لم يُوصل إليها: مالٌ عند الجهة ولو أُغلق تحويله.
    'waiting_family', (SELECT count(*) FROM public.disbursements d WHERE d.status = 'waiting_family'),
    'overdue_days', public.delivery_overdue_days());
END $function$
;

-- كم يوماً ينتظر نصيبُ أسرةٍ لم يُوصل إليها قبل أن يُذكَّر به.
CREATE FUNCTION public.family_wait_days() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT 30 $$;

CREATE OR REPLACE FUNCTION public.delivery_overdue_alerts_tick(_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _b RECORD; _admin UUID; _n INTEGER := 0;
BEGIN
  -- تنبيهٌ لكلّ تحويلٍ لا لكلّ طفل، يُحسب من يوم خروجه من البنك.
  FOR _b IN
    SELECT b.id, b.batch_no, public.transfer_today() - b.transferred_on AS days,
           count(*) FILTER (WHERE d.status = 'transferred') AS waiting, count(*) AS total
      FROM public.transfer_batches b JOIN public.disbursements d ON d.batch_id = b.id
     WHERE b.transferred_on < public.transfer_today() - public.delivery_overdue_days()
       AND NOT EXISTS (SELECT 1 FROM public.notifications n
                        WHERE n.entity = 'transfer_batch_overdue' AND n.entity_id = b.id)
     GROUP BY b.id
    HAVING count(*) FILTER (WHERE d.status = 'transferred') > 0
     ORDER BY b.transferred_on
     LIMIT GREATEST(1, LEAST(COALESCE(_limit, 200), 500))
  LOOP
    FOR _admin IN SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin' LOOP
      PERFORM public.notify(_admin, 'other', 'تأكيد وصولٍ متأخّر',
        format('التحويل %s مضى عليه %s يوماً، ولم يُؤكَّد بعد وصول %s من %s (المهلة %s).',
               _b.batch_no, _b.days, _b.waiting, _b.total, public.delivery_overdue_days()),
        '/admin?tab=transfers', 'transfer_batch_overdue', _b.id);
    END LOOP;
    _n := _n + 1;
  END LOOP;
  -- ونصيبُ أسرةٍ لم يُوصل إليها لا يُنسى حين يُغلق تحويله: تذكيرٌ بالعدد كلّ مدّة، حتى يُسلَّم أو يعود.
  FOR _b IN
    SELECT b.id, b.batch_no, count(*) AS waiting
      FROM public.transfer_batches b JOIN public.disbursements d ON d.batch_id = b.id AND d.status = 'waiting_family'
     WHERE d.waiting_at < now() - make_interval(days => public.family_wait_days())
       AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.entity = 'transfer_family_waiting' AND n.entity_id = b.id
                        AND n.created_at > now() - make_interval(days => public.family_wait_days()))
     GROUP BY b.id ORDER BY min(d.waiting_at)
     LIMIT GREATEST(1, LEAST(COALESCE(_limit, 200), 500))
  LOOP
    FOR _admin IN SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin' LOOP
      PERFORM public.notify(_admin, 'other', 'مبالغ تنتظر أسرها',
        format('في التحويل %s مبالغ لم تصل إلى أسرها بعد، وعددها %s. مضى عليها عند الجهة الميدانية أكثر من %s يوماً.',
               _b.batch_no, _b.waiting, public.family_wait_days()),
        '/admin?tab=transfers', 'transfer_family_waiting', _b.id);
    END LOOP;
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $function$
;

-- تصدير المدفوعات يقول ما يقوله الدفتر: الرسم من كشف المزوّد وحده (فارغٌ = لم يُرفع كشفه بعد)، وما رُدّ، والصافي بعدهما،
-- وأوّل شهرٍ دفعه ضيفٌ ثم ربطه بكفالته، والتحويل الذي خرج فيه. وسقفُه خمسون ألف صفّ من الأحدث، يقوله الخادم حين يُبلغ.
CREATE OR REPLACE FUNCTION public.admin_export(_dataset TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _rows JSONB; _cap CONSTANT INTEGER := 50000;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_export: not authorised' USING ERRCODE = '42501';
  END IF;

  IF _dataset = 'orphans' THEN
    -- ما يراه مشرف المنصّة في قائمته: لا اسم كامل ولا هوية ولا عنوان ولا صحّة.
    SELECT COALESCE(jsonb_agg(r ORDER BY r->>'code'), '[]'::jsonb) INTO _rows FROM (
      SELECT jsonb_build_object(
        'code', o.code, 'display_name', o.display_name, 'status', o.status,
        'country', o.country_code, 'region', o.region, 'org', co.name,
        'monthly_need', o.monthly_need, 'funded_monthly', o.funded_monthly,
        'currency', o.currency, 'created_at', o.created_at, 'approved_at', o.approved_at) AS r
        FROM public.orphans o LEFT JOIN public.care_organizations co ON co.id = o.org_id
       ORDER BY o.created_at DESC, o.id LIMIT _cap) t;
  ELSIF _dataset = 'sponsorships' THEN
    SELECT COALESCE(jsonb_agg(r ORDER BY r->>'created_at'), '[]'::jsonb) INTO _rows FROM (
      SELECT jsonb_build_object(
        'reference', upper(left(s.id::text, 8)), 'sponsor_email', u.email,
        'orphan_code', o.code, 'type', s.type, 'amount', COALESCE(s.charge_amount, s.amount), 'currency', COALESCE(s.charge_currency, s.currency),
        'status', s.status, 'provider', s.provider, 'created_at', s.created_at,
        'started_at', s.started_at, 'ended_at', s.ended_at) AS r
        FROM public.sponsorships s
        JOIN public.orphans o ON o.id = s.orphan_id
        LEFT JOIN auth.users u ON u.id = s.sponsor_id
       ORDER BY s.created_at DESC, s.id LIMIT _cap) t;
  ELSIF _dataset = 'payments' THEN
    SELECT COALESCE(jsonb_agg(q.r ORDER BY q.at, q.id), '[]'::jsonb) INTO _rows FROM (
      SELECT jsonb_build_object(
        'kind', w.kind, 'invoice_no', w.invoice_no, 'sponsorship_reference', upper(left(w.sponsorship_id::text, 8)),
        'sponsor_email', u.email, 'orphan_code', o.code, 'currency', w.currency, 'amount', w.amount, 'refunded', w.refunded,
        'fee', z.fee, 'net', CASE WHEN z.id IS NOT NULL THEN w.amount - w.refunded - z.fee END, 'status', w.status,
        'provider', w.provider, 'provider_ref', w.provider_ref, 'paid_at', w.paid_at,
        'settled_on', z.settled_on, 'payout_ref', z.payout_ref, 'transfer_no', b.batch_no, 'transfer_status', b.status, 'sent', d.amount,
        'value_date', m.value_date, 'bank_reference', m.bank_reference,
        'expected_amount', m.expected_amount, 'amount_mismatch', m.amount_mismatch,
        'created_at', w.created_at) AS r, w.created_at AS at, w.id
        FROM (SELECT 'payment'::text AS kind, p.id, p.sponsorship_id, p.sponsor_id, p.invoice_no, p.amount, p.currency,
                     COALESCE(p.refunded_amount, 0) AS refunded, p.status::text AS status, p.provider,
                     COALESCE(p.provider_payment_id, p.provider_ref) AS provider_ref, p.paid_at, p.created_at
                FROM public.sponsorship_payments p
              UNION ALL
              SELECT 'guest_first_month', g.id, g.sponsorship_id, g.claimed_by, g.receipt_no, g.paid_amount, g.paid_currency,
                     COALESCE(g.refunded_amount, 0), g.status::text, g.provider, g.provider_payment_id, g.paid_at, g.created_at
                FROM public.guest_supports g WHERE g.sponsorship_id IS NOT NULL AND g.paid_at IS NOT NULL
               ORDER BY 13 DESC, 2 LIMIT _cap) w
        JOIN public.sponsorships s ON s.id = w.sponsorship_id
        JOIN public.orphans o ON o.id = s.orphan_id
        LEFT JOIN auth.users u ON u.id = w.sponsor_id
        LEFT JOIN public.payment_settlements z ON z.voided_at IS NULL AND COALESCE(z.payment_id, z.guest_support_id) = w.id
        LEFT JOIN public.transfer_batch_lines l ON l.released_at IS NULL AND COALESCE(l.payment_id, l.guest_support_id) = w.id
        LEFT JOIN public.transfer_batches b ON b.id = l.batch_id
        LEFT JOIN public.disbursements d ON d.id = l.disbursement_id
        LEFT JOIN public.manual_transfer_reconciliations m ON m.payment_id = w.id) q;
  ELSE
    RAISE EXCEPTION 'admin_export: unknown dataset %', _dataset USING ERRCODE = '22023';
  END IF;

  PERFORM public.write_audit('admin.export', 'export', NULL,
    jsonb_build_object('dataset', _dataset, 'rows', jsonb_array_length(_rows)));
  RETURN _rows;
END $fn$;

REVOKE ALL ON FUNCTION public.transfer_today(), public.transfer_country_open(TEXT), public.pilot_country_ready(TEXT),
              public.claimed_first_month(UUID), public.transfer_sources(TEXT, UUID, UUID), public.payment_places(TEXT, UUID, UUID[], BOOLEAN, DATE), public.transfer_carry(), public.fund_allocation_pin(),
              public.transfer_unbatched(TEXT), public.payment_transfer(UUID, UUID),
              public.sponsorship_month_transfer(UUID, DATE), public.owns_sponsorship(UUID), public.family_wait_days(),
              public.sponsorship_balance(), public.sponsorship_owed(), public.sponsor_given(UUID, DATE)
  FROM PUBLIC, anon, authenticated;
-- تقرؤها سياسة الخطّ الزمني بصفة السائل، وتجيبه عن كفالته هو وحده.
GRANT EXECUTE ON FUNCTION public.owns_sponsorship(UUID) TO authenticated;

-- «بواباتي» تعدّ الكفالات القائمة أيضاً: كانت تعدّ التعهّدات وحدها، فتقول لمن يكفل طفلاً «وعددها 0».
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.my_workspaces()'::regprocedure);
        _at TEXT := $a$    'pledges', (SELECT count(*) FROM public.support_pledges WHERE supporter_id = auth.uid())$a$;
BEGIN
  IF length(_def) - length(replace(_def, _at, '')) <> length(_at) THEN RAISE EXCEPTION 'patch failed: my_workspaces'; END IF;
  EXECUTE replace(_def, _at, $b$    'sponsorships', (SELECT count(*) FROM public.sponsorships
                      WHERE sponsor_id = auth.uid() AND status IN ('active', 'paused')),
$b$ || _at);
END $patch$;

-- ---------------------------------------------------------------------
-- الخريطة العامّة: «وصلهم تسليمٌ» خبرُ تحويل، فلا يُعدّ في دولةٍ لم يُفتح فيها الخبر. وما سوى
-- ذلك الشرط فالدالّة كما في `20261106140000` حرفاً بحرف.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.geo_stats()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH k AS (SELECT public.cohort_min() AS k),
  pub AS (
    SELECT o.id,
           btrim(o.country) AS country,
           NULLIF(btrim(o.region), '') AS region,
           (o.status = 'fully_sponsored') AS sponsored,
           GREATEST(0, o.monthly_need - o.funded_monthly) AS gap,
           o.currency,
           public.transfer_country_open(o.country_code)
           AND EXISTS (SELECT 1 FROM public.disbursements d
                        WHERE d.orphan_id = o.id AND d.status = 'delivered'
                          AND d.delivered_at > now() - interval '90 days') AS delivered
      FROM public.orphans o
     WHERE o.status IN ('approved', 'fully_sponsored')
       AND COALESCE(btrim(o.country), '') <> ''
  ),
  reg AS (
    SELECT country, region,
           count(*) AS total,
           count(*) FILTER (WHERE sponsored) AS spon,
           count(*) FILTER (WHERE delivered) AS deliv,
           mode() WITHIN GROUP (ORDER BY currency) AS currency
      FROM pub WHERE region IS NOT NULL GROUP BY country, region
  ),
  reg_gap AS (
    SELECT r.country, r.region, sum(p.gap) AS gap
      FROM reg r JOIN pub p ON p.country = r.country AND p.region = r.region
                           AND p.currency = r.currency
     GROUP BY r.country, r.region
  ),
  cty AS (
    SELECT country,
           count(*) AS total,
           count(*) FILTER (WHERE sponsored) AS spon,
           count(*) FILTER (WHERE delivered) AS deliv,
           mode() WITHIN GROUP (ORDER BY currency) AS currency
      FROM pub GROUP BY country
  ),
  cty_gap AS (
    SELECT c.country, sum(p.gap) AS gap
      FROM cty c JOIN pub p ON p.country = c.country AND p.currency = c.currency
     GROUP BY c.country
  ),
  /* المناطق التي بلغت الحدّ، مرتّبةً من الأصغر، ومجموعُها التراكمي. */
  lg AS (
    SELECT r.country, r.region,
           row_number() OVER (PARTITION BY r.country ORDER BY r.total, r.region) AS rk,
           sum(r.total) OVER (PARTITION BY r.country ORDER BY r.total, r.region
                              ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS cum
      FROM reg r, k WHERE r.total >= k.k
  ),
  /* قبل أيّ إخفاءٍ تكميلي: الباقي u (الصغيرة ومن بلا منطقة) وعدد الصغيرة. */
  cstat AS (
    SELECT c.country,
           c.total - COALESCE((SELECT sum(r.total) FROM reg r, k
                                WHERE r.country = c.country AND r.total >= k.k), 0) AS u,
           (SELECT count(*) FROM reg r, k WHERE r.country = c.country AND r.total < k.k) AS h_s,
           (SELECT count(*) FROM reg r, k WHERE r.country = c.country AND r.total >= k.k) AS n_large
      FROM cty c
  ),
  /* إخفاء m من أصغر الكبيرة: الباقي rr والمخفيّة hh. */
  cand AS (
    SELECT s.country, 0::BIGINT AS m, s.u AS rr, s.h_s AS hh FROM cstat s
    UNION ALL
    SELECT l.country, l.rk, s.u + l.cum, s.h_s + l.rk
      FROM lg l JOIN cstat s ON s.country = l.country
  ),
  pick AS (
    SELECT s.country,
           COALESCE((
             SELECT min(c.m) FROM cand c, k
              WHERE c.country = s.country
                AND ((c.hh = 0 AND (c.rr = 0 OR c.rr >= k.k))
                     OR (c.hh > 0 AND c.rr - c.hh + 1 >= k.k))), s.n_large) AS m
      FROM cstat s
  ),
  reg_vis AS (
    SELECT r.*, rg.gap,
           (l.rk IS NOT NULL AND l.rk > p.m) AS shown
      FROM reg r
      JOIN reg_gap rg ON rg.country = r.country AND rg.region = r.region
      JOIN pick p ON p.country = r.country
      LEFT JOIN lg l ON l.country = r.country AND l.region = r.region
  ),
  reg_out AS (
    SELECT v.*,
           (v.shown AND v.spon >= k.k AND v.total - v.spon >= k.k) AS spon_shown,
           (v.shown AND v.deliv >= k.k AND v.total - v.deliv >= k.k) AS deliv_shown
      FROM reg_vis v CROSS JOIN k
  ),
  /* بواقي البلد لكل رقم: من لم يظهر رقمُ منطقته، وكم منهم في الفئة. */
  cres AS (
    SELECT c.country,
           c.total - COALESCE(sum(r.total) FILTER (WHERE r.shown), 0) AS n_tot,
           c.total - COALESCE(sum(r.total) FILTER (WHERE r.spon_shown), 0) AS n_spon,
           c.spon  - COALESCE(sum(r.spon)  FILTER (WHERE r.spon_shown), 0) AS x_spon,
           c.total - COALESCE(sum(r.total) FILTER (WHERE r.deliv_shown), 0) AS n_deliv,
           c.deliv - COALESCE(sum(r.deliv) FILTER (WHERE r.deliv_shown), 0) AS x_deliv
      FROM cty c LEFT JOIN reg_out r ON r.country = c.country
     GROUP BY c.country, c.total, c.spon, c.deliv
  ),
  shaped AS (
    SELECT c.country, c.total, c.spon, c.deliv, c.currency, cg.gap,
           (c.total >= k.k AND (cr.n_tot = 0 OR cr.n_tot >= k.k)) AS tot_ok,
           (c.total >= k.k AND c.spon >= k.k AND c.total - c.spon >= k.k
            AND (cr.n_spon = 0 OR (cr.x_spon >= k.k AND cr.n_spon - cr.x_spon >= k.k))) AS spon_ok,
           (c.total >= k.k AND c.deliv >= k.k AND c.total - c.deliv >= k.k
            AND (cr.n_deliv = 0 OR (cr.x_deliv >= k.k AND cr.n_deliv - cr.x_deliv >= k.k))) AS deliv_ok,
           COALESCE((
             SELECT jsonb_agg(jsonb_build_object(
                      'region', r.region,
                      'small', NOT r.shown,
                      'total', CASE WHEN r.shown THEN r.total END,
                      'sponsored', CASE WHEN r.spon_shown THEN r.spon END,
                      'delivered', CASE WHEN r.deliv_shown THEN r.deliv END,
                      'gap', CASE WHEN r.shown THEN r.gap END,
                      'currency', CASE WHEN r.shown THEN r.currency END)
                    ORDER BY r.shown DESC,
                             CASE WHEN r.shown THEN r.total END DESC NULLS LAST,
                             r.region)
               FROM reg_out r
              WHERE r.country = c.country), '[]'::jsonb) AS regions
      FROM cty c
      JOIN cty_gap cg ON cg.country = c.country
      JOIN cres cr ON cr.country = c.country
     CROSS JOIN k
  )
  SELECT jsonb_build_object(
    'countries', COALESCE(jsonb_agg(jsonb_build_object(
        'country', s.country,
        'small', s.total < (SELECT k FROM k),
        'total', CASE WHEN s.tot_ok THEN s.total END,
        'sponsored', CASE WHEN s.tot_ok AND s.spon_ok THEN s.spon END,
        'delivered', CASE WHEN s.tot_ok AND s.deliv_ok THEN s.deliv END,
        'gap', CASE WHEN s.tot_ok THEN s.gap END,
        'currency', CASE WHEN s.tot_ok THEN s.currency END,
        'regions', s.regions)
      ORDER BY s.total DESC, s.country), '[]'::jsonb)
  ) FROM shaped s;
$fn$;
REVOKE ALL ON FUNCTION public.geo_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.geo_stats() TO anon, authenticated;
