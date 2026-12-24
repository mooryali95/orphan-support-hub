-- إيقاف الخصم: كفالةٌ مالها محتجز لا يُخصم لها شهرٌ آخر.
-- The provider pauses the next charge of a held sponsorship; only its sponsor brings it back.
--
-- ▸ الحجز: تجميد الطفل، أو حجزٌ حيّ عليه أو على جهته أو على دفعةٍ من هذه الكفالة. ووعد الردّ
--   (`refund_due`) ليس حجزاً: هو مالٌ خرج من الكفالة إلى صاحبه.
-- ▸ الطلب قبل الخصم التالي بثلاثة أيام، فالحجز القصير لا يزعج أحداً. وفوراً لبطاقةٍ متعثّرة (يعيد
--   المزوّد المحاولة متى شاء) أو لموعدٍ لا نعرفه.
-- ▸ إيقافٌ فقط، لا إلغاء: مزوّدٌ لا يوقف أو يرفض ثلاثاً يصير بنداً للإدارة، ولا يُقال للكافل شيء،
--   فلم يتوقّف شيء.
-- ▸ يعود الخصم بضغطة صاحب الكفالة وحده. وما خُصم بعد أن طلبنا الإيقاف خطأٌ منّا: يُقيَّد ويُردّ. وما
--   خُصم قبله ووصل خبره بعده شهرٌ عاديّ محتجز كغيره.
-- ▸ طلبٌ لم يُعرف جوابه لا يُنسى: يُسأل المزوّد عن حال الاشتراك حتى يُعرف، ولا يُغلق صفّه قبلها.
-- ▸ لا يعرف الإيقافَ إلا الكافل والإدارة (`quiet-holds-verification.sql`).

-- ═══════════════════════════════════════════════════════════════
-- ١) الجدول
-- ═══════════════════════════════════════════════════════════════
-- stopping: طُلب ولم يؤكّده المزوّد · stopped: أكّده · released: رُفع الحجز وينتظر الكافل ·
-- restarted: تابع · ended: انتهت الكفالة، أو رُفع الحجز قبل أن يتوقّف شيء.
CREATE TABLE public.transfer_charge_stops (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sponsorship_id           UUID NOT NULL REFERENCES public.sponsorships(id) ON DELETE CASCADE,
  provider                 TEXT NOT NULL,
  provider_subscription_id TEXT NOT NULL,
  state                    TEXT NOT NULL DEFAULT 'stopping'
                             CHECK (state IN ('stopping', 'stopped', 'released', 'restarted', 'ended')),
  attempts                 SMALLINT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  error                    TEXT CHECK (length(error) <= 500),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  asked_at                 TIMESTAMPTZ,  -- آخر طلب إيقافٍ خرج إلى المزوّد
  wrong_from               TIMESTAMPTZ,  -- أوّل طلب إيقافٍ لم يوافق الكافل بعده على العودة: ما خُصم منذه خطأ
  unanswered               TEXT CHECK (unanswered IN ('pause', 'resume')),  -- طلبٌ خرج ولا نعرف أنُفّذ أم لا
  stopped_at               TIMESTAMPTZ,  -- أوّل تأكيد: من هنا قيل للكافل إنّ الخصم توقّف
  released_at              TIMESTAMPTZ,
  resume_asked_at          TIMESTAMPTZ,  -- ضغط «تابع الكفالة»: موافقته، ولا يعود الخصم بغيرها
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ck_charge_stop_confirmed CHECK (state NOT IN ('stopped', 'released', 'restarted') OR stopped_at IS NOT NULL),
  CONSTRAINT ck_charge_stop_consent CHECK (state <> 'restarted' OR resume_asked_at IS NOT NULL)
);
CREATE UNIQUE INDEX uq_transfer_charge_stop_live ON public.transfer_charge_stops (sponsorship_id)
  WHERE state NOT IN ('restarted', 'ended');
CREATE INDEX idx_transfer_charge_stop_sponsorship ON public.transfer_charge_stops (sponsorship_id, created_at DESC);
ALTER TABLE public.transfer_charge_stops ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.transfer_charge_stops FROM PUBLIC, anon, authenticated;

-- كلّ حالٍ جديدة سطرٌ في سجلّ التحويل، بلا سبب.
CREATE FUNCTION public.transfer_charge_stop_log() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.state <> OLD.state THEN
    PERFORM public.transfer_log('charge_' || NEW.state, 'charge_stop', NEW.id, NULL, NULL,
      jsonb_build_object('sponsorship_id', NEW.sponsorship_id));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER transfer_charge_stop_log AFTER INSERT OR UPDATE ON public.transfer_charge_stops
  FOR EACH ROW EXECUTE FUNCTION public.transfer_charge_stop_log();

ALTER TABLE public.money_issues DROP CONSTRAINT money_issues_kind_check;
ALTER TABLE public.money_issues ADD CONSTRAINT money_issues_kind_check CHECK (kind IN (
  'charge_after_end', 'currency_mismatch', 'amount_mismatch', 'provider_cancel_failed', 'child_exit',
  'refund_unmatched', 'dispute_unmatched', 'payment_disputed', 'payment_refunded',
  'refund_due', 'charge_held_month', 'charge_stop_failed', 'charge_resume_failed', 'guest_extra_charge', 'event_unapplied', 'second_subscription'));

-- ═══════════════════════════════════════════════════════════════
-- ٢) أمحتجزٌ مالها؟ أموقوفٌ خصمها؟
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.transfer_charge_stop_days() RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT 3 $$;

-- كلّ حجزٍ قائم على كلّ كفالة، يبدأ من المحتجز لا من الكفالات: الدور يقرأه مرّةً للجميع. وحجزُ دفعةٍ
-- رُدّت لم يعد يحجز شيئاً.
CREATE VIEW public.sponsorship_holds WITH (security_invoker = true) AS
  SELECT s.id AS sponsorship_id, f.frozen_at AS at
    FROM public.orphan_freezes f JOIN public.sponsorships s ON s.orphan_id = f.orphan_id
  UNION ALL
  SELECT s.id, e.created_at FROM public.transfer_exclusions e JOIN public.sponsorships s ON s.orphan_id = e.orphan_id
   WHERE e.lifted_at IS NULL AND e.reason <> 'refund_due'
  UNION ALL
  SELECT s.id, e.created_at FROM public.transfer_exclusions e JOIN public.orphans o ON o.org_id = e.org_id
    JOIN public.sponsorships s ON s.orphan_id = o.id
   WHERE e.lifted_at IS NULL AND e.reason <> 'refund_due'
  UNION ALL
  SELECT p.sponsorship_id, e.created_at FROM public.transfer_exclusions e JOIN public.sponsorship_payments p ON p.id = e.payment_id
   WHERE e.lifted_at IS NULL AND e.reason <> 'refund_due' AND p.status = 'paid'
  UNION ALL
  SELECT g.sponsorship_id, e.created_at FROM public.transfer_exclusions e JOIN public.guest_supports g ON g.id = e.guest_support_id
   WHERE e.lifted_at IS NULL AND e.reason <> 'refund_due' AND g.status = 'claimed' AND g.sponsorship_id IS NOT NULL;
REVOKE ALL ON public.sponsorship_holds FROM PUBLIC, anon, authenticated;

-- أقدم حجزٍ قائم، أو فراغ.
CREATE FUNCTION public.sponsorship_held_since(_sponsorship UUID) RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT min(h.at) FROM public.sponsorship_holds h WHERE h.sponsorship_id = _sponsorship
$$;
CREATE FUNCTION public.sponsorship_money_held(_sponsorship UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.sponsorship_held_since(_sponsorship) IS NOT NULL
$$;

CREATE FUNCTION public.sponsorship_stop_live(_sponsorship UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.transfer_charge_stops t
                  WHERE t.sponsorship_id = _sponsorship AND t.state NOT IN ('restarted', 'ended'))
$$;
-- كفالةٌ قائمة لصاحبها: جارية، أو أوقفنا نحن خصمها (ولو طلب إنهاءها بعد ذلك، إلى موعد النهاية).
-- وما أوقفه صاحبها أو المزوّد حكمه كما كان.
CREATE FUNCTION public.sponsorship_runs(_sponsorship UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.id = _sponsorship AND (s.status = 'active' OR (s.status = 'paused'
                  AND EXISTS (SELECT 1 FROM public.transfer_charge_stops t WHERE t.sponsorship_id = s.id
                               AND (t.state NOT IN ('restarted', 'ended')
                                    OR (t.state = 'ended' AND t.stopped_at IS NOT NULL AND s.cancel_effective_at IS NOT NULL))))))
$$;

-- أوقفنا خصمها ولم يضغط صاحبها «تابع الكفالة»؟
CREATE OR REPLACE FUNCTION public.sponsorship_charge_stopped(_sponsorship UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.transfer_charge_stops t
                  WHERE t.sponsorship_id = _sponsorship AND t.state NOT IN ('restarted', 'ended')
                    AND NOT (t.state = 'released' AND t.resume_asked_at IS NOT NULL));
$fn$;

-- ما معنى خصمٍ وقع في هذا الوقت؟ فراغ: لا إيقاف. mistake: خُصم بعد أن طلبنا الإيقاف. consented: بعد
-- ضغطة صاحبه. before: خُصم قبلهما ووصل خبره متأخّراً، فهو شهرٌ عاديّ لا يغيّر حال الإيقاف. وانتهاءُ الكفالة قبل أن يصل خبرُه
-- لا يجعله صواباً: إيقافٌ أنهاه انتهاؤها هذا يُحكم به كذلك.
CREATE FUNCTION public.charge_stop_verdict(_sponsorship UUID, _at TIMESTAMPTZ) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN t.state = 'ended' THEN CASE WHEN _at >= t.wrong_from AND (t.resume_asked_at IS NULL OR _at < t.resume_asked_at) THEN 'mistake' END
              WHEN t.state = 'released' AND t.resume_asked_at IS NOT NULL
              THEN CASE WHEN _at >= t.resume_asked_at THEN 'consented' ELSE 'before' END
              WHEN _at >= t.wrong_from THEN 'mistake' ELSE 'before' END
    FROM public.transfer_charge_stops t JOIN public.sponsorships s ON s.id = t.sponsorship_id
   WHERE t.sponsorship_id = _sponsorship AND t.state <> 'restarted'
     AND (t.state <> 'ended' OR t.updated_at >= COALESCE(s.cancel_requested_at, s.ended_at))
   ORDER BY t.state = 'ended', t.created_at DESC LIMIT 1
$$;

-- ═══════════════════════════════════════════════════════════════
-- ٣) تغيّر الحال
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.charge_issue_resolve(_sponsorship UUID, _kinds TEXT[], _note TEXT) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.money_issues SET status = 'resolved', resolved_at = now(), resolution_note = _note
   WHERE sponsorship_id = _sponsorship AND kind = ANY (_kinds) AND status = 'open'
$$;

-- أكّد المزوّد الإيقاف: بجوابه لطلبنا أو بحدثه، ولو سبق الحدثُ طلبنا. وصفٌّ أُغلق وطلبُه خرج من قبل:
-- توقّف الخصم فعلاً، فلا يعود إلا بضغطة صاحبه. وما أوقفه صاحبه بنفسه ليس من هذا.
CREATE FUNCTION public.charge_stop_confirmed(_sponsorship UUID) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s public.sponsorships; _t public.transfer_charge_stops;
BEGIN
  SELECT * INTO _s FROM public.sponsorship_lock(_sponsorship);
  IF NOT FOUND OR _s.status NOT IN ('active', 'paused') OR _s.cancel_effective_at IS NOT NULL THEN RETURN; END IF;
  SELECT * INTO _t FROM public.transfer_charge_stops WHERE sponsorship_id = _sponsorship
   ORDER BY state IN ('restarted', 'ended'), created_at DESC, id LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR NOT (_t.state = 'stopping' OR (_t.state = 'ended' AND _t.asked_at IS NOT NULL AND _s.status = 'active')) THEN RETURN; END IF;
  UPDATE public.transfer_charge_stops
     SET state = CASE _t.state WHEN 'stopping' THEN 'stopped' ELSE 'released' END,
         stopped_at = COALESCE(stopped_at, now()), wrong_from = COALESCE(wrong_from, now()),
         unanswered = NULL, attempts = 0, error = NULL, updated_at = now(),
         released_at = CASE WHEN _t.state = 'ended' THEN now() END
   WHERE id = _t.id;
  UPDATE public.sponsorships SET status = 'paused', paused_until = NULL WHERE id = _sponsorship AND status = 'active';
  PERFORM public.charge_issue_resolve(_sponsorship, ARRAY['charge_stop_failed'], 'أوقف المزوّد الخصم');
END $$;

-- الاشتراك جارٍ لدى المزوّد من جديد. بموافقة الكافل تعود كفالته، وبغيرها يُطلب إيقافه ثانيةً.
CREATE FUNCTION public.charge_stop_resumed(_sponsorship UUID) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.transfer_charge_stops;
BEGIN
  PERFORM public.sponsorship_lock(_sponsorship);
  SELECT * INTO _t FROM public.transfer_charge_stops
   WHERE sponsorship_id = _sponsorship AND state NOT IN ('restarted', 'ended') FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF _t.state = 'released' AND _t.resume_asked_at IS NOT NULL THEN
    UPDATE public.transfer_charge_stops
       SET state = 'restarted', unanswered = NULL, attempts = 0, error = NULL, updated_at = now() WHERE id = _t.id;
    UPDATE public.sponsorships SET status = 'active', paused_until = NULL WHERE id = _sponsorship AND status = 'paused';
    -- موعدٌ مضى والاشتراك موقوف لا يصف الخصم التالي.
    UPDATE public.sponsorship_billing SET next_charge_on = NULL, updated_at = now()
     WHERE sponsorship_id = _sponsorship AND next_charge_on <= now();
    PERFORM public.charge_issue_resolve(_sponsorship, ARRAY['charge_resume_failed'], 'عاد الخصم الشهري');
    RETURN 'restarted';
  ELSIF _t.state IN ('stopped', 'released') THEN
    UPDATE public.transfer_charge_stops
       SET state = 'stopping', attempts = 0, error = NULL, asked_at = NULL, unanswered = NULL,
           released_at = NULL, resume_asked_at = NULL, updated_at = now()
     WHERE id = _t.id;
    RETURN 'stopping';
  END IF;
  RETURN _t.state;
END $$;

-- نهاية الكفالة أو طلب إنهائها ينهي إيقافها: لا يُستأنف اشتراكٌ يُلغى، ولا يُطلب إيقافه.
CREATE FUNCTION public.charge_stop_follows_end() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.transfer_charge_stops SET state = 'ended', updated_at = now()
   WHERE sponsorship_id = NEW.id AND state NOT IN ('restarted', 'ended');
  PERFORM public.charge_issue_resolve(NEW.id, ARRAY['charge_stop_failed', 'charge_resume_failed'], 'انتهت الكفالة أو طُلب إنهاؤها');
  RETURN NULL;
END $$;
CREATE TRIGGER trg_charge_stop_follows_end AFTER UPDATE OF status, cancel_effective_at ON public.sponsorships
  FOR EACH ROW WHEN ((NEW.status IN ('cancelled', 'completed') AND OLD.status NOT IN ('cancelled', 'completed'))
                     OR (NEW.cancel_effective_at IS NOT NULL AND OLD.cancel_effective_at IS NULL))
  EXECUTE FUNCTION public.charge_stop_follows_end();

-- ═══════════════════════════════════════════════════════════════
-- ٤) وعدُ الردّ: حجزٌ على الدفعة وبندٌ لمن يردّها، معاً
-- ═══════════════════════════════════════════════════════════════
-- المحوّلات لا تردّ: يردّ إنسانٌ من لوحة المزوّد، ويُغلق حدثُ الردّ البند. بندٌ لكلّ دفعة بعملتها، بما لم يُنفق منها
-- في سجلّ الدعم: ما اعتُمد هناك أُنفق، فلا يُوعد بردّه.
CREATE FUNCTION public.refund_due_open(_sponsorship UUID, _kind TEXT, _source UUID, _mistake BOOLEAN DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _x RECORD;
BEGIN
  SELECT x.orphan_id, x.paid - x.refunded - x.in_fund AS amount, x.currency, x.month,
         COALESCE(p.provider, g.provider, 'unknown') AS provider,
         COALESCE(p.provider_payment_id, p.provider_ref, g.provider_payment_id) AS ref
    INTO STRICT _x
    FROM public.payment_places(NULL, NULL, ARRAY[_sponsorship]) x
    LEFT JOIN public.sponsorship_payments p ON x.kind = 'payment' AND p.id = x.source_id
    LEFT JOIN public.guest_supports g ON x.kind = 'guest_support' AND g.id = x.source_id
   WHERE x.kind = _kind AND x.source_id = _source;
  INSERT INTO public.transfer_exclusions (payment_id, guest_support_id, reason, note, created_by, mistake)
  VALUES (CASE _kind WHEN 'payment' THEN _source END, CASE _kind WHEN 'guest_support' THEN _source END,
          'refund_due', 'يُردّ هذا المبلغ إلى صاحبه', auth.uid(), _mistake)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.money_issues (kind, sponsorship_id, orphan_id, amount, currency, provider, provider_payment_id, detail)
  VALUES ('refund_due', _sponsorship, _x.orphan_id, _x.amount, _x.currency, _x.provider, _x.ref,
          jsonb_build_object('source', _kind, 'source_id', _source, 'month', to_char(_x.month, 'YYYY-MM')))
  ON CONFLICT (provider, provider_payment_id, kind) WHERE provider_payment_id IS NOT NULL
    DO UPDATE SET status = 'open', amount = EXCLUDED.amount, resolved_at = NULL, resolved_by = NULL, resolution_note = NULL;
END $$;

-- البند مفتوحٌ ما دام الوعد قائماً: يُغلقه حدث الردّ (`transfer_refund_settled`) أو قرارٌ غيّر الوعد بسبب. وما رُفع وعدُه بلا ردٍّ
-- عاد مالاً ينتظر، فيُسأل عنه الآن إن كان لن يصل من نفسه.
CREATE FUNCTION public.refund_due_issue_follows() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.money_issues SET status = 'resolved', resolved_at = now(), resolved_by = NEW.lifted_by, resolution_note = NEW.lift_reason
   WHERE kind = 'refund_due' AND status = 'open' AND detail->>'source_id' = COALESCE(NEW.payment_id, NEW.guest_support_id)::text;
  PERFORM public.charge_hold_touch(ARRAY(SELECT v.sponsorship_id FROM public.paid_sums v WHERE v.source_id = COALESCE(NEW.payment_id, NEW.guest_support_id)));
  RETURN NULL;
END $$;
CREATE TRIGGER trg_refund_due_issue_follows AFTER UPDATE OF lifted_at ON public.transfer_exclusions
  FOR EACH ROW WHEN (NEW.reason = 'refund_due' AND OLD.lifted_at IS NULL AND NEW.lifted_at IS NOT NULL)
  EXECUTE FUNCTION public.refund_due_issue_follows();
CREATE INDEX idx_money_issues_refund_due ON public.money_issues ((detail->>'source_id')) WHERE kind = 'refund_due';

-- نازع صاحبها الدفعة لدى بنكه: عاد إليه المال من هناك، فلا يُطلب ردّه مرّةً ثانية. ويبقى الوعد والحجز،
-- فإن كسبنا المنازعة عاد البند بما بقي.
CREATE FUNCTION public.refund_due_follows_dispute() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status::text = 'disputed' THEN
    UPDATE public.money_issues SET status = 'resolved', resolved_at = now(), resolved_by = NULL,
           resolution_note = 'نازع صاحبها الدفعة لدى بنكه: لا تُرد مرّةً ثانية. يعود البند إن كسبنا المنازعة'
     WHERE kind = 'refund_due' AND status = 'open' AND detail->>'source_id' = NEW.id::text;
  ELSIF EXISTS (SELECT 1 FROM public.transfer_exclusions e WHERE e.reason = 'refund_due' AND e.lifted_at IS NULL
                 AND NEW.id IN (e.payment_id, e.guest_support_id)) THEN
    UPDATE public.money_issues SET status = 'open', resolved_at = NULL, resolution_note = NULL
     WHERE kind = 'refund_due' AND detail->>'source_id' = NEW.id::text;
    PERFORM public.refund_due_sync(NEW.id);
  ELSE
    PERFORM public.charge_hold_touch(ARRAY[NEW.sponsorship_id]);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_refund_due_dispute AFTER UPDATE OF status ON public.sponsorship_payments
  FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status AND 'disputed' IN (OLD.status, NEW.status) AND NEW.status <> 'refunded')
  EXECUTE FUNCTION public.refund_due_follows_dispute();
CREATE TRIGGER trg_refund_due_dispute AFTER UPDATE OF status ON public.guest_supports
  FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status AND 'disputed' IN (OLD.status, NEW.status) AND NEW.status <> 'refunded')
  EXECUTE FUNCTION public.refund_due_follows_dispute();

-- سطرٌ واحد لكلّ خصمٍ ما كان ينبغي أن يقع: بعد أن طلبنا الإيقاف، أو بعد أن انتهت الكفالة. وما وصل خبرُه متأخّراً يسمّي شهرَه.
CREATE FUNCTION public.charge_mistake_notice(_sponsorship UUID, _amount NUMERIC, _currency TEXT, _at TIMESTAMPTZ, _month DATE)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s public.sponsorships;
BEGIN
  SELECT * INTO STRICT _s FROM public.sponsorships WHERE id = _sponsorship;
  PERFORM public.notify(_s.sponsor_id, 'other',
    'خُصم من بطاقتك بالخطأ',
    'خُصم ' || public.notice_amount(_amount, _currency) || ' من بطاقتك لكفالتك'
      || CASE WHEN _at < now() - interval '3 days' THEN ' عن شهر ' || public.notice_month(COALESCE(_month, public.cc_local_day(_at))) ELSE '' END
      || '، وكان ينبغي ألا يُخصم. سنرده إليك، ولا شيء مطلوب منك.',
    '/sponsorships/' || _sponsorship, 'sponsorship_charge_mistake', _sponsorship);
END $$;
REVOKE ALL ON FUNCTION public.charge_mistake_notice(UUID, NUMERIC, TEXT, TIMESTAMPTZ, DATE) FROM PUBLIC, anon, authenticated;

-- خصمٌ وقع بعد أن طلبنا الإيقاف: قُيّد، ويُردّ، ويُقال لصاحبه سطرٌ صادق بلا سبب، ويُطلب الإيقاف ثانيةً.
CREATE FUNCTION public.charge_stop_mistake(_sponsorship UUID, _payment UUID) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _p public.sponsorship_payments;
BEGIN
  SELECT * INTO STRICT _p FROM public.sponsorship_payments WHERE id = _payment;
  PERFORM public.refund_due_open(_sponsorship, 'payment', _payment, true);
  PERFORM public.charge_stop_resumed(_sponsorship);
  PERFORM public.charge_mistake_notice(_sponsorship, _p.amount, _p.currency, _p.paid_at, _p.period_start);
END $$;

-- مبلغ البند ما بقي على ردّه، كما يقوله `payment_places`: ردُّ نصفه من لوحة المزوّد يُنقصه، وإلغاءُ تخصيصٍ يزيده.
-- ويُحسب بعد أن يُمسك البند، في قراءةٍ جديدة: حدثان معاً لا يكتب ثانيهما ما رآه قبل أوّلهما.
CREATE FUNCTION public.refund_due_sync(_source UUID) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID; _due NUMERIC;
BEGIN
  SELECT m.id INTO _id FROM public.money_issues m
   WHERE m.kind = 'refund_due' AND m.status = 'open' AND m.detail->>'source_id' = _source::text FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT x.promised INTO _due FROM public.payment_places(NULL, NULL, ARRAY(SELECT v.sponsorship_id FROM public.paid_sums v WHERE v.source_id = _source)) x
   WHERE x.source_id = _source;
  UPDATE public.money_issues SET amount = _due WHERE id = _id AND _due > 0 AND amount IS DISTINCT FROM _due;
END $$;
-- كلُّ بندِ ردٍّ مفتوحٍ اختلف مبلغه عمّا يقوله `payment_places` يُصحَّح كلّ ساعة، أيّاً كان ما غيّره.
CREATE FUNCTION public.refund_due_sync_all() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r RECORD; _n INTEGER := 0;
BEGIN
  FOR _r IN WITH m AS MATERIALIZED (SELECT i.sponsorship_id, i.detail->>'source_id' AS source, i.amount FROM public.money_issues i
                                     WHERE i.kind = 'refund_due' AND i.status = 'open')
            SELECT x.source_id, x.sponsorship_id FROM public.payment_places(NULL, NULL, ARRAY(SELECT DISTINCT m.sponsorship_id FROM m), true) x
              JOIN m ON m.source = x.source_id::text WHERE x.promised > 0 AND x.promised IS DISTINCT FROM m.amount ORDER BY 1 LOOP
    PERFORM 1 FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id WHERE s.id = _r.sponsorship_id FOR NO KEY UPDATE OF o, s SKIP LOCKED;
    CONTINUE WHEN NOT FOUND;
    PERFORM public.refund_due_sync(_r.source_id);
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;
CREATE FUNCTION public.refund_due_amount_follows() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME <> 'fund_allocations' THEN PERFORM public.refund_due_sync(NEW.id);
  -- وما عاد من سجلّ الدعم إلى كفالةٍ لن يصل مالها يُسأل عنه الآن، أو يُردّ إن قُرّر الردّ.
  ELSIF NEW.source_kind = 'sponsorship' THEN
    PERFORM public.refund_due_sync(i.payment_id) FROM public.fund_allocation_parts i WHERE i.allocation_id = NEW.id;
    PERFORM public.charge_hold_touch(ARRAY[NEW.source_id]);
  ELSE
    PERFORM public.refund_due_sync(g.id), public.charge_hold_touch(ARRAY[g.sponsorship_id]) FROM public.guest_supports g
      WHERE g.sponsorship_id IS NOT NULL AND NEW.source_id = CASE NEW.source_kind WHEN 'pledge' THEN g.pledge_id ELSE g.id END;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_refund_due_amount AFTER UPDATE OF voided_at ON public.fund_allocations
  FOR EACH ROW WHEN (NEW.voided_at IS NOT NULL AND OLD.voided_at IS NULL) EXECUTE FUNCTION public.refund_due_amount_follows();
CREATE TRIGGER trg_refund_due_amount AFTER UPDATE OF refunded_amount ON public.sponsorship_payments
  FOR EACH ROW WHEN (NEW.refunded_amount > OLD.refunded_amount) EXECUTE FUNCTION public.refund_due_amount_follows();
CREATE TRIGGER trg_refund_due_amount AFTER UPDATE OF refunded_amount ON public.guest_supports
  FOR EACH ROW WHEN (NEW.refunded_amount > OLD.refunded_amount) EXECUTE FUNCTION public.refund_due_amount_follows();

-- ═══════════════════════════════════════════════════════════════
-- ٥) الدور كلّ ساعة، والطابور إلى المزوّد
-- ═══════════════════════════════════════════════════════════════
-- ما دفعه لهذه الكفالات ولم يخرج: ما يُقرَّر فيه أيُنتظر أم يُردّ. ما قبل شهر البدء سُوّي خارج النظام، وما اعتُمد في سجلّ
-- الدعم أُنفق من هناك فلا يُعدّ ولا يُردّ، ومسوّدتُه لا تُخفي شيئاً، وما وُعد بردّه له بندُه. وشهرٌ لا يُعرف أسُوّي عند جهة
-- الطفل الأولى أم لا (`undecided`) منه: يُذكر وحده، ولا يُردّ شيءٌ من الكفالة حتى يُقال. وما دامت جهة الطفل اليوم بلا إعدادٍ
-- فما لا يُعرف لا يُسأل عنه ولا يُوعد به: أشهرٌ سُوّيت باليد منذ سنين ليست مالاً ينتظر. تُقرأ المصادر مرّةً مهما كثرت.
-- وكفالةٌ أُعيد سؤالُ قرارها (`refund_asked_again`) يُذكر فيها ما وُعد بردّه بذلك القرار أيضاً (`promised`): هو ما يُسأل عنه.
-- وخصمٌ أخذناه بالخطأ (`mistake`) لا يُذكر أبداً: لا قرار فيه، ويُنهيه ردُّه.
CREATE VIEW public.refund_asked_again WITH (security_invoker = true) AS
  SELECT m.sponsorship_id FROM public.money_issues m WHERE m.kind = 'charge_held_month' AND m.status = 'open' AND m.detail ? 'again';
REVOKE ALL ON public.refund_asked_again FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.sponsorships_unsent(_ids UUID[])
RETURNS TABLE (sponsorship_id UUID, kind TEXT, source_id UUID, month DATE, amount NUMERIC, currency TEXT, in_open_batch BOOLEAN, undecided BOOLEAN,
               promised BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.sponsorship_id, x.kind, x.source_id, x.month, x.paid - x.refunded - x.in_fund, x.currency, x.batch_id IS NOT NULL,
         x.undecided AND x.promised = 0, x.promised > 0
    FROM public.payment_places(NULL, NULL, COALESCE(_ids, '{}'), true) x
   WHERE x.state = 'paid' AND NOT x.outside AND NOT (x.undecided AND x.setting_id IS NULL AND x.promised = 0)
     AND (x.promised = 0 OR (x.sponsorship_id IN (SELECT a.sponsorship_id FROM public.refund_asked_again a)
                             AND NOT EXISTS (SELECT 1 FROM public.transfer_exclusions e WHERE e.payment_id = x.source_id AND e.mistake AND e.lifted_at IS NULL)))
     AND x.returned_short = 0 AND x.paid - x.refunded - x.in_fund > 0
$$;
CREATE FUNCTION public.sponsorship_unsent(_sponsorship UUID)
RETURNS TABLE (kind TEXT, source_id UUID, month DATE, amount NUMERIC, currency TEXT, in_open_batch BOOLEAN, undecided BOOLEAN, promised BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.kind, u.source_id, u.month, u.amount, u.currency, u.in_open_batch, u.undecided, u.promised FROM public.sponsorships_unsent(ARRAY[_sponsorship]) u
$$;

-- الحال وحدها: ما رُفع حجزه أو عاد، ثم ما يُطلب إيقافه. بند الشهر في نداءٍ آخر، فلا يُسقط أحدهما الآخر.
CREATE FUNCTION public.transfer_charge_stop_tick(_limit INTEGER DEFAULT 1000) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _r RECORD; _t public.transfer_charge_stops; _held BOOLEAN; _new TEXT;
  _asked INTEGER := 0; _changed INTEGER := 0;
BEGIN
  -- دورٌ واحد في كلّ وقت.
  IF NOT pg_try_advisory_xact_lock(hashtextextended('transfer_charge_stop_tick', 11)) THEN
    RETURN jsonb_build_object('busy', true);
  END IF;

  -- القائم أوّلاً: رُفع الحجز، أو عاد.
  FOR _r IN SELECT t.id, t.sponsorship_id FROM public.transfer_charge_stops t
              LEFT JOIN (SELECT DISTINCT h.sponsorship_id FROM public.sponsorship_holds h) h ON h.sponsorship_id = t.sponsorship_id
             WHERE t.state NOT IN ('restarted', 'ended') AND (h.sponsorship_id IS NOT NULL) = (t.state = 'released')
             ORDER BY t.updated_at LOOP
    PERFORM 1 FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id WHERE s.id = _r.sponsorship_id FOR NO KEY UPDATE OF o, s SKIP LOCKED;
    CONTINUE WHEN NOT FOUND;
    SELECT * INTO _t FROM public.transfer_charge_stops WHERE id = _r.id FOR UPDATE;
    _held := public.sponsorship_money_held(_t.sponsorship_id);
    -- المزوّد يقول إنه موقوف وصفّه ما زال يطلب: أُكِّد، ثم رُفع حجزه.
    IF _t.state = 'stopping' AND NOT _held AND COALESCE(_t.asked_at, _t.stopped_at) IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.sponsorship_billing b WHERE b.sponsorship_id = _t.sponsorship_id AND b.provider_status = 'paused') THEN
      PERFORM public.charge_stop_confirmed(_t.sponsorship_id);
      SELECT * INTO _t FROM public.transfer_charge_stops WHERE id = _r.id;
    END IF;
    _new := CASE
      -- لم يتوقّف شيء ولا طلبَ ينتظر جواباً: يُغلق. وما لم يُعرف جوابه يُسأل عنه أوّلاً (`charge_pauses_due`).
      WHEN _t.state = 'stopping' AND _t.stopped_at IS NULL AND _t.unanswered IS NULL AND NOT _held THEN 'ended'
      WHEN _t.state = 'stopped' AND NOT _held THEN 'released'
      -- عاد الحجز بعد ضغطته: قد يكون الخصم عاد لدى المزوّد، فيُطلب إيقافه من جديد لا يُفترض.
      WHEN _t.state = 'released' AND _held THEN CASE WHEN _t.resume_asked_at IS NULL THEN 'stopped' ELSE 'stopping' END END;
    CONTINUE WHEN _new IS NULL;
    UPDATE public.transfer_charge_stops
       SET state = _new, released_at = CASE _new WHEN 'released' THEN now() END, resume_asked_at = NULL, unanswered = NULL,
           asked_at = CASE WHEN _new = 'stopping' THEN NULL ELSE asked_at END,
           wrong_from = CASE WHEN _new = 'stopping' THEN NULL ELSE wrong_from END,
           attempts = 0, error = NULL, updated_at = now()
     WHERE id = _t.id;
    _changed := _changed + 1;
    IF _new <> 'released' THEN
      PERFORM public.charge_issue_resolve(_t.sponsorship_id, ARRAY['charge_stop_failed', 'charge_resume_failed'], 'لم يعد مطلوباً');
    END IF;
  END LOOP;

  -- ثم الجديد، الأقرب خصماً أوّلاً. كفالةٌ طلب صاحبها إنهاءها لا تُمسّ: خصمُها يتوقّف وحده.
  INSERT INTO public.transfer_charge_stops (sponsorship_id, provider, provider_subscription_id)
  SELECT s.id, s.provider, s.provider_subscription_id
    FROM (SELECT DISTINCT q.sponsorship_id FROM public.sponsorship_holds q) h
    JOIN public.sponsorships s ON s.id = h.sponsorship_id
    LEFT JOIN public.sponsorship_billing b ON b.sponsorship_id = s.id
    CROSS JOIN LATERAL (SELECT public.sponsorship_next_charge(s.id) AS at) n
   WHERE s.status = 'active' AND s.provider_subscription_id IS NOT NULL AND s.provider IS NOT NULL
     AND s.cancel_requested_at IS NULL AND s.cancel_effective_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.transfer_charge_stops t WHERE t.sponsorship_id = s.id AND t.state NOT IN ('restarted', 'ended'))
     AND (b.provider_status IN ('past_due', 'unpaid')
          OR COALESCE(n.at, now()) <= now() + make_interval(days => public.transfer_charge_stop_days()))
   ORDER BY n.at NULLS FIRST
   LIMIT GREATEST(1, _limit) FOR NO KEY UPDATE OF s SKIP LOCKED;
  GET DIAGNOSTICS _asked = ROW_COUNT;
  RETURN jsonb_build_object('asked', _asked, 'changed', _changed);
END $$;

-- من دفع شهراً بلا حساب ثم لم يستأنف حتى نهاية مدّة الحفظ: انتهت كفالته بسببٍ باسمها، وقيل له إن شهره يبقى دعماً
-- للطفل. فلا يُسأل عنه مديرٌ أيُردّ، ويمضي كغيره ما دام الطفل في الرعاية ولا حجز.
ALTER TABLE public.sponsorships DROP CONSTRAINT sponsorships_end_reason_check;
ALTER TABLE public.sponsorships ADD CONSTRAINT sponsorships_end_reason_check
  CHECK (end_reason IS NULL OR end_reason IN ('sponsor_cancelled', 'child_exit', 'provider_cancelled', 'admin', 'not_resumed'));
UPDATE public.sponsorships s SET end_reason = 'not_resumed'
 WHERE s.status = 'cancelled' AND s.end_reason = 'provider_cancelled' AND s.provider_subscription_id IS NULL
   AND EXISTS (SELECT 1 FROM public.guest_supports g WHERE g.sponsorship_id = s.id AND g.kind = 'child_monthly' AND g.status = 'claimed' AND g.reserved_until IS NULL);
CREATE OR REPLACE FUNCTION public.guest_release_lapsed_resumes(_limit INTEGER DEFAULT 100)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r RECORD; _n INTEGER := 0;
BEGIN
  FOR _r IN
    SELECT g.id AS guest_id, s.id AS sponsorship_id, s.sponsor_id
      FROM public.guest_supports g
      JOIN public.sponsorships s ON s.id = g.sponsorship_id
      JOIN public.orphans o ON o.id = s.orphan_id
     WHERE g.kind = 'child_monthly' AND g.status = 'claimed'
       AND g.reserved_until IS NOT NULL AND g.reserved_until <= now()
       AND s.status = 'paused' AND s.provider_subscription_id IS NULL AND s.paused_until IS NULL
     ORDER BY g.reserved_until
     LIMIT GREATEST(_limit, 0)
     FOR NO KEY UPDATE OF o, s, g SKIP LOCKED
  LOOP
    UPDATE public.sponsorships
       SET status = 'cancelled', ended_at = now(), end_reason = COALESCE(end_reason, 'not_resumed')
     WHERE id = _r.sponsorship_id;
    UPDATE public.guest_supports SET reserved_until = NULL, updated_at = now() WHERE id = _r.guest_id;
    PERFORM public.notify(_r.sponsor_id, 'other', 'انتهت مدّة حفظ الطفل لك',
      'لم تُستأنف الكفالة الشهرية قبل نهاية المدّة، فعاد الطفل متاحاً للكفالة. أوّل شهرٍ دفعته يبقى دعماً له.',
      '/dashboard', 'sponsorship_not_resumed', _r.sponsorship_id);
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;

-- لن يصل مالها إلى الطفل من نفسه: غادر الطفل الرعاية، أو انتهت الكفالة بغير طلب صاحبها. وما أنهاه صاحبها والطفل باقٍ
-- تُرسل أشهره المدفوعة كعادتها.
CREATE VIEW public.sponsorship_over WITH (security_invoker = true) AS
  SELECT s.id AS sponsorship_id, CASE WHEN o.exited_at IS NOT NULL THEN 'left' ELSE 'ended' END AS cause,
         CASE WHEN o.exited_at IS NOT NULL THEN o.exited_at ELSE COALESCE(s.ended_at, s.status_changed_at, s.updated_at) END AS at
    FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
   WHERE s.status <> 'pending_payment' AND (o.exited_at IS NOT NULL
      OR (s.status IN ('completed', 'cancelled') AND s.end_reason IN ('child_exit', 'admin', 'provider_cancelled')));
REVOKE ALL ON public.sponsorship_over FROM PUBLIC, anon, authenticated;

-- بندُ القرار كما هو الآن: ما لم يُرسل بأشهره ومبلغه (`months`)، وما يُسأل عنه أوّلاً أسُوّي أم لا (`undecided`)، ومصادرهما
-- بأعيانها (`sources`)، و`again` إن أُعيد سؤاله وما زال فيه ما وُعد بردّه. البند لا يقول لماذا حُجزت.
CREATE FUNCTION public.charge_hold_pending(_ids UUID[])
RETURNS TABLE (sponsorship_id UUID, amount NUMERIC, currency TEXT, detail JSONB)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.sponsorship_id, CASE WHEN u.currencies = 1 THEN u.amount END, CASE WHEN u.currencies = 1 THEN u.currency END,
         jsonb_build_object('cause', COALESCE(v.cause, 'held'), 'months', COALESCE(u.months, '[]'::jsonb),
                            'undecided', COALESCE(u.undecided, '[]'::jsonb), 'sources', u.sources)
           || CASE WHEN u.again THEN '{"again": true}'::jsonb ELSE '{}'::jsonb END
    FROM (SELECT q.sponsorship_id, sum(q.amount) FILTER (WHERE NOT q.undecided) AS amount, min(q.currency) FILTER (WHERE NOT q.undecided) AS currency,
                 count(DISTINCT q.currency) FILTER (WHERE NOT q.undecided) AS currencies,
                 jsonb_agg(q.line ORDER BY q.month, q.source_id) FILTER (WHERE NOT q.undecided) AS months,
                 jsonb_agg(q.line ORDER BY q.month, q.source_id) FILTER (WHERE q.undecided) AS undecided,
                 jsonb_agg(CASE WHEN q.undecided THEN 'undecided:' ELSE '' END || q.source_id ORDER BY q.month, q.source_id) AS sources,
                 bool_or(q.promised) AS again
            FROM (SELECT n.*, jsonb_build_object('month', to_char(n.month, 'YYYY-MM'), 'amount', n.amount, 'currency', n.currency) AS line
                    FROM public.sponsorships_unsent(_ids) n) q GROUP BY 1) u
    LEFT JOIN public.sponsorship_over v ON v.sponsorship_id = u.sponsorship_id
$$;
CREATE INDEX idx_money_issues_charge_hold ON public.money_issues (sponsorship_id) WHERE kind = 'charge_held_month';

-- يفتح القرار في كلّ كفالةٍ من هذه بقي فيها ما لم يُرسل، ويصحّح المفتوح. و«ننتظر»، و«يُرسل» في ما أُعيد سؤاله، تُسكتانه ثلاثين
-- يوماً، وعمّا سُئل عنه بعينه وبسببه: شهرٌ لم يكن فيها يُسأل عنه الآن. وقرار الردّ لا يُسكت شيئاً، وما أغلقه الدور كذلك.
CREATE FUNCTION public.charge_hold_raise(_ids UUID[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n INTEGER;
BEGIN
  IF COALESCE(cardinality(_ids), 0) = 0 THEN RETURN 0; END IF;
  WITH d AS MATERIALIZED (SELECT * FROM public.charge_hold_pending(_ids)),
  fresh AS (
    UPDATE public.money_issues m SET amount = d.amount, currency = d.currency, detail = d.detail FROM d
     WHERE m.sponsorship_id = d.sponsorship_id AND m.kind = 'charge_held_month' AND m.status = 'open'
       AND (m.amount, m.currency, m.detail) IS DISTINCT FROM (d.amount, d.currency, d.detail))
  INSERT INTO public.money_issues (kind, sponsorship_id, orphan_id, provider, amount, currency, detail)
  SELECT 'charge_held_month', s.id, s.orphan_id, COALESCE(s.provider, 'manual'), d.amount, d.currency, d.detail
    FROM d JOIN public.sponsorships s ON s.id = d.sponsorship_id
   WHERE s.status <> 'pending_payment'
     AND NOT EXISTS (SELECT 1 FROM public.money_issues m WHERE m.sponsorship_id = s.id AND m.kind = 'charge_held_month'
                      AND (m.status = 'open' OR (m.resolved_at > now() - interval '30 days'
                           AND m.detail->>'decision' IN ('wait', 'send')
                           AND m.detail @> jsonb_build_object('cause', d.detail->'cause', 'sources', d.detail->'sources'))));
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $$;

-- قرارُ الردّ قائم (`refund_decided`): ما ظهر في الكفالة بعده موعودٌ بردّه منذ ظهر كما يقوله `payment_places`، وهنا يُفتح
-- بندُه وحجزه. فراغٌ = كلّها.
CREATE FUNCTION public.refund_due_follow(_ids UUID[] DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _x RECORD; _all UUID[] := ARRAY(SELECT r.sponsorship_id FROM public.refund_decided r WHERE _ids IS NULL OR r.sponsorship_id = ANY (_ids));
BEGIN
  IF cardinality(_all) = 0 THEN RETURN; END IF;
  FOR _x IN SELECT x.sponsorship_id, x.kind, x.source_id FROM public.payment_places(NULL, NULL, _all, true) x
             WHERE x.promised > 0 AND NOT EXISTS (SELECT 1 FROM public.transfer_exclusions e WHERE e.reason = 'refund_due' AND e.lifted_at IS NULL
                                                   AND x.source_id IN (e.payment_id, e.guest_support_id)) LOOP
    PERFORM public.refund_due_open(_x.sponsorship_id, _x.kind, _x.source_id);
  END LOOP;
END $$;

-- تغيّر مالُ هذه الكفالات: يُردّ ما قُرّر ردّه، ويُفتح سؤال ما لن يصل من نفسه أو يُصحَّح المفتوح، الآن لا في الدور التالي.
CREATE FUNCTION public.charge_hold_touch(_ids UUID[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.refund_due_follow(COALESCE(_ids, '{}'));
  PERFORM public.charge_hold_raise(ARRAY(
    SELECT v.sponsorship_id FROM public.sponsorship_over v WHERE v.sponsorship_id = ANY (_ids)
    UNION SELECT m.sponsorship_id FROM public.money_issues m WHERE m.sponsorship_id = ANY (_ids) AND m.kind = 'charge_held_month' AND m.status = 'open'));
END $$;

-- محتجزةٌ منذ أكثر من شهر، أو لن يصل مالها من نفسه، وفيها ما دُفع ولم يُرسل، ببطاقةٍ كان أو بتحويلٍ بنكي: يقرّر مدير.
CREATE FUNCTION public.charge_held_month_tick() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public SET jit = off AS $$
DECLARE _long UUID[]; _due UUID[]; _again UUID[]; _raised INTEGER := 0; _closed INTEGER := 0;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('charge_held_month_tick', 11)) THEN
    RETURN jsonb_build_object('busy', true);
  END IF;
  PERFORM public.refund_due_follow();
  PERFORM public.refund_due_sync_all();
  -- المنتهية يُسأل عنها إن بقيت لها دفعةٌ بلا تحويل: أكثرها أُرسل كلّ ما فيه منذ زمن.
  WITH v AS MATERIALIZED (SELECT q.sponsorship_id FROM public.sponsorship_over q)
  SELECT COALESCE(array_agg(h.id), '{}') INTO _long FROM (
    SELECT q.sponsorship_id AS id FROM public.sponsorship_holds q GROUP BY 1 HAVING min(q.at) < now() - interval '1 month'
    UNION
    SELECT v.sponsorship_id FROM v
     WHERE EXISTS (SELECT 1 FROM public.sponsorship_payments p WHERE p.sponsorship_id = v.sponsorship_id AND p.status = 'paid'
                    AND NOT EXISTS (SELECT 1 FROM public.disbursements d WHERE d.payment_id = p.id AND d.status <> 'returned'))
        OR EXISTS (SELECT 1 FROM public.guest_supports g WHERE g.sponsorship_id = v.sponsorship_id AND g.status = 'claimed'
                    AND NOT EXISTS (SELECT 1 FROM public.disbursements d WHERE d.guest_support_id = g.id AND d.status <> 'returned'))) h;
  -- وما أُعيد سؤاله يبقى مفتوحاً ما بقي فيه وعدٌ لم يُردّ.
  _again := ARRAY(SELECT a.sponsorship_id FROM public.refund_asked_again a);
  SELECT COALESCE(array_agg(DISTINCT u.sponsorship_id), '{}') INTO _due FROM public.sponsorships_unsent(_long || _again) u
   WHERE cardinality(_long || _again) > 0 AND (u.promised OR u.sponsorship_id = ANY (_long));

  UPDATE public.money_issues m SET status = 'resolved', resolved_at = now(), resolution_note = 'لم يبقَ فيها مالٌ ينتظر قراراً'
   WHERE m.kind = 'charge_held_month' AND m.status = 'open' AND m.sponsorship_id <> ALL (_due);
  GET DIAGNOSTICS _closed = ROW_COUNT;
  _raised := public.charge_hold_raise(_due);
  RETURN jsonb_build_object('raised', _raised, 'closed', _closed);
END $$;

-- انتهت بغير طلب صاحبها وفيها أشهرٌ لم تُرسل: القرار الآن، لا بعد شهرٍ ولا في الدور التالي.
CREATE FUNCTION public.charge_hold_on_end() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.charge_hold_touch(ARRAY[NEW.id]);
  RETURN NULL;
END $$;
CREATE TRIGGER trg_charge_hold_on_end AFTER UPDATE OF status, end_reason ON public.sponsorships
  FOR EACH ROW WHEN (NEW.status IN ('completed', 'cancelled')
                     AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.end_reason IS DISTINCT FROM OLD.end_reason))
  EXECUTE FUNCTION public.charge_hold_on_end();

-- ما يُسأل عنه المزوّد الآن، الأقرب خصماً أوّلاً، وما له بندٌ عند الإدارة آخراً. `pause` يُطلب إيقافه: من سبق أن
-- قيل له «أوقفناه» يُطلب ولو رُفع الحجز، فلا يعود إلا بضغطته. و`check_…` لا يُطلب فيه شيء: تُقرأ حال
-- الاشتراك وحدها، لأن طلباً خرج ولم نعرف جوابه. `_skip` ما سُئل عنه في هذا الدور نفسه.
CREATE FUNCTION public.charge_pauses_due(_limit INTEGER DEFAULT 50, _skip UUID[] DEFAULT '{}')
RETURNS TABLE (stop_id UUID, provider TEXT, provider_subscription_id TEXT, action TEXT)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH due AS (
    SELECT q.id, a.action, n.at, z.last
      FROM public.transfer_charge_stops q
      CROSS JOIN LATERAL (SELECT CASE
        WHEN q.state = 'stopping' AND (q.stopped_at IS NOT NULL OR public.sponsorship_money_held(q.sponsorship_id)) THEN 'pause'
        WHEN q.state = 'stopping' AND q.unanswered = 'pause' THEN 'check_pause'
        -- ضغطةٌ ما زالت تنتظر جواب المزوّد لا تُسبق.
        WHEN q.state = 'released' AND q.unanswered = 'resume' AND q.resume_asked_at < now() - interval '2 minutes' THEN 'check_resume' END AS action) a
      CROSS JOIN LATERAL (SELECT public.sponsorship_next_charge(q.sponsorship_id) AS at) n
      CROSS JOIN LATERAL (SELECT q.attempts >= 3 OR (q.attempts = 0 AND q.error IS NOT NULL) AS last) z
     WHERE q.state IN ('stopping', 'released') AND a.action IS NOT NULL AND q.id <> ALL (COALESCE(_skip, '{}'))
     ORDER BY z.last, n.at NULLS FIRST, q.created_at
     LIMIT GREATEST(1, _limit) FOR UPDATE OF q SKIP LOCKED),
  asked AS (
    UPDATE public.transfer_charge_stops t
       SET asked_at = CASE d.action WHEN 'pause' THEN now() ELSE t.asked_at END,
           wrong_from = CASE d.action WHEN 'pause' THEN COALESCE(t.wrong_from, now()) ELSE t.wrong_from END,
           unanswered = CASE d.action WHEN 'pause' THEN 'pause' ELSE t.unanswered END, updated_at = now()
      FROM due d WHERE t.id = d.id
    RETURNING t.id, t.provider, t.provider_subscription_id, d.action, d.at, d.last)
  SELECT k.id, k.provider, k.provider_subscription_id, k.action FROM asked k ORDER BY k.last, k.at NULLS FIRST
$$;

-- جواب المزوّد عن طلبٍ أو عن سؤالٍ لاحق عنه: ok نُفّذ · error رُفض أو لم يُعرف · unchanged قال المزوّد
-- إنّه لم يُنفَّذ · unsupported لا يعرفه المزوّد. الرفض يُعاد كلّ ساعة، والثالث بندٌ لمن يوقفه من لوحته؛
-- ولا يُلغى اشتراكٌ لأن المزوّد تعثّر. وبعد error يبقى الطلب بلا جوابٍ معروف حتى يُسأل عنه.
CREATE FUNCTION public.mark_charge_pause_result(_stop UUID, _action TEXT, _result TEXT, _error TEXT DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.transfer_charge_stops; _kind TEXT;
BEGIN
  IF COALESCE(_action, '') NOT IN ('pause', 'resume') OR COALESCE(_result, '') NOT IN ('ok', 'error', 'unchanged', 'unsupported') THEN
    RAISE EXCEPTION 'mark_charge_pause_result: % %', _action, _result USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _t FROM public.transfer_charge_stops WHERE id = _stop;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM public.sponsorship_lock(_t.sponsorship_id);
  SELECT * INTO _t FROM public.transfer_charge_stops WHERE id = _stop FOR UPDATE;
  IF _result = 'ok' THEN
    IF _action = 'pause' THEN PERFORM public.charge_stop_confirmed(_t.sponsorship_id);
    ELSE PERFORM public.charge_stop_resumed(_t.sponsorship_id); END IF;
    -- بوقت الطلب لا بوقت الجواب: حدثٌ أقدم منه يصل متأخّراً لا يغيّر شيئاً.
    PERFORM public.billing_state_apply(_t.sponsorship_id, _t.provider, NULL,
      CASE _action WHEN 'pause' THEN 'paused' ELSE 'active' END, NULL,
      CASE _action WHEN 'pause' THEN _t.asked_at ELSE _t.resume_asked_at END, _t.provider_subscription_id);
  ELSIF _result = 'unchanged' THEN
    UPDATE public.transfer_charge_stops SET unanswered = NULL, updated_at = now() WHERE id = _stop AND unanswered = _action;
  ELSIF _t.state = (CASE _action WHEN 'pause' THEN 'stopping' ELSE 'released' END) THEN
    -- unsupported لم يخرج به طلب: لا يُنسى به طلبٌ سبقه وتعثّر جوابه.
    UPDATE public.transfer_charge_stops
       SET attempts = attempts + CASE _result WHEN 'error' THEN 1 ELSE 0 END,
           error = left(COALESCE(_error, _result), 500), updated_at = now(),
           unanswered = CASE WHEN _result = 'unsupported' AND attempts = 0 THEN NULL ELSE unanswered END
     WHERE id = _stop RETURNING * INTO _t;
    IF _result = 'unsupported' OR _t.attempts >= 3 THEN
      _kind := CASE _action WHEN 'pause' THEN 'charge_stop_failed' ELSE 'charge_resume_failed' END;
      INSERT INTO public.money_issues (kind, sponsorship_id, orphan_id, provider, detail)
      SELECT _kind, s.id, s.orphan_id, _t.provider,
             jsonb_build_object('subscription', _t.provider_subscription_id, 'error', _t.error)
        FROM public.sponsorships s
       WHERE s.id = _t.sponsorship_id AND NOT EXISTS (SELECT 1 FROM public.money_issues m
              WHERE m.sponsorship_id = s.id AND m.kind = _kind AND m.status = 'open');
    END IF;
  END IF;
  RETURN (SELECT state FROM public.transfer_charge_stops WHERE id = _stop);
END $$;

-- ═══════════════════════════════════════════════════════════════
-- ٦) «تابع الكفالة»: صاحبها وحده
-- ═══════════════════════════════════════════════════════════════
-- يُنادى قبل طلب المزوّد مباشرةً، بقفل الكفالة: موقوفةٌ لم يُطلب إنهاؤها ولا مالَ محتجزاً فيها.
CREATE FUNCTION public.charge_resume_begin(_sponsorship UUID, _user UUID) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s public.sponsorships; _t public.transfer_charge_stops;
BEGIN
  SELECT * INTO _s FROM public.sponsorship_lock((SELECT s.id FROM public.sponsorships s WHERE s.id = _sponsorship AND s.sponsor_id = _user));
  IF NOT FOUND THEN RETURN public.transfer_no('not_found'); END IF;
  SELECT * INTO _t FROM public.transfer_charge_stops WHERE sponsorship_id = _s.id AND state = 'released' FOR UPDATE;
  IF NOT FOUND OR _s.status <> 'paused' OR _s.cancel_effective_at IS NOT NULL OR public.sponsorship_money_held(_s.id) THEN
    RETURN public.transfer_no('not_released');
  END IF;
  -- ضغطتان متتاليتان طلبٌ واحد.
  IF _t.resume_asked_at > now() - interval '1 minute' THEN RETURN public.transfer_no('busy'); END IF;
  UPDATE public.transfer_charge_stops SET resume_asked_at = now(), unanswered = 'resume', updated_at = now() WHERE id = _t.id;
  RETURN jsonb_build_object('ok', true, 'stop', _t.id, 'provider', _t.provider, 'subscription_id', _t.provider_subscription_id);
END $$;

-- ═══════════════════════════════════════════════════════════════
-- ٧) قرار المدير بعد شهر
-- ═══════════════════════════════════════════════════════════════
-- ما زال في الكفالة ما يُقرَّر فيه؟ فراغٌ إن كان، وإلا فلماذا لا. البند قد يسبق الدور إلى الشاشة بساعة. ومن غادر طفلها
-- أو انتهت بغير طلب صاحبها لا يُسأل فيها عن حجز. وما وُعد بردّه ليس ممّا يُسأل عنه هنا: من أُعيد سؤالُها لا تُردّ إلى هذا الجواب.
CREATE FUNCTION public.charge_hold_moot(_sponsorship UUID) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN NOT h.over AND h.at IS NULL THEN 'hold_lifted' WHEN NOT h.over AND h.at >= now() - interval '1 month' THEN 'held_less'
              WHEN NOT EXISTS (SELECT 1 FROM public.sponsorship_unsent(_sponsorship) u WHERE NOT u.promised) THEN 'nothing_held' END
    FROM (SELECT public.sponsorship_held_since(_sponsorship) AS at,
                 EXISTS (SELECT 1 FROM public.sponsorship_over v WHERE v.sponsorship_id = _sponsorship) AS over) h
$$;
-- «يُرسل» يُقال حين لا يقف في طريقه شيء، وإلا قيل لصاحبه إنه لطفله ثم سُئل عن ردّه من جديد.
CREATE FUNCTION public.charge_hold_can_send(_sponsorship UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT public.sponsorship_money_held(s.id) AND o.exited_at IS NULL AND public.transfer_support_open(o.id)
    FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id WHERE s.id = _sponsorship
$$;
-- من وعد: كلُّ مديرٍ قال «نردّ» وقولُه قائم. لا يغيّر الوعد إلا غيره.
CREATE FUNCTION public.refund_promised_by_me(_sponsorship UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.money_issues m WHERE m.sponsorship_id = _sponsorship AND m.kind = 'charge_held_month'
                  AND m.detail->>'decision' = 'refund' AND NOT m.detail ? 'changed' AND m.resolved_by = auth.uid())
$$;
CREATE FUNCTION public.refund_being_recorded(_sponsorship UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.bank_refunds b JOIN public.sponsorship_payments p ON p.id = b.payment_id
                  WHERE p.sponsorship_id = _sponsorship AND b.status = 'recorded')
$$;
-- أيُسأل قرارُ هذا الوعد ثانيةً؟ `ask` نعم، وإلا رمزُ ما يمنعه، وله نصٌّ باللغتين. منه تقول القائمة الطريق، وبه يجيب
-- `admin_refund_ask_again`، فلا يُعرض بابٌ لا يُفتح: ما نازعه صاحبه عند بنكه يُنتظر حكمُه، وخصمٌ بالخطأ وكلُّ ما ليس في قرارٍ
-- يُسأل عنه يُردّ وحسب.
CREATE FUNCTION public.refund_ways(_exclusion UUID DEFAULT NULL) RETURNS TABLE (id UUID, way TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH e AS MATERIALIZED (
    SELECT e.id, e.mistake, v.source_id, v.sponsorship_id FROM public.transfer_exclusions e
      JOIN public.paid_sums v ON v.source_id = COALESCE(e.payment_id, e.guest_support_id)
     WHERE e.reason = 'refund_due' AND e.lifted_at IS NULL AND (_exclusion IS NULL OR e.id = _exclusion))
  SELECT e.id, CASE WHEN x.state = 'disputed' THEN 'refund_disputed' WHEN e.mistake THEN 'refund_only'
                    WHEN public.refund_being_recorded(e.sponsorship_id) THEN 'refund_recorded'
                    WHEN e.sponsorship_id IN (SELECT a.sponsorship_id FROM public.refund_asked_again a) THEN 'already_asked'
                    WHEN x.promised > 0 AND NOT x.outside THEN 'ask' ELSE 'refund_only' END
    FROM e JOIN public.payment_places(NULL, NULL, ARRAY(SELECT e.sponsorship_id FROM e)) x ON x.source_id = e.source_id
$$;

-- الردّ ينهي الكفالة، والطفل المجمّد للمراجعة أو الحماية لا تُنهى كفالته بقرار من لا يعرف لِمَ جُمّد: ينتظر المدير، ويردّ
-- مسؤول الحماية. والحالتان سواءٌ في الجواب فلا يُعرف منه أيّهما. ومن غادر طفلها أو انتهت لا يُسأل فيها عن تجميد.
CREATE FUNCTION public.charge_hold_needs_officer(_sponsorship UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT public.cc_is_safeguarding_officer()
     AND NOT EXISTS (SELECT 1 FROM public.sponsorship_over v WHERE v.sponsorship_id = _sponsorship)
     AND EXISTS (SELECT 1 FROM public.orphan_freezes z JOIN public.sponsorships s ON s.orphan_id = z.orphan_id
                  WHERE s.id = _sponsorship AND z.reason_code <> 'documents')
$$;

-- قيل لصاحبها «سنرده إليك» ثم تغيّر ما كان سببه: لا يُرفع الوعد من «المحجوز»، بل يُسأل قرارُ الكفالة ثانيةً بسبب. أيُّ مديرٍ يسأل،
-- ويجيب غيرُ من وعد. والوعد قائمٌ حتى يُجاب.
CREATE FUNCTION public.admin_refund_ask_again(_exclusion UUID, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _e public.transfer_exclusions; _s public.sponsorships; _id UUID; _issue UUID; _org UUID; _way TEXT;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT v.sponsorship_id, v.org_id INTO _id, _org FROM public.transfer_exclusions e
    JOIN public.paid_sums v ON v.source_id = COALESCE(e.payment_id, e.guest_support_id)
   WHERE e.id = _exclusion AND e.reason = 'refund_due' AND e.lifted_at IS NULL;
  IF _id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  IF public.transfer_owns_org(_org) THEN RETURN public.transfer_no('person_is_org'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  SELECT * INTO _s FROM public.sponsorship_lock(_id);
  SELECT * INTO _e FROM public.transfer_exclusions WHERE id = _exclusion FOR UPDATE;
  IF _e.lifted_at IS NOT NULL THEN RETURN public.transfer_no('not_found'); END IF;
  SELECT m.id INTO _issue FROM public.money_issues m WHERE m.sponsorship_id = _id AND m.kind = 'charge_held_month' AND m.status = 'open'
    ORDER BY m.created_at, m.id LIMIT 1 FOR UPDATE;
  SELECT w.way INTO _way FROM public.refund_ways(_exclusion) w;
  IF _way IS DISTINCT FROM 'ask' THEN RETURN public.transfer_no(COALESCE(_way, 'not_found')); END IF;
  IF _issue IS NULL THEN
    INSERT INTO public.money_issues (kind, sponsorship_id, orphan_id, provider, detail)
    VALUES ('charge_held_month', _id, _s.orphan_id, COALESCE(_s.provider, 'manual'), '{"again": true}') RETURNING id INTO _issue;
  ELSE
    UPDATE public.money_issues SET detail = detail || '{"again": true}' WHERE id = _issue;
  END IF;
  -- أشهرُه ومبلغُه كما هي الآن.
  PERFORM public.charge_hold_raise(ARRAY[_id]);
  PERFORM public.write_audit('charge_hold.ask_again', 'money_issue', _issue, jsonb_build_object('sponsorship', _id, 'note', btrim(_reason)));
  RETURN jsonb_build_object('ok', true, 'issue', _issue);
END $$;

-- ما يُقرَّر فيه كما يراه القارئ: سببُه (held محتجزة، left غادر الطفل، ended انتهت بغير طلب صاحبها)، وأينهي الردُّ كفالةً قائمة
-- (`ends`)، ودفعاتُه بمبالغها، وما يُسأل عنه قبل الردّ (`undecided`). ومن أُعيد سؤالُ وعدها (`promised`) يُذكر معه ما نازعه صاحبه
-- من الوعد نفسه (`disputed`): الجواب يغيّره كلَّه. و`view` بصمةُ ما رآه: مصادرُه بمبالغها وسببُه وأتنتهي به الكفالة. ودخولُ مبلغٍ في
-- تحويلٍ أو خروجُه منه له جوابُه.
CREATE FUNCTION public.charge_hold_shown(_sponsorship UUID) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH u AS MATERIALIZED (SELECT * FROM public.sponsorship_unsent(_sponsorship)),
  l AS (
    SELECT u.source_id, u.month, u.amount, u.currency, u.in_open_batch, false AS disputed FROM u WHERE NOT u.undecided
    UNION ALL
    SELECT x.source_id, x.month, x.disputed, x.currency, false, true
      FROM public.payment_places(NULL, NULL, ARRAY[_sponsorship]) x
      JOIN public.transfer_exclusions e ON e.reason = 'refund_due' AND e.lifted_at IS NULL AND NOT e.mistake AND x.source_id IN (e.payment_id, e.guest_support_id)
     WHERE x.state = 'disputed' AND EXISTS (SELECT 1 FROM u WHERE u.promised))
  SELECT jsonb_build_object('cause', q.cause, 'ends', q.ends, 'promised', q.promised,
    'payments', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', l.source_id, 'month', to_char(l.month, 'YYYY-MM'), 'amount', l.amount,
        'currency', l.currency, 'in_open_batch', l.in_open_batch, 'disputed', l.disputed) ORDER BY l.month, l.source_id) FROM l), '[]'::jsonb),
    'undecided', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', u.source_id, 'month', to_char(u.month, 'YYYY-MM'), 'amount', u.amount,
        'currency', u.currency) ORDER BY u.month, u.source_id) FROM u WHERE u.undecided), '[]'::jsonb),
    'view', md5(concat_ws('|', q.cause, q.ends, q.promised,
      COALESCE((SELECT string_agg(concat_ws(' ', l.source_id, l.amount, l.currency, l.disputed), ',' ORDER BY l.source_id) FROM l), '-'),
      COALESCE((SELECT string_agg(concat_ws(' ', u.source_id, u.amount, u.currency), ',' ORDER BY u.source_id) FROM u WHERE u.undecided), '-'))))
    FROM (SELECT COALESCE((SELECT v.cause FROM public.sponsorship_over v WHERE v.sponsorship_id = s.id), 'held') AS cause,
                 s.status NOT IN ('cancelled', 'completed') AS ends, EXISTS (SELECT 1 FROM u WHERE u.promised) AS promised
            FROM public.sponsorships s WHERE s.id = _sponsorship) q
$$;
-- أرُدّ إلى صاحبها شيءٌ من الوعد القائم بعد أن وُعد به، كلُّ دفعةٍ منه أو بعضها، من المزوّد أو من البنك أو بمنازعته؟
CREATE FUNCTION public.refund_part_returned(_sponsorship UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.transfer_exclusions e JOIN public.paid_sums v ON v.source_id = COALESCE(e.payment_id, e.guest_support_id)
    WHERE v.sponsorship_id = _sponsorship AND e.reason = 'refund_due' AND NOT e.mistake AND e.lifted_by IS NULL
      AND e.created_at >= (SELECT min(m.resolved_at) FROM public.money_issues m WHERE m.sponsorship_id = _sponsorship AND m.kind = 'charge_held_month'
                            AND m.detail->>'decision' = 'refund' AND NOT m.detail ? 'changed')
      AND (v.state = 'disputed'
           OR EXISTS (SELECT 1 FROM public.sponsorship_refund_events r WHERE r.payment_id = e.payment_id AND r.kind = 'refund' AND r.created_at >= e.created_at)
           OR EXISTS (SELECT 1 FROM public.guest_refund_events r WHERE r.guest_id = e.guest_support_id AND r.at >= e.created_at)))
$$;

-- ما يحتاجه القرار: منذ متى، وما يراه القارئ (`charge_hold_shown`). لا سبب الحجز ولا اسم الكافل. وصاحب الجهة
-- لا يقرّر في مالها.
CREATE FUNCTION public.admin_charge_hold_context(_issue UUID) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID; _org UUID; _country TEXT; _moot TEXT; _at TIMESTAMPTZ; _v JSONB;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT m.sponsorship_id, o.org_id, o.country_code INTO _id, _org, _country FROM public.money_issues m
    JOIN public.sponsorships s ON s.id = m.sponsorship_id JOIN public.orphans o ON o.id = s.orphan_id
   WHERE m.id = _issue AND m.kind = 'charge_held_month' AND m.status = 'open';
  IF _id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  IF public.transfer_owns_org(_org) THEN RETURN public.transfer_no('person_is_org'); END IF;
  _v := public.charge_hold_shown(_id);
  IF NOT (_v->>'promised')::boolean THEN _moot := public.charge_hold_moot(_id); END IF;
  IF _moot IS NOT NULL THEN RETURN public.transfer_no(_moot); END IF;
  SELECT v.at INTO _at FROM public.sponsorship_over v WHERE v.sponsorship_id = _id;
  -- `country` ليفتح الرابط صفحة تحويلات دولته. و`again`: وُعد صاحبها بالردّ وأُعيد السؤال. `mine` من وعد لا يجيب، و`recorded` خرج المال من
  -- البنك ولم يُؤكَّد، و`send` لا شيء يقف في طريق إرساله.
  RETURN _v || jsonb_build_object('ok', true, 'country', _country, 'officer_decides', public.charge_hold_needs_officer(_id), 'since', COALESCE(_at, public.sponsorship_held_since(_id))::date,
    'again', CASE WHEN (_v->>'promised')::boolean THEN jsonb_build_object('mine', public.refund_promised_by_me(_id), 'recorded', public.refund_being_recorded(_id),
      'send', public.charge_hold_can_send(_id)) END);
END $$;

-- `_view` ما رآه من يقرّر، كما أعاده `admin_charge_hold_context`: إن تغيّر شيءٌ منه بعده لا يُقرَّر ما لم يُرَ.
CREATE FUNCTION public.admin_charge_hold_decide(_issue UUID, _decision TEXT, _note TEXT, _view TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID; _s public.sponsorships; _org UUID; _u RECORD; _p RECORD; _moot TEXT; _told BOOLEAN; _again BOOLEAN; _part BOOLEAN; _v JSONB;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT m.sponsorship_id, o.org_id INTO _id, _org FROM public.money_issues m
    JOIN public.sponsorships s ON s.id = m.sponsorship_id JOIN public.orphans o ON o.id = s.orphan_id
   WHERE m.id = _issue AND m.kind = 'charge_held_month' AND m.status = 'open';
  IF _id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  IF public.transfer_owns_org(_org) THEN RETURN public.transfer_no('person_is_org'); END IF;
  IF NOT public.transfer_reason_ok(_note) THEN RETURN public.transfer_no('note_required'); END IF;
  IF _decision IS NULL OR _decision NOT IN ('wait', 'refund', 'send') THEN RETURN public.transfer_no('bad_decision'); END IF;

  -- قفل الجهة الذي يأخذه إعداد التحويل واعتماده، ثم الطفل وكفالته، ثم دفعاتها: لا تدخل دفعةٌ تحويلاً وهي تُوعد.
  -- وقفلُ سجلّ الدعم قبلها: لا يُعتمد تخصيصٌ من مالٍ وهو يُوعد.
  IF _org IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended('transfer_org:' || _org::text, 11)); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('fund_alloc:' || q.k, 11)) FROM (
    SELECT 'guest_support:' || g.id::text AS k FROM public.guest_supports g WHERE g.sponsorship_id = _id
    UNION SELECT 'sponsorship:' || _id::text ORDER BY 1) q;
  SELECT * INTO _s FROM public.sponsorship_lock(_id);
  PERFORM 1 FROM public.sponsorship_payments WHERE sponsorship_id = _id AND status = 'paid' ORDER BY id FOR NO KEY UPDATE;
  PERFORM 1 FROM public.guest_supports WHERE sponsorship_id = _id ORDER BY id FOR NO KEY UPDATE;
  -- رُفع الحجز أو خرج المال قبل الدور التالي: لا قرار، ويُغلق البند هنا. وإلا أُنهيت كفالةٌ سليمة.
  _v := public.charge_hold_shown(_id);
  _again := (_v->>'promised')::boolean;
  IF NOT _again THEN _moot := public.charge_hold_moot(_id); END IF;
  IF _moot IS NOT NULL THEN
    UPDATE public.money_issues SET status = 'resolved', resolved_at = now(), resolution_note = 'لم يبقَ فيها مالٌ ينتظر قراراً'
     WHERE id = _issue AND status = 'open';
    RETURN public.transfer_no(_moot);
  END IF;
  PERFORM 1 FROM public.money_issues WHERE id = _issue AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN RETURN public.transfer_no('not_found'); END IF;
  IF _view IS DISTINCT FROM _v->>'view' THEN RETURN public.transfer_no('stale_view'); END IF;
  -- أُعيد السؤال وما زال فيه وعدٌ لم يُردّ: يُغيَّر الوعد هنا وحده، ولا يغيّره من وعد. و«يُرسل» لا تُقال في غيره: ما لم يُوعد بردّه يُرسل من نفسه.
  IF _decision = 'send' AND NOT _again THEN RETURN public.transfer_no('bad_decision'); END IF;
  IF _again AND _decision <> 'refund' THEN
    IF public.refund_promised_by_me(_id) THEN RETURN public.transfer_no('same_person'); END IF;
    IF public.refund_being_recorded(_id) THEN RETURN public.transfer_no('refund_recorded'); END IF;
    IF _decision = 'send' AND NOT public.charge_hold_can_send(_id) THEN RETURN public.transfer_no('cannot_send'); END IF;
  END IF;
  IF _decision = 'refund' THEN
    IF public.charge_hold_needs_officer(_id) THEN RETURN public.transfer_no('officer_decides'); END IF;
    IF EXISTS (SELECT 1 FROM public.sponsorship_unsent(_id) u WHERE u.in_open_batch) THEN RETURN public.transfer_no('in_open_batch'); END IF;
    -- شهرٌ قد يكون سُوّي باليد عند جهته الأولى: يُقال أوّلاً. وإلا وُعد صاحبه بردّ ما لم يُرسل وبقي شهرٌ لا يُردّ ولا يُسأل عنه.
    IF EXISTS (SELECT 1 FROM public.sponsorship_unsent(_id) u WHERE u.undecided) THEN RETURN public.transfer_no('moved_undecided'); END IF;
  END IF;
  -- ما سُئل عنه بعينه يبقى في البند مع القرار، كما هو الآن بعد القفل.
  SELECT * INTO STRICT _p FROM public.charge_hold_pending(ARRAY[_id]);
  _told := EXISTS (SELECT 1 FROM public.refund_decided r WHERE r.sponsorship_id = _id);
  IF _decision = 'refund' THEN
    FOR _u IN SELECT u.kind, u.source_id FROM public.sponsorship_unsent(_id) u WHERE NOT u.promised LOOP
      PERFORM public.refund_due_open(_id, _u.kind, _u.source_id);
    END LOOP;
  END IF;
  UPDATE public.money_issues SET status = 'resolved', resolved_by = auth.uid(), resolved_at = now(), resolution_note = btrim(_note),
         amount = _p.amount, currency = _p.currency, detail = _p.detail || jsonb_build_object('decision', _decision) WHERE id = _issue;
  PERFORM public.write_audit('charge_hold.' || _decision, 'money_issue', _issue,
    jsonb_build_object('sponsorship', _id, 'note', btrim(_note)));
  -- تغيّر القرار: يسقط وعدُه كلّه معاً، بعد أن كُتب الجواب فلا يُسأل عنه ثانيةً، ويُقال لصاحبه سطرٌ واحد صادق، يسمّي ما بقي إن رُدّ
  -- إليه شيءٌ من الوعد. وخصمٌ أخذناه بالخطأ ليس من هذا القرار: وعدُه قائمٌ حتى يُردّ.
  IF _again AND _decision IN ('send', 'wait') THEN
    _part := public.refund_part_returned(_id);
    UPDATE public.money_issues SET detail = detail || jsonb_build_object('changed', _issue)
     WHERE sponsorship_id = _id AND kind = 'charge_held_month' AND detail->>'decision' = 'refund' AND NOT detail ? 'changed';
    UPDATE public.transfer_exclusions e SET lifted_by = auth.uid(), lifted_at = now(), lift_reason = btrim(_note)
     WHERE e.reason = 'refund_due' AND e.lifted_at IS NULL AND NOT e.mistake
       AND COALESCE(e.payment_id, e.guest_support_id) IN (SELECT v.source_id FROM public.paid_sums v WHERE v.sponsorship_id = _id);
    IF _decision = 'send' THEN
      PERFORM public.notify(_s.sponsor_id, 'other',
        'تغيّر القرار في ما قلنا إننا سنرده إليك',
        'قلنا إننا سنرد إليك ما لم يُرسل من كفالتك. تغيّر القرار: لن يُرد ' || CASE WHEN _part THEN 'ما بقي منه' ELSE 'إليك' END
          || '، وهو لمن كفلته كما أردته حين دفعت. ولا شيء مطلوب منك.',
        '/sponsorships/' || _id, 'sponsorship_refund_changed', _id);
    ELSE
      PERFORM public.notify(_s.sponsor_id, 'other',
        'تغيّر القرار في ما قلنا إننا سنرده إليك',
        'قلنا إننا سنرد إليك ما لم يُرسل من كفالتك. تغيّر القرار: لن يُرد ' || CASE WHEN _part THEN 'ما بقي منه' ELSE 'إليك' END
          || ' الآن، ويبقى محفوظاً لكفالتك. ولا شيء مطلوب منك.',
        '/sponsorships/' || _id, 'sponsorship_refund_waits', _id);
    END IF;
  END IF;
  IF _decision <> 'refund' THEN RETURN jsonb_build_object('ok', true); END IF;

  IF _s.status NOT IN ('cancelled', 'completed') THEN
    UPDATE public.sponsorships
       SET status = 'completed', ended_at = now(), end_reason = 'admin', paused_until = NULL, next_charge_at = NULL,
           -- ما لا اشتراكَ له لدى مزوّد (تحويلٌ بنكي) لا شيء يُلغى فيه.
           provider_cancel_state = CASE WHEN provider_subscription_id IS NOT NULL THEN 'pending' ELSE provider_cancel_state END,
           provider_cancel_mode = CASE WHEN provider_subscription_id IS NOT NULL THEN 'immediate' ELSE provider_cancel_mode END,
           provider_cancel_attempts = 0, provider_cancel_error = NULL
     WHERE id = _id;
    PERFORM public.close_pending_payments(_id, 'sponsorship_cancelled');
  END IF;
  -- القول نفسه لا يُرسل مرّتين: قرارٌ سابق بالردّ ما زال قائماً، وما قاله لصاحبها يشمل ما ظهر بعده.
  IF NOT _told THEN
    PERFORM public.notify(_s.sponsor_id, 'other',
      'سنرد إليك ما لم يُرسل من كفالتك',
      'كفالتك منتهية' || public.no_more_charges(_id, '، ولن يُخصم منك شيء بعدها')
        || '. وما دفعته منها ولم يُرسل سنرده إليك، ولا شيء مطلوب منك.',
      '/sponsorships/' || _id, 'sponsorship_hold_refund', _id);
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;

-- الوعد بالردّ لا يُغلق بضغطة «عولج»: يُغلقه الردّ نفسه، أو رفع حجز الدفعة بسبب. والمحتجزة تُغلق بقرارها.
CREATE OR REPLACE FUNCTION public.admin_resolve_money_issue(_issue UUID, _note TEXT) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _i public.money_issues%ROWTYPE; _n TEXT := btrim(COALESCE(_note, ''));
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF length(_n) < 3 OR length(_n) > 1000 THEN
    RAISE EXCEPTION 'admin_resolve_money_issue: a note says what was done' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.money_issues WHERE id = _issue AND status = 'open' AND kind IN ('refund_due', 'charge_held_month')) THEN
    RAISE EXCEPTION 'admin_resolve_money_issue: closed by the refund or the decision itself' USING ERRCODE = '55000';
  END IF;
  PERFORM public.guest_support_lock((SELECT (detail->>'guest_support_id')::uuid FROM public.money_issues WHERE id = _issue AND kind = 'guest_extra_charge'));
  UPDATE public.money_issues
     SET status = 'resolved', resolved_by = auth.uid(), resolved_at = now(), resolution_note = _n
   WHERE id = _issue AND status = 'open'
  RETURNING * INTO _i;
  IF _i.id IS NULL THEN
    RAISE EXCEPTION 'admin_resolve_money_issue: no open issue' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.write_audit('money_issue.resolved', 'money_issue', _issue,
    jsonb_build_object('kind', _i.kind, 'sponsorship', _i.sponsorship_id, 'note', _n));
END $$;

-- ── ما دُفع بتحويلٍ بنكي يُردّ باليد (`bank_refunds`): مديرٌ يسجّل ما خرج من البنك، ومديرٌ آخر يؤكّده في الكشف. المبلغ يكتبه
-- من سجّل كما خرج: كلُّ ما بقي على ردّه أو أقلّ منه، ولا أكثر. وما لم يخرج يبقى وعداً يُردّ بحوالةٍ ثانية.
-- الدفعة التي ينتظر بندُها ردّاً باليد، أو رمزُ الرفض. تُقفل الكفالة ثم الدفعة.
CREATE FUNCTION public.bank_refund_target(_issue UUID, OUT refusal jsonb, OUT payment public.sponsorship_payments, OUT due NUMERIC)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID; _s UUID; _org UUID;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT p.id, p.sponsorship_id, o.org_id INTO _id, _s, _org FROM public.money_issues m
    JOIN public.sponsorship_payments p ON p.id::text = m.detail->>'source_id' AND m.detail->>'source' = 'payment'
    JOIN public.sponsorships s ON s.id = p.sponsorship_id JOIN public.orphans o ON o.id = s.orphan_id
   WHERE m.id = _issue AND m.kind = 'refund_due' AND m.provider = 'manual'
     -- ما سُجّل خروجه يُحسم ولو أُغلق بندُه.
     AND (m.status = 'open' OR EXISTS (SELECT 1 FROM public.bank_refunds b WHERE b.payment_id = p.id AND b.status = 'recorded'));
  IF _id IS NULL THEN refusal := public.transfer_no('not_found'); RETURN; END IF;
  IF public.transfer_owns_org(_org) THEN refusal := public.transfer_no('person_is_org'); RETURN; END IF;
  PERFORM public.sponsorship_lock(_s);
  SELECT * INTO payment FROM public.sponsorship_payments WHERE id = _id FOR NO KEY UPDATE;
  -- بعد القفل: رفعُ الحجز في اللحظة نفسها يُرى هنا.
  SELECT x.promised INTO due FROM public.payment_places(NULL, NULL, ARRAY[_s]) x WHERE x.source_id = _id;
  IF COALESCE(due, 0) <= 0 AND NOT EXISTS (SELECT 1 FROM public.bank_refunds b WHERE b.payment_id = _id AND b.status = 'recorded') THEN
    refusal := public.transfer_no('not_found');
  END IF;
END $$;

CREATE FUNCTION public.admin_bank_refund_context(_issue UUID) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t RECORD; _p public.sponsorship_payments;
BEGIN
  SELECT * INTO _t FROM public.bank_refund_target(_issue);
  IF _t.refusal IS NOT NULL THEN RETURN _t.refusal; END IF;
  _p := _t.payment;
  -- `amount` ما بقي على ردّه الآن، و`recorded` ما خرج كما كُتب: يُؤكَّد بمعرّفه ومبلغه، لا بما بقي.
  RETURN jsonb_build_object('ok', true, 'amount', _t.due, 'currency', _p.currency,
    'paid_reference', _p.provider_ref, 'paid_on', public.cc_local_day(_p.paid_at),
    'recorded', (SELECT jsonb_build_object('id', b.id, 'amount', b.amount, 'returned_on', b.returned_on, 'reference', b.bank_reference, 'note', b.note,
                        'mine', b.recorded_by = auth.uid())
                   FROM public.bank_refunds b WHERE b.payment_id = _p.id AND b.status = 'recorded'));
END $$;

CREATE FUNCTION public.admin_bank_refund_record(_issue UUID, _returned_on DATE, _reference TEXT, _note TEXT, _amount NUMERIC) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t RECORD; _p public.sponsorship_payments; _ref TEXT := btrim(COALESCE(_reference, '')); _id UUID;
BEGIN
  SELECT * INTO _t FROM public.bank_refund_target(_issue);
  IF _t.refusal IS NOT NULL THEN RETURN _t.refusal; END IF;
  _p := _t.payment;
  IF NOT public.transfer_reason_ok(_note) THEN RETURN public.transfer_no('note_required'); END IF;
  IF length(_ref) NOT BETWEEN 3 AND 100 THEN RETURN public.transfer_no('bad_reference'); END IF;
  IF _returned_on IS NULL OR _returned_on > public.transfer_today() OR _returned_on < public.cc_local_day(_p.paid_at) THEN
    RETURN public.transfer_no('bad_date');
  END IF;
  IF EXISTS (SELECT 1 FROM public.bank_refunds WHERE payment_id = _p.id AND status = 'recorded') THEN
    RETURN public.transfer_no('already_recorded');
  END IF;
  -- ما يُقيَّد هو ما كتبه من سجّل، لا ما بقي: شاشةٌ فُتحت قبل أن يتغيّر لا تقيّد مبلغاً لم يره صاحبها.
  IF _amount IS NULL OR NOT public.transfer_money_ok(_amount) THEN RETURN public.transfer_no('bad_amount'); END IF;
  IF _amount > _t.due THEN RETURN public.transfer_no('over_due', jsonb_build_object('due', _t.due, 'currency', _p.currency)); END IF;
  -- مرجع التحويل الذي وصل ليس مرجع الذي خرج، ومرجعٌ واحد لا يردّ دفعتين.
  IF lower(_ref) = lower(btrim(COALESCE(_p.provider_ref, '')))
     OR EXISTS (SELECT 1 FROM public.bank_refunds WHERE lower(bank_reference) = lower(_ref) AND status <> 'rejected') THEN
    RETURN public.transfer_no('reference_used');
  END IF;
  INSERT INTO public.bank_refunds (payment_id, amount, currency, returned_on, bank_reference, note, recorded_by)
  VALUES (_p.id, _amount, _p.currency, _returned_on, _ref, btrim(_note), auth.uid()) RETURNING id INTO _id;
  PERFORM public.write_audit('bank_refund.record', 'money_issue', _issue,
    jsonb_build_object('bank_refund', _id, 'payment', _p.id, 'amount', _amount, 'currency', _p.currency, 'reference', _ref, 'note', btrim(_note)));
  RETURN jsonb_build_object('ok', true);
END $$;

-- `_refund` ما رآه من يؤكّد على شاشته: إن حُسم وسُجّل غيرُه بعده لا يُؤكَّد ما لم يره.
CREATE FUNCTION public.admin_bank_refund_decide(_issue UUID, _confirm BOOLEAN, _note TEXT, _refund UUID) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t RECORD; _p public.sponsorship_payments; _b public.bank_refunds; _cn TEXT;
BEGIN
  SELECT * INTO _t FROM public.bank_refund_target(_issue);
  IF _t.refusal IS NOT NULL THEN RETURN _t.refusal; END IF;
  _p := _t.payment;
  SELECT * INTO _b FROM public.bank_refunds WHERE payment_id = _p.id AND status = 'recorded' FOR UPDATE;
  IF NOT FOUND THEN RETURN public.transfer_no('not_recorded'); END IF;
  IF _b.id IS DISTINCT FROM _refund THEN RETURN public.transfer_no('stale_view'); END IF;
  IF _b.recorded_by = auth.uid() THEN RETURN public.transfer_no('same_person'); END IF;
  IF NOT public.transfer_reason_ok(_note) THEN RETURN public.transfer_no('note_required'); END IF;
  IF _confirm IS NULL THEN RETURN public.transfer_no('bad_decision'); END IF;
  UPDATE public.bank_refunds SET status = CASE WHEN _confirm THEN 'confirmed' ELSE 'rejected' END,
         decided_by = auth.uid(), decided_at = now(), decision_note = btrim(_note) WHERE id = _b.id;
  IF _confirm THEN
    _cn := public.sponsorship_credit_note_no();
    INSERT INTO public.sponsorship_refund_events
      (kind, payment_id, sponsorship_id, sponsor_id, provider, payment_ref, provider_event_id, amount, currency, credit_note_no, recorded_by, note)
    VALUES ('refund', _p.id, _p.sponsorship_id, _p.sponsor_id, 'manual', _b.bank_reference, 'bank_refund:' || _b.id,
            _b.amount, _b.currency, _cn, _b.recorded_by, _b.note);
    -- ما أُنفق من الدفعة في سجلّ الدعم لم يُردّ: تبقى مدفوعةً بما رُدّ منها.
    UPDATE public.sponsorship_payments SET refunded_amount = refunded_amount + _b.amount,
           status = CASE WHEN refunded_amount + _b.amount >= amount THEN 'refunded' ELSE status END WHERE id = _p.id;
  END IF;
  PERFORM public.write_audit('bank_refund.' || CASE WHEN _confirm THEN 'confirm' ELSE 'reject' END, 'money_issue', _issue,
    jsonb_build_object('bank_refund', _b.id, 'payment', _p.id, 'amount', _b.amount, 'currency', _b.currency, 'note', btrim(_note)));
  RETURN jsonb_build_object('ok', true);
END $$;

-- «80.00 USD · شهر 2026-11، 2026-12»: ما لم يُرسل، بعملته وأشهره. فارغٌ إن لم يكن.
CREATE FUNCTION public.unsent_text(_months JSONB) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  WITH x AS (SELECT q->>'month' AS month, q->>'currency' AS currency, (q->>'amount')::numeric AS amount
               FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_months) = 'array' THEN _months ELSE '[]'::jsonb END) q)
  SELECT string_agg(s.amount || ' ' || s.currency, ' و') || ' · شهر ' || (SELECT string_agg(DISTINCT x.month, '، ') FROM x)
    FROM (SELECT x.currency, sum(x.amount)::text AS amount FROM x GROUP BY 1 ORDER BY 1) s
$$;

-- ما بقي من مال من غادر، كما هو الآن لا كما كان يوم غادر: ما أُرسل أو رُدّ أو وُعد بردّه لا يُذكر أنه ينتظر. لبنود الخروج
-- المفتوحة كلّها في سؤالٍ واحد، بمعرّف كلّ طفل: سؤالٌ لكلّ بندٍ يُثقل الصندوق ثانيةً لكلّ أربعين طفلاً.
CREATE FUNCTION public.child_exits_money() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_object_agg(q.orphan_id, q.said) FROM (
    SELECT u.orphan_id, COALESCE(' · دُفع ولم يُرسل ' || public.unsent_text(jsonb_agg(u.line) FILTER (WHERE NOT u.undecided)), '')
        || COALESCE(' · دُفع قبل انتقال الطفل ولم يُقل أسُوّي ' || public.unsent_text(jsonb_agg(u.line) FILTER (WHERE u.undecided)), '') AS said
      FROM (SELECT s.orphan_id, n.undecided, jsonb_build_object('month', to_char(n.month, 'YYYY-MM'), 'amount', n.amount, 'currency', n.currency) AS line
              FROM public.sponsorships_unsent(ARRAY(SELECT s.id FROM public.sponsorships s JOIN public.money_issues m ON m.orphan_id = s.orphan_id
                                                     WHERE m.kind = 'child_exit' AND m.status = 'open' AND s.status <> 'pending_payment')) n
              JOIN public.sponsorships s ON s.id = n.sponsorship_id WHERE NOT n.promised) u GROUP BY 1) q
$$;

-- عناوين البنود الجديدة في صندوق القرارات. تُضاف في مكانها، ويسقط الإصدار إن تغيّر النصّ الذي تُضاف إليه.
DO $do$
DECLARE _def TEXT := pg_get_functiondef('public.admin_decision_inbox()'::regprocedure);
        _else TEXT := $t$ELSE 'تعذّر إلغاء الاشتراك لدى المزوّد · أُلغِه من لوحته'$t$;
        _exit TEXT := $t$|| ' كفالة · تحقّق من إيقاف التحصيل'$t$;
        _child TEXT := 'FROM public.money_issues m LEFT JOIN public.orphans o ON o.id = m.orphan_id';
BEGIN
  -- بندُ دفعةٍ رُدّت أو نوزعت يحمل كفالته لا طفله: كان عنوانه «دفعة» بلا اسم. يُسمّى بطفل كفالته، إلا خصم من دفع
  -- بلا حساب: يُعرف بإيصاله وحده.
  IF position(_child IN _def) = 0 THEN RAISE EXCEPTION 'admin_decision_inbox changed: name the child of a money item by hand'; END IF;
  _def := replace(_def, _child, 'FROM public.money_issues m LEFT JOIN public.sponsorships ms ON ms.id = m.sponsorship_id
          LEFT JOIN public.orphans o ON o.id = COALESCE(m.orphan_id, CASE WHEN m.kind <> ''guest_extra_charge'' THEN ms.orphan_id END)');
  -- خروج الطفل يذكر ما بقي ممّا دُفع له ولم يُرسل، بمبلغه وأشهره.
  IF position(_exit IN _def) = 0 THEN RAISE EXCEPTION 'admin_decision_inbox changed: name the unsent money of a child exit by hand'; END IF;
  _def := replace(_def, _exit, _exit || $t$ || COALESCE((SELECT public.child_exits_money()) ->> m.orphan_id::text, '')$t$);
  IF position(_else IN _def) = 0 THEN RAISE EXCEPTION 'admin_decision_inbox changed: add the charge stop labels by hand'; END IF;
  EXECUTE replace(_def, _else, $t$WHEN 'refund_due' THEN CASE WHEN m.provider <> 'manual' THEN 'مبلغ يجب رده عند مزوّد الدفع · '
                   WHEN EXISTS (SELECT 1 FROM public.bank_refunds b WHERE b.payment_id::text = m.detail->>'source_id' AND b.status = 'recorded')
                   THEN 'رد بتحويل بنكي ينتظر تأكيد مديرٍ آخر · ' ELSE 'مبلغ يجب رده بتحويل بنكي · ' END
                   || COALESCE((SELECT b.amount::text || ' ' || b.currency FROM public.bank_refunds b WHERE b.payment_id::text = m.detail->>'source_id' AND b.status = 'recorded'),
                               m.amount::text || ' ' || m.currency, '') || COALESCE(' · شهر ' || (m.detail->>'month'), '')
                   || COALESCE(' · ' || m.provider_payment_id, '')
                 WHEN 'charge_held_month' THEN CASE WHEN m.detail ? 'again' THEN 'وُعد بردّه وأُعيد السؤال · يُجيب غيرُ من وعد' ELSE CASE m.detail->>'cause'
                     WHEN 'left' THEN 'غادر الطفل ولم يُرسل ما دُفع له · ردّوه إلى صاحبه، أو انتظروا بسبب'
                     WHEN 'ended' THEN 'انتهت الكفالة ولم يُرسل ما دُفع فيها · ردّوه إلى صاحبه، أو انتظروا بسبب'
                     ELSE 'كفالة محتجزة منذ أكثر من شهر · انتظروا، أو ردّوا ما لم يُرسل وأنهوها' END END
                   || COALESCE(' · ' || public.unsent_text(m.detail->'months'), '')
                   || COALESCE(' · قولوا أوّلاً أسُوّي ما دُفع قبل انتقال الطفل: ' || public.unsent_text(m.detail->'undecided'), '')
                 WHEN 'guest_extra_charge' THEN 'خصمٌ زائد على بطاقة من دفع بلا حساب · ' || COALESCE(m.amount::text || ' ' || m.currency, '')
                   || COALESCE(' · ' || m.provider_payment_id, '') || COALESCE(' · إيصاله ' || (m.detail->>'receipt_no'), '')
                   || ' · رُدّوا هذه الدفعة وحدها من لوحة المزوّد'
                 WHEN 'event_unapplied' THEN 'خبرٌ من مزوّد الدفع لم يُقيَّد عندنا'
                   || CASE split_part(m.detail->>'event_type', '.', 2) WHEN 'succeeded' THEN ' · دفعة' WHEN 'charged' THEN ' · خصم شهري' WHEN 'refunded' THEN ' · ردّ'
                        WHEN 'disputed' THEN ' · منازعة' WHEN 'failed' THEN ' · خصمٌ تعثّر' ELSE ' · حال اشتراك' END
                   || COALESCE(' ' || m.amount::text || ' ' || m.currency, '') || ' · ' || COALESCE(m.detail->>'payment_ref', m.provider_event_id)
                 WHEN 'charge_stop_failed' THEN 'لم يتوقّف الخصم الشهري عند مزوّد الدفع · أوقفوه من لوحته'
                 WHEN 'charge_resume_failed' THEN 'لم يعد الخصم الشهري عند مزوّد الدفع · أعيدوه من لوحته'
                 $t$ || _else);
END $do$;

-- ═══════════════════════════════════════════════════════════════
-- ٨) ما يقرؤه الكافل
-- ═══════════════════════════════════════════════════════════════
-- `charge`: لا يُقال «أوقفناه» إلا بعد تأكيد المزوّد، ويبقى مقولاً حتى يضغط هو «تابع الكفالة». ولا يُقال واشتراكٌ ثانٍ لها حيّ: ما
-- زال يُخصم به. و`second` كفالاته كلُّها، جاريةً أو منتهية، التي لها ثانٍ كهذا: لا تعد شاشةٌ فيها بألّا يُخصم شيء.
CREATE OR REPLACE FUNCTION public.my_giving_state() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT jsonb_build_object('sponsorships', COALESCE(jsonb_agg(
           jsonb_build_object(
             'id', s.id,
             'past_due_month', CASE WHEN t.id IS NULL AND b.provider_status IN ('past_due', 'unpaid')
                                    THEN to_char(b.past_due_month, 'YYYY-MM') END,
             'charge', CASE WHEN t.state = 'released' THEN 'released'
                            WHEN t.stopped_at IS NOT NULL AND public.no_more_charges(s.id, 'stopped') <> '' THEN 'stopped' ELSE 'on' END)
           ORDER BY s.created_at, s.id), '[]'::jsonb))
         || COALESCE((SELECT jsonb_build_object('second', jsonb_agg(x.id ORDER BY x.id)) FROM public.sponsorships x
                       WHERE x.sponsor_id = auth.uid() AND public.no_more_charges(x.id, 'x') = '' HAVING count(*) > 0), '{}'::jsonb)
    FROM public.sponsorships s
    LEFT JOIN public.sponsorship_billing b ON b.sponsorship_id = s.id
    LEFT JOIN public.transfer_charge_stops t ON t.sponsorship_id = s.id AND t.state NOT IN ('restarted', 'ended')
   WHERE s.sponsor_id = auth.uid() AND s.status IN ('active', 'paused');
$fn$;

-- إيقافُنا لا يُنقص ما يراه الكافل: لا مهلة ستين يوماً على ملفّ الطفل، ولا انقطاع خبره.
CREATE OR REPLACE FUNCTION public.sponsors_orphan(_orphan_id UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sponsorships s
    WHERE s.orphan_id = _orphan_id AND s.sponsor_id = auth.uid()
      AND (public.sponsorship_runs(s.id)
           OR (s.status IN ('completed', 'paused')
               AND COALESCE(s.status_changed_at, s.ended_at, s.updated_at, s.created_at)
                   > now() - public.sponsor_access_grace())));
$$;
CREATE OR REPLACE FUNCTION public.can_view_child_update(_path TEXT) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.child_updates u
     WHERE (u.storage_path = _path OR u.poster_path = _path)
       AND (public.country_can(u.country_code, 'read')
            OR (u.status = 'approved' AND EXISTS (
                  SELECT 1 FROM public.sponsorships s
                   WHERE s.orphan_id = u.orphan_id AND s.sponsor_id = auth.uid() AND public.sponsorship_runs(s.id)))));
$$;
CREATE OR REPLACE FUNCTION public.my_child_updates(_orphan UUID) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('ok', true, 'items', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
             'id', u.id, 'kind', u.kind, 'storage_path', u.storage_path, 'poster_path', u.poster_path,
             'duration_seconds', u.duration_seconds, 'caption_ar', u.caption_ar,
             'caption_en', u.caption_en, 'at', u.reviewed_at)
           ORDER BY u.reviewed_at DESC)
      FROM public.child_updates u
     WHERE u.orphan_id = _orphan AND u.status = 'approved'
       AND EXISTS (SELECT 1 FROM public.sponsorships s
                    WHERE s.orphan_id = _orphan AND s.sponsor_id = auth.uid() AND public.sponsorship_runs(s.id))), '[]'::jsonb));
$$;

-- وتصله أخبار طفله كما كانت: التقرير المنشور لمن أوقفنا خصمه كغيره.
CREATE OR REPLACE FUNCTION public.cc_journey_sponsorship_live(_s UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.id = _s AND s.ended_at IS NULL) AND public.sponsorship_runs(_s)
$$;

-- ═══════════════════════════════════════════════════════════════
-- ٩) الصلاحيات
-- ═══════════════════════════════════════════════════════════════
REVOKE ALL ON FUNCTION public.transfer_charge_stop_days(), public.sponsorship_held_since(UUID), public.sponsorship_money_held(UUID),
  public.sponsorship_stop_live(UUID), public.sponsorship_runs(UUID), public.charge_issue_resolve(UUID, TEXT[], TEXT),
  public.charge_stop_confirmed(UUID), public.charge_stop_resumed(UUID), public.refund_due_open(UUID, TEXT, UUID, BOOLEAN),
  public.charge_stop_mistake(UUID, UUID), public.charge_stop_verdict(UUID, TIMESTAMPTZ), public.sponsorships_unsent(UUID[]),
  public.sponsorship_unsent(UUID), public.transfer_charge_stop_tick(INTEGER), public.charge_held_month_tick(),
  public.charge_pauses_due(INTEGER, UUID[]), public.mark_charge_pause_result(UUID, TEXT, TEXT, TEXT),
  public.charge_resume_begin(UUID, UUID), public.admin_charge_hold_context(UUID),
  public.admin_charge_hold_decide(UUID, TEXT, TEXT, TEXT), public.transfer_charge_stop_log(), public.charge_stop_follows_end(),
  public.refund_due_issue_follows(), public.refund_due_amount_follows(), public.refund_due_follows_dispute(),
  public.charge_hold_moot(UUID), public.charge_hold_needs_officer(UUID), public.charge_hold_raise(UUID[]), public.charge_hold_pending(UUID[]),
  public.charge_hold_touch(UUID[]), public.refund_due_follow(UUID[]), public.charge_hold_on_end(), public.refund_due_sync(UUID),
  public.unsent_text(JSONB), public.child_exits_money(), public.bank_refund_target(UUID), public.admin_bank_refund_context(UUID),
  public.admin_bank_refund_record(UUID, DATE, TEXT, TEXT, NUMERIC), public.admin_bank_refund_decide(UUID, BOOLEAN, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refund_due_sync_all(), public.charge_hold_shown(UUID), public.refund_part_returned(UUID), public.refund_ways(UUID), public.charge_hold_can_send(UUID), public.refund_promised_by_me(UUID),
  public.refund_being_recorded(UUID), public.admin_refund_ask_again(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_charge_stop_tick(INTEGER), public.charge_held_month_tick(), public.charge_pauses_due(INTEGER, UUID[]),
  public.mark_charge_pause_result(UUID, TEXT, TEXT, TEXT), public.charge_resume_begin(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_charge_hold_context(UUID), public.admin_charge_hold_decide(UUID, TEXT, TEXT, TEXT), public.admin_refund_ask_again(UUID, TEXT),
  public.admin_bank_refund_context(UUID), public.admin_bank_refund_record(UUID, DATE, TEXT, TEXT, NUMERIC),
  public.admin_bank_refund_decide(UUID, BOOLEAN, TEXT, UUID) TO authenticated;
