-- لكلّ طفلٍ كافلٌ واحد لكلّ جزءٍ من حاجته: القاعدة مرّةً واحدة، وكلّ طريقٍ يسألها.
--
--   أ. لا تُكفل حاجة الطفل فوقها بصمت: إمّا أن الدافع رأى الزيادة واختارها، وإمّا أن المال يعود ويُقال له.
--   ب. لا يُرسَل أحدٌ ليدفع ما سيُرفض حين يصل.
--   ج. المال الذي وصل له طريقٌ دائماً: يُقيَّد، أو يُردّ بخطوةٍ إدارية مسمّاة.
--   د. من لم يدفع لا يُغلق طفلاً على غيره أطول من مدّةٍ معلنة، وما تعرضه الصفحة هو ما يقبله الخادم.
--   هـ. ما يقرؤه الداعم يوافق المال.
--
-- من يشغل مكاناً على الطفل، وإلى متى، وكم بقي: `child_held_places` و`child_others`. لا دالّة تحسبه وحدها. وكلّ
-- طريقٍ إلى الدفع يكتب صفّه المعلّق (أو يربط صفحة الضيف) قبل أن يعطي رابطاً أو بيانات بنك: ذلك الإدراج يقفل
-- الطفل ويرفض ويكتب `held_until`، ولا تُحسب نهاية الحجز بعده مرّةً ثانية.

-- ═══ ١. الأماكن على الطفل ═══

ALTER TABLE public.sponsorship_payments ADD COLUMN held_until TIMESTAMPTZ, ADD COLUMN need_seen NUMERIC(12,2);
ALTER TABLE public.guest_supports ADD COLUMN held_until TIMESTAMPTZ, ADD COLUMN need_seen NUMERIC(12,2);
COMMENT ON COLUMN public.sponsorship_payments.held_until IS 'إلى متى يحجز هذا الطلب مكانه على الطفل. يُكتب عند الفتح وحده؛ فارغٌ: فُتح ولا يحجز.';
COMMENT ON COLUMN public.sponsorship_payments.need_seen IS 'حاجة الطفل الشهرية يوم فُتحت الصفحة: عليها يُحكم في مالٍ دُفع داخل حجزه.';
COMMENT ON COLUMN public.guest_supports.held_until IS 'إلى متى تحجز صفحة الضيف المفتوحة الطفل. يُكتب عند الفتح وحده.';
COMMENT ON COLUMN public.guest_supports.need_seen IS 'حاجة الطفل الشهرية يوم فُتحت الصفحة: ما زاد عنها اختاره، وما نقصت بعده يُقال له عند ربطه.';
CREATE INDEX idx_payments_held ON public.sponsorship_payments (held_until) WHERE status = 'pending' AND held_until IS NOT NULL;
CREATE INDEX idx_guest_supports_held ON public.guest_supports (orphan_id, held_until) WHERE held_until IS NOT NULL;
CREATE INDEX idx_guest_supports_device_held ON public.guest_supports (ip_hash) WHERE status = 'pending_payment' AND held_until IS NOT NULL;

-- المدد في مكانٍ واحد. `most`: التكرار لا يمدّ الحجز بعدها منذ أوّل فتحٍ خلال `window`.
CREATE FUNCTION public.child_hold_for(_kind text) RETURNS interval
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE _kind WHEN 'card' THEN interval '24 hours' WHEN 'transfer' THEN interval '14 days'
                    WHEN 'most' THEN interval '14 days' WHEN 'window' THEN interval '28 days' END;
$$;
-- كم طفلاً يحجز حسابٌ واحد أو جهازٌ واحد بلا دفعٍ في الوقت نفسه. ما بعدها يُفتح ولا يحجز.
CREATE FUNCTION public.child_holds_most() RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$ SELECT 3 $$;

-- كلّ مكانٍ لا تحسبه `funded_monthly`. `owners`: من هو؛ ومن كان واحداً من أصحابه لا يمنعه مكانه هو.
-- `Infinity`: الطفل كلّه، أو ما لا يُعرف قدرُه بعملة حاجته.
CREATE VIEW public.child_held_places AS
  -- طلبٌ له صفحة دفعٍ مفتوحة أو تحويلٌ أُعلن: مكانٌ واحد مهما تعدّدت صفحاته.
  SELECT s.orphan_id, ARRAY['u:' || s.sponsor_id] AS owners,
         CASE WHEN COALESCE(p.provider, 'manual') = 'manual' THEN 'transfer' ELSE 'card' END AS kind,
         s.amount, p.held_until AS until, false AS paid
    FROM public.sponsorship_payments p JOIN public.sponsorships s ON s.id = p.sponsorship_id
   WHERE p.status = 'pending' AND p.held_until > now()
     AND s.status = 'pending_payment' AND s.type IN ('monthly', 'partial')
     AND NOT EXISTS (SELECT 1 FROM public.sponsorship_payments q
                      WHERE q.sponsorship_id = p.sponsorship_id AND q.status = 'pending' AND (q.held_until, q.id) > (p.held_until, p.id))
     AND NOT EXISTS (SELECT 1 FROM public.manual_transfer_recordings r WHERE r.sponsorship_id = s.id)
  UNION ALL
  -- تحويلٌ سجّله مدير: يحجز حتى يؤكّده الثاني أو يُسحب التسجيل.
  SELECT s.orphan_id, ARRAY['u:' || s.sponsor_id], 'recorded', s.amount, 'infinity'::timestamptz, false
    FROM public.manual_transfer_recordings r JOIN public.sponsorships s ON s.id = r.sponsorship_id
   WHERE s.status = 'pending_payment' AND s.type IN ('monthly', 'partial')
  UNION ALL
  -- صفحة ضيفٍ مفتوحة: الطفل كلّه. والجهاز الواحد شخصٌ واحد ولو فتح صفحتين.
  SELECT g.orphan_id, ARRAY['g:' || g.id, 'd:' || COALESCE(g.ip_hash, g.id::text)], 'card', 'Infinity'::numeric, g.held_until, false
    FROM public.guest_supports g
   WHERE g.kind = 'child_monthly' AND g.status = 'pending_payment' AND g.held_until > now()
  UNION ALL
  -- ضيفٌ دفع شهره الأوّل ولم يربطه بعد.
  SELECT g.orphan_id, ARRAY['g:' || g.id], 'reserved', 'Infinity'::numeric, g.reserved_until, true
    FROM public.guest_supports g
   WHERE g.kind = 'child_monthly' AND g.status = 'paid' AND g.reserved_until > now()
  UNION ALL
  -- كفالةٌ جارية بغير عملة الحاجة: لا تدخل المموَّل، فتُحسب هنا بآخر سعر. ولا سعر: لا يُعرف ما بقي.
  SELECT s.orphan_id, ARRAY['u:' || s.sponsor_id], 'other_currency',
         COALESCE((SELECT f.converted FROM public.fx_convert(s.currency, o.currency, s.amount) f), 'Infinity'::numeric), 'infinity'::timestamptz, true
    FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id AND o.currency <> s.currency
   WHERE s.status IN ('active', 'paused') AND s.type IN ('monthly', 'partial');
REVOKE ALL ON public.child_held_places FROM PUBLIC, anon, authenticated;

-- كم على الطفل لغير `_mine`: المموَّل وما يُحجز فوقه. `_paid_only`: من دفع وحدهم، لا من فتح صفحةً ولم يدفع.
-- plpgsql لأن خطّته تُحفظ: تُسأل عن الطفل الواحد مرّاتٍ في كلّ طلب.
CREATE FUNCTION public.child_others(_orphan uuid, _mine text[] DEFAULT '{}', _paid_only boolean DEFAULT false)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  RETURN (SELECT GREATEST(o.funded_monthly - COALESCE((SELECT sum(s.amount) FROM public.sponsorships s
             WHERE s.orphan_id = o.id AND s.currency = o.currency AND s.type IN ('monthly', 'partial')
               AND s.status IN ('active', 'paused') AND 'u:' || s.sponsor_id = ANY (_mine)), 0), 0)
       + COALESCE((SELECT sum(h.amount) FROM public.child_held_places h
                    WHERE h.orphan_id = o.id AND NOT h.owners && _mine AND (h.paid OR NOT _paid_only)), 0)
    FROM public.orphans o WHERE o.id = _orphan);
END $$;

-- وحدةٌ واحدة من عملة الدفع بعملة الحاجة: ما دونها تقريبٌ، لا زيادةٌ اختارها أحد ولا بقيّةٌ يدفعها أحد.
CREATE FUNCTION public.pay_unit(_s public.sponsorships) RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT GREATEST(CASE WHEN _s.charge_amount > 0 THEN _s.amount / _s.charge_amount ELSE 1 END, 0.01);
$$;

-- كم بقي من حاجته وعليه `_others`؟ وما دون وحدةٍ ممّا يُدفع عليه صفر: اكتمل. منه الباب والصفحة والقوائم والخارطة
-- وحالُ الملفّ، ولا دالّة تقارن المموَّل بالحاجة وحدها. و`child_units`: أكبرُ وحدةٍ يُدفع بها عليه، حيث تختلف العملتان.
CREATE FUNCTION public.left_of(_need numeric, _others numeric, _unit numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN _others <= 0 THEN _need WHEN _need - _others < GREATEST(1, _unit) THEN 0 ELSE _need - _others END;
$$;
CREATE VIEW public.child_units AS
  SELECT s.orphan_id, s.currency, max(public.pay_unit(s)) AS unit FROM public.sponsorships s
   WHERE s.charge_amount IS NOT NULL AND s.type IN ('monthly', 'partial') AND s.status IN ('pending_payment', 'active', 'paused') GROUP BY 1, 2;
REVOKE ALL ON public.child_units FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.child_left(_orphan uuid, _others numeric, _need numeric DEFAULT NULL) RETURNS numeric
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  RETURN (SELECT public.left_of(GREATEST(o.monthly_need, _need), _others, (SELECT u.unit FROM public.child_units u WHERE u.orphan_id = o.id AND u.currency = o.currency))
            FROM public.orphans o WHERE o.id = _orphan);
END $$;
-- وكم بقي منها لمن هو `_mine`.
CREATE FUNCTION public.child_room(_orphan uuid, _mine text[] DEFAULT '{}', _paid_only boolean DEFAULT false)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.child_left(_orphan, public.child_others(_orphan, _mine, _paid_only));
$$;

-- للقوائم مرّةً واحدة: كم بقي من كلّ طفلٍ عليه شيء، وهل اكتمل أم يحجزه من لم يصل ماله بعد. ومن ليس فيها فحاجتُه كلّها.
CREATE FUNCTION public.children_room() RETURNS TABLE(orphan_id uuid, room numeric, reserved boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT o.id, public.left_of(o.monthly_need, o.funded_monthly + COALESCE(h.held, 0), u.unit),
         public.left_of(o.monthly_need, o.funded_monthly + COALESCE(h.held, 0), u.unit) <= 0 AND public.left_of(o.monthly_need, o.funded_monthly, u.unit) > 0
    FROM public.orphans o LEFT JOIN (SELECT p.orphan_id, sum(p.amount) AS held FROM public.child_held_places p GROUP BY 1) h ON h.orphan_id = o.id
    LEFT JOIN public.child_units u ON u.orphan_id = o.id AND u.currency = o.currency
   WHERE o.status IN ('approved', 'fully_sponsored') AND (o.funded_monthly > 0 OR h.held IS NOT NULL);
$$;

-- قدرُ الطلب بعملة حاجة الطفل اليوم: تختلفان حين تتغيّر عملة الحاجة بعده، وما لا سعر له لا يُعرف قدره.
CREATE FUNCTION public.request_amount(_s public.sponsorships) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN o.currency = _s.currency THEN _s.amount
              ELSE COALESCE((SELECT f.converted FROM public.fx_convert(_s.currency, o.currency, _s.amount) f), 'Infinity'::numeric) END
    FROM public.orphans o WHERE o.id = _s.orphan_id;
$$;

-- هل يسع الطفل هذا الطلب؟ `ok`، أو `child_taken` حين لم يترك غيره شيئاً، أو `request_too_big` حين يبقى جزءٌ أو نقصت
-- الحاجة ولا أحد عليه (`shared` كاذبة). والزيادة تُقارن بما رآه صاحبها واختاره، ولا تُختار على طفلٍ لضيفٍ كلُّه. ومن
-- أعطى مرّةً لا يأخذ مكاناً.
CREATE FUNCTION public.request_fit(_s public.sponsorships, _paid_only boolean DEFAULT false, _need numeric DEFAULT NULL)
RETURNS TABLE(code text, room numeric, shared boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN _s.type IN ('monthly', 'partial') AND x.others = 'Infinity' THEN 'child_taken'
              WHEN _s.type NOT IN ('monthly', 'partial')
                OR public.request_amount(_s) - r.room - COALESCE(_s.excess_at_creation, 0) < public.pay_unit(_s) THEN 'ok'
              WHEN r.room <= 0 AND x.others > 0 THEN 'child_taken' ELSE 'request_too_big' END, r.room, x.others > 0
    FROM public.orphans o
   CROSS JOIN LATERAL (SELECT public.child_others(o.id, ARRAY['u:' || _s.sponsor_id], _paid_only) AS others) x
   CROSS JOIN LATERAL (SELECT public.child_left(o.id, x.others, _need) AS room) r
   WHERE o.id = _s.orphan_id;
$$;

-- مالٌ وصل لطلبٍ لم يبدأ: هل سبقه غيرُه؟ يُحكم بوقت الدفع لا بوقت وصول خبره. من دفع داخل حجزه لا يسبقه إلا من
-- دفع، وبالحاجة التي رآها؛ ومن دفع بعده يسبقه أيضاً من يدفع الآن. ونقصُ الحاجة وحده لا يردّ مال أحد.
CREATE FUNCTION public.request_overtaken(_s public.sponsorships, _at timestamptz) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT f.code <> 'ok' AND f.shared
    FROM (SELECT count(*) > 0 AS inside, max(p.need_seen) AS need FROM public.sponsorship_payments p
           WHERE p.sponsorship_id = _s.id AND p.held_until > _at AND p.created_at <= _at + interval '1 hour') h
   CROSS JOIN LATERAL public.request_fit(_s, h.inside, h.need) f;
$$;

-- إلى متى يحجز ما يُفتح الآن. التكرار لا يمدّ الحجز، ومن يحجز ثلاثة أطفالٍ بلا دفعٍ لا يحجز رابعاً.
CREATE FUNCTION public.child_hold_until(_orphan uuid, _sponsor uuid, _device text, _kind text) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _first TIMESTAMPTZ; _until TIMESTAMPTZ;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('child_hold:' || COALESCE(_sponsor::text, _device, _orphan::text), 0));
  IF _sponsor IS NOT NULL THEN
    SELECT min(p.created_at) INTO _first FROM public.sponsorship_payments p JOIN public.sponsorships s ON s.id = p.sponsorship_id
     WHERE p.sponsor_id = _sponsor AND s.orphan_id = _orphan AND p.held_until IS NOT NULL
       AND p.created_at > now() - public.child_hold_for('window');
  ELSE
    SELECT min(g.created_at) INTO _first FROM public.guest_supports g
     WHERE g.ip_hash = _device AND g.orphan_id = _orphan AND g.held_until IS NOT NULL
       AND g.created_at > now() - public.child_hold_for('window');
  END IF;
  _until := LEAST(now() + public.child_hold_for(_kind), COALESCE(_first, now()) + public.child_hold_for('most'));
  IF _until <= now() OR public.child_holds_most() <= (
       SELECT count(DISTINCT h.orphan_id) FROM public.child_held_places h
        WHERE NOT h.paid AND h.kind <> 'recorded' AND h.orphan_id <> _orphan
          AND h.owners && ARRAY[COALESCE('u:' || _sponsor, 'd:' || _device)]) THEN RETURN NULL; END IF;
  RETURN _until;
END $$;

-- ═══ ٢. الباب: صفّ الدفع المعلّق ═══

-- هل ينتظر هذا الطلب دفعاً؟ والموقوفة يحكم عليها الخادم: قد يتابعها صاحبها باشتراكٍ جديد.
CREATE FUNCTION public.request_closed(_s public.sponsorships) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN _s.status IN ('cancelled', 'completed') THEN 'sponsorship_ended' WHEN _s.status = 'active' THEN 'sponsorship_not_due' END;
$$;

-- يقفل الطفل، ويرفض ما لا يسعه، ويكتب مدّة الحجز. فلا يخرج رابطٌ ولا بيانات بنكٍ لمالٍ يُرفض حين يصل.
CREATE FUNCTION public.hold_child_place() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _s public.sponsorships; _fit RECORD; _need NUMERIC; _cur TEXT;
        _kind TEXT := CASE WHEN COALESCE(NEW.provider, 'manual') = 'manual' THEN 'transfer' ELSE 'card' END;
BEGIN
  SELECT * INTO _s FROM public.sponsorship_lock(NEW.sponsorship_id);
  -- أُغلق الطلب أو بدأت كفالته بين ضغطة الدفع وفتح صفحتها: لا صفحة.
  IF public.request_closed(_s) IS NOT NULL THEN RAISE EXCEPTION '%', public.request_closed(_s) USING ERRCODE = '42501'; END IF;
  IF _s.status IS DISTINCT FROM 'pending_payment' OR _s.type NOT IN ('monthly', 'partial') THEN RETURN NEW; END IF;
  -- ما انتهت مدّته من صفحات هذا الطلب يُغلق فيتحرّر مفتاحه: الجديدة صفٌّ جديد بحجزها.
  UPDATE public.sponsorship_payments p
     SET status = 'failed', failure_reason = 'checkout_expired', idempotency_key = p.idempotency_key || ':expired:' || p.id
   WHERE p.sponsorship_id = _s.id AND p.status = 'pending'
     AND p.created_at <= now() - public.child_hold_for(CASE WHEN COALESCE(p.provider, 'manual') = 'manual' THEN 'transfer' ELSE 'card' END);
  SELECT * INTO STRICT _fit FROM public.request_fit(_s);
  SELECT o.monthly_need, o.currency INTO STRICT _need, _cur FROM public.orphans o WHERE o.id = _s.orphan_id;
  IF _fit.code <> 'ok' THEN RAISE EXCEPTION '%', _fit.code USING ERRCODE = '42501', DETAIL = _fit.room || ' ' || _cur; END IF;
  NEW.need_seen := _need;
  NEW.held_until := public.child_hold_until(_s.orphan_id, _s.sponsor_id, NULL, _kind);
  RETURN NEW;
END $$;
CREATE TRIGGER hold_child_place BEFORE INSERT ON public.sponsorship_payments
  FOR EACH ROW WHEN (NEW.status = 'pending') EXECUTE FUNCTION public.hold_child_place();

-- نقصت الحاجة بعد أن اختار مبلغه: الكفالة باقية، والزيادة تُقال له. جملةٌ واحدة للعضو والضيف.
CREATE FUNCTION public.need_fell_notice(_sponsorship uuid, _sponsor uuid, _orphan uuid, _over numeric) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.notify(_sponsor, 'other', 'كفالتك أكبر من حاجة الطفل الآن',
    'نقصت حاجة الطفل الشهرية بعد أن اخترت مبلغك، فزادت كفالتك عنها بـ' || public.notice_amount(_over, (SELECT o.currency FROM public.orphans o WHERE o.id = _orphan))
      || ' في الشهر. الكفالة باقية كما بدأتها، ولك أن تنهيها من صفحتها متى شئت.',
    '/sponsorships/' || _sponsorship, 'sponsorship_need_fell', _sponsorship);
$$;

-- الزيادة على ما بقي تُحسب من القرار نفسه. وما أرسله الطلب في `excess_at_creation` هو ما رآه صاحبه: ما زاد عليه
-- لأن غيره سبقه بينهما لا يُحسب عليه اختياراً. ومن حجزه غيرُه الآن لا يُسجَّل عليه طلب.
CREATE OR REPLACE FUNCTION public.mark_sponsorship_excess()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _guest TEXT := NULLIF(current_setting('kahatayn.paid_guest_claim', true), '');
        _mine TEXT[] := ARRAY['u:' || NEW.sponsor_id, 'g:' || _guest];
        _room NUMERIC; _over NUMERIC;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.orphans WHERE id = NEW.orphan_id AND currency = NEW.currency) THEN RETURN NEW; END IF;
  -- من دفع (ضيفٌ يربط) لا يزاحمه من فتح صفحةً ولم يدفع.
  _room := public.child_room(NEW.orphan_id, _mine, _guest IS NOT NULL);
  _over := GREATEST(NEW.amount - _room, 0);
  IF _over < public.pay_unit(NEW) THEN _over := 0; END IF;
  IF NEW.status = 'pending_payment' AND NEW.type IN ('monthly', 'partial') AND _over > 0 THEN
    IF _room <= 0 AND public.child_room(NEW.orphan_id, _mine, true) > 0 THEN RAISE EXCEPTION 'child_reserved' USING ERRCODE = '42501'; END IF;
    IF _over - NEW.excess_at_creation >= public.pay_unit(NEW) AND public.child_others(NEW.orphan_id, _mine) > 0 THEN
      RAISE EXCEPTION '%', CASE WHEN _room <= 0 THEN 'child_reserved' ELSE 'request_too_big' END USING ERRCODE = '42501', DETAIL = _room || ' ' || NEW.currency;
    END IF;
  END IF;
  NEW.exceeds_gap := _over > 0;
  NEW.excess_at_creation := _over;
  -- والضيف يربط بعد أيامٍ من دفعه: ما زاد عمّا رآه حين دفع يُقال له كما يُقال للعضو (`request_started`). وما لا يُعرف ما رآه لا يُقال إنه نقص.
  IF _guest IS NOT NULL AND _over - (SELECT GREATEST(NEW.amount - COALESCE(g.need_seen, _room), 0) FROM public.guest_supports g WHERE g.id = _guest::uuid) >= public.pay_unit(NEW) THEN
    PERFORM public.need_fell_notice(NEW.id, NEW.sponsor_id, NEW.orphan_id, _over);
  END IF;
  RETURN NEW;
END $function$;

DO $patch$
DECLARE _x RECORD; _def TEXT;
BEGIN
  FOR _x IN SELECT * FROM (VALUES
    -- وما رآه صاحبُ الطلب لا يُكتب من متصفّحه بعد ذلك.
    ('public.guard_sponsorship_update()', 'OR NEW.type IS DISTINCT FROM OLD.type THEN', 'OR NEW.type IS DISTINCT FROM OLD.type
     OR NEW.exceeds_gap IS DISTINCT FROM OLD.exceeds_gap OR NEW.excess_at_creation IS DISTINCT FROM OLD.excess_at_creation THEN'),
    -- والمبلغ الصحيح (بلا كسر) هو ما يدفعه الكافل، لا مقابلُه بعملة الحاجة.
    ('public.guard_sponsorship_amount()', $a$NEW.type = 'monthly' AND NEW.amount <> trunc(NEW.amount) THEN$a$,
     $b$NEW.type = 'monthly' AND COALESCE(NEW.charge_amount, NEW.amount) <> trunc(COALESCE(NEW.charge_amount, NEW.amount)) THEN$b$),
    -- ومن يزيد كفالته لا يأخذ ما يكفله غيرُه أو يدفعه الآن.
    ('public.sponsor_change_amount(uuid, numeric)', $a$  UPDATE public.sponsorships SET amount = _amount WHERE id = _sponsorship;$a$,
     $b$  IF _s.type <> 'one_time' AND _amount > _s.amount AND _amount - public.child_room(_s.orphan_id, ARRAY['u:' || _s.sponsor_id]) >= public.pay_unit(_s) THEN
    RAISE EXCEPTION 'request_too_big' USING ERRCODE = '42501', DETAIL = public.child_room(_s.orphan_id, ARRAY['u:' || _s.sponsor_id]) || ' ' || _s.currency;
  END IF;
  -- وما أنقصه يُنقص الزيادة التي اختارها.
  UPDATE public.sponsorships SET amount = _amount, excess_at_creation = GREATEST(excess_at_creation - GREATEST(_s.amount - _amount, 0), 0),
         exceeds_gap = COALESCE(excess_at_creation, 0) > GREATEST(_s.amount - _amount, 0) WHERE id = _sponsorship;
  -- وصفحةُ بطاقةٍ فُتحت بالمبلغ القديم تُترك: ما يُفتح بعدها بالمبلغ الجديد.
  UPDATE public.sponsorship_payments SET status = 'failed', failure_reason = 'amount_changed', idempotency_key = idempotency_key || ':amount:' || id
   WHERE sponsorship_id = _sponsorship AND status = 'pending' AND COALESCE(provider, 'manual') <> 'manual';$b$)) v(fn, old, new) LOOP
    _def := pg_get_functiondef(_x.fn::regprocedure);
    IF length(_def) - length(replace(_def, _x.old, '')) <> length(_x.old) THEN RAISE EXCEPTION 'patch failed: %', _x.fn; END IF;
    EXECUTE replace(_def, _x.old, _x.new);
  END LOOP;
END $patch$;

-- شهرُ ضيفٍ محجوز يمنع كلّ تسجيل. وحين يُربط شهرُه هو: طلبٌ له لم يُدفع للطفل نفسه حلّت محلّه هذه الكفالة، فيُغلق
-- قبل أن يصطدم بها (`uq_sponsorship_active_per_sponsor`). وما وصل لذلك الطلب بعدها يعود إلى صاحبه.
CREATE OR REPLACE FUNCTION public.block_sponsorship_guest_reserved()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _claim TEXT := NULLIF(current_setting('kahatayn.paid_guest_claim', true), ''); _own UUID;
BEGIN
  -- قفل صفّ الطفل يُسلسل هذه الإضافة مع كلّ طريقٍ إلى الدفع، فلا يفوت أحدَهما ما لم يُثبَّت من الآخر.
  PERFORM 1 FROM public.orphans WHERE id = NEW.orphan_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.child_held_places h
              WHERE h.orphan_id = NEW.orphan_id AND h.kind = 'reserved' AND NOT h.owners && ARRAY['g:' || _claim]) THEN
    RAISE EXCEPTION 'child_reserved' USING ERRCODE = '42501',
      HINT = 'هذا الطفل محجوزٌ لكافلٍ دفع أوّل شهر وينتظر تسجيله.';
  END IF;
  IF _claim IS NOT NULL AND NEW.type IN ('monthly', 'partial') THEN
    FOR _own IN SELECT s.id FROM public.sponsorships s WHERE s.sponsor_id = NEW.sponsor_id AND s.orphan_id = NEW.orphan_id
                   AND s.status = 'pending_payment' AND s.type IN ('monthly', 'partial') LOOP
      UPDATE public.sponsorships SET status = 'cancelled', ended_at = now(), end_reason = 'replaced' WHERE id = _own;
      PERFORM public.close_pending_payments(_own, 'replaced');
    END LOOP;
  END IF;
  RETURN NEW;
END $function$;

ALTER TABLE public.sponsorships DROP CONSTRAINT sponsorships_end_reason_check;
ALTER TABLE public.sponsorships ADD CONSTRAINT sponsorships_end_reason_check CHECK (end_reason IS NULL OR end_reason IN
  ('sponsor_cancelled', 'child_exit', 'provider_cancelled', 'admin', 'not_resumed', 'child_taken', 'replaced'));

-- من أعطى الطفل مرّةً يستطيع أن يكفله شهرياً: ما أعطاه يبقى كما هو، دفعته وتحويلها وإيصالها. والواحد لواحدٍ في الشهرية
-- وحدها، وفي طلب المرّة الواحدة الذي لم يُدفع بعد.
DROP INDEX public.uq_sponsorship_active_per_sponsor;
CREATE UNIQUE INDEX uq_sponsorship_active_per_sponsor ON public.sponsorships (sponsor_id, orphan_id)
  WHERE status IN ('pending_payment', 'active', 'paused') AND type <> 'one_time';
CREATE UNIQUE INDEX uq_sponsorship_once_pending ON public.sponsorships (sponsor_id, orphan_id)
  WHERE status = 'pending_payment' AND type = 'one_time';

-- ═══ ٣. الضيف ═══

-- هل يسع الطفل ضيفاً؟ كفالته للطفل كلّه، فلا يكون عليه غيره. ومن دفع لا يمنعه إلا من دفع: صفحةٌ مفتوحة لغيره لا
-- تُبطل حجزه ولا ربطه. وجهازه جهازه ولو فتح صفحتين.
CREATE OR REPLACE FUNCTION public.guest_child_free(_orphan uuid, _except uuid DEFAULT NULL::uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (SELECT 1 FROM public.orphans o WHERE o.id = _orphan AND o.status = 'approved')
     AND public.child_others(_orphan, ARRAY['g:' || g.id, 'd:' || g.ip_hash], g.paid_at IS NOT NULL) = 0
    FROM (SELECT 1) x LEFT JOIN public.guest_supports g ON g.id = _except;
$function$;

-- مالُ ضيفٍ وصل: هل سبقه غيرُه؟ بالحكم نفسه: داخل حجزه لا يسبقه إلا من دفع.
CREATE FUNCTION public.guest_overtaken(_g public.guest_supports) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT NOT public.guest_child_free(_g.orphan_id, _g.id)
      OR (COALESCE(_g.held_until <= _g.paid_at, true) AND public.child_others(_g.orphan_id, ARRAY['g:' || _g.id, 'd:' || _g.ip_hash]) > 0);
$$;

-- ودفع هو نفسه للطفل من قبل: شهرُه الأوّل محجوزٌ له، أو ربطه وكفالته على الطفل.
CREATE FUNCTION public.guest_paid_twice(_g public.guest_supports) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.guest_supports x LEFT JOIN public.sponsorships y ON y.id = x.sponsorship_id
                  WHERE x.orphan_id = _g.orphan_id AND x.id <> _g.id AND x.kind = 'child_monthly' AND x.payer_email = _g.payer_email
                    AND (x.status = 'paid' AND x.reserved_until > now() OR x.status = 'claimed' AND y.status IN ('active', 'paused')));
$$;

-- صفحةُ الضيف تحجز حين تُربط به، قبل أن يخرج رابطها. وما ليس كفالةَ طفلٍ كما كان.
CREATE OR REPLACE FUNCTION public.attach_guest_checkout(_guest uuid, _provider text, _checkout_id text, _method text, _route_version integer)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _g public.guest_supports; _until TIMESTAMPTZ;
BEGIN
  PERFORM public.guest_support_lock(_guest);
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest AND status = 'pending_payment';
  IF _g.kind = 'child_monthly' THEN
    IF NOT public.guest_child_free(_g.orphan_id, _guest) THEN RAISE EXCEPTION 'child_taken' USING ERRCODE = '42501'; END IF;
    _until := public.child_hold_until(_g.orphan_id, NULL, COALESCE(_g.ip_hash, _g.id::text), 'card');
  END IF;
  UPDATE public.guest_supports
     SET provider = _provider, provider_checkout_id = NULLIF(_checkout_id, ''), held_until = _until,
         need_seen = (SELECT o.monthly_need FROM public.orphans o WHERE o.id = _g.orphan_id),
         route_method = COALESCE(_method, route_method), route_version = COALESCE(_route_version, route_version), updated_at = now()
   WHERE id = _guest AND status = 'pending_payment';
END $function$;
CREATE OR REPLACE FUNCTION public.attach_guest_checkout(_guest uuid, _provider text, _checkout_id text)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT public.attach_guest_checkout(_guest, _provider, _checkout_id, NULL, NULL);
$function$;

DO $patch$
DECLARE _x RECORD; _def TEXT; _i INT;
BEGIN
  FOR _x IN SELECT fn, array_agg(old) AS old, array_agg(new) AS new FROM (VALUES
    -- صفحتا الجهاز الواحد لشخصٍ واحد. ومبلغٌ فوق حاجة الطفل لم يُنشر ثمناً له يُقال قبل الدفع.
    ('public.create_guest_child_support(uuid, numeric, text, text, text, text, text)',
     $a$IF _cc IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;$a$,
     $b$IF _cc IS NULL THEN
    RAISE EXCEPTION '%', CASE WHEN EXISTS (SELECT 1 FROM public.orphans o WHERE o.id = _orphan AND o.status = 'fully_sponsored') THEN 'child_taken' ELSE 'target_not_found' END; END IF;$b$),
    ('public.create_guest_child_support(uuid, numeric, text, text, text, text, text)',
     $a$IF NOT public.guest_child_free(_orphan) THEN RAISE EXCEPTION 'child_taken'; END IF;$a$,
     $b$IF public.child_others(_orphan, ARRAY['d:' || left(_ip_hash, 64)]) > 0 THEN RAISE EXCEPTION 'child_taken'; END IF;
  IF _verdict = 'none' AND EXISTS (SELECT 1 FROM public.orphans o LEFT JOIN LATERAL public.fx_convert(_cur, o.currency, _amount) q ON o.currency <> _cur
               WHERE o.id = _orphan AND CASE WHEN o.currency = _cur THEN _amount ELSE q.converted END - o.monthly_need >= CASE WHEN o.currency = _cur THEN 1 ELSE q.converted / _amount END) THEN
    RAISE EXCEPTION 'request_too_big' USING DETAIL = (SELECT o.monthly_need || ' ' || o.currency FROM public.orphans o WHERE o.id = _orphan); END IF;$b$),
    -- السبب الحقّ: دفع هو نفسه مرّتين، أو سبقه غيره. وحين يُقبل تُترك صفحة جهازه الأخرى.
    ('public.record_guest_payment(uuid, text, text, text, text, text, text, numeric, text, timestamp with time zone)',
     $a$WHEN NOT public.guest_child_free(_g.orphan_id, _g.id) THEN 'child_taken'$a$,
     $b$WHEN public.guest_paid_twice(_g) THEN 'paid_twice'
    WHEN public.guest_overtaken(_g) THEN 'child_taken'$b$),
    ('public.record_guest_payment(uuid, text, text, text, text, text, text, numeric, text, timestamp with time zone)',
     $a$  _at := _g.paid_at;$a$,
     $b$  UPDATE public.guest_supports SET status = 'cancelled', updated_at = now()
   WHERE orphan_id = _g.orphan_id AND kind = 'child_monthly' AND status = 'pending_payment' AND ip_hash = _g.ip_hash AND id <> _g.id;
  _at := _g.paid_at;$b$)) v(fn, old, new) GROUP BY fn LOOP
    _def := pg_get_functiondef(_x.fn::regprocedure);
    FOR _i IN 1..cardinality(_x.old) LOOP
      IF length(_def) - length(replace(_def, _x.old[_i], '')) <> length(_x.old[_i]) THEN RAISE EXCEPTION 'patch failed: % %', _x.fn, left(_x.old[_i], 60); END IF;
      _def := replace(_def, _x.old[_i], _x.new[_i]);
    END LOOP;
    EXECUTE _def;
  END LOOP;
END $patch$;

-- ═══ ٤. المال الذي وصل ═══

-- بدأت الكفالة: صفحاتها الأخرى تُغلق. وإن نقصت الحاجة بين فتح الصفحة والدفع فالزيادة تُكتب كما هي اليوم ويُقال
-- لصاحبها: لم يخترها، ولم يسبقه أحد، فلا يُردّ ماله ولا تُكتم عنه.
CREATE FUNCTION public.request_started(_sponsorship uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _s public.sponsorships; _over NUMERIC;
BEGIN
  SELECT * INTO _s FROM public.sponsorships WHERE id = _sponsorship;
  PERFORM public.close_pending_payments(_sponsorship, 'paid_another_way');
  IF _s.type NOT IN ('monthly', 'partial') THEN RETURN; END IF;
  _over := public.request_amount(_s) - public.child_room(_s.orphan_id, ARRAY['u:' || _s.sponsor_id], true);
  IF _over = 'Infinity' OR _over - COALESCE(_s.excess_at_creation, 0) < public.pay_unit(_s) THEN RETURN; END IF;
  UPDATE public.sponsorships SET exceeds_gap = true, excess_at_creation = _over WHERE id = _sponsorship;
  PERFORM public.need_fell_notice(_sponsorship, _s.sponsor_id, _s.orphan_id, _over);
END $$;

-- تحويلٌ لا تبدأ به كفالة: أُغلق طلبه، أو سبقه غيرُه، ويُحكم بيوم قيده. وقبل أن يُسجَّل يومُه: لا يُقال إلا إن لم يبدأ به في أيّ يوم.
CREATE FUNCTION public.transfer_overtaken(_s public.sponsorships, _value_date date) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _s.status <> 'pending_payment' OR public.request_overtaken(_s, COALESCE(GREATEST(_value_date::timestamp AT TIME ZONE 'Asia/Riyadh',
         (SELECT min(p.created_at) FROM public.sponsorship_payments p WHERE p.sponsorship_id = _s.id AND COALESCE(p.provider, 'manual') = 'manual')), now()));
$$;

-- دفع من صفحةٍ فتحها ثم غيّر مبلغ طلبه: ما رآه عليها ودفعه، وما يُخصم كلّ شهر، هو مبلغه، لا رقمٌ يخالفه ويكمّله غيره. وما زاد
-- عن حاجة الطفل يومها رآه (وما لا يُعرف ما رآه فحاجةُ اليوم). وإن أخذ غيره ما ترك عاد ماله كلّه. وصفحتُه هي ما طُلب فيها هذا
-- المبلغ، أيّاً كان نوع الطلب وما جرى لها بعد: تُدفع مفتوحةً ومنتهية.
CREATE FUNCTION public.request_as_paid(_s public.sponsorships, _amount numeric, _currency text) RETURNS public.sponsorships
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _over NUMERIC;
BEGIN
  IF _s.status <> 'pending_payment' OR _s.charge_amount IS NOT NULL OR _amount = _s.amount THEN RETURN _s; END IF;
  SELECT GREATEST(_amount - COALESCE(p.need_seen, o.monthly_need), 0) INTO _over
    FROM public.sponsorship_payments p JOIN public.orphans o ON o.id = _s.orphan_id
   WHERE p.sponsorship_id = _s.id AND p.amount = _amount AND p.currency = _currency ORDER BY p.created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN _s; END IF;
  UPDATE public.sponsorships SET amount = _amount, excess_at_creation = _over, exceeds_gap = _over > 0 WHERE id = _s.id RETURNING * INTO _s;
  RETURN _s;
END $$;

-- مالٌ وصل لطلبٍ لم يبدأ ويعود، ببطاقةٍ أو بتحويل: دفعه صاحبه بيده، فيُقال له لماذا يعود لا «خُصم بالخطأ». ومن أخذ المكان
-- كفل أو حجز ولم يدفع بعد، وقد يكون هو نفسه ضيفاً: لا يُقال إلا أن المكان لم يبق.
CREATE FUNCTION public.request_money_back(_s public.sponsorships, _amount numeric, _currency text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF _s.status = 'pending_payment' THEN
    PERFORM public.notify(_s.sponsor_id, 'other', 'وصلت دفعتك وسنردها إليك',
      'وصل ' || public.notice_amount(_amount, _currency) || ' ولم يبق لكفالتك مكانٌ عند الطفل، فلم تبدأ. سنرده إليك، ولا شيء مطلوب منك.',
      '/sponsorships/' || _s.id, 'sponsorship_transfer_taken', _s.id);
  ELSE
    PERFORM public.notify(_s.sponsor_id, 'other', 'وصلت دفعتك وسنردها إليك',
      'وصل ' || public.notice_amount(_amount, _currency) || ' ولا ينتظره طلبُ كفالةٍ مفتوح لك. سنرده إليك، ولا شيء مطلوب منك.',
      '/sponsorships/' || _s.id, 'sponsorship_transfer_back', _s.id);
  END IF;
END $$;

-- التحويل: يُنتظر ما أعلنه صاحبه أو سجّله مدير، ولو كانت لطلبه صفحةُ بطاقةٍ قبله.
CREATE OR REPLACE FUNCTION public.awaits_manual_transfer(_sponsorship uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (SELECT 1 FROM public.manual_transfer_recordings r WHERE r.sponsorship_id = _sponsorship)
      OR (EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.id = _sponsorship AND s.status = 'pending_payment')
          AND (EXISTS (SELECT 1 FROM public.sponsorship_payments p WHERE p.sponsorship_id = _sponsorship
                        AND p.status = 'pending' AND COALESCE(p.provider, 'manual') = 'manual')
               OR NOT EXISTS (SELECT 1 FROM public.sponsorship_payments p WHERE p.sponsorship_id = _sponsorship)));
$function$;

-- وأين يُسجَّل ما وصل: ما أُعلن (ولو دُفعت كفالته بعده بالبطاقة)، وكلّ طلبٍ لم يبدأ، انتهى أو لم ينتهِ، ما لم تكن له
-- صفحةُ بطاقةٍ مفتوحة وحدها. وما يصل لغير منتظَرٍ يُردّ.
CREATE FUNCTION public.transfer_recordable(_s public.sponsorships) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.manual_transfer_recordings r WHERE r.sponsorship_id = _s.id)
      OR (_s.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.manual_transfer_reconciliations x WHERE x.sponsorship_id = _s.id)
          AND (EXISTS (SELECT 1 FROM public.sponsorship_payments p WHERE p.sponsorship_id = _s.id AND COALESCE(p.provider, 'manual') = 'manual'
                        AND p.status IN ('pending', 'failed'))
               OR (_s.started_at IS NULL AND NOT EXISTS (SELECT 1 FROM public.sponsorship_payments p WHERE p.sponsorship_id = _s.id
                    AND p.status = 'pending' AND p.created_at > now() - public.child_hold_for('card')))));
$$;

DO $patch$
DECLARE _x RECORD; _def TEXT; _i INT;
BEGIN
  FOR _x IN SELECT fn, array_agg(old) AS old, array_agg(new) AS new FROM (VALUES
    -- خصمٌ على طلبٍ سبقه غيرُه: يُرفض بنداً يُردّ، وينتهي الطلب، ويُقال لصاحبه إن ماله يعود.
    ('public.record_provider_charge(uuid, text, text, text, text, text, numeric, text, timestamp with time zone, timestamp with time zone, numeric, text)',
     $a$  _paid    TIMESTAMPTZ;
BEGIN$a$, $b$  _paid    TIMESTAMPTZ;
  _taken   BOOLEAN := false;
BEGIN$b$),
    ('public.record_provider_charge(uuid, text, text, text, text, text, numeric, text, timestamp with time zone, timestamp with time zone, numeric, text)',
     $a$  -- التحصيل على كفالةٍ منتهية أو بعملةٍ مخالفة لا يُقيَّد: يُرفع للإدارة.$a$, $b$  _s := public.request_as_paid(_s, _amt, _cur); _exp_amt := COALESCE(_s.charge_amount, _s.amount);
  -- التحصيل على كفالةٍ منتهية أو بعملةٍ مخالفة لا يُقيَّد: يُرفع للإدارة.$b$),
    ('public.record_provider_charge(uuid, text, text, text, text, text, numeric, text, timestamp with time zone, timestamp with time zone, numeric, text)',
     $a$    _kind := 'currency_mismatch';
  END IF;$a$, $b$    _kind := 'currency_mismatch';
  ELSIF _s.status = 'pending_payment' AND public.request_overtaken(_s, _at) THEN
    _kind := 'charge_after_end';
    _taken := true;
  END IF;$b$),
    ('public.record_provider_charge(uuid, text, text, text, text, text, numeric, text, timestamp with time zone, timestamp with time zone, numeric, text)',
     $a$THEN 'refund' ELSE 'refund_or_reconcile' END))$a$, $b$THEN 'refund' ELSE 'refund_or_reconcile' END)
              || CASE WHEN _taken THEN '{"reason": "child_taken"}' ELSE '{}' END::jsonb)$b$),
    ('public.record_provider_charge(uuid, text, text, text, text, text, numeric, text, timestamp with time zone, timestamp with time zone, numeric, text)',
     $a$CASE WHEN cancel_effective_at IS NOT NULL THEN 'sponsor_cancelled'
                                   ELSE 'child_exit' END),
               paused_until = NULL
         WHERE id = _s.id;$a$, $b$CASE WHEN cancel_effective_at IS NOT NULL THEN 'sponsor_cancelled'
                                   WHEN _taken THEN 'child_taken' ELSE 'child_exit' END),
               paused_until = NULL
         WHERE id = _s.id;
        IF _taken THEN PERFORM public.close_pending_payments(_s.id, 'child_taken'); END IF;$b$),
    ('public.record_provider_charge(uuid, text, text, text, text, text, numeric, text, timestamp with time zone, timestamp with time zone, numeric, text)',
     $a$      PERFORM public.charge_mistake_notice(_s.id, _amt, _cur, _at, _month);$a$, $b$      IF _s.started_at IS NULL THEN PERFORM public.request_money_back(_s, _amt, _cur);
      ELSE PERFORM public.charge_mistake_notice(_s.id, _amt, _cur, _at, _month); END IF;$b$),
    ('public.record_provider_charge(uuid, text, text, text, text, text, numeric, text, timestamp with time zone, timestamp with time zone, numeric, text)',
     $a$  -- ما رُدّ أو نوزع قبل أن يصل خبرُ خصمه$a$, $b$  IF _s.status = 'pending_payment' THEN PERFORM public.request_started(_s.id); END IF;
  -- ما رُدّ أو نوزع قبل أن يصل خبرُ خصمه$b$),
    -- تحويلٌ وصل يُسجَّل دائماً: لطلبٍ ينتظره، أو لطلبٍ انتهى قبل أن يبدأ فيعود المال إلى صاحبه.
    ('public.confirm_manual_transfer(uuid, numeric, text, date, text, boolean, text)',
     $a$  _exp_amt  NUMERIC;$a$, $b$  _exp_amt  NUMERIC;
  _back     BOOLEAN;$b$),
    ('public.confirm_manual_transfer(uuid, numeric, text, date, text, boolean, text)',
     $a$  IF NOT public.awaits_manual_transfer(_sponsorship) THEN$a$,
     $b$  _back := _s.status <> 'pending_payment';
  IF NOT public.transfer_recordable(_s) THEN$b$),
    ('public.confirm_manual_transfer(uuid, numeric, text, date, text, boolean, text)',
     $a$  IF _cur <> _exp_cur THEN$a$, $b$  IF _cur <> _exp_cur AND NOT _back THEN$b$),
    ('public.confirm_manual_transfer(uuid, numeric, text, date, text, boolean, text)',
     $a$  _mismatch := _received_amount <> _exp_amt;$a$, $b$  _mismatch := (_received_amount, _cur) IS DISTINCT FROM (_exp_amt, _exp_cur);$b$),
    ('public.confirm_manual_transfer(uuid, numeric, text, date, text, boolean, text)',
     $a$  SELECT fee_percent INTO _fee_pct FROM public.platform_settings WHERE id;$a$,
     $b$  -- سبقه غيرُه إلى الطفل: يُقيَّد ماله ثم يُردّ بطريق الردّ البنكي وبمديرين. ويُحكم بيوم وصوله.
  IF NOT _back AND public.transfer_overtaken(_s, _value_date) THEN
    _back := true;
    UPDATE public.sponsorships SET status = 'cancelled', ended_at = now(), end_reason = 'child_taken' WHERE id = _sponsorship;
  END IF;

  SELECT fee_percent INTO _fee_pct FROM public.platform_settings WHERE id;$b$),
    ('public.confirm_manual_transfer(uuid, numeric, text, date, text, boolean, text)',
     $a$  IF _s.charge_currency IS NOT NULL THEN$a$, $b$  IF _s.charge_currency = _cur THEN$b$),
    ('public.confirm_manual_transfer(uuid, numeric, text, date, text, boolean, text)',
     $a$  UPDATE public.sponsorships
     SET status = 'active', provider = 'manual', started_at = _on
   WHERE id = _sponsorship;$a$, $b$  IF NOT _back THEN
    UPDATE public.sponsorships
       SET status = 'active', provider = 'manual', started_at = _on
     WHERE id = _sponsorship;
    PERFORM public.request_started(_sponsorship);
  END IF;$b$),
    ('public.confirm_manual_transfer(uuid, numeric, text, date, text, boolean, text)',
     $a$'mismatch', _mismatch, 'note', _note, 'recorded_by', _rec.recorded_by));$a$,
     $b$'mismatch', _mismatch, 'note', _note, 'recorded_by', _rec.recorded_by, 'returned', _back));

  IF _back THEN
    PERFORM public.refund_due_open(_sponsorship, 'payment', _payment, true);
    PERFORM public.request_money_back(_s, _received_amount, _cur);
    PERFORM public.close_pending_payments(_sponsorship, 'child_taken');
    RETURN jsonb_build_object('state', 'confirmed', 'payment_id', _payment, 'mismatch', _mismatch, 'returned', true);
  END IF;$b$)) v(fn, old, new) GROUP BY fn LOOP
    _def := pg_get_functiondef(_x.fn::regprocedure);
    FOR _i IN 1..cardinality(_x.old) LOOP
      IF length(_def) - length(replace(_def, _x.old[_i], '')) <> length(_x.old[_i]) THEN RAISE EXCEPTION 'patch failed: % %', _x.fn, left(_x.old[_i], 60); END IF;
      _def := replace(_def, _x.old[_i], _x.new[_i]);
    END LOOP;
    EXECUTE _def;
  END LOOP;
END $patch$;

-- تحويلٌ سُجّل على غير طلبه يُسحب، ما لم يؤكّده الثاني: بسببٍ مكتوب، ولمن سجّله ولغيره. فيعود الطلب إلى حاله.
CREATE FUNCTION public.admin_transfer_recording_withdraw(_sponsorship uuid, _reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _r public.manual_transfer_recordings;
BEGIN
  PERFORM public.transfer_need_admin();
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  PERFORM public.sponsorship_lock(_sponsorship);
  DELETE FROM public.manual_transfer_recordings WHERE sponsorship_id = _sponsorship RETURNING * INTO _r;
  IF NOT FOUND THEN RETURN public.transfer_no('nothing_recorded'); END IF;
  PERFORM public.write_audit('payment.manual_withdrawn', 'sponsorship', _sponsorship, jsonb_build_object('reason', btrim(_reason),
    'received', _r.received_amount, 'currency', _r.currency, 'value_date', _r.value_date, 'bank_reference', _r.bank_reference, 'recorded_by', _r.recorded_by));
  RETURN jsonb_build_object('ok', true);
END $$;

-- طلبٌ لم يُدفع تُنهيه الإدارة بسبب. ولا يُنهى وصفحةُ بطاقته مفتوحة (قد تُدفع الآن)، ولا ما سُجّل له مال.
CREATE FUNCTION public.admin_request_end(_sponsorship uuid, _reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _s public.sponsorships; _open TIMESTAMPTZ;
BEGIN
  PERFORM public.transfer_need_admin();
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  SELECT * INTO _s FROM public.sponsorship_lock(_sponsorship);
  IF _s.status IS DISTINCT FROM 'pending_payment' THEN RETURN public.transfer_no('not_pending'); END IF;
  IF EXISTS (SELECT 1 FROM public.manual_transfer_recordings r WHERE r.sponsorship_id = _sponsorship) THEN RETURN public.transfer_no('money_recorded'); END IF;
  SELECT max(p.created_at) + public.child_hold_for('card') INTO _open FROM public.sponsorship_payments p
   WHERE p.sponsorship_id = _sponsorship AND p.status = 'pending' AND COALESCE(p.provider, 'manual') <> 'manual';
  IF _open > now() THEN RETURN public.transfer_no('page_open', jsonb_build_object('until', _open)); END IF;
  UPDATE public.sponsorships SET status = 'cancelled', ended_at = now(), end_reason = 'admin' WHERE id = _sponsorship;
  PERFORM public.close_pending_payments(_sponsorship, 'request_ended');
  PERFORM public.write_audit('sponsorship.request_ended', 'sponsorship', _sponsorship, jsonb_build_object('reason', btrim(_reason)));
  PERFORM public.notify(_s.sponsor_id, 'other', 'أُغلق طلب كفالتك',
    'أغلقت الإدارة طلب كفالةٍ لم تصلنا دفعته، ولا شيء مطلوب منك. وإن كنت قد حوّلت المبلغ فاكتب إلينا لنرده إليك.',
    '/sponsorships/' || _sponsorship, 'sponsorship_request_ended', _sponsorship);
  RETURN jsonb_build_object('ok', true);
END $$;

-- ═══ ٥. ما يقرؤه الداعم ═══

-- صفحة الطفل قبل المبلغ: ما بقي، ومن هو على الطفل بلا أن يُقال من. لا تتغيّر بتجميدٍ ولا بحجز مال: ذاك جوابُ
-- `public_verification` المحايد. و`_device` يسأل به الخادم وحده.
CREATE FUNCTION public.child_offer(_orphan uuid, _device text DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('need', o.monthly_need, 'currency', o.currency, 'room', r.room,
           -- محجوزٌ لغيره كما تسمّيه بطاقته في الدليل، دفع من حجزه أو لم يدفع بعد.
           'state', CASE WHEN r.room > 0 THEN CASE WHEN r.room < o.monthly_need THEN 'part' ELSE 'open' END
                         WHEN public.child_left(o.id, o.funded_monthly) > 0 THEN 'reserved' ELSE 'full' END,
           -- كفالة الضيف للطفل كلّه.
           'guest', o.status = 'approved' AND r.room = o.monthly_need,
           'mine', (SELECT jsonb_build_object('id', s.id, 'state', CASE s.status WHEN 'pending_payment' THEN 'request' ELSE 'sponsorship' END)
                      FROM public.sponsorships s WHERE s.orphan_id = o.id AND s.sponsor_id = auth.uid() AND s.type <> 'one_time'
                       AND s.status IN ('pending_payment', 'active', 'paused') LIMIT 1),
           'gave_once', EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.orphan_id = o.id AND s.sponsor_id = auth.uid()
                                 AND s.type = 'one_time' AND s.started_at IS NOT NULL))
    FROM public.orphans o
   CROSS JOIN LATERAL (SELECT ARRAY['u:' || auth.uid(), CASE WHEN public.request_is_service() THEN 'd:' || _device END] AS mine) m
   CROSS JOIN LATERAL (SELECT public.child_room(o.id, m.mine) AS room) r
   WHERE o.id = _orphan AND o.status IN ('approved', 'fully_sponsored');
$$;

-- الباب نفسه قبل أن يُطلب من المزوّد رابط: ما سيقوله إدراج صفّ الدفع.
CREATE FUNCTION public.request_door(_sponsorship uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('code', COALESCE(public.request_closed(s), f.code), 'left', f.room || ' ' || o.currency)
    FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id CROSS JOIN LATERAL public.request_fit(s) f WHERE s.id = _sponsorship;
$$;

-- مالٌ وصل على كفالةٍ أو طلبٍ ولم يُقيَّد: قدرُه وأين صار، بشهره، وما رُدّ منه وما بقي. منه جملةُ الطلب وسطرُ الشهر في
-- السجلّ معاً، فلا يقول أحدهما «وصل» والآخر «تعذّر الدفع».
CREATE FUNCTION public.refused_money(_sponsorship uuid) RETURNS TABLE(month text, state text, amount numeric, currency text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT m.detail->>'month', x.state, sum(x.amount), m.currency
    FROM public.money_issues m
   CROSS JOIN LATERAL (SELECT COALESCE(sum(e.amount), 0) AS amount FROM public.sponsorship_refund_events e WHERE m.status = 'open'
                          AND e.provider = m.provider AND e.payment_ref = m.provider_payment_id AND e.kind = 'refund' AND e.payment_id IS NULL) back
   CROSS JOIN LATERAL (VALUES (CASE WHEN m.kind = 'currency_mismatch' THEN 'checking' WHEN m.status = 'open' THEN 'returning' ELSE 'returned' END, m.amount - back.amount),
                              ('returned', back.amount)) x(state, amount)
   WHERE m.sponsorship_id = _sponsorship AND (m.kind = 'charge_after_end' OR (m.kind = 'currency_mismatch' AND m.status = 'open')) AND x.amount IS DISTINCT FROM 0
   GROUP BY 1, 2, 4;
$$;
CREATE INDEX idx_money_issues_refused ON public.money_issues (sponsorship_id) WHERE kind IN ('charge_after_end', 'currency_mismatch');

-- حالُ طلبٍ لم يبدأ: واحدةٌ له أينما فُتح. لا شاشةَ تستنتجها من صفوف دفعه. وما وصل له أوّلُ ما يُقال، بأيّ طريقٍ وصل:
-- ما يُفحص، ثم ما يعود إليه، ثم ما سجّله مديرٌ وينتظر الثاني (وإن ألغى صاحبه طلبه)، ثم ما عاد.
CREATE FUNCTION public.request_state(_s public.sponsorships) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('id', _s.id, 'orphan_id', _s.orphan_id,
           'state', CASE WHEN c.state IS NOT NULL THEN c.state
                         WHEN _s.status <> 'pending_payment' THEN 'ended'
                         WHEN NOT public.golden_accepts_new_support(_s.orphan_id) THEN 'review'
                         WHEN f.code = 'child_taken' THEN 'taken' WHEN f.code <> 'ok' THEN 'too_big'
                         WHEN NOT public.transfer_support_open(_s.orphan_id) THEN 'not_open' ELSE 'may_pay' END,
           'room', CASE WHEN f.code = 'request_too_big' THEN f.room END, 'need_currency', o.currency,
           'announced', CASE WHEN p.manual THEN true END, 'held_until', p.held_until, 'page_until', p.page_until,
           'amount', c.amount, 'currency', c.currency))
    FROM public.orphans o
   CROSS JOIN LATERAL public.request_fit(_s) f
    LEFT JOIN LATERAL (SELECT r.state, sum(r.amount) AS amount, r.currency
                         FROM (SELECT m.state, m.amount, m.currency FROM public.refused_money(_s.id) m
                               UNION ALL SELECT 'recorded', NULL, NULL FROM public.manual_transfer_recordings w WHERE w.sponsorship_id = _s.id
                               UNION ALL SELECT x.state, x.amount, y.currency FROM public.sponsorship_payments y
                                CROSS JOIN LATERAL (SELECT CASE WHEN y.status = 'refunded' THEN y.amount ELSE y.refunded_amount END AS amount) back
                                CROSS JOIN LATERAL (VALUES ('returning', y.amount - back.amount), ('returned', back.amount)) x(state, amount)
                                WHERE y.sponsorship_id = _s.id AND y.status IN ('paid', 'refunded', 'disputed') AND x.amount > 0) r
                        GROUP BY 1, 3 ORDER BY array_position(ARRAY['checking', 'returning', 'recorded', 'returned'], r.state), 2 DESC NULLS LAST, 3 LIMIT 1) c ON true
    LEFT JOIN LATERAL (SELECT bool_or(COALESCE(y.provider, 'manual') = 'manual') AS manual, max(y.held_until) FILTER (WHERE y.held_until > now()) AS held_until,
                              max(y.created_at) FILTER (WHERE COALESCE(y.provider, 'manual') <> 'manual') + public.child_hold_for('card') AS page_until
                         FROM public.sponsorship_payments y WHERE y.sponsorship_id = _s.id AND y.status = 'pending') p ON true
   WHERE o.id = _s.orphan_id AND _s.started_at IS NULL AND (_s.status = 'pending_payment' OR _s.status = 'cancelled');
$$;

-- طلباتي كلّها، للقوائم وصفحة الطلب وصفحة العودة من الدفع. والسجلّ يحمل الحال نفسها لطلبه.
CREATE FUNCTION public.my_requests() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(jsonb_agg(x.r ORDER BY s.created_at DESC, s.id), '[]'::jsonb)
    FROM public.sponsorships s CROSS JOIN LATERAL (SELECT public.request_state(s) AS r) x
   WHERE s.sponsor_id = auth.uid() AND s.started_at IS NULL AND x.r IS NOT NULL
     AND (s.status = 'pending_payment' OR s.created_at > now() - interval '1 year');
$$;

DO $patch$
DECLARE _x RECORD; _def TEXT := pg_get_functiondef('public.sponsorship_ledger(uuid)'::regprocedure);
BEGIN
  FOR _x IN SELECT * FROM (VALUES
    ($a$             t.status AS delivery_status, t.delivered_at
        FROM$a$, $b$             t.status AS delivery_status, t.delivered_at, a.arrived
        FROM$b$),
    ($a$        LEFT JOIN LATERAL public.sponsorship_month_transfer(_s.id, g.m::date) t ON true$a$,
     $b$        LEFT JOIN LATERAL public.sponsorship_month_transfer(_s.id, g.m::date) t ON true
        -- ومالٌ وصل فيه ولم يُقيَّد: الشهر لا يقول «تعذّر الدفع» وحده.
        LEFT JOIN (SELECT r.month, jsonb_agg(jsonb_build_object('state', r.state, 'amount', r.amount, 'currency', r.currency) ORDER BY r.state = 'returned', r.state, r.currency) AS arrived
                     FROM public.refused_money(_s.id) r GROUP BY 1) a ON a.month = to_char(g.m, 'YYYY-MM')$b$),
    ($a$    'country_open', public.transfer_country_open(_o.country_code),
    'sponsorship',$a$, $b$    'country_open', public.transfer_country_open(_o.country_code),
    -- طلبٌ لم تبدأ به كفالة: حالُه، وليس لها شهورٌ تُعدّ.
    'request', public.request_state(_s),
    'sponsorship',$b$)) v(old, new) LOOP
    IF length(_def) - length(replace(_def, _x.old, '')) <> length(_x.old) THEN RAISE EXCEPTION 'patch failed: sponsorship_ledger %', left(_x.old, 60); END IF;
    _def := replace(_def, _x.old, _x.new);
  END LOOP;
  EXECUTE _def;
END $patch$;

-- ═══ ٦. القوائم والخارطة والاقتراح ═══

DO $patch$
DECLARE _x RECORD; _def TEXT; _i INT;
BEGIN
  FOR _x IN SELECT fn, array_agg(old) AS old, array_agg(new) AS new FROM (VALUES
    -- الدليل: «ما بقي» ما يستطيع أحدٌ أن يأخذه الآن. والمحجوز يُعرض محجوزاً، لا بين من ينتظر.
    ('list_orphan_cards', $a$           (o.monthly_need - o.funded_monthly) AS gap,$a$,
     $b$           COALESCE(h.room, o.monthly_need) AS gap, COALESCE(h.reserved, false) AS reserved,$b$),
    ('list_orphan_cards', $a$CASE WHEN o.funded_monthly >= o.monthly_need THEN 2 WHEN ts.org_id IS NULL$a$,
     $b$CASE WHEN COALESCE(h.room, o.monthly_need) <= 0 THEN 2 WHEN ts.org_id IS NULL$b$),
    ('list_orphan_cards', $a$      JOIN public.cohort_safety() cs ON cs.orphan_id = o.id
      LEFT JOIN (SELECT DISTINCT$a$,
     $b$      JOIN public.cohort_safety() cs ON cs.orphan_id = o.id
      LEFT JOIN public.children_room() h ON h.orphan_id = o.id
      LEFT JOIN (SELECT DISTINCT$b$),
    ('list_orphan_cards', $a$to_jsonb(t) - 'group_id' - 'cohort_safe' - 'turn' ORDER$a$,
     $b$to_jsonb(t) - 'group_id' - 'cohort_safe' - 'turn' - CASE WHEN t.reserved THEN '' ELSE 'reserved' END ORDER$b$),
    ('list_orphan_cards', $a$(_funding = 'full' AND b.gap <= 0)$a$, $b$(_funding = 'full' AND b.gap <= 0 AND NOT b.reserved)$b$),
    -- الاقتراح يعرض ما بقي حقّاً، لا المتبقّي قبل من يدفع الآن.
    ('suggest_orphans_for_amount', $a$         (o.monthly_need - o.funded_monthly) AS gap
    FROM public.orphans o$a$, $b$         COALESCE(h.room, o.monthly_need) AS gap
    FROM public.orphans o LEFT JOIN public.children_room() h ON h.orphan_id = o.id$b$),
    ('suggest_orphans_for_amount', $a$AND o.monthly_need > o.funded_monthly$a$, $b$AND COALESCE(h.room, o.monthly_need) > 0$b$),
    ('suggest_orphans_for_amount', $a$abs((o.monthly_need - o.funded_monthly) - _amount)$a$, $b$abs(COALESCE(h.room, o.monthly_need) - _amount)$b$),
    ('suggest_orphans_for_sponsor', $a$           (o.monthly_need - o.funded_monthly) AS gap,$a$, $b$           COALESCE(h.room, o.monthly_need) AS gap,$b$),
    ('suggest_orphans_for_sponsor', $a$      JOIN public.cohort_safety() cs ON cs.orphan_id = o.id$a$,
     $b$      JOIN public.cohort_safety() cs ON cs.orphan_id = o.id
      LEFT JOIN public.children_room() h ON h.orphan_id = o.id$b$),
    ('suggest_orphans_for_sponsor', $a$AND (o.monthly_need - o.funded_monthly) > 0$a$, $b$AND COALESCE(h.room, o.monthly_need) > 0$b$),
    ('suggest_orphans_for_sponsor', $a$            AND s.status IN ('pending_payment', 'active', 'paused')$a$,
     $b$            AND s.type <> 'one_time' AND s.status IN ('pending_payment', 'active', 'paused')$b$),
    -- الخارطة: «ينتظرون» هو عدد القائمة التي يفتحها رابطها، بشرطها نفسه في الدولة والمنطقة. وما لا يُعرض رقمُه لا يُعرض منتظروه.
    ('geo_stats', $a$           GREATEST(0, o.monthly_need - o.funded_monthly) AS gap,$a$,
     $b$           COALESCE(h.room, o.monthly_need) AS gap, cs.safe,$b$),
    ('geo_stats', $a$      FROM public.orphans o
     WHERE o.status IN ('approved', 'fully_sponsored')$a$,
     $b$      FROM public.orphans o JOIN public.cohort_safety() cs ON cs.orphan_id = o.id
      LEFT JOIN public.children_room() h ON h.orphan_id = o.id
     WHERE o.status IN ('approved', 'fully_sponsored')$b$),
    ('geo_stats', $a$    SELECT country, region,
           count(*) AS total,$a$, $b$    SELECT country, region,
           count(*) FILTER (WHERE safe AND gap > 0) AS waiting,
           count(*) AS total,$b$),
    ('geo_stats', $a$    SELECT country,
           count(*) AS total,$a$, $b$    SELECT country,
           count(*) FILTER (WHERE gap > 0) AS waiting,
           count(*) AS total,$b$),
    ('geo_stats', $a$SELECT c.country, c.total, c.spon, c.deliv, c.currency, cg.gap,$a$, $b$SELECT c.country, c.total, c.waiting, c.spon, c.deliv, c.currency, cg.gap,$b$),
    ('geo_stats', $a$                      'sponsored', CASE WHEN r.spon_shown THEN r.spon END,$a$,
     $b$                      'waiting', CASE WHEN r.shown THEN r.waiting END,
                      'sponsored', CASE WHEN r.spon_shown THEN r.spon END,$b$),
    ('geo_stats', $a$        'sponsored', CASE WHEN s.tot_ok AND s.spon_ok THEN s.spon END,$a$,
     $b$        'waiting', CASE WHEN s.tot_ok THEN s.waiting END,
        'sponsored', CASE WHEN s.tot_ok AND s.spon_ok THEN s.spon END,$b$),
    -- وحالُ الملفّ «اكتمل» بالحكم نفسه: لا تُبقيه بقيّةٌ لا تُدفع بين من ينتظر.
    ('child_funding_apply', $a$_sum >= x.monthly_need$a$, $b$public.child_left(x.id, _sum) <= 0$b$),
    ('review_orphan', $a$(monthly_need > 0 AND funded_monthly >= monthly_need)$a$, $b$(monthly_need > 0 AND public.child_left(_id, funded_monthly) <= 0)$b$),
    -- وصفحة التحويل للمدير: كلّ طلبٍ يُسجَّل له ما وصل، وهل يبدأ به أم يُردّ.
    ('admin_transfer_context', $a$'awaiting', public.awaits_manual_transfer(s.id))$a$,
     $b$'awaiting', public.transfer_recordable(s), 'goes_back', public.transfer_overtaken(s, (SELECT r.value_date FROM public.manual_transfer_recordings r WHERE r.sponsorship_id = s.id)),
      'other_now', s.status = 'pending_payment' AND (SELECT f.code <> 'ok' AND f.shared FROM public.request_fit(s) f),
      'announced', EXISTS (SELECT 1 FROM public.sponsorship_payments y WHERE y.sponsorship_id = s.id AND y.status = 'pending' AND COALESCE(y.provider, 'manual') = 'manual'))$b$),
    ('admin_search', $a$public.awaits_manual_transfer(sp.id)$a$, $b$public.transfer_recordable(sp)$b$),
    -- وإيصال من دفع مرّتين يقول ذلك ما دام الطفل محفوظاً له هو: رُدّت الأولى أو انتهت كفالتها فلا يُقال.
    ('public_guest_receipt', $a$    'by_account', _mine,$a$, $b$    'by_account', _mine, 'paid_twice', _g.review_reason IS NOT DISTINCT FROM 'paid_twice' AND public.guest_paid_twice(_g),$b$),
    -- وما سُجّل من مالٍ ينتظر الثاني في الصندوق وإن أغلق صاحبه طلبه.
    ('admin_decision_inbox', $a$         WHERE s.status = 'pending_payment' AND public.awaits_manual_transfer(s.id)$a$,
     $b$         WHERE s.status = 'pending_payment' AND public.awaits_manual_transfer(s.id) OR s.id IN (SELECT r.sponsorship_id FROM public.manual_transfer_recordings r)$b$)) v(fn, old, new) GROUP BY fn LOOP
    SELECT pg_get_functiondef(p.oid) INTO STRICT _def FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = _x.fn;
    FOR _i IN 1..cardinality(_x.old) LOOP
      IF length(_def) - length(replace(_def, _x.old[_i], '')) <> length(_x.old[_i]) THEN RAISE EXCEPTION 'patch failed: % %', _x.fn, left(_x.old[_i], 60); END IF;
      _def := replace(_def, _x.old[_i], _x.new[_i]);
    END LOOP;
    EXECUTE _def;
  END LOOP;
END $patch$;

-- من ينتظر تحويلاً: ما سجّله مديرٌ وينتظر الثاني، ثم من أخذ بيانات التحويل، ثم الباقي، والأقدم أوّلاً. كان يقرأ أقدم مئة طلبٍ أيّاً
-- كانت، فتُخفي المهجورةُ مالاً وصل. ومن يدفع الآن بالبطاقة وحدها ليس بينهم: لا يُسجَّل له تحويل (`transfer_recordable`).
CREATE FUNCTION public.admin_awaiting_transfers() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  RETURN (
    WITH w AS (
      SELECT s.id, s.orphan_id, s.type, s.created_at, COALESCE(s.charge_amount, s.amount) AS amount, COALESCE(s.charge_currency, s.currency) AS currency,
             CASE WHEN r.sponsorship_id IS NOT NULL THEN 'recorded'
                  WHEN EXISTS (SELECT 1 FROM public.sponsorship_payments p WHERE p.sponsorship_id = s.id AND p.status = 'pending' AND COALESCE(p.provider, 'manual') = 'manual') THEN 'announced'
                  ELSE 'asked' END AS mark
        FROM public.sponsorships s LEFT JOIN public.manual_transfer_recordings r ON r.sponsorship_id = s.id
       WHERE (s.status = 'pending_payment' OR r.sponsorship_id IS NOT NULL) AND public.transfer_recordable(s)),
    q AS (SELECT w.*, row_number() OVER (ORDER BY array_position(ARRAY['recorded', 'announced', 'asked'], w.mark), w.created_at, w.id) AS n FROM w)
    SELECT jsonb_build_object('total', (SELECT count(*) FROM w), 'rows', COALESCE(jsonb_agg(jsonb_build_object('id', q.id, 'amount', q.amount, 'currency', q.currency,
             'type', q.type, 'created_at', q.created_at, 'name', o.display_name, 'code', o.code, 'mark', q.mark) ORDER BY q.n), '[]'::jsonb))
      FROM q JOIN public.orphans o ON o.id = q.orphan_id WHERE q.n <= 100);
END $$;

-- ═══ ٧. ما على القاعدة اليوم ═══

-- صفحاتٌ مفتوحة وتحويلاتٌ أُعلنت قبل القاعدة: يحجز كلٌّ ما كان سيحجزه يوم فُتح، الأسبق فالأسبق، إن وسعه الطفل.
-- ومن لم يسعه تبقى صفحته ولا تحجز: يُحكم في ماله حين يصل.
DO $backfill$
DECLARE _x RECORD; _until TIMESTAMPTZ; _fits BOOLEAN;
BEGIN
  FOR _x IN
    SELECT p.id, NULL::uuid AS guest, p.created_at, s.orphan_id, s.sponsor_id, NULL::text AS device, s AS req,
           CASE WHEN COALESCE(p.provider, 'manual') = 'manual' THEN 'transfer' ELSE 'card' END AS kind
      FROM public.sponsorship_payments p JOIN public.sponsorships s ON s.id = p.sponsorship_id
     WHERE p.status = 'pending' AND s.status = 'pending_payment' AND s.type IN ('monthly', 'partial')
    UNION ALL
    SELECT NULL, g.id, g.created_at, g.orphan_id, NULL, COALESCE(g.ip_hash, g.id::text), NULL::public.sponsorships, 'card'
      FROM public.guest_supports g WHERE g.kind = 'child_monthly' AND g.status = 'pending_payment' AND g.provider_checkout_id IS NOT NULL
    ORDER BY created_at, 1, 2
  LOOP
    _until := _x.created_at + public.child_hold_for(_x.kind);
    CONTINUE WHEN _until <= now();
    IF _x.guest IS NULL THEN SELECT f.code = 'ok' INTO _fits FROM public.request_fit(_x.req) f;
    ELSE _fits := public.guest_child_free(_x.orphan_id, _x.guest); END IF;
    CONTINUE WHEN NOT _fits OR public.child_hold_until(_x.orphan_id, _x.sponsor_id, _x.device, _x.kind) IS NULL;
    IF _x.guest IS NULL THEN UPDATE public.sponsorship_payments SET held_until = _until WHERE id = _x.id;
    ELSE UPDATE public.guest_supports SET held_until = _until WHERE id = _x.guest; END IF;
  END LOOP;
  -- وكلّ صفحةٍ فُتحت قبل القاعدة ولم يبدأ طلبُها، ولو انتهت أو أُغلقت: ما ينقص من الآن يُقال لمن يدفعها. والضيف كالعضو حتى يربط.
  UPDATE public.sponsorship_payments p SET need_seen = o.monthly_need FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
   WHERE s.id = p.sponsorship_id AND s.status = 'pending_payment';
  UPDATE public.guest_supports g SET need_seen = o.monthly_need FROM public.orphans o
   WHERE o.id = g.orphan_id AND g.kind = 'child_monthly' AND g.sponsorship_id IS NULL;
  -- وطفلٌ بقي منه ما لا يُدفع اكتمل من الآن.
  PERFORM public.child_funding_apply(o.id) FROM public.orphans o WHERE o.status = 'approved' AND o.funded_monthly > 0 AND public.child_left(o.id, o.funded_monthly) <= 0;
END $backfill$;

-- ═══ ٨. الصلاحيات ═══

REVOKE ALL ON FUNCTION public.child_hold_for(text), public.child_holds_most(), public.child_others(uuid, text[], boolean), public.request_amount(public.sponsorships), public.child_room(uuid, text[], boolean),
  public.left_of(numeric, numeric, numeric), public.child_left(uuid, numeric, numeric), public.children_room(), public.pay_unit(public.sponsorships), public.request_fit(public.sponsorships, boolean, numeric),
  public.request_overtaken(public.sponsorships, timestamptz), public.child_hold_until(uuid, uuid, text, text), public.request_closed(public.sponsorships), public.hold_child_place(),
  public.guest_overtaken(public.guest_supports), public.guest_paid_twice(public.guest_supports), public.request_started(uuid), public.request_money_back(public.sponsorships, numeric, text), public.request_as_paid(public.sponsorships, numeric, text), public.need_fell_notice(uuid, uuid, uuid, numeric), public.transfer_recordable(public.sponsorships), public.transfer_overtaken(public.sponsorships, date),
  public.admin_transfer_recording_withdraw(uuid, text), public.admin_request_end(uuid, text), public.admin_awaiting_transfers(), public.child_offer(uuid, text),
  public.request_door(uuid), public.refused_money(uuid), public.request_state(public.sponsorships), public.my_requests() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.child_offer(uuid, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_requests(), public.admin_transfer_recording_withdraw(uuid, text), public.admin_request_end(uuid, text), public.admin_awaiting_transfers() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.request_door(uuid) TO service_role;
