-- ═══════════════════════════════════════════════════════════════
-- المال عند الجهة الميدانية: التسليم واقعةٌ تُكتب كما وقعت، والنصيب نصيحة
-- ═══════════════════════════════════════════════════════════════
-- قاعدةٌ واحدة: ما سلّمته الجهة يُكتب بيومه ومبلغه في أيّ ترتيب، ما دام مجموع المكتوب لا يتجاوز ما وصل. والنصيب يقول ماذا يُسلَّم
-- بعدُ، ولا يردّ ما سُلّم. فإن خالفت الواقعةُ النصيب سُئل مديرٌ لم يشارك أن يقبل من جديد، وقيل له لماذا.
-- كلّ تعديلٍ على دالّةٍ قائمة هنا من تعريفها في القاعدة، والجزء الذي يتغيّر وحده يُستبدل: يسقط إن لم يُوجد مرّةً واحدة.
CREATE OR REPLACE FUNCTION pg_temp.patch(_fn REGPROCEDURE, _old TEXT, _new TEXT) RETURNS void LANGUAGE plpgsql AS $p$
DECLARE _def TEXT := pg_get_functiondef(_fn);
BEGIN
  IF length(_def) - length(replace(_def, _old, '')) <> length(_old) THEN RAISE EXCEPTION 'patch failed: % %', _fn, left(_old, 60); END IF;
  EXECUTE replace(_def, _old, _new);
END $p$;

-- `received_why`: لِمَ يُسأل ولو تساوى المبلغان. سلّمت الجهة أكثر من نصيب، أو أنقصت ما كتبته، أو وصل الباقي بعد الإغلاق.
-- `received_asked_at`: متى قيل للمديرين عن هذا المبلغ. يُمحى كلّما تغيّر ما وصل أو سقط قبولُه، فيُقال لهم من جديد. و`received_told_at` متى جاءهم آخر خبرٍ عن
-- التحويل ولم يُجَب: لا يأتيهم خبران في ساعة، والتالي بآخر ما كُتب.
ALTER TABLE public.transfer_batches
  ADD COLUMN received_why TEXT CONSTRAINT ck_transfer_batch_why CHECK (received_why IN ('over', 'lowered', 'late')),
  ADD COLUMN received_asked_at TIMESTAMPTZ, ADD COLUMN received_told_at TIMESTAMPTZ;
-- النصيب الذي كان على الشاشة يوم كُتب التسليم: من سُلّم له كلُّه لا يصير ناقصاً لأن الأنصبة زادت بعده.
-- `slip_refused_amount`: سُلّم المال ورُدّت صورة إيصاله. لا يعود إلى أنصبة غيرها حتى تُصوَّر من جديد أو تقول الجهة إنه لم يُسلَّم.
-- `rest_state`: أسرةٌ أخذت بعض نصيبها ثم غابت. `stuck` قالت الجهة إن الباقي تعذّر، و`waiting` ينتظرها عند الجهة. وما أخذته يبقى كما كُتب.
-- ولا معنى لباقٍ بلا تسليمٍ أو بلا سببٍ أو في صفٍّ عاد كلُّه، ولا لصورةٍ مردودةٍ بلا سببها ومبلغها. ومن غادر الجهة لا تُنتظر أسرتُه.
UPDATE public.disbursements SET status = 'transferred', waiting_by = NULL, waiting_at = NULL, waiting_reason = NULL WHERE status = 'waiting_family' AND handover_problem = 'child_left';
ALTER TABLE public.disbursements ADD COLUMN handed_due NUMERIC(14, 2), ADD COLUMN slip_refused_amount NUMERIC(14, 2), ADD COLUMN rest_state TEXT,
  ADD CONSTRAINT ck_disbursement_rest CHECK (rest_state IS NULL OR (rest_state IN ('stuck', 'waiting') AND status <> 'returned' AND handover_problem IS NOT NULL
                                               AND (handed_on IS NOT NULL OR slip_refused_amount IS NOT NULL))),
  ADD CONSTRAINT ck_disbursement_refused CHECK (slip_refused_amount IS NULL OR (slip_refused_reason IS NOT NULL AND status <> 'returned' AND slip_refused_amount > COALESCE(handed_amount, 0))),
  ADD CONSTRAINT ck_disbursement_left CHECK (handover_problem <> 'child_left' OR (status <> 'waiting_family' AND rest_state IS DISTINCT FROM 'waiting'));

-- ما سُلّم لأسرةٍ قبل آخر تسليمٍ لها: لكلٍّ يومُه ومبلغُه وإيصالُه، ومن أكّده إن أُكّد. وفي الصفّ مجموعها، وآخرُها يوماً وإيصالاً.
CREATE TABLE public.transfer_handover_parts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  disbursement_id UUID NOT NULL REFERENCES public.disbursements(id) ON DELETE RESTRICT,
  part_no         INTEGER NOT NULL,
  handed_on       DATE NOT NULL,
  amount          NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  currency        TEXT NOT NULL,
  due             NUMERIC(14, 2),
  handed_by       UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  handed_at       TIMESTAMPTZ NOT NULL,
  slip_path       TEXT NOT NULL,
  slip_object     UUID NOT NULL UNIQUE,
  slip_etag       TEXT UNIQUE,
  confirmed_by    UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  delivered_at    TIMESTAMPTZ,
  delivery_note   TEXT,
  CONSTRAINT uq_transfer_handover_part UNIQUE (disbursement_id, part_no),
  CONSTRAINT ck_transfer_handover_part CHECK ((confirmed_by IS NULL) = (delivered_at IS NULL) AND confirmed_by IS DISTINCT FROM handed_by)
);
ALTER TABLE public.transfer_handover_parts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.transfer_handover_parts FROM PUBLIC, anon, authenticated;

-- نقصٌ بلا مبلغ: طفلٌ لم يصل من نصيبه شيء، فلا يعود منه شيءٌ ولا يُسلَّم، وتُرسل دفعته من جديد.
ALTER TABLE public.transfer_returns DROP CONSTRAINT transfer_returns_amount_check,
  ADD CONSTRAINT transfer_returns_amount_check CHECK ((amount > 0 OR (kind = 'shortfall' AND amount = 0)) AND amount < 100000000000000 AND amount = round(amount, 3));
-- وباقي أسرةٍ واحدة قد يعود مرّتين: يُمنع اقتراحان معاً، لا عائدان. وصفٌّ عاد نصيبُه كلُّه يمنع ثانيَه حالُه.
DROP INDEX public.uq_transfer_return_row;
CREATE UNIQUE INDEX uq_transfer_return_row ON public.transfer_returns (disbursement_id, kind) WHERE disbursement_id IS NOT NULL AND state = 'proposed';

-- ═══════════════════════════════════════════════════════════════
-- ١) متى ينتظر ما وصل من يقبله، ولماذا
-- ═══════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.transfer_received_state(_batch UUID) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN b.received_on IS NULL THEN NULL WHEN b.received_ok_at IS NOT NULL THEN 'accepted'
              WHEN b.received_currency = b.currency THEN CASE WHEN b.received_why IS NOT NULL OR b.received_amount < public.transfer_effective_total(b.id) THEN 'short' ELSE 'ok' END
              WHEN b.received_why IS NULL AND public.transfer_rate_doubt(b.id) IS NULL THEN 'ok'
              ELSE 'unverified' END
    FROM public.transfer_batches b WHERE b.id = _batch
$$;
-- NULL حين لا ينتظر أحداً. `short` وصل أقلّ، و`rate` لا يكفي سعر المنصّة، وما بعدهما في `received_why`.
CREATE FUNCTION public.transfer_waits(_batch UUID) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE public.transfer_received_state(_batch) WHEN 'short' THEN COALESCE(b.received_why, 'short') WHEN 'unverified' THEN COALESCE(b.received_why, 'rate') END
    FROM public.transfer_batches b WHERE b.id = _batch
$$;
-- مجموع ما كُتب أنه خرج من يد الجهة: ما سُلّم وما عاد أو قيل إنه عاد. دونه لا ينزل ما وصل، وفوق ما وصل لا يُكتب تسليم.
CREATE FUNCTION public.transfer_batch_used(_batch UUID, _except UUID DEFAULT NULL) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT sum(COALESCE(d.slip_refused_amount, d.handed_amount)) FROM public.disbursements d WHERE d.batch_id = _batch AND d.id IS DISTINCT FROM _except), 0)
       + COALESCE((SELECT sum(r.amount) FROM public.transfer_returns r WHERE r.batch_id = _batch AND r.state <> 'refused' AND NOT r.before_receipt), 0)
$$;
-- وما خرج من نصيب أسرةٍ ما سُلّم لها وما عاد منه معاً.
SELECT pg_temp.patch('public.transfer_batch_out(uuid)', $a$COALESCE(d.handed_amount, $a$, $b$COALESCE(d.slip_refused_amount, d.handed_amount, 0) + COALESCE($b$);
SELECT pg_temp.patch('public.transfer_claims(uuid, uuid[], numeric[], boolean)', $a$GREATEST(u.due, d.handed_amount)$a$, $b$GREATEST(u.due, d.slip_refused_amount, d.handed_amount)$b$);
SELECT pg_temp.patch('public.transfer_claims(uuid, uuid[], numeric[], boolean)', $a$COALESCE(t.amount, d.handed_amount)$a$, $b$COALESCE(d.slip_refused_amount, d.handed_amount, 0) + COALESCE(t.amount, 0)$b$);

-- الأنصبة كما هي، أو كما تصير لو قُبل ما وصل الآن (`_state` = accepted): بها يرى من يقبل ما يفعله قبولُه. `took`: أخذ أكثر من نصيبه
-- فنقص نصيبُ غيره.
CREATE FUNCTION public.transfer_batch_shares(_batch UUID, _state TEXT)
RETURNS TABLE (id UUID, due NUMERIC, share NUMERIC, first NUMERIC, gone NUMERIC, took BOOLEAN) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE _b public.transfer_batches; _unit NUMERIC; _total NUMERIC; _in NUMERIC; _left NUMERIC; _sent NUMERIC; _need NUMERIC;
        _over UUID[] := '{}'; _more UUID[];
BEGIN
  SELECT * INTO _b FROM public.transfer_batches b WHERE b.id = _batch AND b.received_on IS NOT NULL;
  IF NOT FOUND THEN RETURN; END IF;
  _unit := public.cash_unit(_b.received_currency); _total := public.transfer_effective_total(_batch);
  -- وصل ناقصاً ولم يُقبل: تُقاس الأنصبة على المُرسل كأنه وصل كلّه.
  _in := CASE WHEN _state = 'short' THEN _total ELSE _b.received_amount END;
  _left := _in; _sent := _total;
  WHILE _state IN ('ok', 'accepted') AND _sent > 0 LOOP
    SELECT array_agg(q.id) FILTER (WHERE q.gone > q.mine), public.transfer_claims(_batch, array_agg(q.id), array_agg(q.mine)) INTO _more, _need
      FROM (SELECT r.id, r.gone, floor(_left * r.sent / (_sent * _unit)) * _unit AS mine FROM public.transfer_batch_out(_batch) r WHERE NOT r.id = ANY (_over)) q;
    EXIT WHEN _need <= _left OR _more IS NULL;
    _over := _over || _more;
    SELECT _left - sum(r.gone) FILTER (WHERE r.id = ANY (_more)), COALESCE(sum(r.sent) FILTER (WHERE NOT r.id = ANY (_over)), 0) INTO _left, _sent
      FROM public.transfer_batch_out(_batch) r;
  END LOOP;
  RETURN QUERY SELECT r.id, CASE WHEN r.id = ANY (_over) THEN LEAST(r.gone, CASE WHEN _b.received_currency = _b.currency THEN r.sent ELSE round(x.first, 2) END)
                                 ELSE round(GREATEST(floor(_left * r.sent / (_sent * _unit)) * _unit, 0), 2) END,
                      CASE WHEN r.id = ANY (_over) THEN LEAST(r.gone, CASE WHEN _b.received_currency = _b.currency THEN r.sent ELSE round(x.first, 2) END)
                           ELSE GREATEST(trunc(_left * r.sent / _sent, public.money_scale(_b.received_currency)), 0) END,
                      round(x.first, 2), r.gone, r.id = ANY (_over)
                 FROM public.transfer_batch_out(_batch) r CROSS JOIN LATERAL (SELECT floor(_in * r.sent / (_total * _unit)) * _unit AS first) x;
END $$;
CREATE OR REPLACE FUNCTION public.transfer_batch_dues(_batch UUID) RETURNS TABLE (id UUID, due NUMERIC, share NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s.due, s.share FROM public.transfer_batch_shares(_batch, public.transfer_received_state(_batch)) s
$$;
-- حالُ كلّ سطر، وكم عنده، ومن يُدعى إليه: من هنا وحده تقرأ الأدوار والشاشات والحساب والإغلاق، فلا يحسب أحدٌ منها مبلغاً ولا دوراً لنفسه.
--   step     أين المال                                    من يُدعى، وزرّه، و`ask` مبلغُه
--   arrive   في الطريق، لم تقل الجهة إنه وصل              الجهة: وصل
--   accept   عند الجهة، ونصيبُه لا يُعرف قبل القبول        مديرٌ لم يشارك: أقبل
--   hand     عند الجهة، ولم تأخذه الأسرة أو أخذت بعضه      الجهة: سلّمته، بما بقي لها
--   photo    عند الأسرة، ورُدّت صورة إيصاله                الجهة: صورةٌ جديدة، بمبلغ الذي رُدّ
--   check    عند الأسرة                                   المؤكِّد: أؤكّد ما أخذته
--   absent   عند الجهة، ولم يُوصل إلى الأسرة               المؤكِّد: تُنتظر. وللمعتمِد أن يسجّل أنه عاد
--   left     عند الجهة، ولم يعد الطفل عندها                المعتمِد: عاد، أو لن يعود
--   gap      عاد بعضُه وبقي هذا: عند الجهة أو ضاع          المعتمِد: لن يعود، أو عاد باقيه
--   empty    لم يصل من نصيبه شيء                          المعتمِد: يُسجَّل ذلك
--   waits    عند الجهة، تُنتظر أسرتُه                       لا أحد، وللجهة أن تسلّمه
--   done     عند الأسرة، أو في حساب الندوة، أو قُرّر نقصُه   لا أحد
-- و`pending`: اقتُرح عائدٌ أو نقصٌ من هذا السطر، فيُدعى مؤكِّدٌ غيرُ من اقترحه. و`rest` ما بقي من نصيبه، وما عاد ناقصاً ينقصه. و`more` باقي من أخذت بعضه وهو عند
-- الجهة: تسلّمه متى وجدتها، ولو لم يُؤكَّد ما قبله.
-- وبعدها حسابُ التحويل كلّه، مكرَّراً على كلّ سطر. `waiting` ما يُحفظ لمن يُنتظر، و`leftover` ما ينقص ممّا عاد، و`remainder` كسورُ التقريب، و`before_gap` ما ضاع قبل أن يصل.
CREATE FUNCTION public.transfer_rows(_batch UUID)
RETURNS TABLE (id UUID, step TEXT, ask NUMERIC, ask_currency TEXT, pending BOOLEAN, due NUMERIC, rest NUMERIC, more NUMERIC,
               undistributed NUMERIC, waiting NUMERIC, open_rows INTEGER, before_gap NUMERIC, settled BOOLEAN, remainder NUMERIC, leftover NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET jit = off AS $$
  WITH b AS MATERIALIZED (
    SELECT t.received_on, t.received_amount, t.received_currency, t.currency, public.transfer_waits(t.id) AS waits, t.received_amount - public.transfer_batch_used(t.id) AS cash,
           t.total - public.transfer_effective_total(t.id) AS bounced FROM public.transfer_batches t WHERE t.id = _batch),
  r AS MATERIALIZED (
    SELECT n.disbursement_id AS line, COALESCE(sum(n.amount) FILTER (WHERE n.state = 'confirmed' AND NOT n.before_receipt), 0) AS back,
           COALESCE(sum(n.amount) FILTER (WHERE n.state = 'confirmed' AND n.before_receipt), 0) AS early, bool_or(n.state = 'proposed') AS pending
      FROM public.transfer_returns n WHERE n.batch_id = _batch GROUP BY 1),
  x AS MATERIALIZED (
    SELECT d.id, d.status, d.amount, d.handed_amount AS handed, d.handed_due, d.slip_refused_amount AS refused, d.rest_state, d.handover_problem AS problem, u.due,
           COALESCE(r.back, 0) AS back, COALESCE(r.early, 0) > 0 AS early,
           COALESCE(r.pending, false) OR (d.status = 'returned' AND EXISTS (SELECT 1 FROM r z WHERE z.line IS NULL AND z.pending)) AS pending,
           CASE WHEN d.status <> 'returned' THEN u.due - COALESCE(d.slip_refused_amount, d.handed_amount, 0) - COALESCE(r.back, 0)
                WHEN l.released_at IS NULL THEN COALESCE(u.due, d.amount) - COALESCE(r.back + r.early, 0) END AS rest
      FROM public.disbursements d JOIN public.transfer_batch_lines l ON l.disbursement_id = d.id
      LEFT JOIN public.transfer_batch_dues(_batch) u ON u.id = d.id LEFT JOIN r ON r.line = d.id WHERE d.batch_id = _batch),
  a AS MATERIALIZED (
    SELECT b.*, k.undistributed, q.waiting, b.bounced - m.early AS before_gap,
           GREATEST(k.undistributed - q.kept - GREATEST(b.received_amount - public.transfer_claims(_batch, q.ids, q.dues), 0), 0) AS leftover
      FROM b CROSS JOIN (SELECT COALESCE(sum(r.back), 0) AS back, COALESCE(sum(r.early), 0) AS early FROM r) m
     CROSS JOIN (SELECT array_agg(x.id) AS ids, array_agg(x.due) AS dues, COALESCE(sum(COALESCE(x.refused, x.handed)), 0) AS gone,
                        COALESCE(sum(GREATEST(x.rest, 0)) FILTER (WHERE x.refused IS NULL AND (x.status = 'waiting_family' AND x.handed IS NULL OR x.status = 'delivered' AND x.rest_state = 'waiting')), 0) AS waiting,
                        COALESCE(sum(GREATEST(x.rest, 0)) FILTER (WHERE x.status IN ('transferred', 'waiting_family') OR x.rest_state IS NOT NULL), 0) AS kept FROM x) q
     CROSS JOIN LATERAL (SELECT b.received_amount - q.gone - m.back AS undistributed) k),
  s AS MATERIALIZED (
    SELECT x.id, x.status, x.amount, x.pending, x.due, x.rest, x.handed, x.refused, x.early, v.there, v.gap,
           CASE WHEN x.status = 'returned' THEN CASE WHEN x.rest > 0 AND a.waits IS NOT NULL AND NOT x.early THEN 'accept' WHEN v.gap > 0 THEN 'gap' ELSE 'done' END
                WHEN a.received_on IS NULL THEN 'arrive'
                WHEN x.refused IS NOT NULL THEN 'photo'
                WHEN x.status = 'delivered' AND x.rest_state IS NULL THEN CASE WHEN a.waits IS NULL AND v.there > 0 THEN 'hand' ELSE 'done' END
                WHEN x.status = 'delivered' THEN CASE WHEN a.waits IS NOT NULL THEN CASE x.rest_state WHEN 'waiting' THEN 'waits' ELSE 'accept' END
                     WHEN v.there <= 0 THEN 'done' WHEN x.rest_state = 'waiting' THEN 'waits' WHEN x.problem = 'child_left' THEN 'left' WHEN x.back > 0 THEN 'gap' ELSE 'absent' END
                WHEN x.handed IS NOT NULL THEN CASE WHEN a.waits IS NOT NULL THEN 'accept'
                     -- نقص عن نصيبٍ كان على الشاشة يومها، ولم تقل الجهة إن باقيه تعذّر، والباقي عندها. ومن زاد نصيبُه بعد تسليمه يُؤكَّد له ما أخذه أوّلاً.
                     WHEN x.rest_state IS NULL AND x.handed + x.back < LEAST(x.due, x.handed_due) AND v.there > 0 THEN 'hand' ELSE 'check' END
                WHEN x.due = 0 THEN CASE WHEN a.waits IS NULL THEN 'empty' ELSE 'accept' END
                WHEN x.status = 'waiting_family' THEN 'waits' WHEN x.problem = 'child_left' THEN 'left' WHEN x.problem IS NOT NULL THEN 'absent'
                WHEN a.waits IS NOT NULL THEN 'accept' ELSE 'hand' END AS step
      FROM x CROSS JOIN a CROSS JOIN LATERAL (
        -- ما بقي من نصيبه وهو عند الجهة حقّاً، وما ينقص ممّا عاد منه.
        SELECT CASE WHEN x.rest > 0 THEN LEAST(x.rest, a.undistributed) ELSE 0 END AS there,
               CASE WHEN x.rest > 0 THEN LEAST(x.rest, CASE WHEN x.early THEN a.before_gap ELSE LEAST(a.undistributed - a.waiting, a.leftover) END) ELSE 0 END AS gap) v)
  SELECT s.id, s.step, CASE WHEN s.step = 'arrive' THEN s.amount WHEN s.step = 'hand' THEN GREATEST(LEAST(s.there, a.cash), 0) WHEN s.step = 'photo' THEN s.refused - COALESCE(s.handed, 0) WHEN s.step = 'check' THEN s.handed
              WHEN s.step = 'gap' AND s.status = 'returned' THEN s.gap WHEN s.step IN ('absent', 'left', 'gap', 'waits', 'empty') OR (s.step = 'accept' AND s.handed IS NULL AND s.status <> 'returned') THEN GREATEST(s.there, 0) END,
         CASE WHEN s.early OR a.received_on IS NULL THEN a.currency ELSE a.received_currency END, s.pending, s.due, s.rest,
         CASE WHEN s.handed IS NOT NULL AND s.refused IS NULL AND NOT s.pending AND a.waits IS NULL AND LEAST(s.there, a.cash) > 0 THEN LEAST(s.there, a.cash) END,
         a.undistributed, a.waiting, o.n, a.before_gap,
         o.n = 0 AND a.before_gap <= 0 AND (a.received_on IS NULL OR (a.waits IS NULL AND a.leftover = 0 AND a.undistributed >= a.waiting)),
         CASE WHEN o.n = 0 AND a.received_on IS NOT NULL THEN GREATEST(a.undistributed - a.waiting, 0) - a.leftover ELSE 0 END, a.leftover
    -- وما عاد ناقصاً لا يُعدّ هنا: ما ينقصه في `leftover` أو `before_gap`، وبهما لا يُغلق.
    FROM s CROSS JOIN a CROSS JOIN (SELECT (count(*) FILTER (WHERE s.step NOT IN ('done', 'waits') AND NOT (s.step = 'gap' AND s.status = 'returned')))::int AS n FROM s) o
$$;
-- ═══════════════════════════════════════════════════════════════
-- ٢) من يقبل يُقال له في لحظته، ويُذكَّر كلّ يومين حتى يُقبل
-- ═══════════════════════════════════════════════════════════════
-- مبلغٌ كما يكتبه البنك: الدينار الكويتي ومثله بثلاث خانات، وما عداه كبقيّة الإشعارات.
CREATE FUNCTION public.transfer_amount_text(_amount NUMERIC, _currency TEXT) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN _amount <> round(_amount, 2) THEN to_char(_amount, 'FM999999999990.000') || ' ' || _currency ELSE public.notice_amount(_amount, _currency) END
$$;
-- لا يُدعى من شارك في التحويل ولا من يملك الجهة: جوابه يُرفض. فإن لم يبقَ أحدٌ قيل للمديرين كلّهم إنّ مديراً جديداً يلزم.
CREATE FUNCTION public.transfer_can_accept(_batch UUID) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT u.user_id FROM public.user_roles u JOIN public.transfer_batches b ON b.id = _batch JOIN public.care_organizations c ON c.id = b.org_id
   WHERE u.role = 'admin' AND u.user_id IS DISTINCT FROM c.owner_id AND NOT public.transfer_had_hand(_batch, u.user_id)
$$;
-- وتسليمٌ زاد عن النصيب أكثرُه خطأٌ يُصحَّح في لحظته: يُقال في الساعة التالية (`_hourly`) إن بقي.
CREATE FUNCTION public.transfer_accept_tell(_batch UUID, _hourly BOOLEAN DEFAULT false) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _why TEXT := public.transfer_waits(_batch); _who UUID[]; _admin UUID; _said TEXT;
BEGIN
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _batch;
  IF _why IS NULL OR _b.closed_at IS NOT NULL OR _b.received_asked_at > now() - interval '2 days' OR _b.received_told_at > now() - interval '1 hour'
     OR (_why = 'over' AND NOT _hourly) THEN RETURN false; END IF;
  _who := ARRAY(SELECT public.transfer_can_accept(_batch));
  _said := format('التحويل %s: أُرسل %s، ووصل الجهة %s. ', _b.batch_no, public.transfer_amount_text(public.transfer_effective_total(_batch), _b.currency),
                  public.transfer_amount_text(_b.received_amount, _b.received_currency));
  IF cardinality(_who) = 0 THEN
    FOR _admin IN SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin' LOOP
      PERFORM public.notify(_admin, 'other', 'مبلغٌ وصل الجهة ولا مدير يستطيع قبوله', _said || 'كلّ مديرٍ شارك فيه أو يملك الجهة، فيلزم مديرٌ جديد يقبله.',
        '/admin?tab=transfers', 'transfer_accept_nobody', _batch);
    END LOOP;
  ELSE
    FOREACH _admin IN ARRAY _who LOOP
      PERFORM public.notify(_admin, 'other', 'مبلغٌ وصل الجهة ينتظر أن تقبله', _said || CASE _why
          WHEN 'over' THEN 'سلّمت الجهة أسرةً أكثر من نصيبها، فتغيّرت الأنصبة. '
          WHEN 'lowered' THEN 'أنقصت الجهة ما كتبته من قبل. '
          WHEN 'late' THEN 'وصل جزءٌ منه بعد أن أُغلق التحويل. '
          WHEN 'rate' THEN 'لا يكفي سعر المنصّة ليُصدَّق هذا المبلغ. ' ELSE '' END || 'لا يُؤكَّد فيه تسليمٌ حتى تقبله.',
        '/admin?tab=transfers', CASE _why WHEN 'short' THEN 'transfer_accept' ELSE 'transfer_accept_' || _why END, _batch);
    END LOOP;
  END IF;
  UPDATE public.transfer_batches SET received_asked_at = now(), received_told_at = now() WHERE id = _batch;
  RETURN true;
END $$;
-- يسقط قبولٌ سبق، ويُسأل من جديد.
CREATE FUNCTION public.transfer_ask_again(_batch UUID, _why TEXT) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.transfer_batches SET received_why = _why, received_asked_at = NULL, received_ok_by = NULL, received_ok_at = NULL, received_ok_reason = NULL WHERE id = _batch;
  SELECT public.transfer_log('received_again', 'batch', b.id, b.country_code, NULL, jsonb_build_object('why', _why, 'amount', b.received_amount, 'currency', b.received_currency))
    FROM public.transfer_batches b WHERE b.id = _batch;
$$;
-- خطأٌ في الكتابة صُحّح أو سُحب. عاد المبلغ إلى ما قبله مدير، ولم تأخذ أسرةٌ أكثر ممّا رآه: يعود قبولُه بصاحبه ويومه وسببه، ولا يُسأل أحدٌ عمّا قُبل.
-- إلا أن يُكتب بعد القبول أكثرُ منه أو بعملةٍ أخرى ثم يُنقص: فقد يكون المال وصل حقّاً، فيُسأل. وإن لم يسبقه قبولٌ فلا شيء يُسأل عنه بعد أن زال الزائد.
CREATE FUNCTION public.transfer_over_gone(_batch UUID) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _a public.transfer_audit; _took JSONB;
BEGIN
  IF public.transfer_waits(_batch) IS NULL THEN RETURN; END IF;
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _batch;
  SELECT * INTO _a FROM public.transfer_audit a WHERE a.entity = 'batch' AND a.entity_id = _batch AND a.action = 'received_accept' ORDER BY a.id DESC LIMIT 1;
  _took := COALESCE((SELECT jsonb_object_agg(s.id, s.gone) FROM public.transfer_batch_shares(_batch, 'accepted') s WHERE s.took), '{}');
  IF (_a.detail->>'amount')::numeric = _b.received_amount AND _a.detail->>'currency' = _b.received_currency AND (_a.detail->>'platform_rate')::numeric IS NOT DISTINCT FROM _b.received_fx
     AND NOT EXISTS (SELECT 1 FROM public.transfer_audit x WHERE x.entity = 'batch' AND x.entity_id = _batch AND x.id > _a.id AND (x.action = 'received_late'
           OR x.action = 'received' AND (x.detail->>'currency' <> _b.received_currency OR (x.detail->>'amount')::numeric > _b.received_amount)))
     AND NOT EXISTS (SELECT 1 FROM jsonb_each_text(_took) t WHERE t.value::numeric > COALESCE((_a.detail->'took'->>t.key)::numeric, 0)) THEN
    UPDATE public.transfer_batches SET received_why = NULL, received_asked_at = NULL, received_ok_by = _a.actor, received_ok_at = _a.at, received_ok_reason = _a.reason WHERE id = _batch;
    PERFORM public.transfer_log('received_accept_back', 'batch', _batch, _b.country_code, NULL, jsonb_build_object('amount', _b.received_amount, 'currency', _b.received_currency));
  ELSIF _b.received_why = 'over' AND _took = '{}' THEN
    UPDATE public.transfer_batches SET received_why = NULL, received_asked_at = NULL WHERE id = _batch;
  END IF;
END $$;
-- صاحب الجهة: سطرٌ برقم التحويل، بلا اسم طفل ولا سبب المراجع: يقرؤه في صفحته.
CREATE FUNCTION public.transfer_tell_owner(_batch UUID, _title TEXT, _body TEXT, _entity TEXT) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT public.notify(c.owner_id, 'other', _title, _body, '/org', _entity, _batch)
    FROM public.transfer_batches b JOIN public.care_organizations c ON c.id = b.org_id WHERE b.id = _batch
$$;

-- ═══════════════════════════════════════════════════════════════
-- ٣) ما وصل: يُصحَّح إلى أقلّ وإلى أكثر، ولا ينزل عمّا خرج من يد الجهة
-- ═══════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.org_batch_received(_batch UUID, _received_on DATE, _amount NUMERIC, _currency TEXT)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _total NUMERIC; _used NUMERIC; _same BOOLEAN; _why TEXT; _fx NUMERIC; _fx_on DATE; _fx_id UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.transfer_my_org_batch(_batch) THEN RETURN public.transfer_no('not_found'); END IF;
  _b := public.transfer_batch_lock(_batch);
  IF _b.closed_at IS NOT NULL THEN RETURN public.transfer_no('batch_closed'); END IF;
  -- مالٌ يُقال إنه عاد قبل أن يصل: يُحسم أوّلاً، فمنه يُعرف كم كان في الطريق.
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.batch_id = _batch AND r.before_receipt AND r.state = 'proposed') THEN
    RETURN public.transfer_no('return_pending'); END IF;
  _total := public.transfer_effective_total(_batch); _used := public.transfer_batch_used(_batch);
  IF _received_on IS NULL OR _received_on < _b.transferred_on OR _received_on > public.transfer_today() THEN
    RETURN public.transfer_no('bad_date', jsonb_build_object('from', _b.transferred_on)); END IF;
  IF COALESCE(_currency, '') !~ '^[A-Z]{3}$' THEN RETURN public.transfer_no('bad_currency'); END IF;
  -- سُلّم منه أو عاد: العملة عملةُ ما كُتب.
  IF _used > 0 AND _currency <> _b.received_currency THEN RETURN public.transfer_no('locked', jsonb_build_object('currency', _b.received_currency)); END IF;
  -- بالعملة نفسها لا يصل أكثر مما أُرسل ولم يعد.
  IF NOT public.transfer_bank_money_ok(_amount, _currency) OR _total <= 0 OR (_currency = _b.currency AND _amount > _total) THEN
    RETURN public.transfer_no('bad_amount', CASE WHEN _currency = _b.currency AND _amount > _total THEN jsonb_build_object('most', _total, 'currency', _currency) END); END IF;
  _amount := round(_amount, public.money_scale(_currency));
  IF _amount < _used THEN RETURN public.transfer_no('below_handed', jsonb_build_object('least', _used, 'currency', _currency)); END IF;
  -- ومبلغٌ تغيّر يُسقط قبولاً سبقه. والأقلّ ينتظر مديراً دائماً، قارب السعرَ أو لم يقاربه، حتى يُقبل أو يعود المبلغ كاملاً بعملته.
  _same := _amount IS NOT DISTINCT FROM _b.received_amount AND _currency IS NOT DISTINCT FROM _b.received_currency;
  _why := CASE WHEN _same THEN _b.received_why
               WHEN _currency IS DISTINCT FROM _b.received_currency THEN NULL
               WHEN _amount < _b.received_amount THEN 'lowered'
               WHEN _b.received_ok_at IS NOT NULL OR (_currency = _b.currency AND _amount = _total AND _b.received_why = 'lowered') THEN NULL
               WHEN _b.received_why IN ('lowered', 'late') THEN _b.received_why END;
  -- بعملةٍ أخرى: يُحفظ سعر المنصّة يوم سُجّل. وسعرُ المثال المزروع ليس سعراً.
  IF _currency <> _b.currency THEN
    SELECT (q->>'rate')::numeric, (q->>'as_of')::date, x.id INTO _fx, _fx_on, _fx_id FROM public.public_fx_quote(_b.currency, _currency) q
      JOIN public.fx_rates x ON x.id = (q->>'id')::uuid AND NOT public.fx_source_is_seed(x.source);
  END IF;
  UPDATE public.transfer_batches SET received_on = _received_on, received_amount = _amount, received_currency = _currency,
         received_by = auth.uid(), received_at = now(), received_fx = _fx, received_fx_on = _fx_on, received_fx_id = _fx_id, received_why = _why,
         received_asked_at = CASE WHEN _same THEN received_asked_at END,
         received_ok_by = CASE WHEN _same THEN received_ok_by END, received_ok_at = CASE WHEN _same THEN received_ok_at END,
         received_ok_reason = CASE WHEN _same THEN received_ok_reason END WHERE id = _batch;
  -- كُتب مبلغٌ لا يُسأل عنه، ولأسرةٍ أكثرُ من نصيبها منه: يُسأل عنها هي.
  IF public.transfer_received_state(_batch) = 'ok' AND EXISTS (SELECT 1 FROM public.transfer_batch_shares(_batch, 'ok') s WHERE s.took) THEN
    PERFORM public.transfer_ask_again(_batch, 'over'); END IF;
  PERFORM public.transfer_log('received', 'batch', _batch, _b.country_code, NULL, jsonb_build_object('on', _received_on,
    'amount', _amount, 'currency', _currency, 'before', CASE WHEN _b.received_currency = _currency THEN _b.received_amount END, 'platform_rate', _fx, 'state', public.transfer_received_state(_batch),
    'doubt', public.transfer_rate_doubt(_batch)));
  PERFORM public.transfer_over_gone(_batch);
  PERFORM public.transfer_close_check(_batch);
  PERFORM public.transfer_accept_tell(_batch);
  RETURN jsonb_build_object('ok', true, 'waits', public.transfer_waits(_batch));
END $$;

-- وصل باقي المال بعد أن أُغلق التحويل: يُضاف إلى ما وصل، ويُفتح التحويل، وينتظر مديراً لم يشارك يراه ويقبله. ثم تُسلَّم الزيادة لأصحابها.
CREATE FUNCTION public.org_batch_late(_batch UUID, _received_on DATE, _amount NUMERIC)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _most NUMERIC;
BEGIN
  IF auth.uid() IS NULL OR NOT public.transfer_my_org_batch(_batch) THEN RETURN public.transfer_no('not_found'); END IF;
  _b := public.transfer_batch_lock(_batch);
  -- لم يُغلق، أو لم يصل منه شيءٌ أصلاً: يُصحَّح ما وصل نفسه.
  IF _b.closed_at IS NULL OR _b.received_on IS NULL THEN RETURN public.transfer_no('bad_state'); END IF;
  IF _received_on IS NULL OR _received_on < _b.transferred_on OR _received_on > public.transfer_today() THEN
    RETURN public.transfer_no('bad_date', jsonb_build_object('from', _b.transferred_on)); END IF;
  _most := CASE WHEN _b.received_currency = _b.currency THEN public.transfer_effective_total(_batch) - _b.received_amount END;
  IF NOT public.transfer_bank_money_ok(_amount, _b.received_currency) OR _amount > _most THEN
    RETURN public.transfer_no('bad_amount', CASE WHEN _amount > _most THEN jsonb_build_object('most', _most, 'currency', _b.received_currency) END); END IF;
  UPDATE public.transfer_batches SET received_amount = received_amount + _amount, received_by = auth.uid(), received_at = now(),
         received_ok_by = NULL, received_ok_at = NULL, received_ok_reason = NULL, received_why = 'late', received_asked_at = NULL WHERE id = _batch;
  PERFORM public.transfer_log('received_late', 'batch', _batch, _b.country_code, NULL, jsonb_build_object('on', _received_on,
    'amount', _amount, 'currency', _b.received_currency, 'before', _b.received_amount));
  PERFORM public.transfer_close_check(_batch);
  PERFORM public.transfer_accept_tell(_batch);
  RETURN jsonb_build_object('ok', true, 'waits', 'late');
END $$;

-- لِمَ يُسأل من يقبل، وما على شاشته: الأسر التي أخذت أكثر من نصيبها، وكم أسرةً نقص نصيبها. و`view` بصمةُ ذلك كلّه: تعود مع القبول، فلا يُقبل
-- مبلغٌ لم يره صاحبه (`stale_view`).
CREATE FUNCTION public.transfer_asks(_batch UUID) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.j || jsonb_build_object('view', md5(concat_ws('|', a.j, b.received_amount, b.received_currency, b.received_on, b.received_fx, public.transfer_rate_doubt(b.id), public.transfer_effective_total(b.id))))
    FROM public.transfer_batches b CROSS JOIN LATERAL (
      SELECT jsonb_build_object('why', public.transfer_waits(b.id), 'before', (SELECT (a.detail->>'before')::numeric FROM public.transfer_audit a
                 WHERE a.entity = 'batch' AND a.entity_id = b.id AND a.action IN ('received', 'received_late') ORDER BY a.id DESC LIMIT 1),
               'over', COALESCE(jsonb_agg(jsonb_build_object('line_no', l.line_no, 'handed', s.gone, 'share', s.first) ORDER BY l.line_no) FILTER (WHERE s.gone > s.first), '[]'::jsonb),
               -- قَبِل مديرٌ هذا المبلغ نفسه من قبل: يُقال لمن يُسأل ثانيةً، وبجانبه لِمَ.
               'same', EXISTS (SELECT 1 FROM public.transfer_audit a WHERE a.entity = 'batch' AND a.entity_id = b.id AND a.action = 'received_accept'
                         AND (a.detail->>'amount')::numeric = b.received_amount AND a.detail->>'currency' = b.received_currency),
               'less', count(*) FILTER (WHERE NOT s.took AND s.due < s.first AND s.due > 0), 'empty', count(*) FILTER (WHERE s.due = 0 AND s.gone = 0)) AS j
        FROM public.transfer_batch_shares(b.id, 'accepted') s JOIN public.transfer_batch_lines l ON l.disbursement_id = s.id) a
   WHERE b.id = _batch AND public.transfer_waits(b.id) IS NOT NULL
$$;

DROP FUNCTION public.transfer_received_accept(UUID, TEXT);
CREATE FUNCTION public.transfer_received_accept(_batch UUID, _reason TEXT, _view TEXT DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _why TEXT;
BEGIN
  PERFORM public.transfer_need_admin();
  _b := public.transfer_batch_lock(_batch);
  IF _b.id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  IF public.transfer_owns_org(_b.org_id) THEN RETURN public.transfer_no('person_is_org'); END IF;
  _why := public.transfer_waits(_batch);
  IF _why IS NULL THEN RETURN public.transfer_no('bad_state'); END IF;
  IF public.transfer_took_part(_batch) THEN RETURN public.transfer_no('same_person'); END IF;
  IF _view IS NOT NULL AND _view IS DISTINCT FROM public.transfer_asks(_batch)->>'view' THEN RETURN public.transfer_no('stale_view'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  UPDATE public.transfer_batches SET received_ok_by = auth.uid(), received_ok_at = now(), received_ok_reason = btrim(_reason),
         received_asked_at = NULL, received_told_at = NULL WHERE id = _batch;
  PERFORM public.transfer_log('received_accept', 'batch', _batch, _b.country_code, btrim(_reason), jsonb_build_object(
    'amount', _b.received_amount, 'currency', _b.received_currency, 'platform_rate', _b.received_fx, 'why', _why,
    'took', (SELECT jsonb_object_agg(s.id, s.gone) FROM public.transfer_batch_shares(_batch, 'accepted') s WHERE s.took)));
  PERFORM public.transfer_tell_owner(_batch, 'قُبل المبلغ الذي وصلكم', format('التحويل %s: قبلت الإدارة %s. تجدون نصيب كلّ أسرةٍ في صفحتكم.', _b.batch_no,
    public.transfer_amount_text(_b.received_amount, _b.received_currency)), 'transfer_accepted');
  RETURN jsonb_build_object('ok', true, 'closed', public.transfer_close_check(_batch));
END $$;

-- ═══════════════════════════════════════════════════════════════
-- ٤) التسليم
-- ═══════════════════════════════════════════════════════════════
-- `_add`: أسرةٌ سُلّم لها من قبل ثم سُلّم لها ثانيةً، بإيصالٍ ويومٍ لهذا وحده؛ وما أُكّد قبله باقٍ كما أُكّد، ويُؤكَّد هذا بعده.
-- وبغيره يُكتب آخرُ تسليمٍ لها أو يُصحَّح.
CREATE FUNCTION public.transfer_handover_write(_disbursement UUID, _handed_on DATE, _amount NUMERIC, _currency TEXT, _slip_path TEXT, _add BOOLEAN)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage AS $$
DECLARE _d public.disbursements; _b public.transfer_batches; _line UUID; _obj UUID; _etag TEXT; _kept NUMERIC; _left NUMERIC; _known BOOLEAN; _due NUMERIC; _over BOOLEAN; _rest TEXT; _back NUMERIC;
BEGIN
  _d := public.transfer_row_lock(_disbursement);
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _d.batch_id;
  SELECT l.id INTO _line FROM public.transfer_batch_lines l WHERE l.disbursement_id = _disbursement;
  -- رُدّت صورة تسليمٍ لاحق، وما سبقه باقٍ: ما يُكتب الآن هو اللاحق نفسه من أيّ بابٍ جاء، ولا يُبدَّل به ما ثبت.
  _add := _add OR (_d.slip_refused_amount IS NOT NULL AND _d.handed_on IS NOT NULL);
  IF (_add AND _d.handed_on IS NULL) OR (NOT _add AND _d.status NOT IN ('transferred', 'waiting_family')) THEN RETURN public.transfer_no('bad_state'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.state = 'proposed') THEN
    RETURN public.transfer_no('return_pending'); END IF;
  IF _b.received_on IS NULL THEN RETURN public.transfer_no('received_first'); END IF;
  -- قد تسبق الجهة المال من عندها: اليوم كما كان، لا قبل أن يُرسل ولا بعد اليوم.
  IF _handed_on IS NULL OR _handed_on < _b.transferred_on OR _handed_on > public.transfer_today() THEN
    RETURN public.transfer_no('bad_date', jsonb_build_object('from', _b.transferred_on)); END IF;
  IF NOT public.transfer_money_ok(_amount) THEN
    RETURN public.transfer_no('bad_amount', CASE WHEN _amount > trunc(_amount, 2) AND trunc(_amount, 2) > 0 THEN jsonb_build_object('write', trunc(_amount, 2), 'currency', _b.received_currency) END); END IF;
  IF _currency IS DISTINCT FROM _b.received_currency THEN RETURN public.transfer_no('bad_currency', jsonb_build_object('currency', _b.received_currency)); END IF;
  -- وما سُلّم لها قبل هذا التسليم.
  _kept := CASE WHEN _add THEN _d.handed_amount ELSE COALESCE((SELECT sum(p.amount) FROM public.transfer_handover_parts p WHERE p.disbursement_id = _disbursement), 0) END;
  -- وما عاد من نصيبها أو قُرّر نقصُه: لا يُسلَّم ثانية.
  _back := COALESCE((SELECT sum(r.amount) FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.state = 'confirmed' AND NOT r.before_receipt), 0);
  -- قالت الجهة إن الباقي تعذّر ثم سلّمت منه: لم يتعذّر. ومن تُنتظر أسرتُه تبقى منتظَرةً بما بقي.
  _rest := CASE WHEN _add AND _d.rest_state = 'stuck' AND _d.slip_refused_amount IS NULL THEN NULL ELSE _d.rest_state END;
  _left := GREATEST(_b.received_amount - public.transfer_batch_used(_b.id, _disbursement) - _kept, 0);
  IF _amount > _left THEN RETURN public.transfer_no('over_received', jsonb_build_object('left', trunc(_left, 2), 'currency', _b.received_currency)); END IF;
  _known := public.transfer_received_state(_b.id) IN ('ok', 'accepted');
  IF _known THEN _due := public.transfer_row_due(_disbursement); _over := _kept + _amount + _back > public.transfer_row_room(_disbursement); END IF;
  -- الإيصال: مسارٌ صدر لهذا الصفّ، وملفٌّ موجود، ولم يُستعمل لطفلٍ آخر ولا لتسليمٍ آخر لهذا الطفل.
  IF NOT EXISTS (SELECT 1 FROM public.transfer_slips p WHERE p.path = _slip_path AND p.disbursement_id = _disbursement AND p.deleted_at IS NULL) THEN
    RETURN public.transfer_no('slip_missing'); END IF;
  SELECT o.id, NULLIF(btrim(COALESCE(o.metadata->>'eTag', ''), '" '), '') INTO _obj, _etag
    FROM storage.objects o WHERE o.bucket_id = 'transfer-slips' AND o.name = _slip_path;
  IF _obj IS NULL OR _etag IS NULL THEN RETURN public.transfer_no('slip_missing'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('transfer_slip_etag:' || _etag, 11));
  IF EXISTS (SELECT 1 FROM public.disbursements d WHERE d.id <> _disbursement AND (d.slip_object = _obj OR d.slip_etag = _etag))
     OR EXISTS (SELECT 1 FROM public.transfer_handover_parts p WHERE p.disbursement_id <> _disbursement AND (p.slip_object = _obj OR p.slip_etag = _etag)) THEN
    PERFORM public.transfer_log('slip_reused', 'line', _line, _b.country_code);
    RETURN public.transfer_no('slip_reused');
  END IF;
  -- والصورة نفسها لهذا الطفل: لا تشهد لمبلغٍ غير الذي سُجّل بها، ولا لتسليمٍ ثانٍ، ولا تعود بعد أن ردّها من يؤكّد.
  IF (_add AND _etag = _d.slip_etag) OR EXISTS (SELECT 1 FROM public.transfer_handover_parts p WHERE p.disbursement_id = _disbursement AND p.slip_etag = _etag)
     OR EXISTS (SELECT 1 FROM public.transfer_slips p WHERE p.disbursement_id = _disbursement AND p.etag = _etag
               AND (p.refused_at IS NOT NULL OR p.used_amount <> _amount)) THEN
    PERFORM public.transfer_log('slip_same', 'line', _line, _b.country_code);
    RETURN public.transfer_no('slip_same');
  END IF;
  IF _add THEN
    INSERT INTO public.transfer_handover_parts (disbursement_id, part_no, handed_on, amount, currency, due, handed_by, handed_at, slip_path, slip_object, slip_etag,
                                                confirmed_by, delivered_at, delivery_note)
    SELECT _disbursement, count(p.id) + 1, _d.handed_on, _d.handed_amount - COALESCE(sum(p.amount), 0), _d.handed_currency, _d.handed_due, _d.handed_by, _d.handed_at,
           _d.slip_path, _d.slip_object, _d.slip_etag, _d.confirmed_by, _d.delivered_at, _d.delivery_note
      FROM public.transfer_handover_parts p WHERE p.disbursement_id = _disbursement;
  END IF;
  UPDATE public.transfer_slips SET object_id = _obj, etag = _etag, used_at = now(), used_amount = _amount WHERE path = _slip_path;
  UPDATE public.disbursements SET handed_on = _handed_on, handed_amount = _kept + _amount, handed_currency = _currency, handed_by = auth.uid(), handed_due = _due,
         handed_at = now(), slip_path = _slip_path, slip_object = _obj, slip_etag = _etag, slip_refused_reason = NULL, slip_refused_amount = NULL,
         status = CASE WHEN status = 'delivered' THEN 'transferred' ELSE status END, delivered_at = NULL, confirmed_by = NULL, delivery_note = NULL,
         delivery_proof_path = NULL, delivery_proof_object = NULL, delivery_proof_etag = NULL,
         rest_state = _rest, handover_problem = CASE WHEN status = 'waiting_family' OR _rest IS NOT NULL THEN handover_problem END,
         problem_at = CASE WHEN status = 'waiting_family' OR _rest IS NOT NULL THEN problem_at END
   WHERE id = _disbursement;
  PERFORM public.transfer_log('handover', 'line', _line, _b.country_code, NULL, jsonb_build_object('on', _handed_on,
    'amount', _amount, 'currency', _currency, 'before', _d.handed_amount) || CASE WHEN _add THEN '{"second": true}'::jsonb ELSE '{}'::jsonb END);
  -- أخذت الأسرة أكثر من نصيبها، فنقص نصيب غيرها: واقعةٌ تُكتب، ويُسأل من يقبلها.
  IF _over THEN PERFORM public.transfer_ask_again(_b.id, 'over'); ELSE PERFORM public.transfer_over_gone(_b.id); END IF;
  -- أسرةٌ كانت تنتظر في تحويلٍ أُغلق: يُفتح حتى يُؤكَّد ما سُلّم لها.
  PERFORM public.transfer_close_check(_b.id);
  PERFORM public.transfer_accept_tell(_b.id);
  RETURN jsonb_build_object('ok', true, 'short', COALESCE(_rest IS NULL AND NOT _over AND _kept + _amount + _back < _due, false), 'waits', public.transfer_waits(_b.id));
END $$;

-- آخر تسليمٍ لم يثبت: يعود الصفّ إلى ما كان قبله. تسليمٌ سبقه يبقى كما كُتب وأُكّد، وإن لم يسبقه شيءٌ فلا تسليم، ولا باقيَ يُقال إنه تعذّر.
-- والذي رُدّت صورته زال من الصفّ يوم رُدّت، فلا يُمسّ ما سبقه.
CREATE FUNCTION public.transfer_handover_undo(_disbursement UUID) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _p public.transfer_handover_parts;
BEGIN
  IF (SELECT d.slip_refused_amount FROM public.disbursements d WHERE d.id = _disbursement) IS NULL THEN
    DELETE FROM public.transfer_handover_parts p WHERE p.disbursement_id = _disbursement
       AND p.part_no = (SELECT max(x.part_no) FROM public.transfer_handover_parts x WHERE x.disbursement_id = _disbursement) RETURNING * INTO _p;
    UPDATE public.disbursements SET handed_on = _p.handed_on, handed_currency = _p.currency, handed_by = _p.handed_by, handed_at = _p.handed_at, handed_due = _p.due,
           handed_amount = _p.amount + COALESCE((SELECT sum(x.amount) FROM public.transfer_handover_parts x WHERE x.disbursement_id = _disbursement), 0),
           slip_path = _p.slip_path, slip_object = _p.slip_object, slip_etag = _p.slip_etag,
           status = CASE WHEN _p.confirmed_by IS NULL THEN status ELSE 'delivered' END, confirmed_by = _p.confirmed_by, delivered_at = _p.delivered_at,
           delivery_note = _p.delivery_note, delivery_proof_path = CASE WHEN _p.confirmed_by IS NOT NULL THEN _p.slip_path END,
           delivery_proof_object = CASE WHEN _p.confirmed_by IS NOT NULL THEN _p.slip_object END,
           delivery_proof_etag = CASE WHEN _p.confirmed_by IS NOT NULL THEN _p.slip_etag END,
           rest_state = CASE WHEN _p.id IS NOT NULL THEN rest_state END,
           handover_problem = CASE WHEN _p.id IS NOT NULL OR rest_state IS NULL OR status = 'waiting_family' THEN handover_problem END
     WHERE id = _disbursement;
  ELSE
    UPDATE public.disbursements SET slip_refused_amount = NULL, slip_refused_reason = NULL, rest_state = CASE WHEN handed_on IS NOT NULL THEN rest_state END,
           handover_problem = CASE WHEN handed_on IS NOT NULL OR rest_state IS NULL OR status = 'waiting_family' THEN handover_problem END WHERE id = _disbursement;
  END IF;
END $$;

-- لم يعد الطفل عند الجهة: لمسؤول الحماية وحده، وفوراً، ومرّةً واحدة. بلا اسم الطفل: رقم التحويل والسطر يكفيان من يفتحه.
-- ولا تُنتظر أسرتُه، ولو كانت تُنتظر من قبل: يُدعى من يسجّل ما عاد من نصيبه (`_part`: من باقيه) أو نقصه.
CREATE FUNCTION public.transfer_child_left(_disbursement UUID, _part BOOLEAN) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _l RECORD; _cv UUID;
BEGIN
  UPDATE public.disbursements SET handover_problem = 'child_left', problem_at = now(), status = CASE status WHEN 'waiting_family' THEN 'transferred' ELSE status END,
         rest_state = CASE WHEN _part THEN 'stuck' END, waiting_by = NULL, waiting_at = NULL, waiting_reason = NULL WHERE id = _disbursement;
  SELECT l.id, l.line_no, b.batch_no, b.country_code INTO _l FROM public.transfer_batch_lines l JOIN public.transfer_batches b ON b.id = l.batch_id WHERE l.disbursement_id = _disbursement;
  IF EXISTS (SELECT 1 FROM public.transfer_audit a WHERE a.action = 'child_left_ticket' AND a.entity_id = _l.id) THEN RETURN; END IF;
  _cv := public.cc_conversation_open(public.cc_member_contact(auth.uid()), 'form', 'safeguarding', _l.country_code, 'لم يعد الطفل لدى الجهة الميدانية');
  INSERT INTO public.cc_messages (conversation_id, contact_id, direction, channel, body, author)
  SELECT _cv, c.contact_id, 'note', 'internal', 'سجّلت الجهة الميدانية أن الطفل لم يعد عندها. التحويل ' || _l.batch_no || '، السطر ' || _l.line_no || '.', auth.uid()
    FROM public.cc_conversations c WHERE c.id = _cv;
  PERFORM public.transfer_log('child_left_ticket', 'line', _l.id, _l.country_code);
END $$;

CREATE OR REPLACE FUNCTION public.org_mark_handover(_disbursement UUID, _handed_on DATE, _amount NUMERIC, _currency TEXT, _slip_path TEXT, _problem TEXT DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage AS $$
DECLARE _d public.disbursements; _b public.transfer_batches; _line public.transfer_batch_lines; _again BOOLEAN;
BEGIN
  IF auth.uid() IS NULL OR NOT public.transfer_my_org_batch((SELECT batch_id FROM public.disbursements WHERE id = _disbursement)) THEN
    RETURN public.transfer_no('not_found'); END IF;
  IF _problem IS NULL THEN RETURN public.transfer_handover_write(_disbursement, _handed_on, _amount, _currency, _slip_path, false); END IF;
  _d := public.transfer_row_lock(_disbursement);
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _d.batch_id;
  SELECT * INTO _line FROM public.transfer_batch_lines WHERE disbursement_id = _disbursement;
  IF _d.status NOT IN ('transferred', 'waiting_family') THEN RETURN public.transfer_no('bad_state'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.state = 'proposed') THEN
    RETURN public.transfer_no('return_pending'); END IF;
  IF _b.received_on IS NULL THEN RETURN public.transfer_no('received_first'); END IF;
  IF _problem NOT IN ('family_unreachable', 'child_left', 'other') THEN RETURN public.transfer_no('bad_problem'); END IF;
  -- تعذّر التسليم يسحب تسليماً سُجّل خطأً: لا يجتمعان. وما سُحب مكتوبٌ في التدقيق. وتسليمٌ سبقه باقٍ: الذي تعذّر هو الأخير وحده.
  PERFORM public.transfer_handover_undo(_disbursement);
  _again := (SELECT d.handed_on IS NOT NULL FROM public.disbursements d WHERE d.id = _disbursement);
  UPDATE public.disbursements SET handover_problem = _problem, problem_at = now(), slip_refused_reason = NULL WHERE id = _disbursement AND NOT _again AND _problem <> 'child_left';
  PERFORM public.transfer_log('handover_problem', 'line', _line.id, _b.country_code, _problem,
    CASE WHEN _d.handed_on IS NOT NULL THEN jsonb_build_object('withdrawn', jsonb_build_object('on', _d.handed_on, 'amount', _d.handed_amount, 'slip', _d.slip_path)) END);
  IF _problem = 'child_left' THEN PERFORM public.transfer_child_left(_disbursement, _again); END IF;
  PERFORM public.transfer_over_gone(_b.id);
  PERFORM public.transfer_close_check(_b.id);
  RETURN jsonb_build_object('ok', true, 'problem', _problem);
END $$;

-- سُلّم للأسرة بعضُ نصيبها ثم لم يُوصل إليها: ما أخذته يبقى بيومه وإيصاله، ويُقال إن الباقي تعذّر ولماذا. ثم يعود الباقي، أو يُسجَّل نقصُه، أو تُنتظر.
CREATE FUNCTION public.org_rest_problem(_disbursement UUID, _problem TEXT) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _b public.transfer_batches; _left NUMERIC;
BEGIN
  IF auth.uid() IS NULL OR NOT public.transfer_my_org_batch((SELECT batch_id FROM public.disbursements WHERE id = _disbursement)) THEN
    RETURN public.transfer_no('not_found'); END IF;
  _d := public.transfer_row_lock(_disbursement);
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _d.batch_id;
  -- ما رُدّت صورته يُصوَّر أو يُسحب أوّلاً: به يُعرف كم بقي.
  IF _d.handed_on IS NULL OR _d.slip_refused_amount IS NOT NULL THEN RETURN public.transfer_no('bad_state'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.state = 'proposed') THEN RETURN public.transfer_no('return_pending'); END IF;
  IF COALESCE(_problem, '') NOT IN ('family_unreachable', 'child_left', 'other') THEN RETURN public.transfer_no('bad_problem'); END IF;
  IF public.transfer_waits(_b.id) IS NOT NULL THEN RETURN public.transfer_no('received_unverified'); END IF;
  _left := (SELECT q.rest FROM public.transfer_rows(_b.id) q WHERE q.id = _disbursement AND q.rest > 0 AND q.undistributed > 0);
  IF _left IS NULL THEN RETURN public.transfer_no('nothing_left'); END IF;
  UPDATE public.disbursements SET rest_state = COALESCE(rest_state, 'stuck'), handover_problem = _problem, problem_at = now() WHERE id = _disbursement AND _problem <> 'child_left';
  PERFORM public.transfer_log('handover_rest', 'line', (SELECT l.id FROM public.transfer_batch_lines l WHERE l.disbursement_id = _disbursement), _b.country_code, _problem,
    jsonb_build_object('amount', _left, 'currency', _b.received_currency));
  IF _problem = 'child_left' THEN PERFORM public.transfer_child_left(_disbursement, true); END IF;
  PERFORM public.transfer_close_check(_b.id);
  RETURN jsonb_build_object('ok', true, 'problem', _problem);
END $$;

-- كُتب خطأً: يُسحب آخرُ تسليمٍ لم يُؤكَّد، أو الذي رُدّت صورته، بلا سببٍ لم يقع.
CREATE FUNCTION public.org_undo_handover(_disbursement UUID) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _b public.transfer_batches;
BEGIN
  IF auth.uid() IS NULL OR NOT public.transfer_my_org_batch((SELECT batch_id FROM public.disbursements WHERE id = _disbursement)) THEN
    RETURN public.transfer_no('not_found'); END IF;
  _d := public.transfer_row_lock(_disbursement);
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _d.batch_id;
  IF _d.slip_refused_amount IS NULL AND (_d.status NOT IN ('transferred', 'waiting_family') OR _d.handed_on IS NULL) THEN RETURN public.transfer_no('bad_state'); END IF;
  PERFORM public.transfer_handover_undo(_disbursement);
  PERFORM public.transfer_log('handover_withdrawn', 'line', (SELECT l.id FROM public.transfer_batch_lines l WHERE l.disbursement_id = _disbursement), _b.country_code, NULL,
    jsonb_build_object('on', _d.handed_on, 'amount', COALESCE(_d.slip_refused_amount, _d.handed_amount), 'currency', _b.received_currency, 'slip', _d.slip_path));
  PERFORM public.transfer_over_gone(_b.id);
  PERFORM public.transfer_close_check(_b.id);
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE FUNCTION public.org_add_handover(_disbursement UUID, _handed_on DATE, _amount NUMERIC, _currency TEXT, _slip_path TEXT)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.transfer_my_org_batch((SELECT batch_id FROM public.disbursements WHERE id = _disbursement)) THEN
    RETURN public.transfer_no('not_found'); END IF;
  RETURN public.transfer_handover_write(_disbursement, _handed_on, _amount, _currency, _slip_path, true);
END $$;

-- وصفٌّ أُكّد يُرفع له إيصالٌ ثانٍ ما دام عند الجهة مالٌ من تحويله.
SELECT pg_temp.patch('public.org_slip_upload_path(uuid, text)', $a$IF _d.status NOT IN ('transferred', 'waiting_family') THEN$a$,
  $b$IF _d.status NOT IN ('transferred', 'waiting_family') AND NOT (_d.status = 'delivered' AND (_d.slip_refused_amount IS NOT NULL OR EXISTS (SELECT 1 FROM public.transfer_batches b
       WHERE b.id = _d.batch_id AND b.received_amount > public.transfer_batch_used(b.id)))) THEN$b$);

-- ═══════════════════════════════════════════════════════════════
-- ٥) الإيصال: لكلّ تسليمٍ إيصالُه، ويفتحها من يؤكّد كلّها
-- ═══════════════════════════════════════════════════════════════
SELECT pg_temp.patch('public.transfer_slip_open(uuid)', $a$WHERE disbursement_id = _disbursement), _cc);$a$,
  $b$WHERE disbursement_id = _disbursement), _cc, NULL, jsonb_build_object('slip', _d.slip_path));$b$);
CREATE FUNCTION public.transfer_slip_open_part(_part UUID) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _p public.transfer_handover_parts; _d public.disbursements; _cc TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _p FROM public.transfer_handover_parts WHERE id = _part;
  SELECT * INTO _d FROM public.disbursements WHERE id = _p.disbursement_id;
  _cc := (SELECT country_code FROM public.transfer_batches WHERE id = _d.batch_id);
  IF _d.id IS NULL OR NOT (public.has_role(auth.uid(), 'admin') OR EXISTS (SELECT 1 FROM public.country_staff s
        WHERE s.user_id = auth.uid() AND s.country_code = _cc AND s.role = 'supervisor')) THEN RETURN public.transfer_no('not_found'); END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_slips p WHERE p.path = _p.slip_path AND p.deleted_at IS NOT NULL) THEN RETURN public.transfer_no('slip_deleted'); END IF;
  PERFORM public.child_access_record(_d.orphan_id, ARRAY['transfer_slip']);
  PERFORM public.transfer_log('slip_open', 'line', (SELECT id FROM public.transfer_batch_lines WHERE disbursement_id = _d.id), _cc, NULL, jsonb_build_object('slip', _p.slip_path));
  RETURN jsonb_build_object('ok', true, 'bucket', 'transfer-slips', 'path', _p.slip_path);
END $$;
-- فتح القارئ إيصال آخر تسليمٍ بعد أن كُتب، وإيصالَ كلّ تسليمٍ قبله لم يُؤكَّد. وما فُتح قبل هذا التعديل لا يحمل مساره، فيُعدّ كما كان.
CREATE OR REPLACE FUNCTION public.transfer_slip_seen(_disbursement UUID) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT max(a.id) FILTER (WHERE a.action = 'slip_open' AND a.actor = auth.uid() AND COALESCE(a.detail->>'slip', d.slip_path) = d.slip_path)
                          > max(a.id) FILTER (WHERE a.action = 'handover')
                          AND NOT EXISTS (SELECT 1 FROM public.transfer_handover_parts p WHERE p.disbursement_id = d.id AND p.confirmed_by IS NULL
                               AND NOT EXISTS (SELECT 1 FROM public.transfer_audit o WHERE o.entity = 'line' AND o.entity_id = l.id AND o.action = 'slip_open'
                                                  AND o.actor = auth.uid() AND o.detail->>'slip' = p.slip_path))
    FROM public.transfer_batch_lines l JOIN public.disbursements d ON d.id = l.disbursement_id
    JOIN public.transfer_audit a ON a.entity = 'line' AND a.entity_id = l.id
   WHERE l.disbursement_id = _disbursement GROUP BY d.id, l.id), false)
$$;
-- إيصالٌ رُدّ: يعود الصفّ إلى ما قبله، ويُقال لصاحب الجهة الآن. السبب في صفحته، لا في الإشعار.
SELECT pg_temp.patch('public.transfer_slip_refuse(uuid, text)', $a$  UPDATE public.disbursements SET handed_on = NULL, handed_amount = NULL, handed_currency = NULL, handed_by = NULL, handed_at = NULL,
         slip_path = NULL, slip_object = NULL, slip_etag = NULL, slip_refused_reason = btrim(_reason) WHERE id = _disbursement;
$a$, $b$  PERFORM public.transfer_handover_undo(_disbursement);
  -- وما قالته الجهة عن الباقي يبقى: الصورة وحدها هي التي تُعاد.
  UPDATE public.disbursements SET slip_refused_reason = btrim(_reason), slip_refused_amount = _d.handed_amount, rest_state = _d.rest_state, handover_problem = _d.handover_problem
   WHERE id = _disbursement;
  PERFORM public.transfer_tell_owner(_b.id, 'إيصالٌ يحتاج صورةً جديدة', format('التحويل %s، السطر %s: ردّت الإدارة صورة الإيصال. السبب في صفحتكم.', _b.batch_no,
    (SELECT l.line_no FROM public.transfer_batch_lines l WHERE l.disbursement_id = _disbursement)), 'transfer_slip_refused');
$b$);

-- وصفٌّ رُدّت صورةُ تسليمه الأخير ينتظر صورته: لا يُردّ ما سبقه بدلاً منه ولا يُؤكَّد، فيضيع مبلغُ الأخير.
SELECT pg_temp.patch('public.transfer_slip_refuse(uuid, text)', $a$IF _d.handed_on IS NULL THEN$a$, $b$IF _d.handed_on IS NULL OR _d.slip_refused_amount IS NOT NULL THEN$b$);
SELECT pg_temp.patch('public.transfer_confirm_delivery(uuid, text)', $a$IF _d.handed_on IS NULL THEN$a$, $b$IF _d.handed_on IS NULL OR _d.slip_refused_amount IS NOT NULL THEN$b$);
-- المستحقّ محسوبٌ ممّا قالت الجهة إنه وصلها: لا يُؤكَّد عليه تسليمٌ قبل أن يُقبل. ومن سُلّم له نصيبُه كما كان يوم كُتب لا ينقصه ما زاد بعده،
-- ومن قالت الجهة إن باقيه تعذّر يُؤكَّد له ما أخذه.
-- و`_amount` و`_on` ما كان أمام المؤكِّد: إن صحّحت الجهة التسليم بعد أن فتحه، يراه من جديد ثم يؤكّد.
SELECT pg_temp.patch('public.transfer_confirm_delivery(uuid, text)', $a$_note text DEFAULT NULL::text)$a$, $b$_note text DEFAULT NULL::text, _amount numeric DEFAULT NULL::numeric, _on date DEFAULT NULL::date)$b$);
DROP FUNCTION public.transfer_confirm_delivery(UUID, TEXT);
SELECT pg_temp.patch('public.transfer_confirm_delivery(uuid, text, numeric, date)', $a$IF public.transfer_received_state(_b.id) = 'unverified' THEN$a$,
  $b$IF _amount <> _d.handed_amount OR _on <> _d.handed_on THEN RETURN public.transfer_no('stale_view'); END IF;
  IF public.transfer_waits(_b.id) IS NOT NULL THEN$b$);
SELECT pg_temp.patch('public.transfer_confirm_delivery(uuid, text, numeric, date)', $a$IF _d.handed_amount < public.transfer_row_due(_disbursement) THEN$a$,
  $b$IF EXISTS (SELECT 1 FROM public.transfer_rows(_b.id) q WHERE q.id = _disbursement AND q.step = 'hand') THEN$b$);
SELECT pg_temp.patch('public.transfer_confirm_delivery(uuid, text, numeric, date)', $a$   WHERE id = _disbursement;
  PERFORM public.transfer_log('confirm'$a$, $b$   WHERE id = _disbursement;
  UPDATE public.transfer_handover_parts SET confirmed_by = auth.uid(), delivered_at = now() WHERE disbursement_id = _disbursement AND confirmed_by IS NULL;
  PERFORM public.transfer_log('confirm'$b$);

SELECT pg_temp.patch('public.transfer_had_hand(uuid, uuid)', $a$OR EXISTS (SELECT 1 FROM public.disbursements d WHERE d.batch_id = _batch AND _who IN (d.handed_by, d.created_by))$a$,
  $b$OR EXISTS (SELECT 1 FROM public.disbursements d WHERE d.batch_id = _batch AND (_who IN (d.handed_by, d.created_by)
                  OR EXISTS (SELECT 1 FROM public.transfer_handover_parts p WHERE p.disbursement_id = d.id AND p.handed_by = _who)))$b$);

-- ═══════════════════════════════════════════════════════════════
-- ٦) نصيبٌ لم يصل منه شيء: نقصٌ يقترحه واحدٌ ويقرّره غيرُه، ولا يُنتظر
-- ═══════════════════════════════════════════════════════════════
-- الأسرة تُنتظر بنصيبها كلّه، أو بباقيه وقد أُكّد ما أخذته. فيُغلق التحويل ويبقى الباقي محفوظاً عند الجهة.
CREATE OR REPLACE FUNCTION public.transfer_family_wait(_disbursement UUID, _reason TEXT)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _code TEXT; _cc TEXT; _part BOOLEAN; _step TEXT;
BEGIN
  IF NOT public.transfer_batch_visible((SELECT batch_id FROM public.disbursements WHERE id = _disbursement)) THEN RETURN public.transfer_no('not_found'); END IF;
  _d := public.transfer_row_lock(_disbursement); _part := _d.status = 'delivered' AND _d.rest_state = 'stuck'; _step := (SELECT q.step FROM public.transfer_rows(_d.batch_id) q WHERE q.id = _disbursement);
  _code := public.transfer_confirmer_code(_d.batch_id, _disbursement);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF _d.status <> 'transferred' AND _part IS NOT TRUE THEN RETURN public.transfer_no('bad_state'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.state = 'proposed') THEN
    RETURN public.transfer_no('return_pending'); END IF;
  -- سُلّم ولم يُؤكَّد بعد، أو سُلّم ورُدّت صورته.
  IF _d.slip_refused_amount IS NOT NULL OR (_d.handed_on IS NOT NULL AND _part IS NOT TRUE) THEN RETURN public.transfer_no('handover_marked'); END IF;
  IF _part AND _step = 'accept' THEN RETURN public.transfer_no('received_unverified'); END IF;
  IF _step = 'empty' THEN RETURN public.transfer_no('share_empty'); END IF;
  IF _d.handover_problem IS NULL THEN RETURN public.transfer_no('problem_missing'); END IF;
  -- غادر الطفل، أو عاد بعضُ الباقي: لا شيء يُنتظر، ويحسمه المعتمِد.
  IF _step <> 'absent' THEN RETURN public.transfer_no('bad_state'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  UPDATE public.disbursements SET status = CASE WHEN _part THEN status ELSE 'waiting_family' END, rest_state = CASE WHEN _part THEN 'waiting' END,
         waiting_by = auth.uid(), waiting_at = now(), waiting_reason = btrim(_reason) WHERE id = _disbursement;
  _cc := (SELECT country_code FROM public.transfer_batches WHERE id = _d.batch_id);
  PERFORM public.transfer_log('family_wait', 'line', (SELECT id FROM public.transfer_batch_lines WHERE disbursement_id = _disbursement), _cc, btrim(_reason));
  RETURN jsonb_build_object('ok', true, 'status', 'waiting_family', 'closed', public.transfer_close_check(_d.batch_id));
END $$;

-- حساب التحويل: سطرٌ واحدٌ من `transfer_rows`. ومالٌ خرج ورُدّت صورته ليس عند الجهة: لا يُطلب ردّه، ولا يُحسم باقي التحويل حتى يُصوَّر أو يُسحب.
CREATE OR REPLACE FUNCTION public.transfer_batch_balance(_batch UUID)
RETURNS TABLE (undistributed NUMERIC, waiting NUMERIC, open_rows INTEGER, before_gap NUMERIC, settled BOOLEAN, remainder NUMERIC, leftover NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT q.undistributed, q.waiting, q.open_rows, q.before_gap, q.settled, q.remainder, q.leftover FROM public.transfer_rows(_batch) q LIMIT 1
$$;
-- ما يُسجَّل اليوم عائداً على التحويل كلّه، لا على طفلٍ بعينه: ما ينقص من أنصبةٍ عادت ناقصة. ولا يُسجَّل وفي التحويل سطرٌ ينتظر، فلكلّ سطرٍ بابُه.
CREATE FUNCTION public.transfer_remainder(_batch UUID) RETURNS TABLE (amount NUMERIC, currency TEXT, before BOOLEAN) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN v.late THEN x.leftover ELSE x.before_gap END, CASE WHEN v.late THEN b.received_currency ELSE b.currency END, NOT v.late
    FROM public.transfer_batches b CROSS JOIN LATERAL public.transfer_batch_balance(b.id) x CROSS JOIN LATERAL (SELECT COALESCE(x.leftover, 0) > 0 AS late) v
   WHERE b.id = _batch AND b.status = 'recorded' AND b.closed_at IS NULL AND x.open_rows = 0 AND (v.late OR x.before_gap > 0) AND public.transfer_waits(b.id) IS NULL
$$;
-- يُغلق حين يُسمّى كلّ سنتٍ وصل الجهة: عند أسرةٍ أو في حسابنا أو تُنتظر به أسرتُه أو قُرّر نقصُه أو كسرُ تقريب. وقبله لا تعود دفعةٌ إلا إن حُسب نصيبها كلّه.
-- ولا حال لباقٍ لم يبقَ منه شيء: عاد كلُّه، أو قُرّر نقصُه، أو نزل النصيب إلى ما أخذته.
CREATE OR REPLACE FUNCTION public.transfer_close_check(_batch UUID) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _cc TEXT; _back UUID[]; _ok BOOLEAN; _none UUID[]; _whole UUID[];
BEGIN
  SELECT COALESCE(bool_or(q.settled), false), array_agg(q.id) FILTER (WHERE q.step = 'done' OR (q.step = 'check' AND q.rest <= 0)), array_agg(q.id) FILTER (WHERE q.rest <= 0)
    INTO _ok, _none, _whole FROM public.transfer_rows(_batch) q;
  UPDATE public.disbursements d SET rest_state = NULL WHERE d.id = ANY (_none) AND d.rest_state IS NOT NULL;
  -- ومن غادر ثم وصل من نصيبه شيءٌ بعدها: يُدعى المعتمِد إليه، ولا يُطلب من الجهة أن تسلّم من ليس عندها.
  UPDATE public.disbursements d SET rest_state = 'stuck' FROM public.transfer_rows(_batch) q
   WHERE q.id = d.id AND q.step = 'hand' AND d.batch_id = _batch AND d.status = 'delivered' AND d.rest_state IS NULL AND d.handover_problem = 'child_left';
  UPDATE public.transfer_batches SET closed_at = CASE WHEN _ok THEN now() END
   WHERE id = _batch AND (closed_at IS NULL) = _ok RETURNING country_code INTO _cc;
  IF FOUND THEN PERFORM public.transfer_log(CASE WHEN _ok THEN 'batch_closed' ELSE 'batch_reopened' END, 'batch', _batch, _cc); END IF;
  WITH back AS (
    UPDATE public.transfer_batch_lines l SET released_at = now(), release_reason = 'returned' FROM public.disbursements d
     WHERE l.batch_id = _batch AND l.released_at IS NULL AND d.id = l.disbursement_id AND d.status = 'returned' AND (_ok OR d.id = ANY (_whole))
    RETURNING l.sponsorship_id)
  SELECT array_agg(DISTINCT q.sponsorship_id) INTO _back FROM back q;
  -- عاد مالُ كفالةٍ لن يصل مالها من نفسه: يُسأل عنه الآن، لا في الدور التالي.
  IF _back IS NOT NULL THEN PERFORM public.charge_hold_touch(_back); END IF;
  RETURN _ok;
END $$;

-- ما عاد إلى حساب الندوة من نصيب أسرة: كلُّه أو بعضُه، أو باقي من سُلّم لها بعضُه وأُكّد. وما أخذته لا يُمسّ.
CREATE OR REPLACE FUNCTION public.transfer_return_propose(_disbursement UUID, _returned_on DATE, _bank_ref TEXT, _amount NUMERIC, _reason TEXT)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _b public.transfer_batches; _code TEXT; _id UUID; _part BOOLEAN; _out NUMERIC := 0;
BEGIN
  PERFORM public.transfer_need_admin();
  _d := public.transfer_row_lock(_disbursement);
  IF _d.id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _d.batch_id;
  _code := public.transfer_step_code(public.transfer_active_setting(_b.org_id, _b.country_code), 'approve');
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  -- سُلّم المال ورُدّت صورته: ليس عند الجهة ليعود، حتى تقول إنه لم يُسلَّم.
  IF _d.slip_refused_amount IS NOT NULL THEN RETURN public.transfer_no('handover_marked'); END IF;
  _part := _d.status = 'delivered' AND EXISTS (SELECT 1 FROM public.transfer_rows(_b.id) q WHERE q.id = _disbursement AND q.step IN ('absent', 'left', 'gap', 'waits'));
  IF _d.status NOT IN ('transferred', 'waiting_family') AND NOT _part THEN RETURN public.transfer_no('bad_state'); END IF;
  -- سُجّل أنه سُلّم بإيصال: لا يُرسل للطفل نفسه مرّتين.
  IF _d.handed_on IS NOT NULL AND NOT _part THEN RETURN public.transfer_no('handover_marked'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.state = 'proposed') THEN
    RETURN public.transfer_no('return_pending'); END IF;
  IF _part THEN _out := _d.handed_amount + COALESCE((SELECT sum(r.amount) FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.state = 'confirmed'), 0); END IF;
  -- يُكتب كما في كشف البنك بكسره: نصيبُه قبل التقريب لا ما يُسلَّم في اليد. ولا يعود من الجهة أكثرُ ممّا بقي عندها ممّا قالت
  -- إنه وصلها، ولا شيءٌ من نصيب غيره.
  IF NOT public.transfer_bank_money_ok(_amount, COALESCE(_b.received_currency, _b.currency))
     OR _out + _amount > COALESCE((SELECT u.share FROM public.transfer_batch_dues(_b.id) u WHERE u.id = _disbursement), _d.amount)
     OR _out + _amount > public.transfer_row_room(_disbursement)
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
-- وعودةُ الباقي أو نقصُه لا تمحو التسليم: الصفّ يبقى مُسلَّماً بما أخذته أسرتُه، ولا تُرسل دفعته من جديد. وما بقي بعد أن عاد بعضُه لا تنتظره أسرة: ينقص.
SELECT pg_temp.patch('public.transfer_return_decide(uuid, boolean, text)', $a$returned_ref = _r.bank_ref WHERE id = _r.disbursement_id;$a$,
  $b$returned_ref = _r.bank_ref WHERE id = _r.disbursement_id AND handed_on IS NULL;
      UPDATE public.disbursements SET rest_state = 'stuck', waiting_by = NULL, waiting_at = NULL, waiting_reason = NULL WHERE id = _r.disbursement_id AND rest_state = 'waiting';$b$);

-- نقصٌ يُقترح اليوم على هذا السطر: مبلغُه كما على الشاشة، و`NULL` حيث لا يُسجَّل نقص (نصيبٌ لم يُسلَّم منه شيء يعود أو يُنتظر).
CREATE OR REPLACE FUNCTION public.transfer_shortfall_gap(_disbursement UUID) RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT q.ask FROM public.disbursements d CROSS JOIN LATERAL public.transfer_rows(d.batch_id) q
   WHERE d.id = _disbursement AND q.id = d.id AND (q.step IN ('empty', 'gap') OR (d.status = 'delivered' AND q.step IN ('absent', 'left', 'waits')))
$$;
-- `_amount` ما على الشاشة، هنا وفي باقي التحويل: إن صار غيرَه يراه المعتمِد من جديد قبل أن يقترحه.
DROP FUNCTION public.transfer_shortfall_propose(UUID, TEXT);
CREATE FUNCTION public.transfer_shortfall_propose(_disbursement UUID, _reason TEXT, _amount NUMERIC DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.disbursements; _b public.transfer_batches; _code TEXT; _id UUID; _q RECORD; _n NUMERIC;
BEGIN
  PERFORM public.transfer_need_admin();
  _d := public.transfer_row_lock(_disbursement);
  IF _d.id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _d.batch_id;
  _code := public.transfer_step_code(public.transfer_active_setting(_b.org_id, _b.country_code), 'approve');
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  -- لم يصل من نصيبه شيء، أو سُلّم بعضُه وأُكّد وبقي باقيه، أو عاد ناقصاً.
  SELECT * INTO _q FROM public.transfer_rows(_b.id) q WHERE q.id = _disbursement;
  _n := public.transfer_shortfall_gap(_disbursement);
  IF _n IS NULL AND NOT (_d.status = 'returned' AND _q.rest IS NOT NULL) THEN RETURN public.transfer_no('bad_state'); END IF;
  IF _q.pending THEN RETURN public.transfer_no('return_pending'); END IF;
  -- وصل ناقصاً ولم يُقبل: لا يُعرف بعدُ كم نصيبُ كلّ طفلٍ ممّا وصل، فنقصُ أحدهم يؤخذ من نصيب غيره.
  IF _q.step = 'accept' AND _q.undistributed > _q.waiting THEN RETURN public.transfer_no('received_unverified'); END IF;
  IF _n IS NULL THEN RETURN public.transfer_no('nothing_left'); END IF;
  IF _amount <> _n THEN RETURN public.transfer_no('stale_view'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  INSERT INTO public.transfer_returns (batch_id, disbursement_id, kind, before_receipt, amount, currency, returned_on, reason, proposed_by)
  VALUES (_b.id, _disbursement, 'shortfall', EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = _disbursement AND r.before_receipt AND r.state = 'confirmed'), _n, _q.ask_currency, public.transfer_today(), btrim(_reason), auth.uid()) RETURNING id INTO _id;
  PERFORM public.transfer_log('shortfall_propose', 'return', _id, _b.country_code, btrim(_reason), jsonb_build_object('batch', _b.batch_no, 'amount', _n));
  RETURN jsonb_build_object('ok', true, 'id', _id, 'amount', _n, 'currency', _q.ask_currency);
END $$;
SELECT pg_temp.patch('public.transfer_remainder_propose(uuid, date, text, text)', $a$_reason text)$a$, $b$_reason text, _amount numeric DEFAULT NULL::numeric)$b$);
DROP FUNCTION public.transfer_remainder_propose(UUID, DATE, TEXT, TEXT);
-- وما وصل ينتظر من يقبله: لا يُعرف بعدُ ما الباقي.
SELECT pg_temp.patch('public.transfer_remainder_propose(uuid, date, text, text, numeric)', $a$  SELECT * INTO _x FROM public.transfer_batch_balance(_batch);$a$,
  $b$  IF public.transfer_waits(_batch) IS NOT NULL THEN RETURN public.transfer_no('received_unverified'); END IF;
  SELECT * INTO _x FROM public.transfer_batch_balance(_batch);$b$);
SELECT pg_temp.patch('public.transfer_remainder_propose(uuid, date, text, text, numeric)', $a$  _n := COALESCE(_x.leftover, 0); _before := _n <= 0;
  IF _before THEN _n := _x.before_gap; END IF;
  _cur := CASE WHEN _before THEN _b.currency ELSE _b.received_currency END;
  IF COALESCE(_n, 0) <= 0 THEN RETURN public.transfer_no('nothing_left'); END IF;$a$,
  $b$  SELECT z.amount, z.currency, z.before INTO _n, _cur, _before FROM public.transfer_remainder(_batch) z;
  IF NOT FOUND THEN RETURN public.transfer_no('nothing_left'); END IF;
  IF _amount <> _n THEN RETURN public.transfer_no('stale_view'); END IF;$b$);
SELECT pg_temp.patch('public.transfer_return_decide(uuid, boolean, text)', $a$    -- هنا فقط تعود الدفعة مرشّحة$a$,
  $b$    -- لم يصل من نصيبه شيء: لا يعود منه شيء، وتُرسل دفعته كلّها من جديد.
    UPDATE public.disbursements SET status = 'returned', returned_on = _r.returned_on, returned_ref = 'shortfall'
     WHERE id = _r.disbursement_id AND _r.kind = 'shortfall' AND status <> 'returned' AND handed_on IS NULL;
    -- هنا فقط تعود الدفعة مرشّحة$b$);
SELECT pg_temp.patch('public.sponsorship_balance()', $a$AND r.kind = 'return' AND r.state = 'confirmed'), d.amount) END, 0, 0, 0$a$,
  $b$AND r.kind = 'return' AND r.state = 'confirmed'), CASE WHEN EXISTS (SELECT 1 FROM public.transfer_returns r
                WHERE r.disbursement_id = d.id AND r.kind = 'shortfall' AND r.amount = 0 AND r.state = 'confirmed') THEN 0 ELSE d.amount END) END, 0, 0, 0$b$);
-- وباقي أسرةٍ سُلّم لها بعضُ نصيبها: عاد إلى حسابنا وصفُّها مُسلَّم.
SELECT pg_temp.patch('public.sponsorship_balance()', $a$     WHERE r.disbursement_id IS NULL AND r.kind = 'return'$a$, $b$      LEFT JOIN public.disbursements d ON d.id = r.disbursement_id
     WHERE (r.disbursement_id IS NULL OR d.status <> 'returned') AND r.kind = 'return'$b$);
-- وعاد النصيب كلّه حين يبلغ ما كان له قبل أن يأخذ غيره منه: ما نقصه به غيره سُلّم لأسرةٍ ولم يعد.
SELECT pg_temp.patch('public.sponsorship_balance()', $a$WHEN r.amount >= public.transfer_row_due(d.id) THEN d.amount$a$,
  $b$WHEN r.amount >= (SELECT s.first FROM public.transfer_batch_shares(b.id, 'accepted') s WHERE s.id = d.id) THEN d.amount$b$);
-- سؤالٌ أطول يرفع كلفة الخطّة المقدَّرة، فتُترجَم قبل كلّ قراءة: ثانيةٌ كاملة على خمسة آلاف كفالة. فلا تُترجَم، كغيرها من قراءات المال.
ALTER FUNCTION public.sponsorship_balance() SET jit = off;

-- ═══════════════════════════════════════════════════════════════
-- ٧) الدور والتنبيه
-- ═══════════════════════════════════════════════════════════════
-- من يُدعى إلى تحويلٍ عند الجهة اليوم: القارئ نفسه، وكم سطراً أو عائداً ينتظره. من يؤكّد أوّلاً، ثم من يقبل ما وصل، ثم المعتمِد. ومن شارك لا يُدعى إلى رفض.
-- ونصيبٌ لم يصل منه شيء وطفلٌ لم يعد عند الجهة لا ينتظران بقيّة الأسر. وما عاد ناقصاً ينتظرها: قد يُسلَّم منه.
-- أيُؤكَّد هذا العائد الآن؟ ما عاد بعد أن وصل المال محسوبٌ منه فينتظر قبوله، والنقصُ لا يُعرف قدره قبله. وما عاد قبل أن يصل لا ينتظر.
CREATE FUNCTION public.transfer_return_ready(_r public.transfer_returns, _state TEXT) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT _r.before_receipt OR (COALESCE(_state, 'ok') <> 'unverified' AND (_r.kind = 'return' OR COALESCE(_state, 'ok') <> 'short')) $$;
SELECT pg_temp.patch('public.transfer_return_decide(uuid, boolean, text)', $a$AND NOT _r.before_receipt AND (public.transfer_received_state(_b.id) = 'unverified'
       OR (_r.kind = 'shortfall' AND public.transfer_received_state(_b.id) = 'short')) THEN$a$, $b$AND NOT public.transfer_return_ready(_r, public.transfer_received_state(_b.id)) THEN$b$);
SELECT pg_temp.patch('public.transfer_batch_get(uuid)', $a$'mine', r.proposed_by = _me)$a$, $b$'mine', r.proposed_by = _me, 'ready', public.transfer_return_ready(r, public.transfer_received_state(_batch)))$b$);
CREATE FUNCTION public.transfer_batch_turn(_b public.transfer_batches) RETURNS TABLE (turn TEXT, n BIGINT) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _q RECORD; _r RECORD; _state TEXT;
BEGIN
  -- والمُغلق يعود إلى القائمة حين يُقترح عائدٌ من نصيب أسرةٍ كانت تنتظر. وما عداه لا يُحسب: كلُّ تحويلٍ أُغلق يبقى إلى الأبد.
  IF _b.closed_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.transfer_returns x WHERE x.batch_id = _b.id AND x.state = 'proposed') THEN RETURN; END IF;
  _state := public.transfer_received_state(_b.id);
  SELECT count(*) FILTER (WHERE q.step IN ('check', 'absent') AND NOT q.pending) AS rows, bool_or(q.step IN ('left', 'empty')) AS now,
         (bool_or(q.step = 'gap') OR max(q.leftover) > 0) AND NOT bool_or(q.step IN ('arrive', 'accept', 'hand', 'photo', 'check', 'absent')) AS last INTO _q FROM public.transfer_rows(_b.id) q;
  SELECT count(*) > 0 AS pending, count(*) FILTER (WHERE x.proposed_by <> auth.uid() AND public.transfer_return_ready(x, _state)) AS mine
    INTO _r FROM public.transfer_returns x WHERE x.batch_id = _b.id AND x.state = 'proposed';
  n := _q.rows + _r.mine;
  turn := CASE WHEN n > 0 AND public.transfer_turn_code(_b, 'confirm') IS NULL THEN 'confirm'
               WHEN public.transfer_waits(_b.id) IS NOT NULL THEN CASE WHEN public.has_role(auth.uid(), 'admin') AND NOT public.transfer_took_part(_b.id) THEN 'accept' END
               WHEN n = 0 AND NOT _r.pending AND (_q.now OR _q.last) AND public.transfer_step_code(public.transfer_active_setting(_b.org_id, _b.country_code), 'approve') IS NULL THEN 'gap' END;
  RETURN NEXT;
END $$;
DO $do$
DECLARE _def TEXT := pg_get_functiondef('public.transfer_turns()'::regprocedure); _from INTEGER; _to INTEGER;
BEGIN
  -- ما حُسب هنا سطراً سطراً يُسأل عنه الآن مرّةً في `transfer_batch_turn`.
  _from := strpos(_def, $a$                   WHEN 'recorded' THEN CASE WHEN r.n > 0$a$); _to := strpos(_def, $a$                 END AS turn$a$);
  IF _from = 0 OR _to < _from THEN RAISE EXCEPTION 'patch failed: turns recorded'; END IF;
  _def := left(_def, _from - 1) || $b$                   WHEN 'recorded' THEN r.turn
$b$ || substr(_def, _to);
  _from := strpos(_def, $a$            CROSS JOIN LATERAL (SELECT CASE WHEN b.status = 'recorded' THEN$a$); _to := strpos(_def, $a$             AND public.transfer_country_member(b.country_code)$a$);
  IF _from = 0 OR _to < _from THEN RAISE EXCEPTION 'patch failed: turns source'; END IF;
  EXECUTE replace(left(_def, _from - 1), 'b.created_at, r.n,', 'b.created_at, COALESCE(r.n, 0) AS n,') || $b$            LEFT JOIN LATERAL public.transfer_batch_turn(b) r ON b.status = 'recorded'
           WHERE b.status <> 'cancelled'
$b$ || substr(_def, _to);
END $do$;

CREATE OR REPLACE FUNCTION public.delivery_overdue_alerts_tick(_limit INTEGER DEFAULT 200)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b RECORD; _admin UUID; _n INTEGER := 0; _most INTEGER := GREATEST(1, LEAST(COALESCE(_limit, 200), 500));
BEGIN
  -- مبلغٌ وصل الجهة ولم يُقبل: يُذكَّر به كلّ يومين.
  FOR _b IN SELECT b.id FROM public.transfer_batches b WHERE b.status = 'recorded' AND b.closed_at IS NULL AND b.received_on IS NOT NULL
             AND (b.received_asked_at IS NULL OR b.received_asked_at <= now() - interval '2 days')
             AND (b.received_told_at IS NULL OR b.received_told_at <= now() - interval '1 hour') AND public.transfer_waits(b.id) IS NOT NULL
           ORDER BY b.received_at LIMIT _most FOR UPDATE SKIP LOCKED LOOP
    IF public.transfer_accept_tell(_b.id, true) THEN _n := _n + 1; END IF;
  END LOOP;
  -- تنبيهٌ لكلّ تحويلٍ لا لكلّ طفل، يُحسب من يوم خروجه من البنك، ويقول ما الذي ينتظره: تأكيد، أو قبول ما وصل، أو باقٍ لم يُحسب.
  FOR _b IN
    SELECT q.* FROM (
      SELECT b.id, b.batch_no, b.transferred_on, public.transfer_today() - b.transferred_on AS days, r.waiting, r.total,
             CASE WHEN public.transfer_waits(b.id) IS NOT NULL THEN 'transfer_batch_overdue_accept' WHEN r.waiting > 0 THEN 'transfer_batch_overdue'
                  ELSE 'transfer_batch_overdue_gap' END AS entity
        FROM public.transfer_batches b CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE d.status = 'transferred') AS waiting, count(*) AS total
               FROM public.disbursements d WHERE d.batch_id = b.id) r
       WHERE b.status = 'recorded' AND b.closed_at IS NULL AND b.transferred_on < public.transfer_today() - public.delivery_overdue_days()) q
     WHERE NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.entity = q.entity AND n.entity_id = q.id)
     ORDER BY q.transferred_on LIMIT _most
  LOOP
    FOR _admin IN SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin' LOOP
      PERFORM public.notify(_admin, 'other', CASE _b.entity WHEN 'transfer_batch_overdue' THEN 'تأكيد وصولٍ متأخّر' WHEN 'transfer_batch_overdue_gap' THEN 'تحويلٌ بقي منه ما لم يُحسب'
          ELSE 'مبلغٌ وصل الجهة ولم يُقبل بعد' END,
        CASE _b.entity
          WHEN 'transfer_batch_overdue' THEN format('التحويل %s مضى عليه %s يوماً، ولم يُؤكَّد بعد وصول %s من %s (المهلة %s).',
               _b.batch_no, _b.days, _b.waiting, _b.total, public.delivery_overdue_days())
          WHEN 'transfer_batch_overdue_gap' THEN format('التحويل %s مضى عليه %s يوماً، وحُسم كلّ تسليمٍ فيه. بقي من مبلغه ما لم يُحسب، فلم يُغلق (المهلة %s).',
               _b.batch_no, _b.days, public.delivery_overdue_days())
          ELSE format('التحويل %s مضى عليه %s يوماً، وما وصل الجهة منه ينتظر مديراً يقبله. لا يُؤكَّد فيه تسليمٌ قبل ذلك (المهلة %s).',
               _b.batch_no, _b.days, public.delivery_overdue_days()) END,
        '/admin?tab=transfers', _b.entity, _b.id);
    END LOOP;
    _n := _n + 1;
  END LOOP;
  -- ونصيبُ أسرةٍ لم يُوصل إليها لا يُنسى حين يُغلق تحويله: تذكيرٌ بالعدد كلّ مدّة، حتى يُسلَّم أو يعود. ومن لم يصل من نصيبه شيءٌ لا يُنتظر.
  FOR _b IN
    SELECT b.id, b.batch_no, w.waiting
      FROM public.transfer_batches b CROSS JOIN LATERAL (
        SELECT count(*) AS waiting, min(d.waiting_at) AS since FROM public.transfer_rows(b.id) q JOIN public.disbursements d ON d.id = q.id
         WHERE q.step = 'waits' AND d.waiting_at < now() - make_interval(days => public.family_wait_days())) w
     WHERE b.id IN (SELECT d.batch_id FROM public.disbursements d WHERE (d.status = 'waiting_family' OR d.rest_state = 'waiting') AND d.waiting_at < now() - make_interval(days => public.family_wait_days()))
       AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.entity = 'transfer_family_waiting' AND n.entity_id = b.id
                        AND n.created_at > now() - make_interval(days => public.family_wait_days()))
       AND w.waiting > 0
     ORDER BY w.since
     LIMIT _most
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
END $$;

-- ═══════════════════════════════════════════════════════════════
-- ٨) الشاشات
-- ═══════════════════════════════════════════════════════════════
-- الجهة: حتى يُقبل ما وصل لا مستحقّ ولا ناقص، فلا تبدأ تسليماً جديداً؛ وما سلّمته تكتبه. و`left` ما بقي عندها. و`step` و`ask` من `transfer_rows`: ما
-- الذي ينتظره السطر، وبأيّ مبلغ. و`decide` اقتُرح من نصيبه عائدٌ أو نقصٌ ولم يُقرَّر.
SELECT pg_temp.patch('public.org_transfer_batches()', $a$          'due', u.due,
$a$, $b$          'due', CASE WHEN w.waits IS NULL THEN q.due END, 'step', CASE WHEN q.pending THEN 'decide' ELSE q.step END,
          'ask', CASE WHEN w.waits IS NULL OR q.step = 'photo' THEN q.ask END, 'more', q.more,
          'short', q.step = 'hand' AND d.handed_on IS NOT NULL AND d.status <> 'delivered', 'rest', d.rest_state,
          'parts', COALESCE((SELECT jsonb_agg(jsonb_build_object('handed_on', p.handed_on, 'amount', p.amount, 'confirmed', p.confirmed_by IS NOT NULL) ORDER BY p.part_no)
                               FROM public.transfer_handover_parts p WHERE p.disbursement_id = d.id), '[]'::jsonb),
$b$);
SELECT pg_temp.patch('public.org_transfer_batches()', $a$LEFT JOIN public.transfer_batch_dues(b.id) u ON u.id = d.id WHERE l.batch_id = b.id),$a$,
  $b$LEFT JOIN public.transfer_rows(b.id) q ON q.id = d.id WHERE l.batch_id = b.id),$b$);
SELECT pg_temp.patch('public.org_transfer_batches()', $a$'undistributed', x.undistributed,$a$,
  $b$'waits', w.waits, 'left', b.received_amount - public.transfer_batch_used(b.id), 'undistributed', x.undistributed,$b$);
-- مرّةً لكلّ تحويل: `OFFSET 0` يمنع أن يُنسخ السؤال إلى كلّ سطر.
SELECT pg_temp.patch('public.org_transfer_batches()', $a$LEFT JOIN LATERAL public.transfer_batch_balance(b.id) x ON true$a$,
  $b$LEFT JOIN LATERAL public.transfer_batch_balance(b.id) x ON true CROSS JOIN LATERAL (SELECT public.transfer_waits(b.id) AS waits OFFSET 0) w$b$);

SELECT pg_temp.patch('public.transfer_batch_get(uuid)', $a$'due', u.due, 'short', d.handed_amount < u.due,$a$,
  $b$'due', q.due, 'step', CASE WHEN q.pending THEN 'decide' ELSE q.step END, 'ask', q.ask, 'ask_currency', q.ask_currency, 'more', q.more,
          'short', q.step = 'hand' AND d.handed_on IS NOT NULL AND d.status <> 'delivered', 'rest', d.rest_state,$b$);
SELECT pg_temp.patch('public.transfer_batch_get(uuid)', $a$CASE WHEN d.status = 'returned' THEN public.transfer_row_missing(d.id) END$a$, $b$CASE WHEN d.status = 'returned' THEN q.rest END, 'came', CASE WHEN d.status = 'returned' THEN COALESCE(q.due, d.amount) - q.rest END$b$);
SELECT pg_temp.patch('public.transfer_batch_get(uuid)', $a$LEFT JOIN public.transfer_batch_dues(_batch) u ON u.id = d.id WHERE l.batch_id = _batch)$a$,
  $b$LEFT JOIN public.transfer_rows(_batch) q ON q.id = d.id WHERE l.batch_id = _batch)$b$);
-- و`back` ما يُسجَّل عائداً على التحويل كلّه، بعملته: لا يحسبه أحدٌ من غيره.
SELECT pg_temp.patch('public.transfer_batch_get(uuid)', $a$'remainder', x.remainder, 'leftover', x.leftover)$a$,
  $b$'remainder', x.remainder, 'leftover', x.leftover, 'back', CASE WHEN NOT EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.batch_id = _batch AND r.state = 'proposed')
                                                THEN (SELECT jsonb_build_object('amount', z.amount, 'currency', z.currency) FROM public.transfer_remainder(_batch) z) END)$b$);
-- وباقي أسرةٍ تُنتظر قد يعود بعد أن أُغلق التحويل، ويُعدّ مع من يُنتظر.
SELECT pg_temp.patch('public.transfer_batch_get(uuid)', $a$WHERE d.batch_id = _batch AND d.status = 'waiting_family')$a$, $b$WHERE d.batch_id = _batch AND (d.status = 'waiting_family' OR d.rest_state = 'waiting'))$b$);
SELECT pg_temp.patch('public.transfer_batches_list(text)', $a$FILTER (WHERE d.status = 'waiting_family')$a$, $b$FILTER (WHERE d.status = 'waiting_family' OR d.rest_state = 'waiting')$b$);
SELECT pg_temp.patch('public.admin_weekly_summary()', $a$WHERE d.status = 'waiting_family')$a$, $b$WHERE d.status = 'waiting_family' OR d.rest_state = 'waiting')$b$);
SELECT pg_temp.patch('public.transfer_batch_log(uuid)', $a$NOT IN ('authorise_refused', 'record_refused', 'handover_problem')$a$, $b$NOT IN ('authorise_refused', 'record_refused', 'handover_problem', 'handover_rest')$b$);
-- علامةُ أن الخبر قيل للمديرين مرّة ليست خطوةً في التحويل.
SELECT pg_temp.patch('public.transfer_batch_log(uuid)', $a$ON a.entity = 'return' AND a.entity_id = r.id$a$, $b$ON a.entity = 'return' AND a.entity_id = r.id AND a.action <> 'rest_back_alert'$b$);
SELECT pg_temp.patch('public.transfer_batch_log(uuid)', $a$WHEN q.action = 'handover_problem' THEN$a$, $b$WHEN q.action IN ('handover_problem', 'handover_rest') THEN$b$);
-- ومن يقبل يرى قبل أن يقبل: من أخذ أكثر من نصيبه، وكم أسرةً ينقص نصيبها به، وكم طفلاً لا يبقى له شيء.
SELECT pg_temp.patch('public.transfer_batch_screen(uuid)', $a$    -- كاتب السعر الذي قيس به ما وصل$a$, $b$    'turn', (SELECT t.turn FROM public.transfer_batch_turn(_b) t WHERE _b.status = 'recorded' AND NOT public.transfer_owns_org(_b.org_id)),
    'asks', public.transfer_asks(_batch),
    'parts', (SELECT jsonb_object_agg(q.disbursement_id, q.parts) FROM (
        SELECT p.disbursement_id, jsonb_agg(jsonb_build_object('id', p.id, 'handed_on', p.handed_on, 'amount', p.amount, 'currency', p.currency,
                 'confirmed', p.confirmed_by IS NOT NULL) ORDER BY p.part_no) AS parts
          FROM public.transfer_handover_parts p JOIN public.transfer_batch_lines l ON l.disbursement_id = p.disbursement_id AND l.batch_id = _batch GROUP BY 1) q),
    -- كاتب السعر الذي قيس به ما وصل$b$);

-- شاشاتٌ تُفتح كلّ يوم على خطّةٍ طويلة: ترجمتُها قبل كلّ قراءة ثانيةٌ ونصف، والقراءة نفسها عُشرها.
ALTER FUNCTION public.org_transfer_batches() SET jit = off;
ALTER FUNCTION public.transfer_batch_get(UUID) SET jit = off;
ALTER FUNCTION public.transfer_batch_screen(UUID) SET jit = off;

-- مكانُ باقي من سُلّم له بعضُ نصيبه، بعملة ما دفعه كافله: عند الجهة ينتظر، أو عاد إلى حساب الندوة، أو قُرّر نقصُه فتتحمّله. وما عاد يُحسب كما في
-- `sponsorship_balance` بالحرف، فلا يفترقان بسنت. والتحويل كلّه مرّةً واحدة.
CREATE FUNCTION public.transfer_batch_split(_batch UUID) RETURNS TABLE (id UUID, still NUMERIC, back NUMERIC, gone NUMERIC) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT d.id, CASE WHEN d.status = 'delivered' THEN round(GREATEST(q.rest, 0) * f.rate, 2) ELSE 0 END, COALESCE(k.back, 0), COALESCE(round(k.lost * f.rate, 2), 0)
    FROM public.transfer_batches b JOIN public.disbursements d ON d.batch_id = b.id AND d.status <> 'returned' JOIN public.transfer_rows(_batch) q ON q.id = d.id
    LEFT JOIN (SELECT r.disbursement_id, sum(r.amount) AS out, sum(r.amount) FILTER (WHERE r.kind = 'shortfall') AS lost,
                      sum(round(CASE WHEN r.currency = t.currency THEN r.amount ELSE r.amount * public.transfer_effective_total(t.id) / t.received_amount END, 2)) FILTER (WHERE r.kind = 'return') AS back
                 FROM public.transfer_returns r JOIN public.transfer_batches t ON t.id = r.batch_id WHERE r.batch_id = _batch AND r.state = 'confirmed' GROUP BY 1) k ON k.disbursement_id = d.id
   CROSS JOIN LATERAL (SELECT CASE WHEN b.received_currency = b.currency THEN 1 ELSE d.amount / NULLIF(GREATEST(q.due, COALESCE(d.handed_amount, 0) + COALESCE(k.out, 0)), 0) END AS rate) f
   WHERE b.id = _batch AND (k.out IS NOT NULL OR (d.status = 'delivered' AND q.rest > 0))
$$;
-- `rest_back`: باقي نصيبٍ عاد إلى حساب الندوة وقد أخذت أسرتُه بعضه. ليس ضائعاً، ولا يُرسل من نفسه: لكلّ دفعةٍ سطرٌ حيٌّ واحد، وعليه إيصالُ الأسرة وما يراه
-- كافلها. فله اسمُه هنا وفي «أين المال» وفي التنبيه، حتى يُقرَّر.
DO $do$
DECLARE _def TEXT := pg_get_functiondef('public.payment_places(text, uuid, uuid[], boolean, date)'::regprocedure); _new TEXT;
BEGIN
  _new := replace(replace(_def, 'to_send numeric, batch_id uuid)', 'to_send numeric, batch_id uuid, rest_back numeric)'), $a$v.net - v.due_fee, l.batch_id
$a$, $b$v.net - v.due_fee, l.batch_id, m.rest_back
$b$);
  IF length(_new) - length(_def) <> length(', rest_back numeric' || ', m.rest_back') THEN RAISE EXCEPTION 'patch failed: payment_places columns'; END IF;
  DROP FUNCTION public.payment_places(TEXT, UUID, UUID[], BOOLEAN, DATE);
  EXECUTE _new;
END $do$;
REVOKE ALL ON FUNCTION public.payment_places(TEXT, UUID, UUID[], BOOLEAN, DATE) FROM PUBLIC, anon, authenticated;
SELECT pg_temp.patch('public.payment_places(text, uuid, uuid[], boolean, date)', $a$CASE WHEN r.at = 'received' THEN m.out - m.lost ELSE 0 END, CASE WHEN r.at = 'handed' THEN m.out - m.lost ELSE 0 END,
         CASE WHEN r.at = 'waiting' THEN m.out - m.lost ELSE 0 END,$a$, $b$CASE WHEN r.at = 'received' THEN m.out - m.lost - m.rest_back ELSE 0 END, CASE WHEN r.at = 'handed' THEN m.out - m.lost - m.still - m.rest_back ELSE 0 END,
         CASE WHEN r.at = 'waiting' THEN m.out - m.lost - m.rest_back ELSE m.still END,$b$);
SELECT pg_temp.patch('public.payment_places(text, uuid, uuid[], boolean, date)', $a$    LEFT JOIN (SELECT DISTINCT COALESCE(n.payment_id, n.guest_support_id) AS source$a$,
  $b$    -- لا يُسأل إلا تحويلٌ فيه باقٍ لأسرةٍ سُلّم لها: مفتوحٌ زاد فيه نصيبٌ بعد تسليمه، أو باقٍ ينتظر أو تعذّر، أو عاد أو نقص.
    LEFT JOIN (SELECT y.id, y.still, y.back, y.gone FROM public.transfer_batches a CROSS JOIN LATERAL public.transfer_batch_split(a.id) y
                WHERE NOT _unsent AND a.received_on IS NOT NULL AND (_country IS NULL OR a.country_code = _country)
                  AND EXISTS (SELECT 1 FROM public.disbursements e WHERE e.batch_id = a.id AND e.handed_on IS NOT NULL AND (e.rest_state IS NOT NULL OR (a.closed_at IS NULL AND e.status = 'delivered')
                                OR EXISTS (SELECT 1 FROM public.transfer_returns n WHERE n.batch_id = a.id AND n.disbursement_id = e.id AND n.state = 'confirmed')))
                  AND (_sponsorships IS NULL OR a.id IN (SELECT n.batch_id FROM public.transfer_batch_lines n WHERE n.sponsorship_id = ANY (_sponsorships)))) ys ON ys.id = d.id
    LEFT JOIN (SELECT DISTINCT COALESCE(n.payment_id, n.guest_support_id) AS source$b$);
SELECT pg_temp.patch('public.payment_places(text, uuid, uuid[], boolean, date)', $a$THEN GREATEST(l.sent_amount - COALESCE(u.due, l.sent_amount), 0) ELSE 0 END AS lost) m1$a$,
  $b$THEN GREATEST(l.sent_amount - COALESCE(u.due, l.sent_amount), 0) ELSE 0 END + COALESCE(ys.gone, 0) AS lost, COALESCE(ys.still, 0) AS still, COALESCE(ys.back, 0) AS rest_back) m1$b$);

-- ما على الندوة للأطفال وغيرهم من هذا المال. و`rest_back` ما عاد من باقي نصيبٍ أخذت أسرتُه بعضه: في حسابنا ولم يُقرَّر أين يذهب. و`lost` ما عاد أقلَّ ممّا
-- خرج وتعود دفعته كاملة، فتزيده الندوة: لا ينزل عن الصفر.
DROP FUNCTION public.sponsorship_owed();
CREATE FUNCTION public.sponsorship_owed()
RETURNS TABLE (currency TEXT, children NUMERIC, promised NUMERIC, outside NUMERIC, fees NUMERIC, refunds NUMERIC, lost NUMERIC, rest_back NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET jit = off AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH p AS (SELECT x.currency AS cur,
               sum(CASE WHEN x.place = 'outside' THEN 0 ELSE x.free - x.draft END + x.in_batch + x.returned_short) AS children,
               sum(x.promised) AS promised, sum(CASE WHEN x.place = 'outside' THEN x.free - x.draft ELSE 0 END) AS outside,
               sum(x.settled_fee - x.fee) AS fees, sum(x.correction) AS refunds, sum(x.rest_back) AS rest
               FROM public.payment_places() x GROUP BY 1),
  g AS (SELECT upper(btrim(d.currency)) AS cur, sum(d.amount) AS gone FROM public.disbursements d WHERE d.status = 'returned' GROUP BY 1)
  SELECT p.cur, p.children, p.promised, p.outside, p.fees, p.refunds, COALESCE(g.gone, 0) + p.rest - COALESCE(b.came_back, 0), p.rest
    FROM p LEFT JOIN g ON g.cur = p.cur LEFT JOIN public.sponsorship_balance() b ON b.currency = p.cur;
END $$;
REVOKE ALL ON FUNCTION public.sponsorship_owed() FROM PUBLIC, anon, authenticated;
-- ويُقال للمديرين مرّةً لكلّ عائد: مالٌ في الحساب لا يُرسله شيءٌ من نفسه.
SELECT pg_temp.patch('public.transfer_unbatched_alerts_tick(integer)', $a$  -- وأشهرٌ لأطفالٍ انتقلوا صارت$a$, $b$  FOR _c IN
    SELECT b.country_code, k.name_ar, count(DISTINCT r.disbursement_id) AS waiting, array_agg(r.id) AS sources
      FROM public.transfer_returns r JOIN public.transfer_batches b ON b.id = r.batch_id JOIN public.disbursements d ON d.id = r.disbursement_id JOIN public.countries k ON k.code = b.country_code
     WHERE r.kind = 'return' AND r.state = 'confirmed' AND d.status <> 'returned' AND NOT EXISTS (SELECT 1 FROM public.transfer_audit a WHERE a.action = 'rest_back_alert' AND a.entity_id = r.id)
     GROUP BY b.country_code, k.name_ar ORDER BY b.country_code LIMIT GREATEST(1, LEAST(COALESCE(_limit, 200), 500))
  LOOP
    FOR _admin IN SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin' LOOP
      PERFORM public.notify(_admin, 'other', 'باقي نصيبٍ عاد إلى حساب الندوة',
        format('أخذت أسرٌ بعض أنصبتها وعاد باقيها إلى حساب الندوة. عددها في %s: %s. لا يُرسل هذا المال من نفسه. تجد مجموعه في التقرير.', _c.name_ar, _c.waiting),
        '/admin?tab=report', 'transfer_rest_back', NULL);
    END LOOP;
    INSERT INTO public.transfer_audit (action, entity, entity_id, country_code) SELECT 'rest_back_alert', 'return', s, _c.country_code FROM unnest(_c.sources) s;
    _n := _n + 1;
  END LOOP;
  -- وأشهرٌ لأطفالٍ انتقلوا صارت$b$);

-- الكافل: ما أُكّد أنه سُلّم يبقى مُسلَّماً عنده بيومه ومبلغه، ولو سُلّمت للأسرة زيادةٌ تنتظر التأكيد.
CREATE FUNCTION public.transfer_handed_before(_disbursement UUID) RETURNS TABLE (handed_on DATE, amount NUMERIC, currency TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT max(p.handed_on), sum(p.amount), min(p.currency) FROM public.transfer_handover_parts p WHERE p.disbursement_id = _disbursement AND p.confirmed_by IS NOT NULL
  HAVING count(*) > 0
$$;
CREATE OR REPLACE FUNCTION public.payment_transfer(_payment UUID, _guest UUID)
RETURNS TABLE (state TEXT, sent_on DATE, delivered_on DATE, handed_amount NUMERIC, handed_currency TEXT) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  -- ما سُلّم للأسرة حقّاً، لا ما أُرسل: قد يصل أقلّ منه.
  SELECT CASE WHEN d.status = 'delivered' OR h.amount IS NOT NULL THEN 'delivered' ELSE 'sent' END, d.transferred_on,
         CASE WHEN d.status = 'delivered' THEN GREATEST(d.handed_on, h.handed_on) ELSE h.handed_on END, CASE WHEN d.status = 'delivered' THEN d.handed_amount ELSE h.amount END,
         CASE WHEN d.status = 'delivered' THEN d.handed_currency ELSE h.currency END
    FROM public.disbursements d JOIN public.transfer_batches b ON b.id = d.batch_id LEFT JOIN LATERAL public.transfer_handed_before(d.id) h ON true
   WHERE (d.payment_id = _payment OR d.guest_support_id = _guest)
     AND d.status <> 'returned' AND public.transfer_country_open(b.country_code)
$$;
SELECT pg_temp.patch('public.sponsorship_month_transfer(uuid, date)', $a$    SELECT d.payment_id, d.guest_support_id, d.status, d.handed_on
      FROM public.disbursements d JOIN public.transfer_batches b ON b.id = d.batch_id
$a$, $b$    SELECT d.payment_id, d.guest_support_id, CASE WHEN h.amount IS NULL THEN d.status ELSE 'delivered' END AS status, CASE WHEN d.status = 'delivered' THEN GREATEST(d.handed_on, h.handed_on) ELSE COALESCE(h.handed_on, d.handed_on) END AS handed_on
      FROM public.disbursements d JOIN public.transfer_batches b ON b.id = d.batch_id
      LEFT JOIN LATERAL public.transfer_handed_before(d.id) h ON true
$b$);
-- وملفّ التحويلات: يومُ المبلغ كلّه آخرُ يومٍ سُلّم فيه، وفي عمودٍ وحده كلّ تسليمٍ بيومه ومبلغه ومن أكّده.
SELECT pg_temp.patch('public.admin_transfer_export(text, date, date)', $a$'handed_on', d.handed_on, 'handed_amount', d.handed_amount, 'handed_currency', d.handed_currency)$a$,
  $b$'handed_on', h.last, 'handed_amount', d.handed_amount, 'handed_currency', d.handed_currency, 'handed_parts', h.parts)$b$);
SELECT pg_temp.patch('public.admin_transfer_export(text, date, date)', $a$    LEFT JOIN LATERAL public.transfer_corrections(b.id) f$a$, $b$    LEFT JOIN LATERAL (SELECT max(q.on_day) AS last, string_agg(concat_ws(' ', q.on_day, q.amount, public.transfer_signature(q.confirmed_by)), '; ' ORDER BY q.on_day, q.n) AS parts FROM (
        SELECT p.handed_on AS on_day, p.amount, p.confirmed_by, p.part_no AS n FROM public.transfer_handover_parts p WHERE p.disbursement_id = d.id
        UNION ALL SELECT d.handed_on, d.handed_amount - COALESCE((SELECT sum(p.amount) FROM public.transfer_handover_parts p WHERE p.disbursement_id = d.id), 0), d.confirmed_by, 1000
         WHERE d.handed_on IS NOT NULL) q) h ON true
    LEFT JOIN LATERAL public.transfer_corrections(b.id) f$b$);
-- وكلّ عائدٍ بيومه ومبلغه ورقمه في كشف البنك: باقي نصيبٍ عاد ليس على صفّه يومٌ ولا رقم، فالصفّ مُسلَّم.
SELECT pg_temp.patch('public.admin_transfer_export(text, date, date)', $a$'returned_on', d.returned_on, 'returned_ref', d.returned_ref,$a$,
  $b$'returned_on', COALESCE(d.returned_on, y.last), 'returned_ref', COALESCE(d.returned_ref, y.refs), 'returned_parts', y.parts,$b$);
SELECT pg_temp.patch('public.admin_transfer_export(text, date, date)', $a$max(r.currency) AS cur FROM public.transfer_returns r$a$,
  $b$max(r.currency) AS cur, max(r.returned_on) FILTER (WHERE r.kind = 'return') AS last, string_agg(btrim(r.bank_ref), '; ' ORDER BY r.returned_on, r.id) AS refs,
                              string_agg(concat_ws(' ', r.returned_on, r.amount, btrim(r.bank_ref)), '; ' ORDER BY r.returned_on, r.id) FILTER (WHERE r.kind = 'return') AS parts FROM public.transfer_returns r$b$);

-- ═══════════════════════════════════════════════════════════════
-- ٩) مالٌ محتجز خرج في تحويل، أو عاد من تحويلٍ أُلغي: يُعاد السؤال عنه في لحظته
-- ═══════════════════════════════════════════════════════════════
-- عودته من الجهة في `transfer_close_check` من قبل. والاعتماد والإعادة إلى المسوّدة لا يغيّران ما لم يُرسل.
CREATE FUNCTION public.transfer_hold_touch(_batch UUID) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _ids UUID[] := ARRAY(SELECT DISTINCT l.sponsorship_id FROM public.transfer_batch_lines l WHERE l.batch_id = _batch);
BEGIN
  PERFORM public.charge_hold_touch(_ids);
  -- خرج كلّ ما كان يُسأل عنه: يُغلق السؤال كما يُغلقه الدور، فلا يُدعى أحدٌ إلى مالٍ لم يبقَ.
  IF EXISTS (SELECT 1 FROM public.money_issues m WHERE m.sponsorship_id = ANY (_ids) AND m.kind = 'charge_held_month' AND m.status = 'open') THEN
    UPDATE public.money_issues m SET status = 'resolved', resolved_at = now(), resolution_note = 'لم يبقَ فيها مالٌ ينتظر قراراً'
     WHERE m.sponsorship_id = ANY (_ids) AND m.kind = 'charge_held_month' AND m.status = 'open'
       AND m.sponsorship_id NOT IN (SELECT u.sponsorship_id FROM public.sponsorships_unsent(_ids) u);
  END IF;
END $$;
SELECT pg_temp.patch('public.transfer_batch_record(uuid, text, numeric, date, text)', $a$  SELECT count(*) INTO _c FROM public.transfer_corrections(_batch);
$a$, $b$  PERFORM public.transfer_hold_touch(_batch);
  SELECT count(*) INTO _c FROM public.transfer_corrections(_batch);
$b$);
SELECT pg_temp.patch('public.transfer_batch_cancel(uuid, text)', $a$  UPDATE public.transfer_batches SET status = 'cancelled'$a$, $b$  PERFORM public.transfer_lock_lines(_batch);
  UPDATE public.transfer_batches SET status = 'cancelled'$b$);
SELECT pg_temp.patch('public.transfer_batch_cancel(uuid, text)', $a$  PERFORM public.transfer_log('cancel'$a$, $b$  PERFORM public.transfer_hold_touch(_batch);
  PERFORM public.transfer_log('cancel'$b$);
-- وما خرج منه إلى سجلّ الدعم كذلك: اعتمادُ الصرف يُنقص السؤال المفتوح في لحظته كما يزيده الإلغاء.
DROP TRIGGER trg_refund_due_amount ON public.fund_allocations;
CREATE TRIGGER trg_refund_due_amount AFTER UPDATE OF voided_at, status ON public.fund_allocations
  FOR EACH ROW WHEN ((NEW.voided_at IS NOT NULL AND OLD.voided_at IS NULL) OR (NEW.status = 'approved' AND OLD.status = 'draft')) EXECUTE FUNCTION public.refund_due_amount_follows();

REVOKE ALL ON FUNCTION public.transfer_waits(UUID), public.transfer_batch_used(UUID, UUID), public.transfer_batch_shares(UUID, TEXT), public.transfer_amount_text(NUMERIC, TEXT),
  public.transfer_can_accept(UUID), public.transfer_accept_tell(UUID, BOOLEAN), public.transfer_ask_again(UUID, TEXT), public.transfer_over_gone(UUID),
  public.transfer_tell_owner(UUID, TEXT, TEXT, TEXT), public.transfer_handover_write(UUID, DATE, NUMERIC, TEXT, TEXT, BOOLEAN), public.transfer_handover_undo(UUID),
  public.transfer_rows(UUID), public.transfer_batch_turn(public.transfer_batches), public.transfer_remainder(UUID), public.transfer_handed_before(UUID), public.transfer_hold_touch(UUID),
  public.transfer_child_left(UUID, BOOLEAN), public.transfer_batch_split(UUID),
  public.org_batch_late(UUID, DATE, NUMERIC), public.org_add_handover(UUID, DATE, NUMERIC, TEXT, TEXT), public.org_undo_handover(UUID), public.org_rest_problem(UUID, TEXT),
  public.transfer_asks(UUID), public.transfer_received_accept(UUID, TEXT, TEXT), public.transfer_confirm_delivery(UUID, TEXT, NUMERIC, DATE),
  public.transfer_shortfall_propose(UUID, TEXT, NUMERIC), public.transfer_remainder_propose(UUID, DATE, TEXT, TEXT, NUMERIC),
  public.transfer_slip_open_part(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.org_batch_late(UUID, DATE, NUMERIC), public.org_add_handover(UUID, DATE, NUMERIC, TEXT, TEXT), public.org_undo_handover(UUID),
  public.org_rest_problem(UUID, TEXT), public.transfer_received_accept(UUID, TEXT, TEXT), public.transfer_confirm_delivery(UUID, TEXT, NUMERIC, DATE),
  public.transfer_shortfall_propose(UUID, TEXT, NUMERIC), public.transfer_remainder_propose(UUID, DATE, TEXT, TEXT, NUMERIC),
  public.transfer_slip_open_part(UUID) TO authenticated;

-- تحويلٌ أُغلق وفيه طفلٌ غادر كانت أسرتُه «تُنتظر»: يُفتح ليُسجَّل ما عاد من نصيبه أو نقصه.
SELECT public.transfer_close_check(b.id) FROM public.transfer_batches b WHERE b.closed_at IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.disbursements d WHERE d.batch_id = b.id AND d.status = 'transferred' AND d.handover_problem = 'child_left');

DROP FUNCTION pg_temp.patch(REGPROCEDURE, TEXT, TEXT);
