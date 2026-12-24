-- =====================================================================
-- صدق الدفعة، والبطاقة التي تعثّرت
-- ---------------------------------------------------------------------
-- ١) مرجعٌ واحد لكلّ دفعة: المزوّد يخبر عن الخصم الأوّل مرّتين (إتمام الدفع ثم التجديد)
--    بمرجعين، فكان يُقيَّد دفعتين بفاتورتين وإشعارين.
-- ٢) التجديد المتعثّر سطرٌ واحد وإشعارٌ واحد لكلّ مدّة، بعملة التحصيل؛ وما يُسترجع يملأ
--    الشهر الذي تعثّر، لا الشهر الذي وصل فيه.
-- ٣) عميل المزوّد وحال اشتراكه في جدولٍ خاصّ: صفّ الكفالة تقرؤه جهة الرعاية ووليّ الأمر.
-- ٤) إنهاءٌ عند المزوّد يعرفه الكافل مرّةً واحدة، وكفالةُ من دفع بلا حساب مثلُ غيرها.
-- ٥) الأحداث تصل متأخّرةً ومعكوسةً ومكرّرةً بمعرّفٍ جديد: الشهر من مدّة المزوّد لا من وقت الوصول،
--    والحال للأحدث وقتاً، والردّ بمعرّفه هو لا بمعرّف حدثه.
-- ٦) سعر الصرف يُقبل بتاريخ يوم الرياض: كان يُردّ بين منتصف ليلها ومنتصف ليل التوقيت العالمي.
-- شهر الدفعات الجديدة شهرُ الرياض ويُكتب معها (period_start). الدفعات القديمة لا يُعاد
-- تأريخها، فيبقى رقم التحقّق في كلّ إيصالٍ صدر. ولا تمسّ هذه الهجرة صفّ مالٍ قائماً.
-- =====================================================================

-- ١) الجدول الخاصّ ------------------------------------------------------
CREATE TABLE public.sponsorship_billing (
  sponsorship_id        UUID PRIMARY KEY REFERENCES public.sponsorships(id) ON DELETE CASCADE,
  provider              TEXT NOT NULL,
  customer_id           TEXT CHECK (length(customer_id) BETWEEN 1 AND 200),
  customer_email_hash   TEXT CHECK (customer_email_hash ~ '^[0-9a-f]{64}$'),
  provider_status       TEXT CHECK (provider_status IN ('active', 'trialing', 'past_due', 'unpaid',
                                                        'paused', 'scheduled_cancel', 'canceled', 'expired')),
  provider_status_at    TIMESTAMPTZ,
  provider_status_since TIMESTAMPTZ,
  provider_ending_at    TIMESTAMPTZ,
  past_due_since        TIMESTAMPTZ,
  past_due_month        DATE CHECK (extract(day FROM past_due_month) = 1),
  past_due_count        SMALLINT NOT NULL DEFAULT 0 CHECK (past_due_count >= 0),
  paid_period_start     TIMESTAMPTZ,
  next_charge_on        TIMESTAMPTZ,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sponsorship_billing_past_due_whole
    CHECK ((past_due_since IS NULL) = (past_due_month IS NULL))
);
COMMENT ON TABLE public.sponsorship_billing IS
  'حال اشتراك الكفالة لدى المزوّد. بلا سياسةٍ ولا منح: رقم العميل يفتح صفحة بطاقته، فلا يقرؤه متصفّحٌ ولا جهةٌ ولا سجلّ.';
COMMENT ON COLUMN public.sponsorship_billing.provider_status_at IS 'وقت آخر حدثٍ حدّد الحال: الأقدم منه لا يغيّره.';
COMMENT ON COLUMN public.sponsorship_billing.provider_status_since IS 'منذ متى والحال على ما هي: اشتراكٌ جارٍ منذ أسبوعٍ خصمُه شهرٌ جديد لا استرجاع.';
COMMENT ON COLUMN public.sponsorship_billing.provider_ending_at IS 'يُكتب حين يُلغى الاشتراك من صفحة المزوّد لا من عندنا.';
COMMENT ON COLUMN public.sponsorship_billing.customer_email_hash IS 'بريد العميل لدى المزوّد مجزّأً: صفحة البطاقة تعرض مشتريات ذلك البريد كلّها، فلا تُفتح إلا لصاحبه.';
COMMENT ON COLUMN public.sponsorship_billing.paid_period_start IS 'بداية آخر مدّةٍ دُفعت كما يقولها المزوّد: فشلٌ عن مدّةٍ لا تتجاوزها خبرٌ قديم.';
COMMENT ON COLUMN public.sponsorship_billing.past_due_month IS 'أوّل يومٍ من الشهر الذي تعثّر دفعه؛ فارغٌ متى لم يبقَ شيءٌ متعثّر.';
ALTER TABLE public.sponsorship_billing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sponsorship_billing FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sponsorship_billing TO service_role;

-- العميل وبريده مجزّأً مما سُجّل من أحداث المزوّد، وإلا من الدعم الذي نشأت عنه الكفالة. والحال
-- تملؤها sponsorship_billing_backfill أدناه.
INSERT INTO public.sponsorship_billing (sponsorship_id, provider, customer_id, customer_email_hash)
SELECT s.id, s.provider, COALESCE(e.customer, g.customer),
       CASE WHEN e.customer IS NULL OR e.customer = g.customer THEN COALESCE(e.email, g.email) ELSE e.email END
  FROM public.sponsorships s
  LEFT JOIN LATERAL (
    SELECT NULLIF(left(btrim(x.provider_customer_id), 200), '') AS customer, public.cc_email_hash(x.payer_email) AS email
      FROM public.guest_supports x
     WHERE x.sponsorship_id = s.id AND x.provider = s.provider
       AND x.provider_subscription_id = s.provider_subscription_id
     ORDER BY x.paid_at DESC NULLS LAST LIMIT 1) g ON true
  LEFT JOIN LATERAL (
    SELECT NULLIF(left(btrim(CASE jsonb_typeof(x.payload #> '{object,customer}')
                               WHEN 'string' THEN x.payload #>> '{object,customer}'
                               ELSE x.payload #>> '{object,customer,id}' END), 200), '') AS customer,
           public.cc_email_hash(x.payload #>> '{object,customer,email}') AS email
      FROM public.payment_events x
     WHERE x.provider = s.provider AND x.sponsorship_id = s.id
       AND jsonb_typeof(x.payload #> '{object,customer}') IN ('string', 'object')
     ORDER BY (jsonb_typeof(x.payload #> '{object,customer}') = 'object') DESC, x.created_at DESC LIMIT 1) e ON true
 WHERE s.provider_subscription_id IS NOT NULL AND s.provider IS NOT NULL
ON CONFLICT (sponsorship_id) DO NOTHING;

-- إلغاءٌ مجدول لدى المزوّد قبل المطالبة حالٌ تُسجَّل كغيرها.
ALTER TABLE public.guest_supports DROP CONSTRAINT IF EXISTS guest_supports_subscription_status_check;
ALTER TABLE public.guest_supports ADD CONSTRAINT guest_supports_subscription_status_check
  CHECK (subscription_status IS NULL
         OR subscription_status IN ('active', 'past_due', 'paused', 'scheduled_cancel', 'canceled'));
ALTER TABLE public.guest_supports ADD COLUMN subscription_status_at TIMESTAMPTZ;
COMMENT ON COLUMN public.guest_supports.subscription_status_at IS 'وقت آخر حدثٍ حدّد حال الاشتراك: الأقدم منه لا يغيّرها.';

-- ردٌّ أو منازعةٌ طُبّقا: إعادة الإرسال بيد المزوّد تحمل معرّف حدثٍ جديداً للردّ نفسه، فالمفتاح
-- معرّف الردّ. ومتى غاب فمعرّف الحدث (`evt:`).
CREATE TABLE public.provider_refund_keys (
  provider         TEXT NOT NULL,
  kind             TEXT NOT NULL CHECK (kind IN ('refunded', 'disputed')),
  refund_key       TEXT NOT NULL CHECK (length(refund_key) BETWEEN 1 AND 300),
  sponsorship_id   UUID REFERENCES public.sponsorships(id) ON DELETE SET NULL,
  guest_support_id UUID REFERENCES public.guest_supports(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, kind, refund_key)
);
COMMENT ON TABLE public.provider_refund_keys IS
  'ردودٌ ومنازعاتٌ طُبّقت، بمعرّفها لدى المزوّد. بلا سياسةٍ ولا منحٍ لمتصفّح: للخادم وحده.';
ALTER TABLE public.provider_refund_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.provider_refund_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.provider_refund_keys TO service_role;
-- وما طُبّق قبل هذا الإصدار لا يُطبَّق ثانيةً إن أُعيد إرساله.
INSERT INTO public.provider_refund_keys (provider, kind, refund_key, sponsorship_id, guest_support_id)
SELECT e.provider, CASE e.event_type WHEN 'payment.refunded' THEN 'refunded' ELSE 'disputed' END,
       e.payload #>> '{object,id}', e.sponsorship_id, e.guest_support_id
  FROM public.payment_events e
 WHERE e.event_type IN ('payment.refunded', 'payment.disputed') AND e.processed_at IS NOT NULL
   AND e.payload #>> '{object,object}' IN ('refund', 'dispute')
   AND length(e.payload #>> '{object,id}') BETWEEN 1 AND 300
ON CONFLICT DO NOTHING;

-- ٢) المراجع -------------------------------------------------------------

-- بنودُ خصمٍ وقع ولم يُقيَّد دفعةً: بعد نهاية الكفالة، أو بعملةٍ أخرى، أو على بطاقة من دفع بلا حساب ولا كفالة له تحمله.
-- البند يحمل مبلغه ومرجعه، ومرجعُه لا يتكرّر، وردُّ المزوّد لهذا المرجع يُغلقه.
CREATE FUNCTION public.refused_charge_kinds() RETURNS TEXT[] LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT ARRAY['charge_after_end', 'currency_mismatch', 'guest_extra_charge'];
$fn$;
REVOKE ALL ON FUNCTION public.refused_charge_kinds() FROM PUBLIC, anon, authenticated;

-- مرجع الدفعة كما قُيّد عندنا: المعاملة، وإلا الطلب الذي قُيّدت به قبل هذا الإصدار، وإلا المعاملة.
-- والطلب يُقبل للمدّة نفسها وحدها: لا تقول وثائق المزوّد إن كان التجديد يحمل طلب الشهر الأوّل، فلو
-- حمله لعُدّ شهرٌ جديد إعادةً لشهرٍ قديم وضاع. والدفعة تقع عند بداية مدّتها، أو بعدها إن استُرجعت.
CREATE FUNCTION public.provider_payment_ref(_provider TEXT, _ref TEXT, _alias TEXT, _period TIMESTAMPTZ DEFAULT NULL)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH held AS (
    SELECT p.provider_payment_id AS ref, COALESCE(p.paid_at, p.created_at) AS at FROM public.sponsorship_payments p
     WHERE p.provider = _provider AND p.provider_payment_id IN (_ref, _alias)
       AND p.status IN ('paid', 'refunded', 'disputed')
    UNION ALL
    SELECT g.provider_payment_id, COALESCE(g.paid_at, g.created_at) FROM public.guest_supports g
     WHERE g.provider = _provider AND g.provider_payment_id IN (_ref, _alias)
    UNION ALL
    -- تحصيلٌ رُفض فلم يُقيَّد: مرجعه بنده، وردّه يُقفله.
    SELECT m.provider_payment_id, m.created_at FROM public.money_issues m
     WHERE m.provider = _provider AND m.provider_payment_id IN (_ref, _alias)
       AND m.kind = ANY (public.refused_charge_kinds())
  )
  SELECT CASE
    WHEN NULLIF(_ref, '') IS NULL THEN NULLIF(_alias, '')
    WHEN EXISTS (SELECT 1 FROM held WHERE ref = _ref) THEN _ref
    WHEN EXISTS (SELECT 1 FROM held WHERE ref = _alias
                  AND (_period IS NULL OR at BETWEEN _period - interval '10 days' AND _period + interval '25 days'))
      THEN _alias
    ELSE _ref END;
$fn$;
REVOKE ALL ON FUNCTION public.provider_payment_ref(TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provider_payment_ref(TEXT, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

-- صاحب حدثٍ وصل بلا مرجعنا (المزوّد لا يعيد metadata في كلّ حدث): بالدفعة، ثم بالاشتراك.
CREATE FUNCTION public.provider_event_target(
  _provider TEXT, _subscription_id TEXT, _payment_ref TEXT, _payment_alias TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT jsonb_build_object('sponsorship_id', t.sponsorship_id, 'guest_support_id', t.guest_support_id)
    FROM (
      SELECT p.sponsorship_id, NULL::UUID AS guest_support_id, 1 AS rank, p.created_at
        FROM public.sponsorship_payments p
       WHERE p.provider = _provider AND p.provider_payment_id IN (_payment_ref, _payment_alias)
         AND p.status IN ('paid', 'refunded', 'disputed')
      UNION ALL
      SELECT NULL, g.id, 2, g.created_at FROM public.guest_supports g
       WHERE g.provider = _provider AND g.provider_payment_id IN (_payment_ref, _payment_alias)
      UNION ALL
      -- خصمٌ لم يُقيَّد: صاحبه صاحب بنده.
      SELECT CASE WHEN m.detail->>'guest_support_id' IS NULL THEN m.sponsorship_id END, (m.detail->>'guest_support_id')::uuid, 2, m.created_at
        FROM public.money_issues m
       WHERE m.provider = _provider AND m.provider_payment_id IN (_payment_ref, _payment_alias)
         AND m.kind = ANY (public.refused_charge_kinds()) AND COALESCE(m.detail->>'guest_support_id', m.sponsorship_id::text) IS NOT NULL
      UNION ALL
      -- الدعم قبل الكفالة: مساره يعرف المطالبة ويُحيل إليها.
      SELECT NULL, g.id, 3, g.created_at FROM public.guest_supports g
       WHERE g.provider = _provider AND g.provider_subscription_id = _subscription_id
      UNION ALL
      SELECT s.id, NULL, 4, s.created_at FROM public.sponsorships s
       WHERE s.provider = _provider AND s.provider_subscription_id = _subscription_id
      UNION ALL
      -- واشتراكٌ ثانٍ لا يحمله سطرُ الكفالة: صاحبه من سُمّي في بنده، مفتوحاً كان أو مغلقاً.
      SELECT m.sponsorship_id, NULL, 5, m.created_at FROM public.money_issues m
       WHERE m.kind = 'second_subscription' AND m.provider = _provider AND m.provider_payment_id = _subscription_id
    ) t
   ORDER BY t.rank, t.created_at DESC LIMIT 1;
$fn$;
REVOKE ALL ON FUNCTION public.provider_event_target(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.provider_event_target(TEXT, TEXT, TEXT, TEXT) TO service_role;
CREATE INDEX IF NOT EXISTS idx_sponsorships_provider_subscription
  ON public.sponsorships (provider, provider_subscription_id) WHERE provider_subscription_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_guest_supports_provider_subscription
  ON public.guest_supports (provider, provider_subscription_id) WHERE provider_subscription_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_guest_supports_provider_payment
  ON public.guest_supports (provider, provider_payment_id) WHERE provider_payment_id IS NOT NULL;

-- خصمٌ أوّل قُيّد مرّتين قبل هذا الإصدار: للنظر صفّاً صفّاً، ولا يصحّحه شيءٌ من تلقاء نفسه.
CREATE FUNCTION public.admin_doubled_first_charges()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_doubled_first_charges: not authorised' USING ERRCODE = '42501';
  END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'sponsorship_id', o.sponsorship_id, 'amount', o.amount, 'currency', o.currency,
             'order_ref', o.provider_payment_id, 'order_invoice', o.invoice_no, 'order_paid_at', o.paid_at,
             'transaction_ref', t.provider_payment_id, 'transaction_invoice', t.invoice_no,
             'transaction_paid_at', t.paid_at) ORDER BY o.paid_at DESC), '[]'::jsonb)
      FROM public.sponsorship_payments o
      JOIN public.sponsorship_payments t
        ON t.sponsorship_id = o.sponsorship_id AND t.provider = o.provider AND t.id <> o.id
       AND t.amount = o.amount AND t.currency = o.currency
       AND abs(extract(epoch FROM t.paid_at - o.paid_at)) <= 600
     WHERE o.status = 'paid' AND t.status = 'paid'
       AND o.provider_payment_id LIKE 'ord\_%' AND t.provider_payment_id LIKE 'tran\_%');
END $fn$;
REVOKE ALL ON FUNCTION public.admin_doubled_first_charges() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_doubled_first_charges() TO authenticated, service_role;

-- ٣) حال الاشتراك ---------------------------------------------------------

-- بريدٌ طلب صاحبه محو بياناته: لا يعيده خبرٌ وقع قبل المحو (`_at`)، ولو وصل أو أُعيد تطبيقه بعده. ومن عاد بعد المحو ودفع
-- باختياره بدأ من جديد. وما لا وقت له يُعدّ قبله.
CREATE FUNCTION public.email_erased(_email TEXT, _at TIMESTAMPTZ)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.cc_suppressions x WHERE x.address_hash = public.cc_email_hash(_email)
                    AND x.reason = 'erasure' AND COALESCE(_at, x.at) <= x.at);
$fn$;
REVOKE ALL ON FUNCTION public.email_erased(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- أوقفنا خصمها ولم يطلب صاحبها عودته؟ لا شيء يوقفه هنا بعد؛ تعيد كتابتَها 20261230300000.
CREATE FUNCTION public.sponsorship_charge_stopped(_sponsorship UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT false AND _sponsorship IS NOT NULL;
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_charge_stopped(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sponsorship_charge_stopped(UUID) TO service_role;

-- ترتيبُ الأقفال واحدٌ في كلّ ما يمسّ مال كفالة: طفلُها، ثم الكفالة، ثم دفعاتها ودعمُ صاحبها بلا حساب، ثم بنودها.
-- تغيّرُ حال الكفالة يكتب في صفّ الطفل، وخروجُ الطفل يكتب في كفالاته: من بدأ من غير الطفل عانق من بدأ منه. ولا يمنع
-- القفلُ صفّاً يشير إلى الطفل أو الكفالة، فلا يقف له سطرُ تحويلٍ يُكتب.
CREATE FUNCTION public.sponsorship_lock(_sponsorship UUID) RETURNS SETOF public.sponsorships
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  PERFORM 1 FROM public.orphans WHERE id = (SELECT s.orphan_id FROM public.sponsorships s WHERE s.id = _sponsorship) FOR NO KEY UPDATE;
  RETURN QUERY SELECT * FROM public.sponsorships WHERE id = _sponsorship FOR NO KEY UPDATE;
END $fn$;
REVOKE ALL ON FUNCTION public.sponsorship_lock(UUID) FROM PUBLIC, anon, authenticated;

-- آخرُ وقتٍ نعرف فيه شيئاً عن اشتراك الكفالة: حدثٌ طُبّق أو خصمٌ قُيّد. كلّ خبرٍ يتكلّم عن وقته هو، فما كان أقدم من هذا
-- لا يغيّر حالاً ولا يُنهي كفالةً ولا يُقال لصاحبها، ولو وصل أو أُعيد تطبيقه بعده بأشهر.
CREATE FUNCTION public.sponsorship_known_at(_sponsorship UUID)
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE(
    (SELECT b.provider_status_at FROM public.sponsorship_billing b WHERE b.sponsorship_id = _sponsorship),
    GREATEST(
      (SELECT max(p.paid_at) FROM public.sponsorship_payments p
        WHERE p.sponsorship_id = _sponsorship AND p.provider <> 'manual' AND p.status IN ('paid', 'refunded', 'disputed')),
      (SELECT max(g.paid_at) FROM public.guest_supports g WHERE g.sponsorship_id = _sponsorship)));
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_known_at(UUID) FROM PUBLIC, anon, authenticated;

-- الأحداث تصل بغير ترتيبها: الأحدث وقتاً يحدّد الحال، والعميل لا يمحوه فراغ. و«جارٍ» لا يمحو
-- التعثّر: قد يسبق الخصمَ الذي أعاده، فيضيع الشهر الذي يملؤه.
CREATE FUNCTION public.billing_state_apply(
  _sponsorship UUID, _provider TEXT, _customer TEXT, _status TEXT, _next_charge TIMESTAMPTZ,
  _at TIMESTAMPTZ, _subscription_id TEXT DEFAULT NULL, _customer_email TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _s public.sponsorships%ROWTYPE;
  _t TIMESTAMPTZ := COALESCE(_at, now());
  _cus TEXT := NULLIF(left(btrim(COALESCE(_customer, '')), 200), '');
  _email TEXT := public.cc_email_hash(_customer_email);
  _known TIMESTAMPTZ;
BEGIN
  SELECT * INTO _s FROM public.sponsorship_lock(_sponsorship);
  IF NOT FOUND OR NULLIF(_provider, '') IS NULL THEN RETURN; END IF;
  -- اشتراكٌ سابق للكفالة نفسها لا يصف حالها اليوم.
  IF _subscription_id IS DISTINCT FROM _s.provider_subscription_id
     AND _subscription_id IS NOT NULL AND _s.provider_subscription_id IS NOT NULL THEN RETURN; END IF;
  -- من مُحيت بياناته (`cc_dsr_erase`) لا يعيدها خبرٌ لاحق عن كفالةٍ سبقت المحو. وكفالةٌ بدأها بعده تُحفظ بطاقتُها.
  IF EXISTS (SELECT 1 FROM public.cc_contacts c WHERE c.user_id = _s.sponsor_id AND c.erased_at >= _s.created_at)
     OR public.email_erased(_customer_email, _s.created_at) THEN
    _cus := NULL; _email := NULL;
  END IF;
  _known := public.sponsorship_known_at(_sponsorship);

  INSERT INTO public.sponsorship_billing (sponsorship_id, provider) VALUES (_sponsorship, _provider)
  ON CONFLICT (sponsorship_id) DO NOTHING;
  UPDATE public.sponsorship_billing b
     SET provider = _provider,
         customer_id = COALESCE(_cus, b.customer_id),
         -- عميلٌ آخر بلا بريد: بريد السابق لا يصفه.
         customer_email_hash = COALESCE(_email,
           CASE WHEN _cus IS NULL OR b.customer_id IS NULL OR _cus = b.customer_id THEN b.customer_email_hash END),
         updated_at = now()
   WHERE b.sponsorship_id = _sponsorship;
  UPDATE public.sponsorship_billing b
     SET provider_status = _status, provider_status_at = _t,
         provider_status_since = CASE WHEN b.provider_status IS DISTINCT FROM _status OR b.provider_status_since IS NULL
                                      THEN _t ELSE b.provider_status_since END,
         -- اشتراكٌ ينتهي لا خصمَ تالياً له.
         next_charge_on = CASE WHEN _status IN ('scheduled_cancel', 'canceled', 'expired') THEN NULL
                               ELSE COALESCE(_next_charge, b.next_charge_on) END
   WHERE b.sponsorship_id = _sponsorship AND _status IS NOT NULL AND _t >= COALESCE(_known, _t);
END $fn$;
REVOKE ALL ON FUNCTION public.billing_state_apply(UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_state_apply(UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, TEXT, TEXT)
  TO service_role;

-- وقتٌ في حمولة المزوّد، رقماً أو نصّاً. وما لا يُقرأ فراغ: حمولةٌ واحدة معطوبة لا توقف الإصدار كلّه.
CREATE FUNCTION public.provider_moment(_v JSONB)
RETURNS TIMESTAMPTZ LANGUAGE plpgsql STABLE SET search_path = public AS $fn$
BEGIN
  RETURN CASE jsonb_typeof(_v) WHEN 'number' THEN to_timestamp((_v #>> '{}')::numeric / 1000)
                               WHEN 'string' THEN (_v #>> '{}')::timestamptz END;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.provider_moment(JSONB) FROM PUBLIC, anon, authenticated;

-- محوُ صاحب البيانات يشمل حمولات أحداث دفعه المحفوظة: يزول منها العميل (اسمه وبريده وبلده ورقمه) وما كتبه بيده، بأيّ عمق، ويبقى
-- المبلغ والوقت ومعرّفات المعاملة والطلب والاشتراك ومرجع الكفالة: بها تُطابَق الردود والنزاعات. و`payer_erased` تقول للمعالج إن
-- الدافع مُحي، فيُطبَّق الحدث بلا بريدٍ ولا يُسأل عنه المزوّد.
CREATE FUNCTION public.payload_without_payer(_v JSONB)
RETURNS JSONB LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $fn$
BEGIN
  RETURN CASE jsonb_typeof(_v)
    WHEN 'object' THEN (SELECT COALESCE(jsonb_object_agg(x.key, public.payload_without_payer(x.value)), '{}'::jsonb) FROM jsonb_each(_v) x
                         WHERE x.key <> ALL (ARRAY['customer', 'customer_id', 'customer_email', 'customer_name', 'email', 'phone', 'address',
                                                   'billing_address', 'shipping_address', 'custom_fields']))
    WHEN 'array' THEN (SELECT COALESCE(jsonb_agg(public.payload_without_payer(x.value) ORDER BY x.ordinality), '[]'::jsonb)
                         FROM jsonb_array_elements(_v) WITH ORDINALITY x)
    ELSE _v END;
END $fn$;
REVOKE ALL ON FUNCTION public.payload_without_payer(JSONB) FROM PUBLIC, anon, authenticated;

-- لمن الحدث: لصاحب البريد الذي فيه، ولمن له الكفالةُ أو الدعم ولو دفع غيرُه عنه، كما يُمحى عميلُها. ومتى بدأ: كفالةٌ سبقت المحو
-- تُمحى حمولةُ كلّ شهرٍ منها، وما بدأه بعد المحو باقٍ. يناديها المحوُ نفسه، ودورُ كلّ ساعةٍ لما يصل بعده.
CREATE FUNCTION public.payment_events_forget(_from TIMESTAMPTZ DEFAULT '-infinity')
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _n INTEGER;
BEGIN
  UPDATE public.payment_events e SET payload = public.payload_without_payer(e.payload) || '{"payer_erased": true}'::jsonb, error = NULL
    FROM (SELECT x.id, COALESCE(s.sponsor_id, g.claimed_by) AS owner,
                 COALESCE(s.created_at, public.provider_moment(x.payload->'created_at'), x.created_at) AS since,
                 public.cc_email_hash(COALESCE(x.payload #>> '{object,customer,email}', x.payload #>> '{object,subscription,customer,email}',
                                               x.payload->>'email')) AS hash
            FROM public.payment_events x
            LEFT JOIN public.guest_supports g ON g.id = x.guest_support_id
            LEFT JOIN public.sponsorships s ON s.id = COALESCE(x.sponsorship_id, g.sponsorship_id)
           WHERE x.created_at >= _from AND NOT x.payload ? 'payer_erased') q
   WHERE e.id = q.id
     AND (EXISTS (SELECT 1 FROM public.cc_suppressions p WHERE p.address_hash = q.hash AND p.reason = 'erasure' AND p.at >= q.since)
          OR EXISTS (SELECT 1 FROM public.cc_contacts c WHERE c.user_id = q.owner AND c.erased_at >= q.since));
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.payment_events_forget(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- ومن مُحي قبل هذا الإصدار: كانت حمولاتُه تبقى، ورقمُ عميله على دعمه، وقد قرأهما الجدول الخاصّ أعلاه.
SELECT public.payment_events_forget();
UPDATE public.guest_supports SET provider_customer_id = NULL WHERE paid_at IS NOT NULL AND payer_email IS NULL AND provider_customer_id IS NOT NULL;
UPDATE public.sponsorship_billing b SET customer_id = NULL, customer_email_hash = NULL FROM public.sponsorships s
 WHERE s.id = b.sponsorship_id
   AND (EXISTS (SELECT 1 FROM public.cc_contacts c WHERE c.user_id = s.sponsor_id AND c.erased_at >= s.created_at)
        OR EXISTS (SELECT 1 FROM public.cc_suppressions p WHERE p.address_hash = b.customer_email_hash AND p.reason = 'erasure' AND p.at >= s.created_at));

-- ما كان معروفاً قبل هذا الإصدار، ومتى عُرف: لكلّ اشتراكٍ آخرُ حدثٍ طُبّق أو خصمٍ قُيّد. بلا وقتٍ تبدو كلّ كفالةٍ جارية بلا
-- خبر، فيوقفها إيقافٌ قديم رُفع من شهور وبقي ينتظر. وما لم يُطبَّق بعدُ لا يُقرأ هنا: له إعادته، وفيها يُقيَّد ويُقال.
-- ومن كان آخر خبره «متعثّر» ولم يُدفع بعده شيء يُعرض له الشهر وزرّ البطاقة من يوم الإصدار، لا من فشلٍ تالٍ، وعددُهم
-- هو الجواب. لا يكتب على حالٍ معروفة، فإعادته بلا أثر.
CREATE FUNCTION public.sponsorship_billing_backfill()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _n INTEGER;
BEGIN
  WITH ev AS (
    SELECT s.id, substr(e.payload->>'eventType', 14) AS status, t.at,
           public.provider_owed_from(public.provider_moment(e.payload #> '{object,current_period_start_date}'),
                                     public.provider_moment(e.payload #> '{object,current_period_end_date}'), t.at) AS owed
      FROM public.sponsorship_billing b
      JOIN public.sponsorships s ON s.id = b.sponsorship_id AND s.status IN ('active', 'paused')
      JOIN public.payment_events e ON e.provider = s.provider AND e.processed_at IS NOT NULL
       AND e.payload #>> '{object,id}' = s.provider_subscription_id
      CROSS JOIN LATERAL (SELECT COALESCE(public.provider_moment(e.payload->'created_at'), e.created_at) AS at) t
     WHERE b.provider_status IS NULL
       AND e.payload->>'eventType' IN ('subscription.active', 'subscription.paid', 'subscription.past_due',
             'subscription.unpaid', 'subscription.paused', 'subscription.scheduled_cancel', 'subscription.canceled')
  ), latest AS (
    SELECT DISTINCT ON (ev.id) ev.* FROM ev ORDER BY ev.id, ev.at DESC
  ), good AS (
    SELECT y.id, max(y.at) AS at FROM ev y WHERE y.status NOT IN ('past_due', 'unpaid') GROUP BY y.id
  ), owing AS MATERIALIZED (
    -- متعثّرٌ منذ أوّل خبر تعثّرٍ بعد آخر خبرٍ سليم. يُحسب مرّةً لكلّ اشتراك لا مع كلّ دفعة: الجدول مقفلٌ أثناءه.
    SELECT l.id, l.status, l.at, min(x.at) AS since,
           date_trunc('month', public.cc_local_day(COALESCE(l.owed, l.at))::timestamp)::date AS month
      FROM latest l JOIN ev x ON x.id = l.id AND x.status IN ('past_due', 'unpaid') LEFT JOIN good g ON g.id = l.id
     WHERE l.status IN ('past_due', 'unpaid') AND x.at > COALESCE(g.at, '-infinity')
     GROUP BY l.id, l.status, l.at, l.owed
  ), owed AS (
    UPDATE public.sponsorship_billing b
       SET provider_status = o.status, provider_status_at = o.at, provider_status_since = o.since,
           past_due_since = o.since, past_due_month = o.month, past_due_count = 1, updated_at = now()
      FROM owing o
     WHERE b.sponsorship_id = o.id
       AND NOT EXISTS (SELECT 1 FROM public.sponsorship_payments p
                        WHERE p.sponsorship_id = o.id AND p.status = 'paid' AND p.paid_at >= o.since)
    RETURNING b.sponsorship_id
  ), said AS (
    SELECT l.id, CASE l.status WHEN 'paid' THEN 'active' ELSE l.status END AS status, l.at FROM latest l
    UNION ALL
    SELECT p.sponsorship_id, 'active', p.paid_at FROM public.sponsorship_payments p
     WHERE p.provider <> 'manual' AND p.status IN ('paid', 'refunded', 'disputed') AND p.paid_at IS NOT NULL
    UNION ALL
    SELECT g.sponsorship_id, 'active', g.paid_at FROM public.guest_supports g
     WHERE g.sponsorship_id IS NOT NULL AND g.paid_at IS NOT NULL
  ), known AS (
    UPDATE public.sponsorship_billing b
       SET provider_status = q.status, provider_status_at = q.at, provider_status_since = q.at, updated_at = now()
      FROM (SELECT DISTINCT ON (x.id) x.* FROM said x ORDER BY x.id, x.at DESC) q
     WHERE b.sponsorship_id = q.id AND b.provider_status IS NULL
       AND EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.id = q.id AND s.status IN ('active', 'paused'))
       AND NOT EXISTS (SELECT 1 FROM owed w WHERE w.sponsorship_id = q.id)
  ), guests AS (
    -- ومن دفع بلا حساب: وقتُ آخر خبرٍ طُبّق عن اشتراكه.
    UPDATE public.guest_supports g SET subscription_status_at = q.at
      FROM (SELECT x.id, max(COALESCE(public.provider_moment(e.payload->'created_at'), e.created_at)) AS at
              FROM public.guest_supports x
              JOIN public.payment_events e ON e.provider = x.provider AND e.processed_at IS NOT NULL
               AND e.payload #>> '{object,id}' = x.provider_subscription_id AND e.payload->>'eventType' LIKE 'subscription.%'
             WHERE x.kind = 'child_monthly' AND x.subscription_status_at IS NULL GROUP BY x.id) q
     WHERE g.id = q.id AND q.at > g.paid_at
  )
  SELECT count(*) INTO _n FROM owed;
  RETURN _n;
END $fn$;

-- المدّة المستحقّة في خبر تعثّر: المزوّد يرسل المدّة السابقة (فآخرها بداية المستحقّة)، أو المستحقّة
-- نفسها إن كان قد دخلها.
CREATE FUNCTION public.provider_owed_from(_start TIMESTAMPTZ, _end TIMESTAMPTZ, _at TIMESTAMPTZ)
RETURNS TIMESTAMPTZ LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT CASE WHEN _end <= _at THEN _end ELSE _start END;
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_billing_backfill() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.provider_owed_from(TIMESTAMPTZ, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sponsorship_billing_backfill() TO service_role;
GRANT EXECUTE ON FUNCTION public.provider_owed_from(TIMESTAMPTZ, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;
SELECT public.sponsorship_billing_backfill();

-- ما يحتاجه الخادم ليطلب صفحة البطاقة: لصاحب الكفالة وحده، وغيرُه جوابُه جوابُ ما لا وجود له.
-- وصفحة المزوّد تعرض مشتريات بريد العميل كلّها وتُلغيها، والدافع يكتب البريد الذي يشاء: فلا يُعطى
-- رقم العميل إلا إن كان بريده بريدَ الحساب المؤكَّد، ولا حساب آخر يحمل العميل نفسه.
CREATE FUNCTION public.billing_portal_ref(_sponsorship UUID, _user UUID)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT jsonb_build_object('provider', s.provider, 'subscription_id', s.provider_subscription_id,
                            'payer', w.payer, 'customer_id', CASE w.payer WHEN 'self' THEN b.customer_id END)
    FROM public.sponsorships s
    LEFT JOIN public.sponsorship_billing b ON b.sponsorship_id = s.id AND b.provider = s.provider
    CROSS JOIN LATERAL (SELECT CASE
      WHEN b.customer_id IS NULL OR b.customer_email_hash IS NULL THEN 'unknown'
      WHEN NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = _user AND u.email_confirmed_at IS NOT NULL
                        AND public.cc_email_hash(u.email) = b.customer_email_hash)
        OR EXISTS (SELECT 1 FROM public.sponsorship_billing x JOIN public.sponsorships y ON y.id = x.sponsorship_id
                    WHERE x.provider = b.provider AND x.customer_id = b.customer_id AND y.sponsor_id <> _user)
        OR EXISTS (SELECT 1 FROM public.guest_supports g
                    WHERE g.provider = b.provider AND g.provider_customer_id = b.customer_id AND g.claimed_by <> _user)
        THEN 'other'
      ELSE 'self' END AS payer) w
   WHERE s.id = _sponsorship AND s.sponsor_id = _user AND _user IS NOT NULL
     AND s.status IN ('active', 'paused')
     AND s.provider IS NOT NULL AND s.provider_subscription_id IS NOT NULL;
$fn$;
CREATE INDEX idx_sponsorship_billing_customer ON public.sponsorship_billing (provider, customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_guest_supports_provider_customer
  ON public.guest_supports (provider, provider_customer_id) WHERE provider_customer_id IS NOT NULL;
REVOKE ALL ON FUNCTION public.billing_portal_ref(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_portal_ref(UUID, UUID) TO service_role;

-- أثرُ كلّ رابطٍ سُلّم: مَن ولأيّ كفالة، بلا رابطٍ ولا رقم عميل.
CREATE FUNCTION public.billing_portal_opened(_sponsorship UUID, _user UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  PERFORM public.write_audit('billing.portal_opened', 'sponsorship', _sponsorship,
                             jsonb_build_object('user_id', _user));
END $fn$;
REVOKE ALL ON FUNCTION public.billing_portal_opened(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.billing_portal_opened(UUID, UUID) TO service_role;

-- حال عطاء صاحب الجلسة: الشهر المتعثّر يُذكر ما دام المزوّد يقول إنه لم يُدفع، لا لفشلٍ قديم.
CREATE FUNCTION public.my_giving_state()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT jsonb_build_object('sponsorships', COALESCE(jsonb_agg(
           jsonb_build_object(
             'id', s.id,
             'past_due_month', CASE WHEN b.provider_status IN ('past_due', 'unpaid')
                                    THEN to_char(b.past_due_month, 'YYYY-MM') END)
           ORDER BY s.created_at, s.id), '[]'::jsonb))
    FROM public.sponsorships s
    LEFT JOIN public.sponsorship_billing b ON b.sponsorship_id = s.id
   WHERE s.sponsor_id = auth.uid() AND s.status IN ('active', 'paused');
$fn$;
REVOKE ALL ON FUNCTION public.my_giving_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_giving_state() TO authenticated, service_role;

-- ٤) المدّة المدفوعة والخصم التالي --------------------------------------------

-- شهر من دفع بلا حساب مدفوعٌ وإن لم يكن له سطرٌ في دفعات الكفالة: إيصاله على دعمه.
CREATE OR REPLACE FUNCTION public.sponsorship_paid_through(_sponsorship UUID)
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT GREATEST(
    (SELECT max(COALESCE((p.period_end + 1)::timestamptz, COALESCE(p.paid_at, p.created_at) + interval '1 month'))
       FROM public.sponsorship_payments p
      WHERE p.sponsorship_id = _sponsorship AND p.status = 'paid'),
    (SELECT max(g.paid_at + interval '1 month') FROM public.guest_supports g
      WHERE g.sponsorship_id = _sponsorship AND g.kind = 'child_monthly' AND g.status = 'claimed'));
$fn$;

-- الخصم التالي: ما يقوله المزوّد، وإلا آخر المدّة المدفوعة، وإلا موعد الدعم الذي نشأت عنه.
-- الفراغ يعني «لا نعرف»: من يوقف خصماً يعدّه مستحقّاً الآن. للكفالات الجارية وحدها.
CREATE FUNCTION public.sponsorship_next_charge(_sponsorship UUID)
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE(
    (SELECT b.next_charge_on FROM public.sponsorship_billing b WHERE b.sponsorship_id = _sponsorship),
    public.sponsorship_paid_through(_sponsorship),
    (SELECT COALESCE(g.next_charge_at, g.paid_at + interval '1 month') FROM public.guest_supports g
      WHERE g.sponsorship_id = _sponsorship AND g.kind = 'child_monthly'
      ORDER BY g.paid_at DESC NULLS LAST LIMIT 1));
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_next_charge(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sponsorship_next_charge(UUID) TO service_role;

-- الشهور التي دُفعت كما يعدّها السجلّ، ومنها شهر من دفع بلا حساب.
CREATE FUNCTION public.sponsorship_paid_months(_sponsorship UUID)
RETURNS SETOF DATE LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT date_trunc('month', COALESCE(p.period_start, p.paid_at::date))::date FROM public.sponsorship_payments p
   WHERE p.sponsorship_id = _sponsorship AND p.status IN ('paid', 'refunded', 'disputed') AND p.paid_at IS NOT NULL
  UNION
  SELECT date_trunc('month', g.paid_at)::date FROM public.guest_supports g
   WHERE g.sponsorship_id = _sponsorship AND g.paid_at IS NOT NULL;
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_paid_months(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sponsorship_paid_months(UUID) TO service_role;

-- شهرُ مدّةٍ يقولها المزوّد: شهر بدايتها في الرياض. ومن يُخصم منه آخر الشهر قد يبدأ شهران له في
-- شهرٍ واحد (٢٨ فبراير ليلاً أوّلُ مارس في الرياض، ثم ٣٠ مارس): المدّة الثانية للشهر التالي.
CREATE FUNCTION public.sponsorship_period_month(_sponsorship UUID, _period TIMESTAMPTZ, _last_paid TIMESTAMPTZ)
RETURNS DATE LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH d AS (
    SELECT public.cc_local_day(_period) AS day, date_trunc('month', public.cc_local_day(_period)::timestamp)::date AS month)
  SELECT CASE WHEN extract(day FROM d.day + 3) <= 3 AND _period > _last_paid + interval '20 days'
                AND d.month IN (SELECT public.sponsorship_paid_months(_sponsorship))
                AND (d.month + interval '1 month')::date NOT IN (SELECT public.sponsorship_paid_months(_sponsorship))
              THEN (d.month + interval '1 month')::date ELSE d.month END
    FROM d;
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_period_month(UUID, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sponsorship_period_month(UUID, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;

-- ٥) الإشعارات ------------------------------------------------------------

-- المبلغ في نصّ إشعار: «50 $». النسخة الإنجليزية تقرؤه من النصّ نفسه (notification-text.ts).
CREATE FUNCTION public.notice_amount(_amount NUMERIC, _currency TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT CASE WHEN _amount = trunc(_amount) THEN to_char(_amount, 'FM999999999990')
              ELSE to_char(_amount, 'FM999999999990.00') END
         || ' ' || CASE upper(btrim(COALESCE(_currency, ''))) WHEN 'USD' THEN '$' WHEN 'EUR' THEN '€'
                        ELSE upper(btrim(COALESCE(_currency, ''))) END;
$fn$;
REVOKE ALL ON FUNCTION public.notice_amount(NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notice_amount(NUMERIC, TEXT) TO service_role;

-- شهرُ دفعةٍ في نصّ إشعار: «أكتوبر 2026». والنسخة الإنجليزية تقرؤه من النصّ نفسه كذلك.
CREATE FUNCTION public.notice_month(_day DATE)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT (ARRAY['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'])
           [extract(month FROM _day)::int] || ' ' || extract(year FROM _day)::int;
$fn$;
REVOKE ALL ON FUNCTION public.notice_month(DATE) FROM PUBLIC, anon, authenticated;

-- بلا اسم طفلٍ في عنوانٍ ولا نصّ، ولا وعدٍ بما لا يقع من تلقاء نفسه.
-- `_at` وقتُ الخصم أو الفشل نفسه، و`_month` شهرُه: ما مضى عليه أكثر من ثلاثة أيّامٍ حين يُقال لا يُقال كأنه وقع اليوم، بل يُسمّى
-- شهرُه. و`_quiet` لما سيُقال عنه أكثرُ من هذا في المعاملة نفسها (رُدّ قبل أن يصل خبره): تبدأ الكفالة في سجلّ الطفل ولا يُرسل شيء.
DROP FUNCTION public.announce_payment(UUID, BOOLEAN, NUMERIC, TEXT);
CREATE FUNCTION public.announce_payment(_sponsorship UUID, _succeeded BOOLEAN, _amount NUMERIC, _currency TEXT,
  _at TIMESTAMPTZ DEFAULT now(), _month DATE DEFAULT NULL, _quiet BOOLEAN DEFAULT false)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _s public.sponsorships%ROWTYPE; _first BOOLEAN; _money TEXT;
  _late BOOLEAN := _at < now() - interval '3 days';
  _of TEXT := CASE WHEN _late THEN ' عن شهر ' || public.notice_month(COALESCE(_month, public.cc_local_day(_at))) ELSE '' END;
BEGIN
  SELECT * INTO _s FROM public.sponsorships WHERE id = _sponsorship;
  IF _s.sponsor_id IS NULL THEN RETURN; END IF;
  _money := public.notice_amount(_amount, _currency);

  -- من دفع شهره الأوّل بلا حساب بدأت كفالته حين ربطها، لا بخصم شهرها الثاني.
  _first := _succeeded AND _s.status NOT IN ('cancelled', 'completed')
            AND (SELECT count(*) = 1 FROM public.sponsorship_payments
                  WHERE sponsorship_id = _sponsorship AND status = 'paid')
            AND NOT EXISTS (SELECT 1 FROM public.guest_supports g
                             WHERE g.sponsorship_id = _sponsorship AND g.paid_at IS NOT NULL);
  IF _first THEN PERFORM public.write_timeline(_s.orphan_id, 'sponsorship.started', NULL); END IF;
  IF _quiet THEN RETURN; END IF;

  IF _succeeded AND _s.status IN ('cancelled', 'completed') AND EXISTS (
       SELECT 1 FROM public.payment_places(NULL, NULL, ARRAY[_sponsorship]) x
        WHERE x.promised > 0 AND NOT EXISTS (SELECT 1 FROM public.transfer_exclusions e
          WHERE e.reason = 'refund_due' AND x.source_id IN (e.payment_id, e.guest_support_id))) THEN
    -- قُرّر ردّ ما لم يُرسل من كفالته قبل أن يصل هذا الخبر، فهو موعودٌ بردّه منذ قُيّد (`payment_places`)
    -- ولم يُفتح بندُه بعد: يُقال له إنه يُردّ، لا إنه وصل وحسب. وحين يُردّ يصله إشعار الدائن.
    PERFORM public.notify(_s.sponsor_id, 'payment_succeeded',
      'وصلت دفعةٌ سبقت نهاية كفالتك وسنردها',
      'خُصم ' || _money || _of || ' قبل أن تنتهي كفالتك' || public.no_more_charges(_sponsorship, '، ولن يُخصم منك شيء بعدها')
        || '. سنرده إليك، ولا شيء مطلوب منك.',
      '/dashboard', 'sponsorship_late_refund', _sponsorship);
  ELSIF _succeeded AND _s.status IN ('cancelled', 'completed') THEN
    -- قيل له إن كفالته انتهت ولن يُخصم بعدها شيء، وهذا الخصم سبق نهايتها ووصل خبره بعدها.
    PERFORM public.notify(_s.sponsor_id, 'payment_succeeded',
      'وصلت دفعةٌ سبقت نهاية كفالتك',
      'خُصم ' || _money || _of || ' قبل أن تنتهي كفالتك' || public.no_more_charges(_sponsorship, '، ولن يُخصم منك شيء بعدها')
        || '. تجد إيصاله في «أثري».',
      '/dashboard', 'sponsorship_late_end', _sponsorship);
  ELSIF _succeeded THEN
    IF _first THEN
      PERFORM public.notify(_s.sponsor_id, 'sponsorship_started',
        'بدأت كفالتك',
        'وصلت دفعتك الأولى' || _of || ': ' || _money || '. تجد إيصالها في «أثري».',
        '/dashboard', 'sponsorship', _sponsorship);
    ELSIF _late THEN
      PERFORM public.notify(_s.sponsor_id, 'payment_succeeded',
        'قُيّدت دفعةٌ سابقة من كفالتك',
        'خُصم ' || _money || _of || ' في وقته، وقُيّد عندنا الآن. تجد إيصاله في «أثري».',
        '/dashboard', 'sponsorship_late', _sponsorship);
    ELSE
      PERFORM public.notify(_s.sponsor_id, 'payment_succeeded',
        'وصلت دفعتك الشهرية',
        'وصل ' || _money || ' لكفالتك. تجد إيصاله في «أثري».',
        '/dashboard', 'sponsorship', _sponsorship);
    END IF;
  ELSIF _s.status = 'pending_payment' THEN
    -- لا اشتراك بعد ولا بطاقة تُحدَّث: يعيد المحاولة من الصفحة نفسها.
    PERFORM public.notify(_s.sponsor_id, 'payment_failed',
      'لم يكتمل دفع كفالتك',
      'رفض البنك خصم ' || _money || _of || '، ولم تبدأ الكفالة بعد. تستطيع أن تعيد المحاولة من «أثري».',
      '/dashboard', 'sponsorship_unstarted', _sponsorship);
  ELSIF _late THEN
    PERFORM public.notify(_s.sponsor_id, 'payment_failed',
      'لم يكتمل دفع شهرٍ من كفالتك',
      'رفض البنك خصم ' || _money || _of || '. افتح «أثري» وحدّث بطاقتك. وقد تُعاد المحاولة من تلقاء نفسها.',
      '/dashboard', 'sponsorship_late', _sponsorship);
  ELSE
    PERFORM public.notify(_s.sponsor_id, 'payment_failed',
      'لم يكتمل دفع كفالتك هذا الشهر',
      'رفض البنك خصم ' || _money || '. افتح «أثري» وحدّث بطاقتك. وقد تُعاد المحاولة من تلقاء نفسها.',
      '/dashboard', 'sponsorship', _sponsorship);
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.announce_payment(UUID, BOOLEAN, NUMERIC, TEXT, TIMESTAMPTZ, DATE, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.announce_payment(UUID, BOOLEAN, NUMERIC, TEXT, TIMESTAMPTZ, DATE, BOOLEAN) TO service_role;

-- منازعةٌ لدى مصرف صاحبها أنهت كفالته: يُقال له مرّةً، كما يُقال لمن انتهت كفالته من عند المزوّد بأيّ طريقٍ آخر.
CREATE FUNCTION public.announce_dispute_end(_sponsorship UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _s public.sponsorships%ROWTYPE;
BEGIN
  SELECT * INTO _s FROM public.sponsorships WHERE id = _sponsorship;
  PERFORM public.notify(_s.sponsor_id, 'other',
    'انتهت كفالتك',
    'اعتُرض لدى مصرفك على خصمٍ من بطاقتك لكفالتك، فانتهت الكفالة' || public.no_more_charges(_sponsorship, ' ولن يُخصم منك شيء بعدها')
      || '. ويمكنك أن تبدأها من جديد متى شئت.',
    '/dashboard', 'sponsorship_dispute_ended', _sponsorship);
END $fn$;
REVOKE ALL ON FUNCTION public.announce_dispute_end(UUID) FROM PUBLIC, anon, authenticated;

-- هل انتهت الكفالة عند وقت الخصم لا عند وصول خبره: تجديدٌ خُصم قبل نهايتها ووصل بعدها شهرٌ عاديّ. وكفالةٌ
-- لم تبدأ بعدُ وأُغلق طلبها لا يفتحها خصمٌ سبق الإغلاق: يُردّ.
CREATE OR REPLACE FUNCTION public.sponsorship_ended_at(_s public.sponsorships, _at TIMESTAMPTZ)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT (_s.status IN ('cancelled', 'completed') AND (_s.started_at IS NULL OR _s.ended_at IS NULL OR _at >= _s.ended_at))
      OR (_s.cancel_effective_at IS NOT NULL AND _at >= _s.cancel_effective_at)
      OR EXISTS (SELECT 1 FROM public.orphans o WHERE o.id = _s.orphan_id AND o.status = 'archived'
                  AND (_s.started_at IS NULL OR o.exited_at IS NULL OR _at >= o.exited_at));
$fn$;

-- ٦) التجديد المتعثّر --------------------------------------------------------

-- حدثُ فشلٍ لكلّ محاولة، وسطرٌ واحد وإشعارٌ واحد لكلّ مدّة. `_period` المدّة المستحقّة كما يقولها
-- المزوّد: بها يُعرف أن الشهر دُفع وإن أُعيد إرسال خبر تعثّره بعد أسبوعين بمعرّفٍ ووقتٍ جديدين.
-- التوقيع القديم يُحذف أوّلاً: توقيعان بوسائط افتراضية يجعلان النداء ملتبساً.
DROP FUNCTION public.record_provider_failure(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT);
CREATE FUNCTION public.record_provider_failure(
  _sponsorship UUID, _provider TEXT, _event_id TEXT, _payment_ref TEXT, _checkout_id TEXT,
  _amount NUMERIC, _currency TEXT, _reason TEXT,
  _at TIMESTAMPTZ DEFAULT now(), _subscription_id TEXT DEFAULT NULL, _period TIMESTAMPTZ DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _s public.sponsorships%ROWTYPE; _b public.sponsorship_billing%ROWTYPE;
  _t TIMESTAMPTZ := COALESCE(_at, now());
  _last TIMESTAMPTZ; _month DATE; _paid DATE; _again BOOLEAN; _payment UUID; _amt NUMERIC; _cur TEXT; _old BOOLEAN;
BEGIN
  SELECT * INTO _s FROM public.sponsorship_lock(_sponsorship);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'record_provider_failure: no sponsorship %', _sponsorship USING ERRCODE = 'P0002';
  END IF;
  IF _event_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.sponsorship_payments
                                        WHERE provider = _provider AND provider_event_id = _event_id) THEN
    RETURN jsonb_build_object('outcome', 'replay');
  END IF;
  -- كفالةٌ انتهت، أو اشتراكٌ سابق لها: فشلُ تحصيله ليس خبراً للكافل.
  IF public.sponsorship_ended_at(_s, now()) THEN
    RETURN jsonb_build_object('outcome', 'ignored');
  END IF;
  IF _subscription_id IS NOT NULL AND _s.provider_subscription_id IS NOT NULL
     AND _subscription_id <> _s.provider_subscription_id THEN
    RETURN jsonb_build_object('outcome', 'ignored', 'reason', 'other_subscription');
  END IF;
  SELECT * INTO _b FROM public.sponsorship_billing WHERE sponsorship_id = _s.id FOR UPDATE;
  _month := public.sponsorship_period_month(_s.id, COALESCE(_period, _t), _b.paid_period_start);
  SELECT max(m) INTO _paid FROM public.sponsorship_paid_months(_s.id) m;
  -- تعثّرٌ عرفنا بعده أن الاشتراك عاد جارياً أو أُوقف أو انتهى: يُكتب شهرُه، ولا يُطلب من صاحبه شيء.
  _old := COALESCE(_t < _b.provider_status_at AND _b.provider_status NOT IN ('past_due', 'unpaid'), false);
  IF _period IS NOT NULL THEN
    -- مدّةٌ دُفعت، هي أو ما بعدها: خبرٌ قديم. ومدّةٌ سُجّل تعثّرها: محاولةٌ أخرى لها.
    IF _period <= _b.paid_period_start + interval '5 days' OR _month <= _paid THEN
      RETURN jsonb_build_object('outcome', 'stale');
    END IF;
    _again := _s.status <> 'pending_payment' AND (_month = _b.past_due_month OR EXISTS (
      SELECT 1 FROM public.sponsorship_payments p WHERE p.sponsorship_id = _s.id AND p.status = 'failed'
         AND date_trunc('month', COALESCE(p.period_start, public.cc_local_day(p.created_at)))::date = _month));
  ELSE
    -- بلا مدّة: فشلٌ أقدم من آخر ما دُفع وصل متأخّراً، أو لشهرٍ دُفع.
    SELECT GREATEST(
      (SELECT max(p.paid_at) FROM public.sponsorship_payments p
        WHERE p.sponsorship_id = _s.id AND p.status IN ('paid', 'refunded', 'disputed')),
      (SELECT max(g.paid_at) FROM public.guest_supports g WHERE g.sponsorship_id = _s.id)) INTO _last;
    IF _t <= _last OR _month <= _paid THEN RETURN jsonb_build_object('outcome', 'stale'); END IF;
    -- المدّة نفسها: محاولةٌ أخرى للخصم المتعثّر. وليست هي إن مرّ شهرٌ على التعثّر، أو عاد
    -- الاشتراك جارياً منذ أسبوع: ذاك خصمٌ جديد له سطره وإشعاره.
    _again := _b.past_due_since IS NOT NULL
      AND _t < _b.past_due_since + interval '1 month' - interval '2 days'
      AND NOT (_b.provider_status = 'active' AND _b.provider_status_since <= _t - interval '7 days');
    _month := CASE WHEN _again THEN _b.past_due_month ELSE _month END;
  END IF;
  IF _again THEN
    UPDATE public.sponsorship_billing
       SET past_due_count = LEAST(past_due_count + 1, 32000), updated_at = now()
     WHERE sponsorship_id = _s.id;
    RETURN jsonb_build_object('outcome', 'repeated', 'past_due_month', to_char(_month, 'YYYY-MM'));
  END IF;

  -- ما كان سيُخصم: مبلغ الحدث، وإلا المتّفق على تحصيله بعملته لا مبلغ الحاجة.
  _amt := COALESCE(_amount, _s.charge_amount, _s.amount);
  _cur := CASE WHEN _amount IS NOT NULL AND NULLIF(btrim(COALESCE(_currency, '')), '') IS NOT NULL
                 THEN upper(btrim(_currency))
               ELSE COALESCE(_s.charge_currency, _s.currency) END;
  INSERT INTO public.sponsorship_payments
    (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_ref,
     provider_payment_id, provider_event_id, failure_reason, period_start)
  VALUES (_s.id, _s.sponsor_id, _amt, _cur, 'failed', _provider, _checkout_id,
          _payment_ref, _event_id, _reason, _month)
  RETURNING id INTO _payment;

  -- قبل الدفعة الأولى لا شهر متعثّراً: الكفالة لم تبدأ بعد.
  IF _s.status <> 'pending_payment' AND NOT _old THEN
    INSERT INTO public.sponsorship_billing AS b
      (sponsorship_id, provider, provider_status, provider_status_at, provider_status_since,
       past_due_since, past_due_month, past_due_count)
    VALUES (_s.id, _provider, 'past_due', _t, _t, _t, _month, 1)
    ON CONFLICT (sponsorship_id) DO UPDATE
      SET provider = EXCLUDED.provider,
          -- شهران متعثّران وصل خبر أقدمهما آخراً: المعروض أحدثهما.
          past_due_since = CASE WHEN b.past_due_month > EXCLUDED.past_due_month THEN b.past_due_since ELSE EXCLUDED.past_due_since END,
          past_due_month = GREATEST(b.past_due_month, EXCLUDED.past_due_month),
          past_due_count = CASE WHEN b.past_due_month > EXCLUDED.past_due_month THEN b.past_due_count ELSE 1 END,
          updated_at = now(),
          provider_status = CASE WHEN b.provider_status_at > _t THEN b.provider_status ELSE 'past_due' END,
          provider_status_since = CASE WHEN b.provider_status_at > _t THEN b.provider_status_since
                                       WHEN b.provider_status = 'past_due' THEN b.provider_status_since
                                       ELSE _t END,
          provider_status_at = GREATEST(b.provider_status_at, _t);
  END IF;
  -- خصمٌ أوقفناه وتعثّر: لا يُطلب من صاحبه تحديث بطاقته لشهرٍ لا نريده. ولا يُقال شهرٌ أقدم بعد أن قيل ما بعده.
  IF NOT (_old OR public.sponsorship_charge_stopped(_s.id) OR COALESCE(_month < _b.past_due_month, false)) THEN
    PERFORM public.announce_payment(_s.id, false, _amt, _cur, _t, _month);
  END IF;
  RETURN jsonb_build_object('outcome', 'recorded', 'payment_id', _payment,
    'past_due_month', CASE WHEN _s.status <> 'pending_payment' AND NOT _old THEN to_char(_month, 'YYYY-MM') END);
END $fn$;
REVOKE ALL ON FUNCTION public.record_provider_failure(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TIMESTAMPTZ, TEXT, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_provider_failure(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TIMESTAMPTZ, TEXT, TIMESTAMPTZ)
  TO service_role;

-- ٧) التحصيل -----------------------------------------------------------------

-- `_period` بداية المدّة التي دفعها الخصم: شهرُه شهرُها، لا شهر وصوله. و`_payer_amount` ما خُصم من
-- الدافع بعملته حين تختلف عن عملة المنتج: يُقيَّد المبلغ بعملة المنتج، ويُرفع الرقم الآخر للمراجعة.
DROP FUNCTION public.record_provider_charge(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ);
CREATE FUNCTION public.record_provider_charge(_sponsorship uuid, _provider text, _event_id text, _payment_ref text, _checkout_id text, _subscription_id text, _amount numeric, _currency text, _paid_at timestamp with time zone,
  _period timestamp with time zone DEFAULT NULL, _payer_amount numeric DEFAULT NULL, _payer_currency text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
DECLARE
  _s       public.sponsorships%ROWTYPE;
  _ref     TEXT := COALESCE(_payment_ref, _checkout_id);
  _cur     TEXT := upper(btrim(COALESCE(_currency, '')));
  _amt     NUMERIC(12,2);
  _at      TIMESTAMPTZ := COALESCE(_paid_at, now());
  _kind    TEXT;
  _issue   UUID;
  _payment UUID;
  _fee_pct NUMERIC;
  _fee     NUMERIC(12,2);
  _sub     TEXT;
  _exp_cur TEXT;
  _exp_amt NUMERIC(12,2);
  _cred    NUMERIC(12,2);
  _b       public.sponsorship_billing%ROWTYPE;
  _month   DATE;
  _owed    DATE;
  _settled BOOLEAN := false;
  _stop    TEXT;
  _held    BOOLEAN;
  _known   TIMESTAMPTZ;
  _old     BOOLEAN;
  _other   BOOLEAN;
  _paid    TIMESTAMPTZ;
BEGIN
  SELECT * INTO _s FROM public.sponsorship_lock(_sponsorship);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'record_provider_charge: no sponsorship %', _sponsorship USING ERRCODE = 'P0002';
  END IF;

  -- الإعادة: المعاملة نفسها قُيّدت أو رُفعت سابقاً.
  IF _ref IS NOT NULL THEN
    SELECT id, paid_at INTO _payment, _paid FROM public.sponsorship_payments
     WHERE provider = _provider AND provider_payment_id = _ref
       AND status IN ('paid', 'refunded', 'disputed');
    IF FOUND THEN
      RETURN jsonb_build_object('outcome', 'replay', 'payment_id', _payment, 'paid_at', _paid);
    END IF;
    SELECT id, kind INTO _issue, _kind FROM public.money_issues
     WHERE provider = _provider AND provider_payment_id = _ref
       AND kind = ANY (public.refused_charge_kinds());
    IF FOUND THEN
      -- وإلغاءُ اشتراكه طُلب يومَ رُفع، وهو في الدور حتى يتأكّد: لا تطلبه إعادةُ الخبر، ولا تلغي اشتراكاً جارياً.
      RETURN jsonb_build_object('outcome', 'refused', 'reason', _kind, 'issue_id', _issue, 'replay', true);
    END IF;
  END IF;

  -- المتّفق عليه هو ما يُحصَّل: بعملة الدفع إن اختار الكافل غير عملة الحاجة.
  _exp_cur := COALESCE(_s.charge_currency, _s.currency);
  _exp_amt := COALESCE(_s.charge_amount, _s.amount);
  _amt := COALESCE(_amount, _exp_amt);
  IF _cur = '' THEN _cur := _exp_cur; END IF;
  _sub := COALESCE(_subscription_id, _s.provider_subscription_id);

  -- شهر الدفعة شهر المدّة التي يقول المزوّد إنها لها: استرجاعُ شهرين تعثّرا يملأ كلّاً في مكانه.
  SELECT * INTO _b FROM public.sponsorship_billing WHERE sponsorship_id = _s.id FOR UPDATE;
  -- خصمٌ أقدم من آخر ما نعرف يُقيَّد شهرُه وحده: لا يعيد كفالةً إلى حالٍ مضت ولا إلى اشتراكٍ سابق.
  _known := public.sponsorship_known_at(_s.id);
  _old := COALESCE(_at < _known, false);
  -- واشتراكٌ غير اشتراك الكفالة (دفع صاحبها صفحتين): ماله يُقيَّد، ولا يحلّ محلّ اشتراكها ولا يصف حاله.
  _other := _s.status <> 'pending_payment' AND COALESCE(_subscription_id <> _s.provider_subscription_id, false);
  _month := public.sponsorship_period_month(_s.id, COALESCE(_period, _at), _b.paid_period_start);
  IF _period IS NOT NULL THEN
    _settled := _month >= _b.past_due_month;
  ELSIF _b.past_due_since IS NOT NULL AND _at >= _b.past_due_since THEN
    -- بلا مدّة: استرجاعٌ يملأ أقدم شهرٍ تعثّر بعد آخر ما دُفع. واشتراكٌ عاد جارياً منذ أكثر من أسبوعٍ
    -- بلا خصم: خصمُه التالي شهرٌ جديد، والمتعثّر انقضى بلا دفع. وشهرٌ دُفع لا يُملأ ثانيةً.
    _settled := true;
    IF NOT (_b.provider_status = 'active' AND _b.provider_status_since < _at - interval '7 days') THEN
      SELECT min(f.m) INTO _owed
        FROM (SELECT date_trunc('month', p.period_start)::date AS m FROM public.sponsorship_payments p
               WHERE p.sponsorship_id = _s.id AND p.status = 'failed'
              UNION SELECT _b.past_due_month) f
       WHERE f.m > COALESCE((SELECT max(x) FROM public.sponsorship_paid_months(_s.id) x), '-infinity');
      _month := COALESCE(_owed, _month);
      _settled := _owed IS NULL OR _owed >= _b.past_due_month;
    END IF;
  END IF;

  -- التحصيل على كفالةٍ منتهية أو بعملةٍ مخالفة لا يُقيَّد: يُرفع للإدارة.
  IF public.sponsorship_ended_at(_s, _at) THEN
    _kind := 'charge_after_end';
  ELSIF _cur <> _exp_cur THEN
    _kind := 'currency_mismatch';
  END IF;

  IF _kind IS NOT NULL THEN
    INSERT INTO public.money_issues (kind, sponsorship_id, orphan_id, amount, currency, provider,
                                     provider_payment_id, provider_event_id, detail)
    VALUES (_kind, _s.id, _s.orphan_id, _amt, _cur, _provider, _ref, _event_id,
            jsonb_build_object('sponsorship_status', _s.status, 'expected_currency', _exp_cur,
                               'expected_amount', _exp_amt, 'subscription', _sub,
                               'month', to_char(_month, 'YYYY-MM'), 'charged_at', _at,
                               'action', CASE _kind WHEN 'charge_after_end'
                                           THEN 'refund' ELSE 'refund_or_reconcile' END))
    RETURNING id INTO _issue;

    IF _kind = 'charge_after_end' THEN
      -- موعد الإلغاء حلّ ولم يُنفَّذ بعد: يُنفَّذ الآن.
      IF _s.status IN ('active', 'paused', 'pending_payment') THEN
        UPDATE public.sponsorships
           SET status = 'cancelled', ended_at = COALESCE(cancel_effective_at, now()),
               end_reason = COALESCE(end_reason,
                              CASE WHEN cancel_effective_at IS NOT NULL THEN 'sponsor_cancelled'
                                   ELSE 'child_exit' END),
               paused_until = NULL
         WHERE id = _s.id;
      END IF;
      -- والاشتراك يُلغى فوراً، لا آخر الدورة: التحصيل التالي مرفوضٌ سلفاً. والثاني يُلغى ببنده، ولا يحلّ محلّ اشتراك الكفالة.
      IF _other THEN
        PERFORM public.second_subscription_raise(_s.id, _provider, _subscription_id, _amt, _cur, _at);
      ELSIF _sub IS NOT NULL THEN
        UPDATE public.sponsorships
           SET provider_subscription_id = _sub, provider_cancel_state = 'pending',
               provider_cancel_mode = 'immediate', provider_cancel_error = NULL
         WHERE id = _s.id;
      END IF;
    END IF;

    PERFORM public.write_audit('payment.refused', 'sponsorship', _s.id,
      jsonb_build_object('reason', _kind, 'provider', _provider, 'payment_ref', _ref,
                         'amount', _amt, 'currency', _cur, 'issue', _issue));
    PERFORM public.apply_early_refunds(_s.id, _provider, _ref);
    -- خُصم منه بعد أن انتهت: يُقال له السطر الذي يُقال لكلّ خصمٍ بالخطأ، إلا أن يكون قد رُدّ قبل أن يصل خبرُه.
    IF _kind = 'charge_after_end' AND EXISTS (SELECT 1 FROM public.money_issues WHERE id = _issue AND status = 'open') THEN
      PERFORM public.charge_mistake_notice(_s.id, _amt, _cur, _at, _month);
    END IF;
    RETURN jsonb_build_object('outcome', 'refused', 'reason', _kind, 'issue_id', _issue,
                              'cancel_subscription', CASE WHEN _kind = 'charge_after_end' THEN _sub END);
  END IF;

  SELECT fee_percent INTO _fee_pct FROM public.platform_settings WHERE id;
  _fee := round(_amt * COALESCE(_fee_pct, 0) / 100, 2);

  -- المقيَّد لحاجة الطفل بعملة الحاجة: المتّفق عليه إن وصل المبلغ كما هو،
  -- وإلا بنسبته بالسعر المحفوظ مع الكفالة (نزولاً إلى سنتين).
  _cred := CASE WHEN _s.charge_currency IS NULL THEN _amt
                WHEN _amt = _s.charge_amount THEN _s.amount
                ELSE trunc(_amt * _s.amount / _s.charge_amount, 2) END;

  -- الدفعة المعلّقة التي أنشأتها جلسة الدفع نفسها تصير هي المدفوعة.
  IF _checkout_id IS NOT NULL THEN
    SELECT id INTO _payment FROM public.sponsorship_payments
     WHERE sponsorship_id = _s.id AND status = 'pending' AND provider_checkout_id = _checkout_id
     ORDER BY created_at DESC LIMIT 1 FOR NO KEY UPDATE;
  ELSIF _s.status = 'pending_payment' THEN
    -- خبر التجديد قد يسبق خبر إتمام الدفع عن الخصم الأوّل نفسه، ولا يذكر جلسته: الجلسة
    -- المفتوحة لهذه الكفالة جلستُه، فلا يبقى بجانبها سطرٌ معلّق لا يُدفع أبداً.
    SELECT id, provider_checkout_id INTO _payment, _checkout_id FROM public.sponsorship_payments
     WHERE sponsorship_id = _s.id AND status = 'pending' AND provider = _provider
       AND provider_checkout_id IS NOT NULL
     ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  END IF;

  IF _payment IS NOT NULL THEN
    UPDATE public.sponsorship_payments
       SET status = 'paid', amount = _amt, currency = _cur, provider = _provider,
           provider_ref = _checkout_id, provider_payment_id = _ref, provider_event_id = _event_id,
           fee_amount = _fee, net_amount = _amt - _fee, paid_at = _at, period_start = _month,
           credited_amount = _cred, credited_currency = _s.currency,
           fx_pair = _s.fx_pair, fx_rate = _s.fx_rate, fx_as_of = _s.fx_as_of, fx_source = _s.fx_source
     WHERE id = _payment;
  ELSE
    INSERT INTO public.sponsorship_payments
      (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_ref,
       provider_checkout_id, provider_payment_id, provider_event_id, fee_amount, net_amount, paid_at,
       credited_amount, credited_currency, fx_pair, fx_rate, fx_as_of, fx_source, period_start)
    VALUES (_s.id, _s.sponsor_id, _amt, _cur, 'paid', _provider, _checkout_id,
            _checkout_id, _ref, _event_id, _fee, _amt - _fee, _at,
            _cred, _s.currency, _s.fx_pair, _s.fx_rate, _s.fx_as_of, _s.fx_source, _month)
    RETURNING id INTO _payment;
  END IF;

  -- مبلغٌ غير المتّفق عليه يُقيَّد كما وصل، ويُرفع للمراجعة. ومثله ما خُصم بعملة الدافع: الشهر مدفوع،
  -- ويطابق المشرف الرقمين في لوحة المزوّد.
  _payer_currency := NULLIF(upper(btrim(COALESCE(_payer_currency, ''))), _cur);
  IF _amt <> _exp_amt OR NULLIF(_payer_currency, '') IS NOT NULL THEN
    INSERT INTO public.money_issues (kind, sponsorship_id, orphan_id, amount, currency, provider,
                                     provider_payment_id, provider_event_id, detail)
    VALUES ('amount_mismatch', _s.id, _s.orphan_id,
            CASE WHEN NULLIF(_payer_currency, '') IS NOT NULL THEN _payer_amount ELSE _amt END,
            COALESCE(NULLIF(_payer_currency, ''), _cur), _provider, _ref, _event_id,
            jsonb_build_object('expected_amount', _exp_amt, 'expected_currency', _exp_cur, 'payment_id', _payment,
                               'recorded_amount', _amt, 'recorded_currency', _cur,
                               'reason', CASE WHEN NULLIF(_payer_currency, '') IS NOT NULL THEN 'payer_currency' ELSE 'amount' END))
    ON CONFLICT DO NOTHING;
  END IF;

  IF _other THEN
    -- اشتراكان حيّان لكفالةٍ واحدة: بندٌ واحد يسمّي الثاني. وخصمٌ مضى شهرُه لا يقول إن اشتراكه ما زال حيّاً.
    IF _at > now() - interval '35 days' THEN
      PERFORM public.second_subscription_raise(_s.id, _provider, _subscription_id, _amt, _cur, _at);
    END IF;
  ELSIF _sub IS NOT NULL THEN
    INSERT INTO public.sponsorship_billing AS b
      (sponsorship_id, provider, provider_status, provider_status_at, provider_status_since, paid_period_start)
    VALUES (_s.id, _provider, 'active', GREATEST(_known, _at), GREATEST(_known, _at), _period)
    ON CONFLICT (sponsorship_id) DO UPDATE
      SET provider = EXCLUDED.provider, updated_at = now(),
          past_due_since = CASE WHEN _settled THEN NULL ELSE b.past_due_since END,
          past_due_month = CASE WHEN _settled THEN NULL ELSE b.past_due_month END,
          past_due_count = CASE WHEN _settled THEN 0 ELSE b.past_due_count END,
          paid_period_start = GREATEST(b.paid_period_start, _period),
          -- الموعد الذي حلّ استُهلك: التالي يقوله المزوّد، وإلا يُحسب من هذه الدفعة.
          next_charge_on = CASE WHEN b.next_charge_on <= _at + interval '1 day' THEN NULL ELSE b.next_charge_on END,
          provider_status = CASE WHEN _old THEN COALESCE(b.provider_status, 'active') ELSE 'active' END,
          provider_status_since = CASE WHEN _old OR b.provider_status = 'active'
                                       THEN COALESCE(b.provider_status_since, _known, _at) ELSE _at END,
          provider_status_at = GREATEST(_known, _at);
  END IF;

  -- يُحكم بوقت الخصم لا بوقت وصول خبره (20261230300000). ما وقع بعد أن طلبنا الإيقاف يُقيَّد ويُردّ
  -- ولا يُبشَّر به كشهرٍ عاديّ. وما وقع قبله شهرٌ عاديّ، والإيقاف والكفالة على حالهما.
  _stop := public.charge_stop_verdict(_s.id, _at);
  _held := COALESCE(_stop = 'mistake', false);
  IF _held THEN PERFORM public.charge_stop_mistake(_s.id, _payment);
  ELSIF _stop = 'consented' THEN PERFORM public.charge_stop_resumed(_s.id); END IF;
  UPDATE public.sponsorships
     SET status = CASE WHEN _s.status IN ('cancelled', 'completed') OR _stop IN ('mistake', 'before') THEN _s.status
                       WHEN _s.status <> 'pending_payment' AND (_old OR _other) THEN _s.status
                       -- إيقافٌ سبق وصولُ خبره وصولَ الخصم الأوّل.
                       WHEN _old AND _b.provider_status = 'paused' THEN 'paused'::public.sponsorship_status
                       ELSE 'active'::public.sponsorship_status END,
         provider = CASE WHEN _other THEN provider ELSE _provider END,
         provider_subscription_id = CASE WHEN _other THEN provider_subscription_id
                                         ELSE COALESCE(_subscription_id, provider_subscription_id) END,
         started_at = COALESCE(started_at, _at), paused_until = CASE WHEN _old OR _other THEN paused_until END,
         -- موعدٌ كُتب عند الربط ومضى لا يبقى معروضاً «الخصم القادم».
         next_charge_at = CASE WHEN next_charge_at <= _at + interval '1 day' THEN NULL ELSE next_charge_at END
   WHERE id = _s.id;

  -- ما رُدّ أو نوزع قبل أن يصل خبرُ خصمه لا يُبشَّر به أوّلاً ثم يُقال رُدّ: يُقال الأخير وحده، وفيه شهرُه.
  IF NOT _held THEN
    PERFORM public.announce_payment(_s.id, true, _amt, _cur, _at, _month, EXISTS (
      SELECT 1 FROM public.money_issues m CROSS JOIN LATERAL jsonb_array_elements(public.money_issue_events(m)) x
       WHERE m.provider = _provider AND m.provider_payment_id = _ref AND m.status = 'open'
         AND m.kind IN ('refund_unmatched', 'dispute_unmatched') AND COALESCE(x->>'currency', _cur) = _cur));
  END IF;
  PERFORM public.apply_early_refunds(_s.id, _provider, _ref);
  -- وصل خبره بعد أن انتهت بغير طلب صاحبها أو غادر الطفل: القرار فيه الآن كغيره من أشهرها.
  PERFORM public.charge_hold_touch(ARRAY[_s.id]);
  RETURN jsonb_build_object('outcome', 'recorded', 'payment_id', _payment,
                            'month', to_char(_month, 'YYYY-MM'), 'held', _held);
END $fn$;
REVOKE ALL ON FUNCTION public.record_provider_charge(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, NUMERIC, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_provider_charge(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, NUMERIC, TEXT)
  TO service_role;

-- اشتراكان حيّان لكفالةٍ واحدة: يُخصم من صاحبها مرّتين كلّ شهر، وإنهاؤه كفالته يُلغي أحدهما وحده. بندٌ واحد لكلّ اشتراكٍ ثانٍ،
-- مرجعُه معرّف الاشتراك نفسه، يُغلق وحده حين يُلغى لدى المزوّد، ويعود إن خُصم به بعد أن أُغلق.
CREATE FUNCTION public.second_subscription_raise(
  _sponsorship UUID, _provider TEXT, _subscription_id TEXT, _amount NUMERIC, _currency TEXT, _at TIMESTAMPTZ)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  INSERT INTO public.money_issues AS m (kind, sponsorship_id, orphan_id, amount, currency, provider, provider_payment_id, detail)
  SELECT 'second_subscription', s.id, s.orphan_id, _amount, _currency, _provider, _subscription_id,
         jsonb_build_object('subscription', _subscription_id, 'first_subscription', s.provider_subscription_id, 'charged_at', _at)
    FROM public.sponsorships s WHERE s.id = _sponsorship
  ON CONFLICT (provider, provider_payment_id, kind) WHERE provider_payment_id IS NOT NULL DO UPDATE
    SET status = 'open', resolved_at = NULL, resolved_by = NULL, resolution_note = NULL,
        detail = (m.detail - 'cancel_attempts') || EXCLUDED.detail
   WHERE m.status = 'resolved' AND _at > m.resolved_at;
$fn$;
REVOKE ALL ON FUNCTION public.second_subscription_raise(UUID, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- الوعد بألّا يُخصم شيءٌ بعد النهاية لا يُقال ما دام اشتراكٌ ثانٍ للكفالة لم يتأكّد إلغاؤه. كلُّ نصٍّ يعد به يمرّ من هنا.
CREATE FUNCTION public.no_more_charges(_sponsorship UUID, _say TEXT)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT CASE WHEN EXISTS (SELECT 1 FROM public.money_issues
                            WHERE sponsorship_id = _sponsorship AND kind = 'second_subscription' AND status = 'open')
              THEN '' ELSE _say END;
$fn$;
REVOKE ALL ON FUNCTION public.no_more_charges(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- ما يُلغى لدى المزوّد: اشتراكُ الكفالة نفسه كما كان، ومعه كلُّ اشتراكٍ ثانٍ مفتوحٍ بندُه حين تنتهي كفالته أو يُطلب إنهاؤها. وما
-- دامت جارية فالقرار في الثاني لمدير.
CREATE OR REPLACE FUNCTION public.provider_cancellations_due(_limit INTEGER DEFAULT 50)
RETURNS TABLE (sponsorship_id UUID, provider TEXT, provider_subscription_id TEXT, mode TEXT, attempts SMALLINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT d.id, d.provider, d.sub, d.mode, d.attempts FROM (
    SELECT s.id, s.provider, s.provider_subscription_id AS sub, COALESCE(s.provider_cancel_mode, 'immediate') AS mode,
           s.provider_cancel_attempts AS attempts, s.updated_at AS since
      FROM public.sponsorships s
     WHERE s.provider_cancel_state IN ('pending', 'failed') AND s.provider_subscription_id IS NOT NULL
    UNION ALL
    SELECT s.id, m.provider, m.provider_payment_id, 'immediate', COALESCE((m.detail->>'cancel_attempts')::smallint, 0::smallint), m.created_at
      FROM public.money_issues m JOIN public.sponsorships s ON s.id = m.sponsorship_id
     WHERE m.kind = 'second_subscription' AND m.status = 'open'
       AND (s.status IN ('cancelled', 'completed') OR s.cancel_effective_at IS NOT NULL)) d
   WHERE d.attempts < 20
   ORDER BY d.since
   LIMIT LEAST(GREATEST(COALESCE(_limit, 50), 1), 200);
$fn$;

-- `_subscription_id` ما طُلب إلغاؤه: الثاني نتيجتُه على بنده وحده، ولا تُكتب على اشتراك الكفالة. وبندٌ أُغلق لا يغيّره جوابٌ متأخّر.
DROP FUNCTION public.mark_provider_cancel_result(UUID, BOOLEAN, TEXT);
CREATE FUNCTION public.mark_provider_cancel_result(
  _sponsorship UUID, _ok BOOLEAN, _error TEXT DEFAULT NULL, _subscription_id TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _s public.sponsorships%ROWTYPE;
BEGIN
  SELECT * INTO _s FROM public.sponsorship_lock(_sponsorship);
  IF NOT FOUND THEN RETURN; END IF;
  IF _subscription_id <> _s.provider_subscription_id THEN
    UPDATE public.money_issues m
       SET status = CASE WHEN _ok THEN 'resolved' ELSE m.status END, resolved_at = CASE WHEN _ok THEN now() END,
           resolution_note = CASE WHEN _ok THEN 'أُلغي الاشتراك الثاني لدى المزوّد' END,
           detail = CASE WHEN _ok THEN m.detail ELSE m.detail || jsonb_build_object('cancel_error', left(COALESCE(_error, ''), 500),
                      'cancel_attempts', COALESCE((m.detail->>'cancel_attempts')::int, 0) + 1) END
     WHERE m.kind = 'second_subscription' AND m.sponsorship_id = _s.id AND m.provider_payment_id = _subscription_id AND m.status = 'open';
    IF FOUND AND _ok THEN
      PERFORM public.write_audit('sponsorship.provider_cancelled', 'sponsorship', _sponsorship,
        jsonb_build_object('subscription', _subscription_id, 'mode', 'immediate', 'second', true));
    END IF;
    RETURN;
  END IF;
  IF _ok THEN
    UPDATE public.sponsorships
       SET provider_cancel_state = 'done', provider_cancel_error = NULL
     WHERE id = _sponsorship;
    UPDATE public.money_issues SET status = 'resolved', resolved_at = now(),
           resolution_note = 'أُلغي الاشتراك لدى المزوّد'
     WHERE sponsorship_id = _sponsorship AND kind = 'provider_cancel_failed' AND status = 'open';
    PERFORM public.write_audit('sponsorship.provider_cancelled', 'sponsorship', _sponsorship,
      jsonb_build_object('subscription', _s.provider_subscription_id, 'mode', _s.provider_cancel_mode));
    RETURN;
  END IF;

  UPDATE public.sponsorships
     SET provider_cancel_state = 'failed', provider_cancel_error = left(COALESCE(_error, ''), 500),
         provider_cancel_attempts = provider_cancel_attempts + 1
   WHERE id = _sponsorship;
  -- فشلٌ متكرّر يصير قراراً بشرياً: الإلغاء من لوحة المزوّد يدوياً.
  IF _s.provider_cancel_attempts + 1 >= 3
     AND NOT EXISTS (SELECT 1 FROM public.money_issues WHERE sponsorship_id = _sponsorship
                        AND kind = 'provider_cancel_failed' AND status = 'open') THEN
    INSERT INTO public.money_issues (kind, sponsorship_id, orphan_id, provider, detail)
    VALUES ('provider_cancel_failed', _sponsorship, _s.orphan_id, _s.provider,
            jsonb_build_object('subscription', _s.provider_subscription_id, 'error', left(COALESCE(_error, ''), 500)));
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.mark_provider_cancel_result(UUID, BOOLEAN, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_provider_cancel_result(UUID, BOOLEAN, TEXT, TEXT) TO service_role;

-- ٨) حال الاشتراك كما يخبر به المزوّد ------------------------------------------------

DROP FUNCTION public.record_provider_subscription_state(UUID, TEXT, TEXT);
CREATE FUNCTION public.record_provider_subscription_state(
  _sponsorship UUID, _state TEXT, _subscription_id TEXT,
  _at TIMESTAMPTZ DEFAULT now(), _effective TIMESTAMPTZ DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _s public.sponsorships%ROWTYPE; _b public.sponsorship_billing%ROWTYPE;
  _t TIMESTAMPTZ := COALESCE(_at, now()); _ends TIMESTAMPTZ;
BEGIN
  IF _state IS NULL OR _state NOT IN ('cancelled', 'paused', 'resumed', 'ending') THEN
    RAISE EXCEPTION 'record_provider_subscription_state: unknown state %', _state USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _s FROM public.sponsorship_lock(_sponsorship);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'record_provider_subscription_state: no sponsorship %', _sponsorship
      USING ERRCODE = 'P0002';
  END IF;
  IF _state = 'cancelled' THEN
    UPDATE public.money_issues SET status = 'resolved', resolved_at = now(), resolution_note = 'أُلغي الاشتراك الثاني لدى المزوّد'
     WHERE kind = 'second_subscription' AND sponsorship_id = _s.id AND provider_payment_id = _subscription_id AND status = 'open';
  END IF;
  -- إنهاءُ اشتراكٍ سابق لا يُنهي كفالةً قامت على اشتراكٍ جديد.
  IF _subscription_id IS NOT NULL AND _s.provider_subscription_id IS NOT NULL
     AND _subscription_id <> _s.provider_subscription_id THEN
    RETURN jsonb_build_object('from', _s.status, 'to', _s.status, 'outcome', 'ignored',
                              'reason', 'other_subscription');
  END IF;
  SELECT * INTO _b FROM public.sponsorship_billing WHERE sponsorship_id = _s.id FOR UPDATE;
  -- يعيد المزوّد الإرسال بعد نصف دقيقةٍ وبعد ستّ ساعات: ضغطتان بينهما دقائق تصلان معكوستين. الأقدم
  -- لا يغيّر شيئاً، ولو كان إنهاءً: خصمٌ بعده يقول إن الاشتراك حيّ. إلا إنهاءً لاشتراكٍ آخرُ ما نعرفه عنه أنه ينتهي أو انتهى:
  -- ذاك خبرٌ عن النهاية نفسها لا ينقضه شيء.
  IF _t < public.sponsorship_known_at(_s.id)
     AND NOT (_state = 'cancelled' AND COALESCE(_b.provider_status IN ('scheduled_cancel', 'canceled'), false)) THEN
    RETURN jsonb_build_object('from', _s.status, 'to', _s.status, 'outcome', 'ignored', 'reason', 'stale');
  END IF;

  -- أنهاها صاحبها وخصمُها موقوفٌ عندنا: يُلغى اشتراكها فوراً، وتبقى له إلى آخر ما دفع كما قيل له.
  IF _state = 'cancelled' AND _s.status IN ('active', 'paused')
     AND _s.provider_cancel_mode = 'immediate' AND _s.cancel_effective_at > now() THEN
    UPDATE public.sponsorships SET provider_cancel_state = 'done', provider_cancel_error = NULL WHERE id = _sponsorship;
    PERFORM public.billing_state_apply(_sponsorship, _s.provider, NULL, 'canceled', NULL, _t, _subscription_id);
    RETURN jsonb_build_object('from', _s.status, 'to', _s.status);
  END IF;

  IF _state = 'cancelled' THEN
    UPDATE public.sponsorships
       SET status = CASE WHEN status IN ('cancelled', 'completed') THEN status
                         ELSE 'cancelled'::public.sponsorship_status END,
           ended_at = COALESCE(ended_at, LEAST(now(), _t)),
           end_reason = COALESCE(end_reason, CASE WHEN cancel_requested_at IS NOT NULL
                                                  THEN 'sponsor_cancelled' ELSE 'provider_cancelled' END),
           paused_until = NULL,
           provider_cancel_state = CASE WHEN provider_cancel_state IS NOT NULL THEN 'done'
                                        ELSE provider_cancel_state END,
           provider_cancel_error = NULL
     WHERE id = _sponsorship;
    UPDATE public.sponsorship_billing
       SET past_due_since = NULL, past_due_month = NULL, past_due_count = 0, next_charge_on = NULL,
           provider_status = CASE WHEN provider_status_at > _t THEN provider_status ELSE 'canceled' END,
           provider_status_since = CASE WHEN provider_status_at > _t OR provider_status = 'canceled'
                                        THEN provider_status_since ELSE _t END,
           provider_status_at = GREATEST(provider_status_at, _t), updated_at = now()
     WHERE sponsorship_id = _sponsorship;
    -- خبرٌ واحد لمن انتهت كفالته من عند المزوّد. من أنهاها من عندنا عرف، ومن انتهت من قبل كذلك.
    IF _s.status IN ('active', 'paused')
       AND (_s.cancel_requested_at IS NULL OR _b.provider_ending_at IS NOT NULL) THEN
      PERFORM public.write_audit('sponsorship.provider_ended', 'sponsorship', _sponsorship,
        jsonb_build_object('subscription', _subscription_id, 'past_due', _b.past_due_since IS NOT NULL));
      IF _b.past_due_since IS NOT NULL AND _b.provider_status IS DISTINCT FROM 'active'
         AND _b.provider_ending_at IS NULL THEN
        PERFORM public.notify(_s.sponsor_id, 'payment_failed',
          'توقّفت كفالتك لأن الدفع لم يكتمل',
          'لم ينجح الخصم بعد عدة محاولات، فانتهت الكفالة' || public.no_more_charges(_sponsorship, ' ولن يُخصم منك شيء بعدها')
            || '. ويمكنك أن تبدأها من جديد متى شئت.',
          '/dashboard', 'sponsorship_ended', _sponsorship);
      ELSE
        PERFORM public.notify(_s.sponsor_id, 'other',
          'انتهت كفالتك',
          'أُلغي اشتراكك في صفحة الدفع، فانتهت الكفالة' || public.no_more_charges(_sponsorship, ' ولن يُخصم منك شيء بعدها')
            || '. ويمكنك أن تبدأها من جديد متى شئت.',
          '/dashboard', 'sponsorship_provider_ended', _sponsorship);
      END IF;
    END IF;

  ELSIF _state = 'paused' THEN
    PERFORM public.charge_stop_confirmed(_sponsorship);
    UPDATE public.sponsorships SET status = 'paused'
     WHERE id = _sponsorship AND status = 'active';

  ELSIF _state = 'ending' THEN
    -- ألغاها الكافل من صفحة المزوّد: تنتهي آخر ما دفع، كما لو أنهاها من عندنا، ولا شيء يُطلب
    -- من المزوّد. وإن سبق أن طلبها من عندنا فموعدها موعدنا.
    IF _s.status IN ('active', 'paused') AND _s.cancel_requested_at IS NULL THEN
      _ends := COALESCE(_effective, public.sponsorship_paid_through(_sponsorship), _t);
      UPDATE public.sponsorships
         SET cancel_requested_at = now(), cancel_effective_at = _ends,
             provider_cancel_state = 'done', provider_cancel_mode = 'scheduled', provider_cancel_error = NULL
       WHERE id = _sponsorship;
      INSERT INTO public.sponsorship_billing (sponsorship_id, provider, provider_ending_at)
      VALUES (_sponsorship, COALESCE(_s.provider, 'unknown'), _ends)
      ON CONFLICT (sponsorship_id) DO UPDATE SET provider_ending_at = _ends, updated_at = now();
      PERFORM public.write_audit('sponsorship.cancel_requested', 'sponsorship', _sponsorship,
        jsonb_build_object('by', 'provider_page', 'effective_at', _ends, 'from', _s.status));
    END IF;

  ELSE -- resumed
    IF _s.status IN ('active', 'paused') AND _b.provider_ending_at IS NOT NULL THEN
      -- تراجع عن إلغائه في الصفحة نفسها: كأنه لم يكن.
      UPDATE public.sponsorships
         SET cancel_requested_at = NULL, cancel_effective_at = NULL,
             provider_cancel_state = NULL, provider_cancel_mode = NULL, provider_cancel_error = NULL
       WHERE id = _sponsorship;
      UPDATE public.sponsorship_billing SET provider_ending_at = NULL, updated_at = now()
       WHERE sponsorship_id = _sponsorship;
      PERFORM public.write_audit('sponsorship.cancel_withdrawn', 'sponsorship', _sponsorship,
        jsonb_build_object('by', 'provider_page', 'was_effective_at', _s.cancel_effective_at));
    ELSIF _s.status IN ('active', 'paused') AND _s.cancel_effective_at IS NOT NULL
          AND _s.provider_cancel_state = 'done' AND _s.provider_cancel_mode = 'scheduled'
          AND _b.provider_status = 'scheduled_cancel' AND _t >= _b.provider_status_at THEN
      -- أنهاها من عندنا وعاد الاشتراك جارياً لدى المزوّد: وعدُنا «لن يُخصم منك شيء» قائم، فيُعاد
      -- طلب الإلغاء. من أراد الاستمرار يبدأ من عندنا، ولا يُخصم منه بعد أن أنهى.
      UPDATE public.sponsorships
         SET provider_cancel_state = 'pending', provider_cancel_attempts = 0
       WHERE id = _sponsorship;
    END IF;
    -- إيقافٌ من المزوّد يرفعه المزوّد؛ وما أوقفه الكافل بأجلٍ أو أوقفناه نحن لا يرفعه هذا الخبر.
    PERFORM public.charge_stop_resumed(_sponsorship);
    UPDATE public.sponsorships SET status = 'active'
     WHERE id = _sponsorship AND status = 'paused' AND paused_until IS NULL
       AND provider_subscription_id IS NOT NULL AND NOT public.sponsorship_charge_stopped(id);
  END IF;
  -- وقتُ هذه الحال يُكتب في المعاملة نفسها، فلا يسبقها إليه حدثٌ أقدم يُطبَّق معها.
  IF _state <> 'cancelled' THEN
    PERFORM public.billing_state_apply(_sponsorship, _s.provider, NULL,
      CASE _state WHEN 'paused' THEN 'paused' WHEN 'ending' THEN 'scheduled_cancel' ELSE 'active' END,
      NULL, _t, _subscription_id);
  END IF;
  RETURN jsonb_build_object('from', _s.status,
    'to', (SELECT status FROM public.sponsorships WHERE id = _sponsorship));
END $fn$;
REVOKE ALL ON FUNCTION public.record_provider_subscription_state(UUID, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_provider_subscription_state(UUID, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ)
  TO service_role;

-- ٩) الردّ والمنازعة: الدفعة بمرجعها أوّلاً ---------------------------------------------

-- ردٌّ أو منازعةٌ لا يُعرف كيف يُطبَّقان الآن (الدفعة لم تصل بعد، أو العملة عملة الدافع): بندٌ واحد
-- لكلّ دفعة يحمل كلّ ما وصل عنها، فلا يضيع ردٌّ ثانٍ، ولا يُعدّ الواحد مرّتين. وما وصل بعد أن
-- أُقفل البند يفتحه.
CREATE FUNCTION public.hold_unmatched_money(
  _kind TEXT, _sponsorship UUID, _provider TEXT, _ref TEXT, _event_id TEXT, _refund_id TEXT,
  _amount NUMERIC, _currency TEXT, _detail JSONB, _at TIMESTAMPTZ DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _m public.money_issues%ROWTYPE; _seen JSONB;
  _one JSONB := jsonb_strip_nulls(jsonb_build_object('refund_id', _refund_id, 'event_id', _event_id,
                                                     'amount', _amount, 'currency', _currency, 'at', _at));
BEGIN
  INSERT INTO public.money_issues (kind, sponsorship_id, amount, currency, provider, provider_payment_id, provider_event_id, detail)
  VALUES (_kind, (SELECT id FROM public.sponsorships WHERE id = _sponsorship), _amount, _currency, _provider, _ref, _event_id,
          _detail || jsonb_build_object('events', jsonb_build_array(_one)))
  ON CONFLICT (provider, provider_payment_id, kind) WHERE provider_payment_id IS NOT NULL DO NOTHING
  RETURNING * INTO _m;
  IF _m.id IS NOT NULL THEN RETURN _m.id; END IF;

  SELECT * INTO _m FROM public.money_issues
   WHERE provider = _provider AND provider_payment_id = _ref AND kind = _kind FOR UPDATE;
  _seen := public.money_issue_events(_m);
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_seen) x
              WHERE x->>'refund_id' = _refund_id OR x->>'event_id' = _event_id) THEN RETURN _m.id; END IF;
  UPDATE public.money_issues
     SET detail = detail || _detail || jsonb_build_object('events', _seen || _one),
         amount = CASE WHEN amount IS NULL OR _amount IS NULL OR currency IS DISTINCT FROM _currency THEN amount
                       ELSE amount + _amount END,
         status = 'open', resolved_at = NULL, resolved_by = NULL, resolution_note = NULL
   WHERE id = _m.id;
  RETURN _m.id;
END $fn$;

-- ما يحمله البند من أحداث؛ وبندٌ سابق لهذا الإصدار حدثُه في أعمدته.
CREATE FUNCTION public.money_issue_events(_m public.money_issues)
RETURNS JSONB LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT COALESCE(_m.detail->'events', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
    'event_id', _m.provider_event_id, 'amount', _m.amount, 'currency', _m.currency))));
$fn$;

-- خصمٌ وصل بعد ردّه أو منازعته: يُطبَّق عليه ما انتظره، ويُقفل بنده. وما بقي بلا تطبيق (عملة الدافع)
-- يبقى بنده مفتوحاً.
CREATE FUNCTION public.apply_early_refunds(_sponsorship UUID, _provider TEXT, _ref TEXT)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _m public.money_issues%ROWTYPE; _x JSONB; _r JSONB; _done BOOLEAN; _n INTEGER := 0;
BEGIN
  IF _ref IS NULL THEN RETURN 0; END IF;
  FOR _m IN SELECT * FROM public.money_issues
             WHERE provider = _provider AND provider_payment_id = _ref AND status = 'open'
               AND kind IN ('refund_unmatched', 'dispute_unmatched') ORDER BY created_at FOR UPDATE LOOP
    _done := true;
    FOR _x IN SELECT * FROM jsonb_array_elements(public.money_issue_events(_m)) LOOP
      _r := public.mark_provider_payment(_sponsorship, _provider, _ref, NULL,
              CASE _m.kind WHEN 'refund_unmatched' THEN 'refunded' ELSE 'disputed' END,
              CASE _m.kind WHEN 'refund_unmatched' THEN (_x->>'amount')::numeric END,
              _x->>'event_id', _x->>'refund_id', _x->>'currency', COALESCE((_x->>'at')::timestamptz, _m.created_at));
      _done := _done AND _r->>'outcome' NOT IN ('unmatched', 'needs_review');
    END LOOP;
    IF _done THEN
      UPDATE public.money_issues
         SET status = 'resolved', resolved_at = now(), resolution_note = 'وصلت الدفعة التي يخصّها فطُبّق عليها'
       WHERE id = _m.id;
      _n := _n + 1;
    END IF;
  END LOOP;
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.hold_unmatched_money(TEXT, UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, JSONB, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.money_issue_events(public.money_issues) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_early_refunds(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hold_unmatched_money(TEXT, UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, JSONB, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.money_issue_events(public.money_issues) TO service_role;
GRANT EXECUTE ON FUNCTION public.apply_early_refunds(UUID, TEXT, TEXT) TO service_role;

-- أدُفع شهرٌ من الكفالة بعد وقتٍ مضى؟ وبلا وقتٍ فالخبر خبرُ الآن.
CREATE FUNCTION public.sponsorship_paid_after(_sponsorship UUID, _at TIMESTAMPTZ)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.sponsorship_payments p
                  WHERE p.sponsorship_id = _sponsorship AND p.status = 'paid' AND p.paid_at > _at);
$fn$;
REVOKE ALL ON FUNCTION public.sponsorship_paid_after(UUID, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- الردّ يقول أيّ دفعةٍ رُدّت بشهرها: خبره قد يصل بعد الردّ بأيّامٍ أو بعد الخصم بأشهر، فلا يُقرأ كأنه ردُّ دفعة اليوم.
CREATE OR REPLACE FUNCTION public.sponsorship_refund_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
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
      || COALESCE(' من دفعة شهر ' || public.notice_month(COALESCE(NEW.period_start, public.cc_local_day(NEW.paid_at))), '')
      || CASE WHEN _cn IS NOT NULL THEN '. رقم إشعار الدائن: ' || _cn ELSE '' END
      || '. هذا إشعار دائن لدفعتك، ويبقى سجلّها في حسابك.',
    '/account', 'sponsorship_payment', NEW.id);
  RETURN NEW;
END $fn$;

-- `_refund_id` معرّف الردّ أو المنازعة نفسه: إعادة الإرسال بيد المزوّد حدثٌ جديد للردّ نفسه.
-- و`_currency` عملة `_amount`: ما لم تكن عملة الدفعة فلا يُطبَّق ولا يُبلَّغ به الكافل، بل يُرفع.
-- و`_at` وقتُ المنازعة نفسها لا وقت وصول خبرها: من دفع شهراً بعدها أكمل كفالته، فلا تُنهيها منازعةٌ قديمة.
DROP FUNCTION public.mark_provider_payment(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT);
CREATE FUNCTION public.mark_provider_payment(_sponsorship uuid, _provider text, _payment_ref text, _checkout_id text, _status text, _amount numeric DEFAULT NULL::numeric, _event_id text DEFAULT NULL::text,
  _refund_id text DEFAULT NULL, _currency text DEFAULT NULL, _at timestamptz DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
DECLARE _p public.sponsorship_payments%ROWTYPE; _issues INTEGER := 0; _full BOOLEAN := false;
        _total NUMERIC; _back NUMERIC; _cn TEXT; _issue_amount NUMERIC; _sum NUMERIC;
        _ev TEXT := NULLIF(btrim(COALESCE(_event_id, '')), '');
        _rid TEXT := NULLIF(btrim(COALESCE(_refund_id, '')), '');
        _cur TEXT := CASE WHEN _amount IS NOT NULL THEN NULLIF(upper(btrim(COALESCE(_currency, ''))), '') END;
        _ref TEXT := COALESCE(NULLIF(_payment_ref, ''), NULLIF(_checkout_id, ''));
        _ended INTEGER := 0; _issue_cur TEXT; _since BOOLEAN;
BEGIN
  IF _status NOT IN ('refunded', 'disputed', 'dispute_won') THEN
    RAISE EXCEPTION 'mark_provider_payment: unknown status %', _status USING ERRCODE = '22023';
  END IF;
  IF _amount IS NOT NULL AND _amount <= 0 THEN
    RAISE EXCEPTION 'mark_provider_payment: invalid amount' USING ERRCODE = '22023';
  END IF;
  -- الحدث نفسه، والردّ نفسه بحدثٍ آخر، مرّةً واحدة: إعادة الإرسال لا تضيف مبلغاً ولا بنداً.
  IF (_ev IS NOT NULL AND EXISTS (SELECT 1 FROM public.sponsorship_refund_events
                                   WHERE provider = _provider AND provider_event_id = _ev))
     OR (_rid IS NOT NULL AND EXISTS (SELECT 1 FROM public.provider_refund_keys
                                       WHERE provider = _provider AND kind = _status AND refund_key = _rid)) THEN
    RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'replayed');
  END IF;

  -- الكفالة تُقفل أوّلاً ثم دفعتها، كما يفعل الخصم وقرار الإدارة: ترتيبٌ واحد فلا يتعانق اثنان. ومن
  -- لم نجد دفعته قد يكون خصمها يُقيَّد الآن (إعادة الإرسال بعد عطلٍ تأتي بهما معاً): ننتظره على القفل
  -- نفسه ثم نسأل، فإمّا نراها وإمّا يرى هو البند الذي نتركه.
  PERFORM public.sponsorship_lock(COALESCE(
    (SELECT sponsorship_id FROM public.sponsorship_payments
      WHERE provider_payment_id = NULLIF(_payment_ref, '') AND (provider = _provider OR sponsorship_id = _sponsorship)
      ORDER BY (sponsorship_id IS NOT DISTINCT FROM _sponsorship) DESC,
               (status IN ('paid', 'refunded', 'disputed')) DESC, created_at LIMIT 1), _sponsorship));

  -- المرجع هو الدفعة، أيّاً كان اشتراك الكفالة اليوم. وجلسة الدفع تُسأل بعده، ولا تُعطي ردّاً
  -- له مرجعٌ آخر لدفعتها الأولى: الجلسة واحدة والشهور كثيرة.
  IF NULLIF(_payment_ref, '') IS NOT NULL THEN
    SELECT * INTO _p FROM public.sponsorship_payments
     WHERE provider_payment_id = _payment_ref
       AND (provider = _provider OR sponsorship_id = _sponsorship)
     ORDER BY (sponsorship_id IS NOT DISTINCT FROM _sponsorship) DESC,
              (status IN ('paid', 'refunded', 'disputed')) DESC, created_at
     LIMIT 1 FOR NO KEY UPDATE;
  END IF;
  IF _p.id IS NULL AND NULLIF(_checkout_id, '') IS NOT NULL THEN
    SELECT * INTO _p FROM public.sponsorship_payments
     WHERE sponsorship_id = _sponsorship AND provider_ref = _checkout_id
       AND (NULLIF(_payment_ref, '') IS NULL OR provider_payment_id IS NULL
            OR provider_payment_id = _checkout_id)
     ORDER BY created_at LIMIT 1 FOR NO KEY UPDATE;
  END IF;

  IF _p.id IS NULL THEN
    IF _status = 'dispute_won' THEN
      RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'ignored');
    END IF;
    -- خصمٌ لم يُقيَّد ونازعه صاحبه لدى بنكه: عاد إليه من هناك، فلا يُطلب ردّه مرّةً ثانية.
    IF _status = 'disputed' AND NULLIF(_payment_ref, '') IS NOT NULL THEN
      UPDATE public.money_issues SET status = 'resolved', resolved_at = now(),
             resolution_note = 'نازع صاحبها الدفعة لدى بنكه: لا تُرد مرّةً ثانية'
       WHERE provider = _provider AND provider_payment_id = _payment_ref
         AND kind = ANY (public.refused_charge_kinds()) AND status = 'open';
      GET DIAGNOSTICS _issues = ROW_COUNT;
    END IF;
    -- تحصيلٌ رُفض فلم يُقيَّد: ردوده تُقارن بمبلغ البند، مفتوحاً كان أو أُغلق قبل أن يصل الخبر (بيد مدير، أو بمنازعة
    -- صاحبه). ولا يُعدّ مردوداً إلا ما بقي من مبلغه.
    IF _status = 'refunded' AND NULLIF(_payment_ref, '') IS NOT NULL THEN
      SELECT amount, currency INTO _issue_amount, _issue_cur FROM public.money_issues
       WHERE provider = _provider AND provider_payment_id = _payment_ref
         AND kind = ANY (public.refused_charge_kinds())
         AND (status = 'open' OR amount > COALESCE((SELECT sum(e.amount) FROM public.sponsorship_refund_events e
               WHERE e.provider = _provider AND e.payment_ref = _payment_ref AND e.kind = 'refund' AND e.payment_id IS NULL), 0))
       ORDER BY status = 'open' DESC, created_at LIMIT 1 FOR UPDATE;
      IF FOUND AND _cur <> _issue_cur THEN
        PERFORM public.hold_unmatched_money('refund_unmatched', _sponsorship, _provider, _ref, _ev, _rid, _amount, _cur,
          jsonb_build_object('payment_ref', _payment_ref, 'reason', 'foreign_currency'), _at);
        RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'needs_review', 'reason', 'foreign_currency');
      ELSIF FOUND THEN
        _cn := public.sponsorship_credit_note_no();
        IF _rid IS NOT NULL THEN
          INSERT INTO public.provider_refund_keys (provider, kind, refund_key, sponsorship_id)
          VALUES (_provider, _status, _rid, (SELECT id FROM public.sponsorships WHERE id = _sponsorship));
        END IF;
        INSERT INTO public.sponsorship_refund_events
          (kind, sponsorship_id, sponsor_id, provider, payment_ref, provider_event_id, amount, credit_note_no)
        VALUES ('refund', (SELECT id FROM public.sponsorships WHERE id = _sponsorship),
                (SELECT sponsor_id FROM public.sponsorships WHERE id = _sponsorship),
                _provider, _payment_ref, _ev, COALESCE(_amount, _issue_amount), _cn);
        SELECT COALESCE(sum(amount), 0) INTO _sum FROM public.sponsorship_refund_events
         WHERE provider = _provider AND payment_ref = _payment_ref AND kind = 'refund' AND payment_id IS NULL;
        IF _amount IS NULL OR _issue_amount IS NULL OR _sum >= _issue_amount THEN
          -- ومنازعتُه إن كانت: عاد إليه كلّه، فلم يبقَ فيها ما يُسأل عنه.
          UPDATE public.money_issues
             SET status = 'resolved', resolved_at = now(),
                 resolution_note = 'ردّ المزوّد المبلغ كاملاً (حدث refund) · ' || _cn
           WHERE provider = _provider AND provider_payment_id = _payment_ref
             AND kind = ANY (public.refused_charge_kinds() || 'dispute_unmatched'::text) AND status = 'open';
          GET DIAGNOSTICS _issues = ROW_COUNT;
          RETURN jsonb_build_object('payments', 0, 'issues_resolved', _issues,
            'outcome', 'issue_refunded', 'credit_note_no', _cn);
        END IF;
        RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0,
          'outcome', 'issue_partial', 'refunded_amount', _sum, 'credit_note_no', _cn);
      END IF;
    END IF;
    -- لا دفعة بهذا المرجع عندنا بعد: يُحفظ، ويُطبَّق حين تصل (apply_early_refunds).
    PERFORM public.hold_unmatched_money(
      CASE WHEN _status = 'refunded' THEN 'refund_unmatched' ELSE 'dispute_unmatched' END,
      _sponsorship, _provider, _ref, _ev, _rid, _amount, _cur,
      jsonb_build_object('payment_ref', _payment_ref, 'checkout_id', _checkout_id), _at);
    RETURN jsonb_build_object('payments', 0, 'issues_resolved', _issues, 'outcome', 'unmatched');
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
    IF _rid IS NOT NULL THEN
      INSERT INTO public.provider_refund_keys (provider, kind, refund_key, sponsorship_id)
      VALUES (_provider, _status, _rid, _p.sponsorship_id);
    END IF;
    UPDATE public.sponsorship_payments SET status = 'disputed', status_before_dispute = _p.status
     WHERE id = _p.id;
    INSERT INTO public.sponsorship_refund_events
      (kind, payment_id, sponsorship_id, sponsor_id, provider, payment_ref, provider_event_id, amount, currency)
    VALUES ('dispute', _p.id, _p.sponsorship_id, _p.sponsor_id, _provider, _ref, _ev, _p.amount, _p.currency);
    -- الكافل نازع دفعته: لا تحصيل بعدها. تنتهي الكفالة ويُلغى الاشتراك لدى المزوّد، إلا أن يكون قد دفع بعدها.
    -- (ولا تسبق منازعةٌ خصمها: شهرٌ دُفع قبله ليس شهراً بعدها.)
    _since := public.sponsorship_paid_after(_p.sponsorship_id, CASE WHEN _at < _p.paid_at THEN _p.paid_at ELSE _at END);
    UPDATE public.sponsorships
       SET status = 'cancelled', ended_at = COALESCE(ended_at, now()),
           end_reason = COALESCE(end_reason, 'admin'), paused_until = NULL, next_charge_at = NULL,
           provider_cancel_state = CASE WHEN provider_subscription_id IS NOT NULL THEN 'pending'
                                        ELSE provider_cancel_state END,
           provider_cancel_mode = CASE WHEN provider_subscription_id IS NOT NULL THEN 'immediate'
                                       ELSE provider_cancel_mode END
     WHERE id = _p.sponsorship_id AND status IN ('pending_payment', 'active', 'paused') AND NOT _since;
    GET DIAGNOSTICS _ended = ROW_COUNT;
    IF _ended > 0 THEN PERFORM public.announce_dispute_end(_p.sponsorship_id); END IF;
    INSERT INTO public.money_issues (kind, sponsorship_id, amount, currency, provider, provider_payment_id, provider_event_id, detail)
    VALUES ('payment_disputed', _p.sponsorship_id, _p.amount, _p.currency, _p.provider,
            COALESCE(_p.provider_payment_id, _p.provider_ref), _ev,
            jsonb_strip_nulls(jsonb_build_object('payment_id', _p.id, 'sponsorship_ended', _ended > 0,
                                                 'paid_since', CASE WHEN _since THEN true END)))
    ON CONFLICT (provider, provider_payment_id, kind) WHERE provider_payment_id IS NOT NULL DO NOTHING;
    RETURN jsonb_build_object('payments', 1, 'issues_resolved', 0, 'outcome', 'disputed',
      'sponsorship_ended', _ended > 0);
  END IF;

  -- refunded
  IF _p.status = 'refunded' THEN
    RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'ignored');
  END IF;
  -- رقمٌ بعملة الدافع لا يُقارن بالدفعة ولا يُكتب بعملتها.
  IF _cur <> upper(_p.currency) THEN
    PERFORM public.hold_unmatched_money('refund_unmatched', _p.sponsorship_id, _provider, _ref, _ev, _rid, _amount, _cur,
      jsonb_build_object('payment_ref', _payment_ref, 'payment_id', _p.id, 'reason', 'foreign_currency'), _at);
    RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'needs_review', 'reason', 'foreign_currency');
  END IF;
  IF _rid IS NOT NULL THEN
    INSERT INTO public.provider_refund_keys (provider, kind, refund_key, sponsorship_id)
    VALUES (_provider, _status, _rid, _p.sponsorship_id);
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
       AND kind = ANY (public.refused_charge_kinds()) AND status = 'open';
    GET DIAGNOSTICS _issues = ROW_COUNT;
  END IF;
  -- ردٌّ كامل لا يُنهي الكفالة وحده (قد يكون تحصيلاً مكرّراً): يقرّر المشرف.
  -- وردٌّ وعدنا به نحن قرارُه سابق، فلا يُسأل عنه ثانيةً.
  IF _full AND EXISTS (SELECT 1 FROM public.sponsorships
                        WHERE id = _p.sponsorship_id AND status IN ('pending_payment', 'active', 'paused'))
     AND NOT EXISTS (SELECT 1 FROM public.transfer_exclusions WHERE payment_id = _p.id AND reason = 'refund_due') THEN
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

REVOKE ALL ON FUNCTION public.mark_provider_payment(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_provider_payment(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

-- الترتيب نفسه في كسب المنازعة: الكفالة ثم دفعتها.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.admin_sponsorship_dispute_won(uuid, text)'::regprocedure);
        _at TEXT := $a$  SELECT * INTO _p FROM public.sponsorship_payments WHERE id = _payment FOR UPDATE;$a$;
BEGIN
  IF length(_def) - length(replace(_def, _at, '')) <> length(_at) THEN RAISE EXCEPTION 'patch failed: admin_sponsorship_dispute_won'; END IF;
  EXECUTE replace(_def, _at, $b$  PERFORM public.sponsorship_lock((SELECT sponsorship_id FROM public.sponsorship_payments WHERE id = _payment));
$b$ || replace(_at, 'FOR UPDATE', 'FOR NO KEY UPDATE'));
END $patch$;

-- أقفالُ دعمٍ بلا حساب بترتيبٍ واحد يأخذه كلّ من يكتبه: الطفل، ثم كفالته، ثم الدعم نفسه. ولا تمنع هذه الأقفال
-- صفّاً يشير إلى الطفل، فلا يتعانق دفعان لطفلٍ واحد.
CREATE FUNCTION public.guest_support_lock(_guest UUID) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _child UUID; _s UUID;
BEGIN
  SELECT g.orphan_id, g.sponsorship_id INTO _child, _s FROM public.guest_supports g WHERE g.id = _guest;
  PERFORM 1 FROM public.orphans WHERE id = _child FOR NO KEY UPDATE;
  PERFORM 1 FROM public.sponsorships WHERE id = _s FOR NO KEY UPDATE;
  PERFORM 1 FROM public.guest_supports WHERE id = _guest FOR NO KEY UPDATE;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_support_lock(UUID) FROM PUBLIC, anon, authenticated;

-- وربطُ الدعم بحسابٍ بريدُه غير بريد الدافع يبدأ بالترتيب نفسه، قبل رمزه.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.claim_guest_support_cross(text, text, boolean)'::regprocedure);
        _at TEXT := $a$  SELECT * INTO _t FROM public.guest_claim_tokens WHERE token_hash = _token_hash FOR UPDATE;$a$;
BEGIN
  IF length(_def) - length(replace(_def, _at, '')) <> length(_at) OR position('''/workspaces''' IN _def) = 0 THEN
    RAISE EXCEPTION 'patch failed: claim_guest_support_cross';
  END IF;
  -- وإشعاره يفتح «أثري» حيث دعمه، لا قائمة البوابات.
  _def := replace(_def, '''/workspaces''', '''/dashboard''');
  EXECUTE replace(_def, _at, $b$  PERFORM public.guest_support_lock((SELECT guest_support_id FROM public.guest_claim_tokens WHERE token_hash = _token_hash));
$b$ || _at);
END $patch$;

-- بعد الربط الكفالةُ وحدها هي الحقيقة: كلُّ خبرٍ لاشتراكها لها، مهما صارت حالُ شهرها الأوّل (رُدّ أو نوزع).
CREATE OR REPLACE FUNCTION public.guest_event_route(_guest UUID, _payment_ref TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  -- كفالةٌ موقوفة بلا اشتراك (انتظار الاستئناف) لا تستقبل تحصيلاً ولا حالة.
  SELECT s.id FROM public.guest_supports g JOIN public.sponsorships s ON s.id = g.sponsorship_id
   WHERE g.id = _guest AND g.kind = 'child_monthly' AND s.provider_subscription_id = g.provider_subscription_id
     AND (_payment_ref IS NULL OR _payment_ref IS DISTINCT FROM g.provider_payment_id);
$fn$;

-- ردُّ شهرها الأوّل أو منازعتُه يُنهيها إلا إن دُفع شهرٌ بعده. وهذا وحده ما تقرؤه النهاية، ورسالةُ الردّ، وطابور الإدارة.
CREATE FUNCTION public.guest_sponsorship_continues(_sponsorship UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.sponsorships s JOIN public.sponsorship_payments p ON p.sponsorship_id = s.id
                  WHERE s.id = _sponsorship AND s.status IN ('active', 'paused') AND p.status = 'paid');
$fn$;
REVOKE ALL ON FUNCTION public.guest_sponsorship_continues(UUID) FROM PUBLIC, anon, authenticated;

-- الدفعة التي لا تُعرف تُرفع للإدارة: لا تُنسب إلى الشهر الأوّل ولا تُنهي كفالةً بالظنّ.
DROP FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC, TEXT, TEXT);
CREATE FUNCTION public.mark_guest_payment(
  _guest UUID, _status TEXT, _amount NUMERIC DEFAULT NULL, _payment_ref TEXT DEFAULT NULL, _event_id TEXT DEFAULT NULL,
  _refund_id TEXT DEFAULT NULL, _currency TEXT DEFAULT NULL, _at TIMESTAMPTZ DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _g public.guest_supports; _r JSONB; _ended INTEGER;
  _ref TEXT := NULLIF(btrim(COALESCE(_payment_ref, '')), '');
  _ev  TEXT := NULLIF(btrim(COALESCE(_event_id, '')), '');
  _rid TEXT := NULLIF(btrim(COALESCE(_refund_id, '')), '');
  _key TEXT := COALESCE(_rid, 'evt:' || _ev);
  _cur TEXT := CASE WHEN _status = 'refunded' AND _amount IS NOT NULL THEN NULLIF(upper(btrim(COALESCE(_currency, ''))), '') END;
  _quiet BOOLEAN := false; _by UUID;
BEGIN
  IF _status IN ('refunded', 'disputed') THEN
    PERFORM public.guest_support_lock(_guest);
    SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
    -- دفعةٌ أخرى غير دفعة الدعم: شهرٌ لاحق على الكفالة، أو خصمٌ لم يُقبل. وبلا مرجعٍ وللكفالة
    -- شهورٌ مدفوعة: لا يُعرف أيّها.
    IF FOUND AND ((_ref IS NOT NULL AND _g.provider_payment_id IS NOT NULL AND _ref <> _g.provider_payment_id)
         OR (_ref IS NULL AND EXISTS (SELECT 1 FROM public.sponsorship_payments p
              WHERE p.sponsorship_id = _g.sponsorship_id AND p.status IN ('paid', 'disputed')))) THEN
      _r := public.mark_provider_payment(_g.sponsorship_id, _g.provider, _ref, NULL, _status,
              CASE WHEN _status = 'refunded' THEN _amount END, _event_id, _rid, _currency, _at);
      IF _r->>'outcome' = 'unmatched' THEN
        UPDATE public.money_issues SET detail = detail || jsonb_build_object('guest_support_id', _guest)
         WHERE provider = _g.provider AND status = 'open'
           AND kind = CASE _status WHEN 'refunded' THEN 'refund_unmatched' ELSE 'dispute_unmatched' END
           AND provider_payment_id IS NOT DISTINCT FROM _ref
           AND (_ref IS NOT NULL OR provider_event_id IS NOT DISTINCT FROM _ev);
        RETURN jsonb_build_object('outcome', 'unmatched', 'payment', _r);
      END IF;
      RETURN jsonb_build_object('outcome', 'routed', 'sponsorship_id', _g.sponsorship_id, 'payment', _r);
    END IF;
    -- دفعة الدعم نفسها: الردّ مرّةً واحدة وبعملتها. وإلا صار ردُّ نصفها مرّتين ردّاً كاملاً يُنهي الكفالة.
    IF _g.id IS NOT NULL AND _g.status <> 'refunded' THEN
      IF _key IS NOT NULL AND EXISTS (SELECT 1 FROM public.provider_refund_keys k
           WHERE k.provider IN (_g.provider, 'unknown') AND k.kind = _status AND k.refund_key = _key) THEN
        RETURN jsonb_build_object('outcome', 'replayed', 'status', _g.status);
      END IF;
      IF _cur <> upper(COALESCE(_g.paid_currency, _g.currency)) THEN
        PERFORM public.hold_unmatched_money('refund_unmatched', _g.sponsorship_id, COALESCE(_g.provider, 'unknown'),
          COALESCE(_ref, _g.provider_payment_id), _ev, _rid, _amount, _cur,
          jsonb_build_object('payment_ref', _ref, 'guest_support_id', _guest, 'reason', 'foreign_currency'), _at);
        RETURN jsonb_build_object('outcome', 'needs_review', 'reason', 'foreign_currency', 'status', _g.status);
      END IF;
      IF _key IS NOT NULL THEN
        INSERT INTO public.provider_refund_keys (provider, kind, refund_key, guest_support_id, sponsorship_id)
        VALUES (COALESCE(_g.provider, 'unknown'), _status, _key, _guest, _g.sponsorship_id);
      END IF;
    END IF;
    -- ردٌّ وعدنا به نحن قرارُه سابق: لا يُسأل عنه مديرٌ ثانٍ. وما كان ينتظر مراجعةً لسببٍ آخر يبقى ينتظرها.
    IF _status = 'refunded' THEN
      SELECT true, e.created_by INTO _quiet, _by FROM public.transfer_exclusions e
       WHERE e.guest_support_id = _guest AND e.reason = 'refund_due' AND e.lifted_at IS NULL;
      _quiet := COALESCE(_quiet, false) AND NOT (_g.reviewed_at IS NULL AND (_g.review_reason IS NOT NULL OR _g.refunded_amount > 0
        OR _g.status <> 'claimed' OR (_g.sub_stop_state IS NOT DISTINCT FROM 'pending' AND _g.sub_stop_attempts >= 3)));
    END IF;
  END IF;
  _r := public.mark_guest_payment_base(_guest, _status, _amount);
  IF _quiet THEN
    UPDATE public.guest_supports SET reviewed_at = now(), reviewed_by = _by, review_note = 'ردٌّ قرّرته الإدارة من قبل' WHERE id = _guest;
  END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest FOR UPDATE;
  -- الخبر المُعاد لا يُنهي شيئاً: الحكم حين رُدّت أو نوزعت وحده.
  IF FOUND AND _g.kind = 'child_monthly' AND _g.sponsorship_id IS NOT NULL
     AND _g.status IN ('refunded', 'disputed') AND _r->>'outcome' = 'applied' THEN
    UPDATE public.sponsorships
       SET status = 'cancelled', ended_at = COALESCE(ended_at, now()),
           end_reason = COALESCE(end_reason, 'admin'), paused_until = NULL, next_charge_at = NULL,
           provider_cancel_state = CASE WHEN provider_subscription_id IS NOT NULL THEN 'pending'
                                        ELSE provider_cancel_state END,
           provider_cancel_mode = CASE WHEN provider_subscription_id IS NOT NULL THEN 'immediate'
                                       ELSE provider_cancel_mode END
     WHERE id = _g.sponsorship_id AND status IN ('pending_payment', 'active', 'paused')
       AND NOT public.guest_sponsorship_continues(id);
    GET DIAGNOSTICS _ended = ROW_COUNT;
    IF _ended > 0 AND _g.status = 'disputed' THEN PERFORM public.announce_dispute_end(_g.sponsorship_id); END IF;
    UPDATE public.guest_supports
       SET reserved_until = NULL, reviewed_at = CASE WHEN _quiet THEN reviewed_at END,
           review_reason = CASE WHEN _quiet THEN review_reason ELSE COALESCE(review_reason, 'first_payment_' || _status || '_after_claim') END
     WHERE id = _guest;
    RETURN COALESCE(_r, '{}'::jsonb) || CASE WHEN _ended > 0 THEN jsonb_build_object('sponsorship_ended', _g.sponsorship_id) ELSE '{}'::jsonb END;
  END IF;
  RETURN _r;
END $fn$;

REVOKE ALL ON FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_guest_payment(UUID, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

-- ١٠) اشتراك من دفع بلا حساب ----------------------------------------------------------

-- خصمٌ آخر على بطاقة من دفع بلا حساب، ولا كفالة له تحمله: مالٌ لا يصير دفعةً، فله بندٌ بمبلغه وعملته ومرجعه يُردّ به.
-- العدّ بالمرجع لا بالحدث: إعادةُ إرسال الخبر لا تزيد شيئاً. وشهرُه الأوّل لا يُمسّ.
CREATE FUNCTION public.guest_extra_charge(
  _guest UUID, _provider TEXT, _ref TEXT, _subscription_id TEXT, _amount NUMERIC, _currency TEXT, _at TIMESTAMPTZ)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.guest_supports; _issue UUID; _reason TEXT; _child BOOLEAN;
BEGIN
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
  _child := _g.kind = 'child_monthly';
  _reason := CASE WHEN _g.claimed_by IS NULL THEN 'charge_before_claim' ELSE 'charge_after_claim' END;
  INSERT INTO public.money_issues (kind, sponsorship_id, amount, currency, provider, provider_payment_id, detail)
  VALUES ('guest_extra_charge', _g.sponsorship_id, round(COALESCE(_amount, _g.paid_amount), 2),
          COALESCE(NULLIF(upper(btrim(COALESCE(_currency, ''))), ''), _g.paid_currency), _provider, _ref,
          jsonb_strip_nulls(jsonb_build_object('guest_support_id', _guest, 'receipt_no', _g.receipt_no, 'reason', _reason,
            'charged_at', COALESCE(_at, now()), 'subscription', COALESCE(NULLIF(_subscription_id, ''), _g.provider_subscription_id),
            'action', 'refund')))
  ON CONFLICT (provider, provider_payment_id, kind) WHERE provider_payment_id IS NOT NULL DO NOTHING
  RETURNING id INTO _issue;
  IF _issue IS NOT NULL THEN
    UPDATE public.guest_supports
       SET status = CASE WHEN _child AND claimed_by IS NULL AND status = 'paid' THEN 'needs_review' ELSE status END,
           review_reason = CASE WHEN claimed_by IS NULL THEN COALESCE(review_reason, _reason) ELSE _reason END,
           charges_count = GREATEST(charges_count, 1) + 1,
           sub_stop_state = CASE WHEN NOT _child OR (claimed_by IS NOT NULL AND provider_subscription_id IS NULL) OR sub_stop_state = 'done'
                                 THEN sub_stop_state ELSE 'pending' END,
           reviewed_at = NULL, updated_at = now()
     WHERE id = _guest;
    PERFORM public.apply_early_refunds(_g.sponsorship_id, _provider, _ref);
  END IF;
  RETURN jsonb_build_object('outcome', 'needs_review', 'receipt_no', _g.receipt_no, 'reason', _reason,
                            'replay', _issue IS NULL);
END $fn$;
REVOKE ALL ON FUNCTION public.guest_extra_charge(UUID, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- خصمٌ زائد يوقف الربط حتى يُردّ، والطفل متاحٌ لغيره في أثنائه (`guest_child_free` يقرأ المدفوع وحده). وموعد حجزه يبقى
-- مكتوباً: منه يعود إن لم يُلغِ صاحبه.
CREATE OR REPLACE FUNCTION public.guest_child_release_on_status() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF NEW.kind = 'child_monthly' AND NEW.status IN ('cancelled', 'refunded', 'needs_review', 'disputed')
     AND NEW.status IS DISTINCT FROM OLD.status AND NEW.claimed_by IS NULL THEN
    IF NEW.review_reason IS DISTINCT FROM 'charge_before_claim' OR NEW.status <> 'needs_review' THEN NEW.reserved_until := NULL; END IF;
    -- اشتراكٌ قائم بلا صاحبٍ معروف يُوقف لدى المزوّد قبل أيّ تحصيلٍ آخر.
    IF NEW.provider_subscription_id IS NOT NULL AND COALESCE(NEW.subscription_status, 'active') <> 'canceled'
       AND NEW.sub_stop_state IS DISTINCT FROM 'done' THEN NEW.sub_stop_state := 'pending'; END IF;
  END IF;
  RETURN NEW;
END $fn$;

-- رُدّ الخصم الزائد، أو قال مديرٌ ماذا فُعل به: لم يبقَ ما يمنع صاحبه من ربط شهره الأوّل، فيعود مدفوعاً، ويبقى له حجز
-- الطفل إلى موعده إن بقي منه شيءٌ وما زال الطفل بلا كافل. ومن ألغى بنفسه فكّ حجزه: لا يعود بردّ خصمٍ زائد.
CREATE FUNCTION public.guest_extra_settled() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _id UUID := (NEW.detail->>'guest_support_id')::uuid; _g public.guest_supports; _until TIMESTAMPTZ;
BEGIN
  PERFORM public.guest_support_lock(_id);
  SELECT * INTO _g FROM public.guest_supports WHERE id = _id;
  IF NOT FOUND OR _g.claimed_by IS NOT NULL OR _g.status <> 'needs_review' OR _g.review_reason IS DISTINCT FROM 'charge_before_claim'
     OR EXISTS (SELECT 1 FROM public.money_issues m WHERE m.kind = 'guest_extra_charge' AND m.status = 'open'
                 AND m.detail->>'guest_support_id' = _id::text) THEN RETURN NULL; END IF;
  _until := _g.reserved_until;
  IF _until <= now() OR NOT public.golden_accepts_new_support(_g.orphan_id) OR NOT public.guest_child_free(_g.orphan_id, _id)
     OR EXISTS (SELECT 1 FROM public.guest_supports x WHERE x.payer_email = _g.payer_email AND x.id <> _id AND x.kind = 'child_monthly'
                 AND x.status = 'paid' AND x.claimed_by IS NULL AND x.reserved_until > now()) THEN _until := NULL; END IF;
  UPDATE public.guest_supports SET status = 'paid', review_reason = NULL, reserved_until = _until, updated_at = now() WHERE id = _id;
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_extra_settled() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_guest_extra_settled AFTER UPDATE OF status ON public.money_issues
  FOR EACH ROW WHEN (NEW.kind = 'guest_extra_charge' AND NEW.status = 'resolved' AND OLD.status = 'open')
  EXECUTE FUNCTION public.guest_extra_settled();
CREATE INDEX idx_money_issues_guest_extra ON public.money_issues ((detail->>'guest_support_id'))
  WHERE kind = 'guest_extra_charge' AND status = 'open';

-- دفعةٌ بلا حساب طُبّق خبرُها متأخّراً: رابطُها يعمل المدّة التي تقولها رسالتُه من يوم أُرسلت، والرسالة تسمّي شهر الدفع وما
-- رُدّ منها، فلا تُقرأ كأنها دفعة اليوم. وبريدٌ مُحي بطلب صاحبه لا يعود من الحمولة: يُقيَّد المال وحده ولا يُراسَل أحد. وأوّلُ دفعةٍ
-- بلا بريدٍ تُرفض كما كانت، إلا التي مُحي بريدُها من حمولتها.
DO $patch$
DECLARE _r RECORD; _def TEXT;
BEGIN
  FOR _r IN SELECT * FROM (VALUES
    ('public.guest_receipt_mail_token(uuid,text)', $a$_g.paid_at + interval '30 days'$a$, $b$now() + interval '30 days'$b$),
    ('public.record_guest_payment_base(uuid,text,text,text,text,text,text,numeric,text,timestamp with time zone)',
     $a$_g.paid_at + interval '30 days'$a$, $b$GREATEST(_g.paid_at, now()) + interval '30 days'$b$),
    ('public.record_guest_payment_base(uuid,text,text,text,text,text,text,numeric,text,timestamp with time zone)',
     $a$ THEN RAISE EXCEPTION 'payer_email_missing'; END IF;$a$,
     $b$ AND NOT EXISTS (SELECT 1 FROM public.payment_events e WHERE e.guest_support_id = _guest AND e.payload ? 'payer_erased')
  THEN RAISE EXCEPTION 'payer_email_missing'; END IF;$b$),
    ('public.record_guest_payment_base(uuid,text,text,text,text,text,text,numeric,text,timestamp with time zone)',
     $a$provider_customer_id = NULLIF(_customer_id, ''),$a$,
     $b$provider_customer_id = CASE WHEN NOT public.email_erased(_email_n, _paid_at) THEN NULLIF(_customer_id, '') END,$b$),
    ('public.record_guest_payment_base(uuid,text,text,text,text,text,text,numeric,text,timestamp with time zone)',
     $a$payer_email = _email_n,$a$, $b$payer_email = CASE WHEN NOT public.email_erased(_email_n, _paid_at) THEN NULLIF(_email_n, '') END,$b$),
    ('public.record_guest_payment_base(uuid,text,text,text,text,text,text,numeric,text,timestamp with time zone)',
     $a$  IF NOT public.guest_link_started_account(_guest)
$a$, $b$  IF NOT public.guest_link_started_account(_guest) AND _g.payer_email IS NOT NULL
$b$),
    ('public.record_guest_payment_base(uuid,text,text,text,text,text,text,numeric,text,timestamp with time zone)',
     $a$              || '. رقم الإيصال: ' || _g.receipt_no$a$,
     $b$              || CASE WHEN _g.paid_at < now() - interval '3 days'
                      THEN '، دُفع في ' || public.notice_month(public.cc_local_day(_g.paid_at)) ELSE '' END
              || CASE WHEN _g.refunded_amount > 0
                      THEN '، رُدّ منه ' || to_char(_g.refunded_amount, 'FM999999990.00') || ' ' || _g.paid_currency ELSE '' END
              || '. رقم الإيصال: ' || _g.receipt_no$b$),
    ('public.record_guest_payment_base(uuid,text,text,text,text,text,text,numeric,text,timestamp with time zone)',
     $a$              || '. Receipt: ' || _g.receipt_no$a$,
     $b$              || CASE WHEN _g.paid_at < now() - interval '3 days'
                      THEN ', paid in ' || to_char(public.cc_local_day(_g.paid_at), 'FMMonth YYYY') ELSE '' END
              || CASE WHEN _g.refunded_amount > 0
                      THEN ', of which ' || to_char(_g.refunded_amount, 'FM999999990.00') || ' ' || _g.paid_currency || ' was refunded' ELSE '' END
              || '. Receipt: ' || _g.receipt_no$b$),
    ('public.guest_link_started_account(uuid)', $a$        || '، دفعةٌ واحدة. رقم الإيصال: '$a$,
     $b$        || CASE WHEN _g.paid_at < now() - interval '3 days'
                THEN '، دُفع في ' || public.notice_month(public.cc_local_day(_g.paid_at)) ELSE '' END
        || CASE WHEN _g.refunded_amount > 0
                THEN '، رُدّ منه ' || to_char(_g.refunded_amount, 'FM999999990.00') || ' ' || _g.paid_currency ELSE '' END
        || '، دفعةٌ واحدة. رقم الإيصال: '$b$),
    -- وخبرُ الردّ يسمّي شهر الدفعة التي رُدّت. ودفعةٌ رُدّت كلّها قبل أن يصل خبرُها: يُقال ردُّها وحده، مرّةً.
    ('public.account_refund_notice(public.guest_supports,numeric)', $a$      || ' ' || _cur || '، إيصال ' ||$a$,
     $b$      || ' ' || _cur || COALESCE(' من دفعة شهر ' || public.notice_month(public.cc_local_day(_g.paid_at)), '') || '، إيصال ' ||$b$),
    ('public.guest_refund_notice()', $a$          OR (NEW.status = 'refunded' AND OLD.status IS DISTINCT FROM 'refunded')) THEN$a$,
     $b$          OR (NEW.status = 'refunded' AND (OLD.status IS DISTINCT FROM 'refunded' OR (OLD.paid_at IS NULL AND NEW.paid_at IS NOT NULL)))) THEN$b$),
    ('public.guest_refund_notice()', $a$'رددنا إليك دفعتك كاملة (' ||$a$,
     $b$'رددنا إليك دفعتك في ' || public.notice_month(public.cc_local_day(NEW.paid_at)) || ' كاملة (' ||$b$),
    ('public.guest_refund_notice()', $a$'We refunded your payment in full (' ||$a$,
     $b$'We refunded your payment of ' || to_char(public.cc_local_day(NEW.paid_at), 'FMMonth YYYY') || ' in full (' ||$b$),
    ('public.guest_refund_notice()', $a$'رددنا إليك جزءاً من دفعتك (' ||$a$,
     $b$'رددنا إليك جزءاً من دفعتك في ' || public.notice_month(public.cc_local_day(NEW.paid_at)) || ' (' ||$b$),
    ('public.guest_refund_notice()', $a$'We refunded part of your payment (' ||$a$,
     $b$'We refunded part of your payment of ' || to_char(public.cc_local_day(NEW.paid_at), 'FMMonth YYYY') || ' (' ||$b$),
    -- وشهرٌ أوّل رُدّ وكفالتُه باقية: لا يُقال «انتهى» لما يُخصم الشهر القادم.
    ('public.guest_refund_notice()', $a$'). انتهى هذا الدعم ولن نحصّل عنه شيئاً. يصل$a$,
     $b$'). ' || CASE WHEN public.guest_sponsorship_continues(NEW.sponsorship_id) THEN 'رُدّ هذا الشهر وحده، وكفالتك باقية كما هي.'
                       ELSE 'انتهى هذا الدعم' || public.no_more_charges(NEW.sponsorship_id, ' ولن نحصّل عنه شيئاً') || '.' END || ' يصل$b$),
    ('public.guest_refund_notice()', $a$'). This support has ended and nothing more will be charged for it. The$a$,
     $b$'). ' || CASE WHEN public.guest_sponsorship_continues(NEW.sponsorship_id) THEN 'Only this month was returned. Your sponsorship continues as it is.'
                       ELSE 'This support has ended' || public.no_more_charges(NEW.sponsorship_id, ' and nothing more will be charged for it') || '.' END || ' The$b$),
    ('public.account_refund_notice(public.guest_supports,numeric)', $a$      || CASE WHEN _full THEN 'انتهى هذا الدعم ولن نحصّل عنه شيئاً. '$a$,
     $b$      || CASE WHEN _month THEN 'رُدّ هذا الشهر وحده، وكفالتك باقية كما هي. '
              WHEN _full THEN 'انتهى هذا الدعم' || public.no_more_charges(_g.sponsorship_id, ' ولن نحصّل عنه شيئاً') || '. '$b$),
    ('public.account_refund_notice(public.guest_supports,numeric)', $a$DECLARE _full BOOLEAN := _g.status = 'refunded';$a$,
     $b$DECLARE _full BOOLEAN := _g.status = 'refunded'; _month BOOLEAN := _full AND public.guest_sponsorship_continues(_g.sponsorship_id);$b$),
    ('public.account_refund_notice(public.guest_supports,numeric)', $a$    '/dashboard', 'guest_support', _g.id);$a$,
     $b$    '/dashboard', CASE WHEN _month THEN 'sponsorship_first_refunded' ELSE 'guest_support' END,
    CASE WHEN _month THEN _g.sponsorship_id ELSE _g.id END);$b$)
  ) v(fn, old, new) LOOP
    _def := pg_get_functiondef(_r.fn::regprocedure);
    IF length(_def) - length(replace(_def, _r.old, '')) <> length(_r.old) THEN RAISE EXCEPTION 'patch failed: % %', _r.fn, _r.old; END IF;
    EXECUTE replace(_def, _r.old, _r.new);
  END LOOP;
END $patch$;

-- الدفعة الأولى كما كانت (20261219100000)، وكلُّ ما بعدها للكفالة إن طالب بها، وإلا فخصمٌ زائد.
CREATE OR REPLACE FUNCTION public.record_guest_payment(
  _guest UUID, _provider TEXT, _checkout_id TEXT, _payment_ref TEXT,
  _customer_id TEXT, _subscription_id TEXT, _email TEXT,
  _amount NUMERIC, _currency TEXT, _paid_at TIMESTAMPTZ DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _g public.guest_supports; _r JSONB; _reason TEXT; _at TIMESTAMPTZ;
  _ref TEXT := NULLIF(_payment_ref, '');
BEGIN
  PERFORM public.guest_support_lock(_guest);
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
  IF NOT FOUND THEN RAISE EXCEPTION 'guest_not_found'; END IF;

  IF _g.paid_at IS NOT NULL AND _ref IS NOT NULL AND _ref IS DISTINCT FROM _g.provider_payment_id
     AND (_g.kind = 'child_monthly' OR _g.provider_payment_id IS NOT NULL) THEN
    -- بعد المطالبة: التحصيل الجديد للكفالة، يقيّده المعالج بـ record_provider_charge.
    IF public.guest_event_route(_guest, _ref) IS NOT NULL THEN
      RETURN jsonb_build_object('outcome', 'route_sponsorship', 'receipt_no', _g.receipt_no,
                                'sponsorship_id', public.guest_event_route(_guest, _ref));
    END IF;
    RETURN public.guest_extra_charge(_guest, _provider, _ref, _subscription_id, _amount, _currency, _paid_at);
  END IF;
  IF _g.paid_at IS NOT NULL AND _g.kind = 'child_monthly' THEN
    RETURN jsonb_build_object('outcome', 'replay', 'receipt_no', _g.receipt_no);
  END IF;

  _r := public.record_guest_payment_base(_guest, _provider, _checkout_id, _payment_ref,
    _customer_id, _subscription_id, _email, _amount, _currency, _paid_at);
  IF _g.kind <> 'child_monthly' THEN RETURN _r; END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
  IF _g.paid_at IS NULL THEN RETURN _r; END IF;

  UPDATE public.guest_supports
     SET charges_count = 1,
         -- خبرٌ أحدث من الدفعة وصل قبلها (أُوقف الاشتراك أو أُلغي بعدها): حالُه هي الحال.
         subscription_status = CASE WHEN provider_subscription_id IS NULL THEN NULL
                                    WHEN subscription_status_at > paid_at THEN subscription_status ELSE 'active' END,
         subscription_status_at = GREATEST(subscription_status_at, paid_at)
   WHERE id = _guest;

  IF _g.status <> 'paid' THEN
    -- مالٌ لا يُطابق أو بعد ردّ: لا حجز، والاشتراك يُوقف.
    UPDATE public.guest_supports
       SET reserved_until = NULL,
           sub_stop_state = CASE WHEN provider_subscription_id IS NOT NULL THEN 'pending' END
     WHERE id = _guest;
    RETURN _r;
  END IF;

  -- الطفل مقفولٌ من أوّل الدالّة: الثقة والخلوّ يُسألان داخل المعاملة نفسها.
  _reason := CASE
    WHEN NOT public.golden_accepts_new_support(_g.orphan_id) THEN 'child_flagged'
    WHEN NOT public.guest_child_free(_g.orphan_id, _g.id) THEN 'child_taken'
    WHEN EXISTS (SELECT 1 FROM public.guest_supports x
                  WHERE x.payer_email = _g.payer_email AND x.id <> _g.id
                    AND x.kind = 'child_monthly' AND x.status = 'paid'
                    AND x.claimed_by IS NULL AND x.reserved_until > now()) THEN 'email_reservation_limit'
  END;

  IF _reason IS NOT NULL THEN
    -- لا نقل صامت: الضيف يختار عند المطالبة طفلاً آخر في البلد نفسه أو استرداداً كاملاً،
    -- عبر الطابور الإداري. الرموز تبقى صالحةً للإيصال لا للربط (حالة needs_review).
    UPDATE public.guest_supports
       SET status = 'needs_review', review_reason = _reason, reviewed_at = NULL, updated_at = now()
     WHERE id = _guest;
    RETURN jsonb_build_object('outcome', 'needs_review', 'receipt_no', _g.receipt_no, 'reason', _reason);
  END IF;

  _at := _g.paid_at;
  UPDATE public.guest_supports
     SET claim_deadline = _at + interval '25 days',
         reserved_until = CASE WHEN subscription_status IS DISTINCT FROM 'canceled' THEN _at + interval '39 days' END,
         next_charge_at = _at + interval '1 month',
         updated_at = now()
   WHERE id = _guest;
  -- الرابط يبقى صالحاً للمطالبة طوال الحجز، ثم لربط الدفعة دعماً عامّاً.
  UPDATE public.guest_claim_tokens
     SET expires_at = GREATEST(_at + interval '60 days', now() + interval '30 days')
   WHERE guest_support_id = _guest AND used_at IS NULL;
  RETURN _r || jsonb_build_object('reserved', _g.subscription_status IS DISTINCT FROM 'canceled');
END $fn$;

-- الطابور يسمّي الخصم الزائد بمبلغه ومرجعه: هو ما يُردّ من لوحة المزوّد، لا الشهر الأوّل الذي بجانبه.
CREATE OR REPLACE FUNCTION public.admin_guest_review_queue()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
             'id', g.id, 'status', g.status, 'review_reason', g.review_reason,
             'amount', g.amount, 'currency', g.currency,
             'paid_amount', g.paid_amount, 'paid_currency', g.paid_currency,
             'refunded_amount', g.refunded_amount, 'receipt_no', g.receipt_no,
             'provider', g.provider, 'provider_payment_id', g.provider_payment_id,
             'paid_at', g.paid_at, 'updated_at', g.updated_at, 'country', g.country_code,
             'claimed', g.claimed_by IS NOT NULL,
             'sponsorship_continues', public.guest_sponsorship_continues(g.sponsorship_id),
             'stop_failed', g.sub_stop_state = 'pending' AND g.sub_stop_attempts >= 3,
             'stop_error', CASE WHEN g.sub_stop_attempts >= 3 THEN g.sub_stop_error END,
             'email_hint', CASE WHEN g.payer_email IS NULL THEN NULL
                                ELSE left(g.payer_email, 1) || '•••@' || split_part(g.payer_email, '@', 2) END,
             'extra_charges', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                 'provider', m.provider, 'provider_payment_id', m.provider_payment_id, 'currency', m.currency,
                 'amount', m.amount - COALESCE((SELECT sum(e.amount) FROM public.sponsorship_refund_events e
                                                 WHERE e.provider = m.provider AND e.payment_ref = m.provider_payment_id
                                                   AND e.kind = 'refund' AND e.payment_id IS NULL), 0),
                 'charged_at', m.detail->>'charged_at') ORDER BY m.created_at)
               FROM public.money_issues m WHERE m.kind = 'guest_extra_charge' AND m.status = 'open'
                AND m.detail->>'guest_support_id' = g.id::text), '[]'::jsonb))
           ORDER BY g.updated_at)
      FROM (SELECT * FROM public.guest_supports q
             WHERE reviewed_at IS NULL
               AND (status IN ('needs_review', 'disputed', 'refunded') OR refunded_amount > 0
                    OR (status = 'claimed' AND review_reason IS NOT NULL)
                    OR (sub_stop_state = 'pending' AND sub_stop_attempts >= 3)
                    OR EXISTS (SELECT 1 FROM public.money_issues m WHERE m.kind = 'guest_extra_charge' AND m.status = 'open'
                                AND m.detail->>'guest_support_id' = q.id::text))
             ORDER BY updated_at LIMIT 200) g), '[]'::jsonb);
END $fn$;

DROP FUNCTION public.guest_subscription_event(UUID, TEXT, TEXT);
CREATE FUNCTION public.guest_subscription_event(
  _guest UUID, _state TEXT, _subscription_id TEXT DEFAULT NULL,
  _at TIMESTAMPTZ DEFAULT now(), _effective TIMESTAMPTZ DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.guest_supports; _t TIMESTAMPTZ := COALESCE(_at, now()); _stale BOOLEAN; _r JSONB;
BEGIN
  IF _state IS NULL OR _state NOT IN ('active', 'past_due', 'paused', 'scheduled_cancel', 'canceled') THEN
    RAISE EXCEPTION 'invalid_state';
  END IF;
  PERFORM public.guest_support_lock(_guest);
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
  IF NOT FOUND THEN RAISE EXCEPTION 'guest_not_found'; END IF;
  IF _g.kind <> 'child_monthly' THEN RETURN jsonb_build_object('outcome', 'ignored'); END IF;
  -- حدثٌ أقدم من آخر ما عرفناه وصل متأخّراً: لا يغيّر شيئاً، ولو كان إنهاءً، إلا لاشتراكٍ آخرُ خبره أنه ينتهي أو انتهى.
  _stale := COALESCE(_t < GREATEST(_g.subscription_status_at, _g.paid_at), false)
            AND NOT (_state = 'canceled' AND COALESCE(_g.subscription_status IN ('scheduled_cancel', 'canceled'), false));
  -- بعد المطالبة: حالة الاشتراك للكفالة بقواعدها العادية.
  IF public.guest_event_route(_guest) IS NOT NULL THEN
    IF _state <> 'past_due' THEN
      _r := public.record_provider_subscription_state(_g.sponsorship_id,
        CASE _state WHEN 'canceled' THEN 'cancelled' WHEN 'scheduled_cancel' THEN 'ending'
                    WHEN 'active' THEN 'resumed' ELSE 'paused' END,
        COALESCE(_subscription_id, _g.provider_subscription_id), _at, _effective);
    END IF;
    UPDATE public.guest_supports SET subscription_status = _state, subscription_status_at = _t, updated_at = now()
     WHERE id = _guest AND NOT _stale AND _r->>'reason' IS DISTINCT FROM 'stale';
    RETURN jsonb_build_object('outcome', 'routed', 'sponsorship_id', _g.sponsorship_id);
  END IF;
  IF _stale THEN RETURN jsonb_build_object('outcome', 'ignored', 'reason', 'stale', 'state', _g.subscription_status); END IF;
  -- «جارٍ» و«ينتهي لاحقاً» خبران لا يحييان اشتراكاً انتهى، ولا يسبقان تأكيد الدفع.
  IF _state IN ('active', 'scheduled_cancel')
     AND (_g.paid_at IS NULL OR _g.subscription_status = 'canceled') THEN
    RETURN jsonb_build_object('outcome', 'ignored', 'state', _g.subscription_status);
  END IF;
  UPDATE public.guest_supports
     SET subscription_status = _state, subscription_status_at = GREATEST(subscription_status_at, _t),
         sub_stop_state = CASE WHEN _state IN ('paused', 'canceled') AND sub_stop_state = 'pending' THEN 'done'
                               -- أوقفناه ثم عاد جارياً: لا خصم ثانٍ بلا مطالبة، فيُطلب إيقافه من جديد.
                               WHEN _state = 'active' AND sub_stop_state = 'done' THEN 'pending'
                               ELSE sub_stop_state END,
         -- إلغاءٌ لدى المزوّد قبل المطالبة يفكّ الحجز كما يفكّه إلغاء الضيف. والإلغاء المجدول لا
         -- يفكّه: الشهر المدفوع لم ينتهِ، وله أن يربطه. وإلغاءٌ طلبناه نحن عند مهلة المطالبة لا يفكّه
         -- كذلك: الحجز باقٍ إلى اليوم التاسع والثلاثين، ومن ألغى من عندنا فكّه بنفسه (guest_cancel_monthly).
         reserved_until = CASE WHEN _state = 'canceled' AND claimed_by IS NULL AND sub_stop_state IS NULL THEN NULL
                               ELSE reserved_until END,
         -- تعثّرٌ قبل المطالبة لا يقع (لا تحصيل ثانٍ)؛ إن وصل فإلى الطابور.
         reviewed_at = CASE WHEN _state = 'past_due' THEN NULL ELSE reviewed_at END,
         review_reason = CASE WHEN _state = 'past_due' AND review_reason IS NULL
                              THEN 'past_due_before_claim' ELSE review_reason END,
         status = CASE WHEN _state = 'past_due' AND status = 'paid' THEN 'needs_review' ELSE status END,
         updated_at = now()
   WHERE id = _guest;
  RETURN jsonb_build_object('outcome', 'applied', 'state', _state);
END $fn$;
REVOKE ALL ON FUNCTION public.guest_subscription_event(UUID, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_subscription_event(UUID, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;

-- المطالبة تنقل العميل وموعد الخصم التالي إلى الكفالة: بهما تُفتح صفحة البطاقة ويُوقف الخصم في
-- وقته من أوّل شهر، لا بعد خصمٍ ثانٍ. وبدايةُ الكفالة تُكتب في سجلّ الطفل هنا، يوم بدأت.
CREATE OR REPLACE FUNCTION public.claim_guest_support_core(_token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
DECLARE
  _uid UUID := auth.uid();
  _cross BOOLEAN := false;
  _t public.guest_claim_tokens; _g public.guest_supports;
  _email TEXT; _confirmed TIMESTAMPTZ;
  _sp UUID; _live BOOLEAN; _active BOOLEAN; _pledge UUID;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'auth_required' USING ERRCODE = '42501'; END IF;
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid');
  END IF;
  -- الطفل ثم الكفالة ثم الدعم ثم رمزه: كما يقفلها الدفع والردّ.
  PERFORM public.guest_support_lock((SELECT guest_support_id FROM public.guest_claim_tokens WHERE token_hash = _token_hash));
  SELECT * INTO _t FROM public.guest_claim_tokens WHERE token_hash = _token_hash FOR UPDATE;
  IF FOUND THEN SELECT * INTO _g FROM public.guest_supports WHERE id = _t.guest_support_id; END IF;
  IF NOT FOUND OR _g.kind <> 'child_monthly' THEN
    RETURN public.claim_guest_support_base(_token_hash);
  END IF;

  IF _t.used_at IS NOT NULL OR _g.status = 'claimed' THEN RETURN jsonb_build_object('ok', false, 'code', 'used'); END IF;
  IF _t.expires_at <= now() THEN RETURN jsonb_build_object('ok', false, 'code', 'expired'); END IF;
  IF _t.attempts >= 5 THEN RETURN jsonb_build_object('ok', false, 'code', 'locked'); END IF;
  IF _g.status <> 'paid' OR _g.paid_amount IS NULL OR _g.paid_currency IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_paid');
  END IF;
  SELECT lower(btrim(u.email)), u.email_confirmed_at INTO _email, _confirmed
    FROM auth.users u WHERE u.id = _uid;
  -- الشروط نفسها في المرحلة ٣: كلّ رفضٍ هنا محاولةٌ على الرمز، خمسٌ ثم يُقفل.
  IF _confirmed IS NULL THEN
    UPDATE public.guest_claim_tokens SET attempts = attempts + 1 WHERE token_hash = _token_hash;
    RETURN jsonb_build_object('ok', false, 'code', 'email_unconfirmed');
  END IF;
  -- ربطٌ ببريدٍ مختلف: إثباتٌ تحقّقته `claim_guest_support_cross` في المعاملة نفسها.
  _cross := public.guest_cross_proof_live(_g.id, _uid);
  IF NOT _cross AND (_email IS NULL OR _g.payer_email IS NULL OR _email <> _g.payer_email) THEN
    UPDATE public.guest_claim_tokens SET attempts = attempts + 1 WHERE token_hash = _token_hash;
    RETURN jsonb_build_object('ok', false, 'code', 'email_mismatch');
  END IF;

  -- هل ما زال الطفل محجوزاً لهذا الضيف؟
  _live := COALESCE(_g.reserved_until > now(), false)
           AND public.golden_accepts_new_support(_g.orphan_id)
           AND public.guest_child_free(_g.orphan_id, _g.id);

  IF NOT _live THEN
    -- انتهى الحجز أو سُبق: الدفعة الأولى دعمٌ عامّ لبلد الطفل بما دُفع، والاشتراك موقوف.
    PERFORM set_config('kahatayn.paid_guest_claim', _g.id::text, true);
    INSERT INTO public.support_pledges
      (supporter_id, kind, target_type, country_code, amount, currency, status, note, payer_country)
    VALUES (_uid, 'qualification', 'country', _g.country_code, _g.paid_amount, _g.paid_currency, 'fulfilled',
            'أوّل شهرٍ من كفالةٍ بلا حساب انتهى حجزها، إيصال ' || COALESCE(_g.receipt_no, ''), _g.payer_country)
    RETURNING id INTO _pledge;
    PERFORM set_config('kahatayn.paid_guest_claim', '', true);
    UPDATE public.guest_supports
       SET status = 'claimed', claimed_by = _uid, claimed_at = now(), claim_channel = CASE WHEN _cross THEN 'cross_email' ELSE 'email_otp' END,
           pledge_id = _pledge, reserved_until = NULL, updated_at = now(),
           sub_stop_state = CASE WHEN provider_subscription_id IS NOT NULL
                                  AND COALESCE(subscription_status, 'active') NOT IN ('paused', 'canceled')
                                  AND sub_stop_state IS DISTINCT FROM 'done' THEN 'pending' ELSE sub_stop_state END
     WHERE id = _g.id;
    UPDATE public.guest_claim_tokens SET used_at = now() WHERE guest_support_id = _g.id AND used_at IS NULL;
    PERFORM public.notify(_uid, 'other', 'رُبط دعمك بحساب على كهاتين',
      'تجده وما دفعته في «أثري». إن لم تكن أنت من ربطه فتواصل معنا.', '/dashboard', 'guest_support', _g.id);
    RETURN jsonb_build_object('ok', true, 'code', 'claimed_general', 'pledge_id', _pledge,
                              'receipt_no', _g.receipt_no);
  END IF;

  _active := _g.subscription_status = 'active' AND _g.sub_stop_state IS NULL
             AND _g.claim_deadline > now();
  PERFORM set_config('kahatayn.paid_guest_claim', _g.id::text, true);
  -- دفع بعملةٍ غير عملة حاجة الطفل: يُكتب ما يُقيَّد له بعملته بآخر سعرٍ محفوظ، وما يُحصَّل كما هو، كما تُنشأ كفالة
  -- صاحب الحساب. ولا سعر لها: يبقى المبلغ بعملته ولا يُحسب من حاجة الطفل (`recalc_orphan_funding`).
  INSERT INTO public.sponsorships
    (sponsor_id, orphan_id, type, amount, currency, charge_amount, charge_currency, fx_pair, fx_rate, fx_as_of, fx_source, status,
     started_at, next_charge_at, provider, provider_subscription_id)
  SELECT _uid, _g.orphan_id, 'monthly', COALESCE(q.converted, _g.paid_amount), CASE WHEN q.pair IS NULL THEN _g.paid_currency ELSE o.currency END,
         CASE WHEN q.pair IS NOT NULL THEN _g.paid_amount END, CASE WHEN q.pair IS NOT NULL THEN _g.paid_currency END,
         q.pair, q.rate, q.as_of, q.source,
         CASE WHEN _active THEN 'active' ELSE 'paused' END::public.sponsorship_status,
         _g.paid_at, CASE WHEN _active THEN _g.next_charge_at END,
         -- الموقوفة لا تحمل الاشتراك: لا تحصيل عليها دون اشتراكٍ جديد بموافقة صريحة.
         _g.provider, CASE WHEN _active THEN _g.provider_subscription_id END
    FROM public.orphans o
    LEFT JOIN LATERAL (SELECT f.* FROM public.fx_convert(_g.paid_currency, o.currency, _g.paid_amount) f
                        WHERE o.currency <> _g.paid_currency AND f.converted > 0 AND f.as_of IS NOT NULL AND f.source IS NOT NULL) q ON true
   WHERE o.id = _g.orphan_id
  RETURNING id INTO _sp;
  PERFORM set_config('kahatayn.paid_guest_claim', '', true);
  IF _active AND _g.provider_subscription_id IS NOT NULL THEN
    INSERT INTO public.sponsorship_billing
      (sponsorship_id, provider, customer_id, customer_email_hash, provider_status, provider_status_at,
       provider_status_since, next_charge_on, paid_period_start)
    VALUES (_sp, _g.provider, NULLIF(left(btrim(COALESCE(_g.provider_customer_id, '')), 200), ''),
            public.cc_email_hash(_g.payer_email), 'active', GREATEST(_g.subscription_status_at, _g.paid_at),
            GREATEST(_g.subscription_status_at, _g.paid_at), COALESCE(_g.next_charge_at, _g.paid_at + interval '1 month'), _g.paid_at)
    ON CONFLICT (sponsorship_id) DO NOTHING;
    -- بلا فاعل: الكافل لا يُكشف في سجلّ الطفل.
    INSERT INTO public.timeline_events (orphan_id, actor_id, event_type) VALUES (_g.orphan_id, NULL, 'sponsorship.started');
  END IF;

  UPDATE public.guest_supports
     SET status = 'claimed', claimed_by = _uid, claimed_at = now(), claim_channel = CASE WHEN _cross THEN 'cross_email' ELSE 'email_otp' END,
         sponsorship_id = _sp, updated_at = now(),
         -- الموقوفة: الطفل محفوظٌ لها حتى `reserved_until` ثم يُفكّ (`guest_release_lapsed_resumes`).
         reserved_until = CASE WHEN _active THEN NULL ELSE reserved_until END,
         sub_stop_state = CASE WHEN _active OR provider_subscription_id IS NULL
                                    OR COALESCE(subscription_status, 'active') = 'canceled'
                                    OR sub_stop_state = 'done' THEN sub_stop_state ELSE 'pending' END
   WHERE id = _g.id;
  UPDATE public.guest_claim_tokens SET used_at = now() WHERE guest_support_id = _g.id AND used_at IS NULL;
  PERFORM public.notify(_uid, 'other', 'رُبطت كفالتك بحساب على كهاتين',
    'تجدها وما دفعته في «أثري». إن لم تكن أنت من ربطها فتواصل معنا.', '/dashboard', 'guest_support', _g.id);

  -- اشتراكٌ أُوقف عند المهلة لا يُستأنف تلقائياً: يحتاج موافقة صريحة من الكافل.
  RETURN jsonb_build_object('ok', true, 'code', CASE WHEN _active THEN 'claimed_child' ELSE 'resume_needed' END,
                            'sponsorship_id', _sp, 'receipt_no', _g.receipt_no);
END $fn$;

-- ١١) التحويل اليدوي: شهرُه شهر تاريخ قيده في البنك -------------------------------------------

CREATE OR REPLACE FUNCTION public.confirm_manual_transfer(_sponsorship uuid, _received_amount numeric, _currency text, _value_date date, _bank_reference text, _accept_mismatch boolean DEFAULT false, _note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
DECLARE
  _s        public.sponsorships%ROWTYPE;
  _cur      TEXT := upper(btrim(COALESCE(_currency, '')));
  _ref      TEXT := btrim(COALESCE(_bank_reference, ''));
  _mismatch BOOLEAN;
  _fee_pct  NUMERIC;
  _fee      NUMERIC(12,2);
  _payment  UUID;
  _rec      public.manual_transfer_recordings%ROWTYPE;
  _exp_cur  TEXT;
  _exp_amt  NUMERIC;
  -- يومُ القيد يومُ المنصّة (الرياض). وما قُيّد اليوم بعد منتصف ليلها لا يُكتب له وقتٌ لم يأتِ بعد.
  _on       TIMESTAMPTZ := LEAST(_value_date::timestamp AT TIME ZONE 'UTC', now());
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'confirm_manual_transfer: not authorised' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO _s FROM public.sponsorship_lock(_sponsorship);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'confirm_manual_transfer: no sponsorship %', _sponsorship USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.awaits_manual_transfer(_sponsorship) THEN
    RAISE EXCEPTION 'confirm_manual_transfer: sponsorship is not awaiting a bank transfer (%)', _s.status
      USING ERRCODE = '55000';
  END IF;

  -- لا تفعيل بلا ما وصل فعلاً: المبلغ وعملته وتاريخ القيد والمرجع.
  IF _received_amount IS NULL OR _received_amount <= 0 THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the received amount is required' USING ERRCODE = '22023';
  END IF;
  IF _cur !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the received currency is required' USING ERRCODE = '22023';
  END IF;
  IF _value_date IS NULL OR _value_date > public.cc_local_day(now())
     OR _value_date < (_s.created_at AT TIME ZONE 'UTC')::date - 7 THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the value date must fall between the pledge and today'
      USING ERRCODE = '22023';
  END IF;
  IF length(_ref) < 3 THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the bank reference is required' USING ERRCODE = '22023';
  END IF;
  -- المتوقَّع ما اتُّفق على دفعه، كما في الخصم بالبطاقة: للكفالة عملةُ مالٍ واحدة في كلّ دفعاتها.
  _exp_cur := COALESCE(_s.charge_currency, _s.currency);
  _exp_amt := COALESCE(_s.charge_amount, _s.amount);
  -- عملةٌ أخرى ليست «فرقاً»: هي تحويلٌ لا يُقيَّد على هذه الكفالة.
  IF _cur <> _exp_cur THEN
    RAISE EXCEPTION 'confirm_manual_transfer: received % but the sponsorship is in %', _cur, _exp_cur
      USING ERRCODE = '22023';
  END IF;
  _mismatch := _received_amount <> _exp_amt;
  IF _mismatch AND (NOT COALESCE(_accept_mismatch, false) OR length(btrim(COALESCE(_note, ''))) < 3) THEN
    RAISE EXCEPTION 'confirm_manual_transfer: received % but expected % — confirm the difference with a note',
      _received_amount, _exp_amt USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.manual_transfer_reconciliations
              WHERE lower(btrim(bank_reference)) = lower(_ref)) THEN
    RAISE EXCEPTION 'confirm_manual_transfer: bank reference % is already reconciled', _ref
      USING ERRCODE = '23505';
  END IF;

  -- شخصان لا شخص (LB-TRANSFER): الأوّل يُسجّل ما في كشف البنك، والثاني
  -- يؤكّد بالقيم نفسها. المدير ليس مستثنى: من سجّل لا يؤكّد.
  SELECT * INTO _rec FROM public.manual_transfer_recordings
   WHERE sponsorship_id = _sponsorship FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.manual_transfer_recordings
      (sponsorship_id, received_amount, currency, value_date, bank_reference,
       accept_mismatch, note, recorded_by)
    VALUES (_sponsorship, _received_amount, _cur, _value_date, _ref,
            COALESCE(_accept_mismatch, false), NULLIF(btrim(COALESCE(_note, '')), ''), auth.uid());
    PERFORM public.write_audit('payment.manual_recorded', 'sponsorship', _sponsorship,
      jsonb_build_object('received', _received_amount, 'currency', _cur,
                         'value_date', _value_date, 'bank_reference', _ref,
                         'mismatch', _mismatch, 'note', _note));
    RETURN jsonb_build_object('state', 'recorded', 'mismatch', _mismatch);
  END IF;
  IF _rec.recorded_by IS NOT DISTINCT FROM auth.uid() OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the recorder cannot confirm their own transfer'
      USING ERRCODE = '42501', HINT = 'second_approver_required';
  END IF;
  IF _rec.received_amount <> _received_amount OR _rec.currency <> _cur
     OR _rec.value_date <> _value_date OR lower(_rec.bank_reference) <> lower(_ref) THEN
    RAISE EXCEPTION 'confirm_manual_transfer: the confirmation does not match the recorded transfer'
      USING ERRCODE = '22000';
  END IF;

  SELECT fee_percent INTO _fee_pct FROM public.platform_settings WHERE id;
  _fee := round(_received_amount * COALESCE(_fee_pct, 0) / 100, 2);

  -- الدفعة المعلّقة التي أنشأها «ادفع بتحويل» تصير هي المدفوعة.
  SELECT id INTO _payment FROM public.sponsorship_payments
   WHERE sponsorship_id = _sponsorship AND status = 'pending'
     AND COALESCE(provider, 'manual') = 'manual'
   ORDER BY created_at DESC LIMIT 1;

  IF _payment IS NOT NULL THEN
    UPDATE public.sponsorship_payments
       SET status = 'paid', amount = _received_amount, currency = _cur, provider = 'manual',
           provider_ref = _ref, fee_amount = _fee, net_amount = _received_amount - _fee,
           paid_at = _on,
           period_start = date_trunc('month', _value_date::timestamp)::date
     WHERE id = _payment;
  ELSE
    INSERT INTO public.sponsorship_payments
      (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_ref,
       fee_amount, net_amount, paid_at, period_start)
    VALUES (_sponsorship, _s.sponsor_id, _received_amount, _cur, 'paid', 'manual', _ref,
            _fee, _received_amount - _fee, _on,
            date_trunc('month', _value_date::timestamp)::date)
    RETURNING id INTO _payment;
  END IF;

  IF _s.charge_currency IS NOT NULL THEN
    UPDATE public.sponsorship_payments
       SET credited_amount = trunc(_received_amount * _s.amount / _s.charge_amount, 2), credited_currency = _s.currency,
           fx_pair = _s.fx_pair, fx_rate = _s.fx_rate, fx_as_of = _s.fx_as_of, fx_source = _s.fx_source
     WHERE id = _payment;
  END IF;

  UPDATE public.sponsorships
     SET status = 'active', provider = 'manual', started_at = _on
   WHERE id = _sponsorship;

  INSERT INTO public.manual_transfer_reconciliations
    (sponsorship_id, payment_id, expected_amount, received_amount, currency, value_date,
     bank_reference, amount_mismatch, note, confirmed_by, recorded_by)
  VALUES (_sponsorship, _payment, _exp_amt, _received_amount, _cur, _value_date, _ref,
          _mismatch, COALESCE(NULLIF(btrim(COALESCE(_note, '')), ''), _rec.note), auth.uid(),
          _rec.recorded_by);

  DELETE FROM public.manual_transfer_recordings WHERE sponsorship_id = _sponsorship;

  PERFORM public.write_audit('payment.manual_confirmed', 'sponsorship', _sponsorship,
    jsonb_build_object('payment', _payment, 'expected', _exp_amt, 'received', _received_amount,
                       'currency', _cur, 'value_date', _value_date, 'bank_reference', _ref,
                       'mismatch', _mismatch, 'note', _note, 'recorded_by', _rec.recorded_by));

  PERFORM public.announce_payment(_sponsorship, true, _received_amount, _cur);

  RETURN jsonb_build_object('state', 'confirmed', 'payment_id', _payment, 'mismatch', _mismatch);
END $fn$;

-- وما يقرؤه المدير عن الكفالة هو ما تنتظره القاعدة: ما يدفعه صاحبها بعملته، لا مبلغ حاجة الطفل بعملتها. نموذج التأكيد يرسل
-- العملة التي قرأها، فلو قرأ عملة الحاجة لم يُؤكَّد تحويلٌ صحيح.
DO $patch$
DECLARE _r RECORD; _def TEXT;
BEGIN
  FOR _r IN SELECT * FROM (VALUES
    ('public.admin_transfer_context(uuid)', $a$'amount', s.amount, 'currency', s.currency,$a$,
       -- `recorded`: أسجّله أحدٌ قبلُ، ومن: القارئ أم غيره. ولا تُقال قيمُه للثاني: يقرؤها هو من كشف البنك.
       $b$'amount', COALESCE(s.charge_amount, s.amount), 'currency', COALESCE(s.charge_currency, s.currency),
          'recorded', (SELECT CASE WHEN r.recorded_by = auth.uid() THEN 'mine' ELSE 'other' END
                         FROM public.manual_transfer_recordings r WHERE r.sponsorship_id = s.id),$b$),
    ('public.admin_decision_inbox()', $a$'تحويل بنكي · ' || s.amount::text || ' ' || s.currency$a$,
       $b$'تحويل بنكي · ' || COALESCE(s.charge_amount, s.amount)::text || ' ' || COALESCE(s.charge_currency, s.currency)$b$),
    -- منازعةٌ قديمة دفع صاحبها بعدها: لم تُنهِ شيئاً، فلا يُقال إنها أنهت. واشتراكٌ ثانٍ يُسمّى بمعرّفه: هو وحده ما يُلغى.
    ('public.admin_decision_inbox()', $a$' · أُنهيت الكفالة وأُوقف التحصيل؛ إن كسبتموها فسجّلوا ذلك'$a$,
       $b$CASE WHEN m.detail ? 'paid_since' THEN ' · دفع صاحبها بعدها، فالكفالة باقية والخصم مستمر؛ إن كسبتموها فسجّلوا ذلك'
                             ELSE ' · أُنهيت الكفالة وأُوقف التحصيل؛ إن كسبتموها فسجّلوا ذلك' END$b$),
    ('public.admin_decision_inbox()', $a$ELSE 'تعذّر إلغاء الاشتراك لدى المزوّد · أُلغِه من لوحته'$a$,
       $b$WHEN 'second_subscription' THEN 'اشتراكٌ ثانٍ يخصم للكفالة نفسها · ' || COALESCE(m.amount::text || ' ' || m.currency, '')
                   || ' · ألغوه وحده من لوحة المزوّد · ' || m.provider_payment_id
                 ELSE 'تعذّر إلغاء الاشتراك لدى المزوّد · أُلغِه من لوحته'$b$),
    ('public.admin_search(text,integer)', $a$'status', sp.status, 'amount', sp.amount, 'currency', sp.currency,$a$,
       $b$'status', sp.status, 'amount', COALESCE(sp.charge_amount, sp.amount), 'currency', COALESCE(sp.charge_currency, sp.currency),$b$),
    ('public.admin_search(text,integer)', $a$'amount', sp.amount,
                                'currency', sp.currency,$a$,
       $b$'amount', COALESCE(sp.charge_amount, sp.amount),
                                'currency', COALESCE(sp.charge_currency, sp.currency),$b$),
    ('public.admin_export(text)', $a$'type', s.type, 'amount', s.amount, 'currency', s.currency,$a$,
       $b$'type', s.type, 'amount', COALESCE(s.charge_amount, s.amount), 'currency', COALESCE(s.charge_currency, s.currency),$b$),
    ('public.admin_records(text,text,text,integer,integer)', $a$s.type::text AS type, s.amount, s.currency,$a$,
       $b$s.type::text AS type, COALESCE(s.charge_amount, s.amount) AS amount, COALESCE(s.charge_currency, s.currency) AS currency,$b$),
    -- وفي قائمة الدعم بلا حساب: ما هو قيد المراجعة لا يحجز طفلاً، ولو بقي موعد حجزه مكتوباً.
    ('public.admin_guest_row(public.guest_supports)', $a$'reserved_until', _g.reserved_until,$a$,
       $b$'reserved_until', CASE WHEN _g.status <> 'needs_review' THEN _g.reserved_until END,$b$)
  ) v(fn, old, new) LOOP
    _def := pg_get_functiondef(_r.fn::regprocedure);
    IF length(_def) - length(replace(_def, _r.old, '')) <> length(_r.old) THEN RAISE EXCEPTION 'patch failed: %', _r.fn; END IF;
    EXECUTE replace(_def, _r.old, _r.new);
  END LOOP;
END $patch$;

-- ١٢) البريد: لأيّ حدثٍ هذا الإشعار، ليُكتب بلغة قارئه لا بنوعه العامّ ---------------------------------

DROP FUNCTION public.claim_email_batch(INTEGER, INTEGER, INTEGER);
CREATE FUNCTION public.claim_email_batch(_limit integer DEFAULT 25, _lease_seconds integer DEFAULT 300, _max_attempts integer DEFAULT 5)
 RETURNS TABLE(id uuid, recipient text, kind notification_kind, title text, body text, link text, unsubscribe_token uuid, attempts integer, locale text, guest_support_id uuid, entity text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $fn$
BEGIN
  PERFORM public.sweep_email_outbox();
  PERFORM public.cc_gate_pending();

  RETURN QUERY
  WITH candidate AS (
    SELECT n.id
      FROM public.notifications n
     WHERE n.email_state = 'pending'
       AND n.email_attempts < _max_attempts
       AND (n.email_claimed_at IS NULL
            OR n.email_claimed_at < now() - make_interval(secs => _lease_seconds))
     ORDER BY n.created_at
     FOR UPDATE SKIP LOCKED
     LIMIT GREATEST(_limit, 0)
  ),
  claimed AS (
    UPDATE public.notifications n
       SET email_claimed_at = now(),
           email_attempts = n.email_attempts + 1
      FROM candidate c
     WHERE n.id = c.id
    RETURNING n.id, n.user_id, n.recipient_email, n.recipient_locale,
              n.kind, n.title, n.body, n.link, n.email_attempts, n.entity, n.entity_id
  )
  SELECT cl.id,
         COALESCE(u.email::text, cl.recipient_email),
         cl.kind,
         cl.title,
         cl.body,
         cl.link,
         CASE WHEN cl.user_id IS NOT NULL THEN public.cc_unsubscribe_mint(cl.user_id) END,
         cl.email_attempts::INTEGER,
         CASE WHEN COALESCE(u.raw_user_meta_data->>'locale', cl.recipient_locale) = 'en'
              THEN 'en' ELSE 'ar' END,
         CASE WHEN cl.user_id IS NULL AND cl.entity = 'guest_support' THEN cl.entity_id END,
         cl.entity
    FROM claimed cl
    LEFT JOIN auth.users u ON u.id = cl.user_id
    LEFT JOIN public.notification_prefs p ON p.user_id = cl.user_id
   WHERE (cl.user_id IS NOT NULL AND u.email IS NOT NULL AND p.user_id IS NOT NULL)
      OR (cl.user_id IS NULL AND cl.recipient_email IS NOT NULL);
END $fn$;
REVOKE ALL ON FUNCTION public.claim_email_batch(INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_batch(INTEGER, INTEGER, INTEGER) TO service_role;

-- ٦) يوم السعر يوم الرياض ------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_fx_rate(_base text, _quote text, _rate numeric, _as_of date, _source text, _indicative boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _id UUID; _b TEXT := upper(btrim(COALESCE(_base, ''))); _q TEXT := upper(btrim(COALESCE(_quote, '')));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_set_fx_rate: not authorised' USING ERRCODE = '42501';
  END IF;
  IF _as_of IS NULL OR _as_of > public.transfer_today() THEN
    RAISE EXCEPTION 'admin_set_fx_rate: as_of must not be in the future' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.fx_rates (base, quote, rate, as_of, source, indicative, created_by)
  VALUES (_b, _q, _rate, _as_of, btrim(_source), COALESCE(_indicative, false), auth.uid())
  RETURNING id INTO _id;
  PERFORM public.write_audit('fx_rate.set', 'fx_rate', _id,
    jsonb_build_object('pair', _b || '/' || _q, 'rate', _rate, 'as_of', _as_of,
                       'source', btrim(_source), 'indicative', COALESCE(_indicative, false)));
  RETURN _id;
END $fn$;
-- وما كُتب بيوم الرياض يُحسب به في الحال، لا بعد أن يبلغه يوم الخادم.
CREATE OR REPLACE FUNCTION public.admin_fx_firm(_from TEXT, _to TEXT)
RETURNS TABLE (rate NUMERIC, inverse BOOLEAN, as_of DATE, source TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
  SELECT 1::numeric, false, NULL::date, NULL::text
   WHERE upper(btrim(_from)) = upper(btrim(_to))
  UNION ALL
  (SELECT r.rate, r.base <> upper(btrim(_from)), r.as_of, r.source
     FROM public.fx_rates r
    WHERE upper(btrim(_from)) <> upper(btrim(_to))
      AND NOT r.indicative
      AND r.as_of <= public.cc_local_day(now())
      AND ((r.base = upper(btrim(_from)) AND r.quote = upper(btrim(_to)))
        OR (r.base = upper(btrim(_to)) AND r.quote = upper(btrim(_from))))
    ORDER BY r.as_of DESC, r.created_at DESC
    LIMIT 1);
$fn$;

-- ١٣) حدثٌ سُجّل بتوقيعه ولم يُطبَّق ----------------------------------------------------------------------
-- المزوّد يعيد إرسال ما فشل ساعاتٍ ثم يسكت، ومالُه خُصم. فالمطابقة تعيد كلّ ساعةٍ تطبيق ما بقي بلا `processed_at` من حمولته
-- المحفوظة، بالمعالج نفسه: وما سبق تطبيقه لا أثر لإعادته. وما فشل ثانيةً بندٌ لمدير، ويُعاد حتى يُطبَّق أو يُغلقه بيده.
CREATE INDEX idx_payment_events_waiting ON public.payment_events (created_at) WHERE processed_at IS NULL;

-- ما لم يُجرَّب هنا أوّلاً: مئةُ حدثٍ لا يُطبَّق أبداً لا تحجب حدثاً يُطبَّق. ثم الردود، فالخصوم، فما بقي، والأقدم أوّلاً في كلٍّ:
-- ردٌّ عُرف قبل خصمه يُقال وحده، فلا يُبشَّر صاحبه بمالٍ رُدّ. والمنازعة والإيقاف والإلغاء بعد الخصوم كلّها: يُحكم فيها بآخر
-- شهرٍ دُفع، وخبرُه قد ينتظر معها. وما عدا ذلك تحكم فيه أوقات الأخبار لا ترتيب إعادتها.
-- وما حفظه الإصدار السابق بنداً حين لم يجد دفعته (`refund_unmatched` و`dispute_unmatched` بلا وقت، وبمعرّف الطلب والدفعةُ بمعاملتها)
-- لم يُطبَّق قطّ: يعود خبرُه إلى الانتظار ويُغلق البند، فيُطبَّق كغيره بوقته ومعاملته. وما يحفظه هذا الإصدار يحمل وقته فلا يعود.
CREATE FUNCTION public.payment_events_waiting(_limit INTEGER DEFAULT 100)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _m public.money_issues; _old UUID[];
BEGIN
  FOR _m IN SELECT * FROM public.money_issues m WHERE m.kind IN ('refund_unmatched', 'dispute_unmatched') AND m.status = 'open'
               AND EXISTS (SELECT 1 FROM jsonb_array_elements(public.money_issue_events(m)) x WHERE x->>'at' IS NULL) FOR UPDATE LOOP
    _old := ARRAY(SELECT e.id FROM public.payment_events e WHERE e.provider = _m.provider AND e.signature_verified
                   AND e.provider_event_id IN (SELECT x->>'event_id' FROM jsonb_array_elements(public.money_issue_events(_m)) x));
    CONTINUE WHEN cardinality(_old) < jsonb_array_length(public.money_issue_events(_m));
    -- معرّفُ ردّه كُتب كأنه طُبّق: يبقى إن طُبّق فعلاً بحدثٍ آخر، فلا يُردّ الواحد مرّتين.
    DELETE FROM public.provider_refund_keys k USING public.payment_events e
     WHERE e.id = ANY (_old) AND k.provider = e.provider AND k.refund_key = e.payload #>> '{object,id}'
       AND NOT EXISTS (SELECT 1 FROM public.sponsorship_refund_events r
                         JOIN public.payment_events o ON o.provider = r.provider AND o.provider_event_id = r.provider_event_id
                        WHERE r.provider = k.provider AND o.payload #>> '{object,id}' = k.refund_key);
    UPDATE public.payment_events SET processed_at = NULL, error = 'حُفظ بنداً ولم يُطبَّق، فيُعاد' WHERE id = ANY (_old);
    UPDATE public.money_issues SET status = 'resolved', resolved_at = now(), resolution_note = 'أُعيد خبره ليُطبَّق على دفعته' WHERE id = _m.id;
  END LOOP;
  -- وما وصل بعد محو صاحبه تُمحى حمولتُه قبل أن يُعاد.
  PERFORM public.payment_events_forget(now() - interval '7 days');
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', q.id, 'provider', q.provider, 'payload', q.payload, 'received_at', q.created_at)
                            ORDER BY q.tried, q.rank, q.created_at, q.id), '[]'::jsonb)
    FROM (SELECT e.id, e.provider, e.payload, e.created_at, m.id IS NOT NULL AS tried,
                 CASE WHEN e.event_type = 'payment.refunded' THEN 0
                      WHEN e.event_type IN ('payment.succeeded', 'subscription.charged') THEN 1 ELSE 2 END AS rank
            FROM public.payment_events e
            LEFT JOIN public.money_issues m ON m.kind = 'event_unapplied' AND m.provider = e.provider AND m.provider_event_id = e.provider_event_id
           WHERE e.processed_at IS NULL AND e.signature_verified AND e.created_at < now() - interval '10 minutes'
             AND m.status IS DISTINCT FROM 'resolved'
           ORDER BY tried, rank, e.created_at, e.id LIMIT LEAST(GREATEST(COALESCE(_limit, 100), 1), 500)) q);
END $fn$;

-- نتيجة الإعادة. والبند لا يحمل نصّ الخطأ ولا الحمولة: فيها بريد الدافع، وهما في `payment_events` لمن يبحث.
CREATE FUNCTION public.payment_event_replayed(_event UUID, _error TEXT DEFAULT NULL, _amount NUMERIC DEFAULT NULL, _currency TEXT DEFAULT NULL, _payment_ref TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _e public.payment_events%ROWTYPE;
BEGIN
  SELECT * INTO _e FROM public.payment_events WHERE id = _event AND processed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE public.payment_events SET processed_at = CASE WHEN _error IS NULL THEN now() END, error = left(_error, 1000) WHERE id = _event;
  IF _error IS NULL OR EXISTS (SELECT 1 FROM public.money_issues m WHERE m.kind = 'event_unapplied' AND m.provider = _e.provider
                                 AND m.provider_event_id = _e.provider_event_id) THEN RETURN; END IF;
  INSERT INTO public.money_issues (kind, sponsorship_id, amount, currency, provider, provider_event_id, detail)
  -- مبلغٌ لا يسعه عمود المال من حمولةٍ معطوبة: البند يُفتح بلا مبلغ، ولا يوقف ما بعده.
  VALUES ('event_unapplied', _e.sponsorship_id, CASE WHEN abs(_amount) < 1e10 THEN _amount END, upper(NULLIF(btrim(_currency), '')), _e.provider, _e.provider_event_id,
          jsonb_strip_nulls(jsonb_build_object('event_type', _e.event_type, 'payment_ref', NULLIF(btrim(_payment_ref), ''), 'received_on', public.cc_local_day(_e.created_at))));
END $fn$;

-- طُبّق أخيراً، بالإعادة هنا أو بإعادة المزوّد نفسه: يُغلق بندُه.
CREATE FUNCTION public.payment_event_applied() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  UPDATE public.money_issues SET status = 'resolved', resolved_at = now(), resolution_note = 'طُبّق حدث المزوّد'
   WHERE kind = 'event_unapplied' AND provider = NEW.provider AND provider_event_id = NEW.provider_event_id AND status = 'open';
  RETURN NULL;
END $fn$;
CREATE TRIGGER payment_event_applied AFTER UPDATE OF processed_at ON public.payment_events
  FOR EACH ROW WHEN (NEW.processed_at IS NOT NULL AND OLD.processed_at IS NULL) EXECUTE FUNCTION public.payment_event_applied();
REVOKE ALL ON FUNCTION public.payment_events_waiting(INTEGER), public.payment_event_replayed(UUID, TEXT, NUMERIC, TEXT, TEXT),
  public.payment_event_applied() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_events_waiting(INTEGER), public.payment_event_replayed(UUID, TEXT, NUMERIC, TEXT, TEXT) TO service_role;

-- خبرُ الردّ لمن ربط الدعم بحسابه، بأيّ طريقٍ ربطه: برمز البريد أو ببريدٍ آخر كمن دفع وهو داخلٌ حسابه.
-- كان لا يصل إلا الأخير، فيُردّ لغيره جزءٌ من شهره الأوّل ولا يقول له حسابه شيئاً.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.account_refund_notice(public.guest_supports, numeric)'::regprocedure);
        _at TEXT := $a$CASE WHEN _g.claim_channel = 'account' THEN _g.claimed_by
                    WHEN _g.claimed_by IS NULL THEN _g.started_by END$a$;
BEGIN
  IF length(_def) - length(replace(_def, _at, '')) <> length(_at) THEN RAISE EXCEPTION 'patch failed: account_refund_notice'; END IF;
  EXECUTE replace(_def, _at, 'COALESCE(_g.claimed_by, _g.started_by)');
END $patch$;
