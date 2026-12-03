-- =====================================================================
-- قراءات الإدارة لدعم الضيف وطابور البريد (للاطّلاع فقط، `is_admin` في كلّ دالّة)
--
-- ١) `admin_notifications_queue`: عدد الرسائل لكلّ حالة، والمحجوز أثناء حجب
--    البريد، وآخر الإخفاقات بلا عنوانٍ ولا نصّ، والبريد مقنّع.
-- ٢) `guest_review_log` (إلحاقٌ فقط) و`guest_refund_events` (إلحاقٌ فقط):
--    كلّ إقرارٍ بملاحظته، وكلّ حدث ردّ بمبلغه، فلا يضيع السجلّ حين يعيد حدثٌ
--    ماليّ جديد البند إلى الطابور. `admin_guest_review_history` يقرؤهما.
-- ٣) `admin_guest_unclaimed`: الدعم المدفوع غير المربوط بمهلة الربط ومدّة
--    الحفظ وحالة إيقاف الاشتراك.
-- ٤) `admin_guest_receipt_search`: بحثٌ برقم الإيصال (G-).
-- لا تُعيد أيٌّ منها هويّة طفل: لا معرّف ولا اسم ولا صورة.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.mask_email(_e TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT CASE WHEN _e IS NULL OR position('@' IN _e) = 0 THEN NULL
              ELSE left(_e, 1) || '•••@' || split_part(_e, '@', 2) END
$fn$;
REVOKE ALL ON FUNCTION public.mask_email(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mask_email(TEXT) TO authenticated, service_role;

-- ---------------------------------------------------------------------
-- ١) طابور البريد
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_notifications_queue()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _held BOOLEAN;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
  RETURN jsonb_build_object(
    'email_on_hold', COALESCE(_held, true),
    'counts', COALESCE((SELECT jsonb_object_agg(s, c) FROM (
        SELECT email_state::text AS s, count(*) AS c FROM public.notifications GROUP BY 1) x),
      '{}'::jsonb),
    'held', CASE WHEN COALESCE(_held, true)
                 THEN (SELECT count(*) FROM public.notifications WHERE email_state = 'pending')
                 ELSE 0 END,
    'oldest_pending', (SELECT min(created_at) FROM public.notifications WHERE email_state = 'pending'),
    'failures', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', f.id, 'kind', f.kind, 'guest_mail', f.guest_mail, 'entity', f.entity,
        'attempts', f.email_attempts, 'error', left(f.email_error, 200),
        'created_at', f.created_at,
        'recipient_hint', public.mask_email(COALESCE(f.recipient_email,
                             (SELECT u.email FROM auth.users u WHERE u.id = f.user_id))))
        ORDER BY f.created_at DESC)
      FROM (SELECT * FROM public.notifications WHERE email_state = 'failed'
             ORDER BY created_at DESC LIMIT 50) f), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_notifications_queue() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_notifications_queue() TO authenticated;

-- ---------------------------------------------------------------------
-- ٢) سجلّا الإقرار والردّ (إلحاقٌ فقط، بلا قراءةٍ مباشرة)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.guest_review_log (
  id BIGSERIAL PRIMARY KEY,
  guest_id UUID NOT NULL REFERENCES public.guest_supports(id) ON DELETE CASCADE,
  reviewed_at TIMESTAMPTZ NOT NULL,
  reviewed_by UUID,
  note TEXT,
  status TEXT NOT NULL,
  review_reason TEXT,
  refunded_amount NUMERIC(12, 2) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_guest_review_log_at ON public.guest_review_log(reviewed_at DESC, id DESC);
CREATE TABLE IF NOT EXISTS public.guest_refund_events (
  id BIGSERIAL PRIMARY KEY,
  guest_id UUID NOT NULL REFERENCES public.guest_supports(id) ON DELETE CASCADE,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  refunded_total NUMERIC(12, 2) NOT NULL,
  full_refund BOOLEAN NOT NULL,
  backfilled BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_guest_refund_events_guest ON public.guest_refund_events(guest_id, at);
ALTER TABLE public.guest_review_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_refund_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guest_review_log, public.guest_refund_events FROM PUBLIC, anon, authenticated;
REVOKE UPDATE, DELETE, TRUNCATE ON public.guest_review_log, public.guest_refund_events FROM service_role;
GRANT SELECT, INSERT ON public.guest_review_log, public.guest_refund_events TO service_role;

CREATE OR REPLACE FUNCTION public.guest_log_append_only()
RETURNS TRIGGER LANGUAGE plpgsql AS $fn$
BEGIN RAISE EXCEPTION 'append_only' USING ERRCODE = '42501'; END $fn$;
DROP TRIGGER IF EXISTS trg_guest_review_log_ro ON public.guest_review_log;
CREATE TRIGGER trg_guest_review_log_ro BEFORE UPDATE OR DELETE ON public.guest_review_log
  FOR EACH ROW EXECUTE FUNCTION public.guest_log_append_only();
DROP TRIGGER IF EXISTS trg_guest_refund_events_ro ON public.guest_refund_events;
CREATE TRIGGER trg_guest_refund_events_ro BEFORE UPDATE OR DELETE ON public.guest_refund_events
  FOR EACH ROW EXECUTE FUNCTION public.guest_log_append_only();

CREATE OR REPLACE FUNCTION public.guest_supports_history_trg()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NEW.reviewed_at IS NOT NULL AND NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN
    INSERT INTO public.guest_review_log
      (guest_id, reviewed_at, reviewed_by, note, status, review_reason, refunded_amount)
    VALUES (NEW.id, NEW.reviewed_at, NEW.reviewed_by, NEW.review_note, NEW.status,
            NEW.review_reason, NEW.refunded_amount);
  END IF;
  IF NEW.refunded_amount > OLD.refunded_amount
     OR (NEW.status = 'refunded' AND OLD.status IS DISTINCT FROM 'refunded') THEN
    INSERT INTO public.guest_refund_events (guest_id, refunded_total, full_refund)
    VALUES (NEW.id, NEW.refunded_amount, NEW.status = 'refunded');
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guest_supports_history_trg() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guest_supports_history ON public.guest_supports;
CREATE TRIGGER trg_guest_supports_history AFTER UPDATE ON public.guest_supports
  FOR EACH ROW EXECUTE FUNCTION public.guest_supports_history_trg();

-- ما سبق هذه الهجرة: إقرارٌ واحد وحالة ردٍّ واحدة لكلّ دعم، معلَّمةً بأنّها منقولة.
INSERT INTO public.guest_review_log (guest_id, reviewed_at, reviewed_by, note, status, review_reason, refunded_amount)
SELECT id, reviewed_at, reviewed_by, review_note, status, review_reason, refunded_amount
  FROM public.guest_supports g
 WHERE reviewed_at IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.guest_review_log l WHERE l.guest_id = g.id);
INSERT INTO public.guest_refund_events (guest_id, at, refunded_total, full_refund, backfilled)
SELECT id, updated_at, refunded_amount, status = 'refunded', true
  FROM public.guest_supports g
 WHERE (refunded_amount > 0 OR status = 'refunded')
   AND NOT EXISTS (SELECT 1 FROM public.guest_refund_events e WHERE e.guest_id = g.id);

-- صفّ دعمٍ آمنٌ للإدارة: بلا طفلٍ ولا بريدٍ كامل
CREATE OR REPLACE FUNCTION public.admin_guest_row(_g public.guest_supports)
RETURNS JSONB LANGUAGE sql STABLE SET search_path = public AS $fn$
  SELECT jsonb_build_object(
    'id', _g.id, 'receipt_no', _g.receipt_no, 'kind', _g.kind, 'status', _g.status,
    'review_reason', _g.review_reason, 'amount', _g.amount, 'currency', _g.currency,
    'paid_amount', _g.paid_amount, 'paid_currency', _g.paid_currency,
    'refunded_amount', _g.refunded_amount, 'country', _g.country_code, 'recurring', _g.recurring,
    'provider', _g.provider, 'paid_at', _g.paid_at, 'created_at', _g.created_at,
    'claimed', _g.claimed_by IS NOT NULL, 'claimed_at', _g.claimed_at,
    'claim_deadline', _g.claim_deadline, 'reserved_until', _g.reserved_until,
    'subscription_status', _g.subscription_status, 'sub_stop_state', _g.sub_stop_state,
    'sub_stop_attempts', _g.sub_stop_attempts,
    'reviewed_at', _g.reviewed_at, 'email_hint', public.mask_email(_g.payer_email))
$fn$;
REVOKE ALL ON FUNCTION public.admin_guest_row(public.guest_supports) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_guest_review_history(_before TIMESTAMPTZ DEFAULT NULL, _limit INTEGER DEFAULT 50)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
             'log_id', l.id, 'reviewed_at', l.reviewed_at, 'note', l.note,
             'status_at_review', l.status, 'reason_at_review', l.review_reason,
             'refunded_at_review', l.refunded_amount,
             'reviewer_hint', public.mask_email((SELECT u.email FROM auth.users u WHERE u.id = l.reviewed_by)),
             'support', public.admin_guest_row(g),
             'refunds', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                 'at', e.at, 'refunded_total', e.refunded_total, 'full', e.full_refund,
                 'backfilled', e.backfilled) ORDER BY e.at, e.id)
               FROM public.guest_refund_events e WHERE e.guest_id = l.guest_id), '[]'::jsonb))
           ORDER BY l.reviewed_at DESC, l.id DESC)
      FROM (SELECT * FROM public.guest_review_log
             WHERE _before IS NULL OR reviewed_at < _before
             ORDER BY reviewed_at DESC, id DESC LIMIT LEAST(GREATEST(COALESCE(_limit, 50), 1), 200)) l
      JOIN public.guest_supports g ON g.id = l.guest_id), '[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_guest_review_history(TIMESTAMPTZ, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_guest_review_history(TIMESTAMPTZ, INTEGER) TO authenticated;

-- ---------------------------------------------------------------------
-- ٣) مدفوعٌ غير مربوط
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_guest_unclaimed(_limit INTEGER DEFAULT 200)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(public.admin_guest_row(g) ORDER BY g.claim_deadline NULLS LAST, g.paid_at)
      FROM (SELECT * FROM public.guest_supports
             WHERE claimed_by IS NULL AND status IN ('paid', 'past_due')
             ORDER BY claim_deadline NULLS LAST, paid_at
             LIMIT LEAST(GREATEST(COALESCE(_limit, 200), 1), 500)) g), '[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_guest_unclaimed(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_guest_unclaimed(INTEGER) TO authenticated;

-- ---------------------------------------------------------------------
-- ٤) بحثٌ برقم الإيصال
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_guest_receipt_search(_q TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _p TEXT := upper(btrim(COALESCE(_q, '')));
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF _p !~ '^G-[0-9A-Z-]{2,40}$' THEN RAISE EXCEPTION 'invalid_receipt' USING ERRCODE = '22023'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(public.admin_guest_row(g) ORDER BY g.receipt_no)
      FROM (SELECT * FROM public.guest_supports
             WHERE receipt_no LIKE replace(replace(_p, '_', '\_'), '%', '\%') || '%'
             ORDER BY receipt_no LIMIT 20) g), '[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_guest_receipt_search(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_guest_receipt_search(TEXT) TO authenticated;
