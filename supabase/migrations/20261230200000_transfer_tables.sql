-- تحويل جهة الرعاية دفعةً دفعة (المرحلة ١) — الجداول وحدها.
-- Bank transfer to the care organisation, payment by payment: tables only.
--
--  * `disbursements` لا يقرؤه ولا يكتبه أيّ عميل: كلّ صفٍّ فيه تكتبه دالّة تسجيل
--    التحويل، ومعه كفالته ودفعته وتحويله. ولا صفّ بلا تحويل، فلا مسار قديم.
--  * الإعداد: ثلاث مجموعات أسماءٍ لا تتقاطع، ومرجع حساب الجهة، وسياسة الرسوم.
--  * الإثبات المالي: ما أودعه المزوّد فعلاً (`payment_settlements`)، لا التقدير.
--  * الإيصالات في خزنةٍ خاصّة بلا أيّ سياسةٍ لعميل.

-- المنتج لم يكتب في هذا الجدول قطّ. إن وُجد فيه صفٌّ فقد كُتب من خارجه، فلا نخمّن معناه.
DROP POLICY IF EXISTS disb_read ON public.disbursements;
DROP POLICY IF EXISTS disb_write_admin ON public.disbursements;
REVOKE ALL ON public.disbursements FROM PUBLIC, anon, authenticated;
DO $$
DECLARE _n BIGINT;
BEGIN
  LOCK TABLE public.disbursements IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO _n FROM public.disbursements;
  IF _n > 0 THEN
    RAISE EXCEPTION 'transfer_tables: public.disbursements holds % row(s) that no product path wrote; review and archive them before this migration', _n
      USING ERRCODE = '55000',
            HINT = 'No code in the product ever wrote this table. Export the rows, settle them by hand, empty the table, then run again.';
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════
-- ١) الإعداد: من، وأين، وبأيّ سياسة رسوم
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE public.transfer_settings (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code     TEXT NOT NULL REFERENCES public.countries(code),
  org_id           UUID NOT NULL REFERENCES public.care_organizations(id) ON DELETE RESTRICT,
  fee_policy       TEXT NOT NULL CHECK (fee_policy IN ('wamy_bears', 'deducted')),
  bank_account_ref TEXT NOT NULL CHECK (length(btrim(bank_account_ref)) BETWEEN 4 AND 80),
  start_month      DATE NOT NULL CHECK (start_month = date_trunc('month', start_month)::date),
  preparers        UUID[] NOT NULL CHECK (cardinality(preparers) BETWEEN 1 AND 5),
  approvers        UUID[] NOT NULL CHECK (cardinality(approvers) BETWEEN 1 AND 5),
  confirmers       UUID[] NOT NULL CHECK (cardinality(confirmers) BETWEEN 1 AND 5),
  unbatched_days   INTEGER NOT NULL CHECK (unbatched_days BETWEEN 7 AND 90),
  status           TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'active', 'refused', 'retired')),
  proposed_by      UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  proposed_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason           TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 10 AND 500),
  decided_by       UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  decided_at       TIMESTAMPTZ,
  decide_reason    TEXT CHECK (decide_reason IS NULL OR length(btrim(decide_reason)) BETWEEN 10 AND 500),
  CONSTRAINT ck_transfer_settings_people CHECK (
    NOT (preparers && approvers) AND NOT (preparers && confirmers) AND NOT (approvers && confirmers)),
  CONSTRAINT ck_transfer_settings_two_admins CHECK (decided_by IS NULL OR decided_by <> proposed_by),
  CONSTRAINT ck_transfer_settings_decided CHECK (
    (status = 'proposed') = (decided_by IS NULL) AND (decided_by IS NULL) = (decided_at IS NULL))
);
CREATE UNIQUE INDEX uq_transfer_settings_active ON public.transfer_settings (country_code, org_id) WHERE status = 'active';
CREATE INDEX idx_transfer_settings_org ON public.transfer_settings (org_id, status);
COMMENT ON COLUMN public.transfer_settings.bank_account_ref IS
  'اسم حساب الجهة أو رقم المستفيد كما هو في سجلّ المستفيدين لدى البنك. تغييره إعدادٌ جديد بمديرَين.';

-- الصفّ لا يُعدَّل: لا يتغيّر فيه إلا القرار، مرّةً، ثم التقاعد.
CREATE FUNCTION public.transfer_settings_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'transfer_settings_immutable' USING ERRCODE = '42501'; END IF;
  IF (to_jsonb(NEW) - ARRAY['status', 'decided_by', 'decided_at', 'decide_reason'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'decided_by', 'decided_at', 'decide_reason'])
     OR NOT ((OLD.status = 'proposed' AND NEW.status IN ('active', 'refused'))
          OR (OLD.status = 'active' AND NEW.status = 'retired'
              AND NEW.decided_by = OLD.decided_by AND NEW.decided_at = OLD.decided_at)) THEN
    RAISE EXCEPTION 'transfer_settings_immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transfer_settings_guard BEFORE UPDATE OR DELETE ON public.transfer_settings
  FOR EACH ROW EXECUTE FUNCTION public.transfer_settings_guard();

-- ═══════════════════════════════════════════════════════════════
-- ٢) ما أودعه المزوّد فعلاً
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE public.payment_settlements (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id       UUID REFERENCES public.sponsorship_payments(id) ON DELETE RESTRICT,
  guest_support_id UUID REFERENCES public.guest_supports(id) ON DELETE RESTRICT,
  evidence         TEXT NOT NULL CHECK (evidence IN ('provider', 'bank')),
  currency         TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  gross            NUMERIC(12,2) NOT NULL CHECK (gross > 0),
  fee              NUMERIC(12,2) NOT NULL CHECK (fee >= 0),
  net              NUMERIC(12,2) GENERATED ALWAYS AS (gross - fee) STORED,
  settled_on       DATE NOT NULL,
  payout_ref       TEXT NOT NULL CHECK (length(btrim(payout_ref)) BETWEEN 3 AND 120),
  file_hash        TEXT CHECK (file_hash IS NULL OR file_hash ~ '^[0-9a-f]{64}$'),
  recorded_by      UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  recorded_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  voided_at        TIMESTAMPTZ,
  voided_by        UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  void_reason      TEXT CHECK (void_reason IS NULL OR length(btrim(void_reason)) BETWEEN 5 AND 500),
  CONSTRAINT ck_settlement_source CHECK (num_nonnulls(payment_id, guest_support_id) = 1),
  CONSTRAINT ck_settlement_fee CHECK (fee < gross),
  -- كشف المزوّد يسجّله شخصٌ بعينه؛ والتحويل البنكي القديم قد يكون حساب مؤكّده حُذف.
  CONSTRAINT ck_settlement_recorder CHECK (evidence = 'bank' OR (recorded_by IS NOT NULL AND file_hash IS NOT NULL)),
  CONSTRAINT ck_settlement_void CHECK ((voided_at IS NULL) = (voided_by IS NULL) AND (voided_at IS NULL) = (void_reason IS NULL))
);
CREATE UNIQUE INDEX uq_settlement_payment ON public.payment_settlements (payment_id)
  WHERE payment_id IS NOT NULL AND voided_at IS NULL;
CREATE UNIQUE INDEX uq_settlement_guest ON public.payment_settlements (guest_support_id)
  WHERE guest_support_id IS NOT NULL AND voided_at IS NULL;

CREATE FUNCTION public.payment_settlements_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- `net` محسوبٌ من عمودين، ولا قيمة له بعدُ في مشغّلٍ قبل الكتابة.
  IF TG_OP = 'DELETE' OR OLD.voided_at IS NOT NULL OR NEW.voided_at IS NULL
     OR (to_jsonb(NEW) - ARRAY['voided_at', 'voided_by', 'void_reason', 'net'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['voided_at', 'voided_by', 'void_reason', 'net']) THEN
    RAISE EXCEPTION 'payment_settlements_immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_settlements_guard BEFORE UPDATE OR DELETE ON public.payment_settlements
  FOR EACH ROW EXECUTE FUNCTION public.payment_settlements_guard();

COMMENT ON COLUMN public.sponsorship_payments.fee_amount IS
  'تقديرٌ من نسبة الرسوم في إعدادات المنصّة، لا رسم المزوّد. الرسم الحقيقي في payment_settlements.';
COMMENT ON COLUMN public.sponsorship_payments.net_amount IS
  'تقديرٌ من نسبة الرسوم في إعدادات المنصّة. الصافي الحقيقي في payment_settlements.';

-- التحويل البنكي أكّده مديران: هو نفسه الإثبات، بلا رسم.
CREATE FUNCTION public.settle_manual_transfer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.payment_settlements
    (payment_id, evidence, currency, gross, fee, settled_on, payout_ref, recorded_by)
  VALUES (NEW.payment_id, 'bank', NEW.currency, NEW.received_amount, 0, NEW.value_date,
          btrim(NEW.bank_reference), NEW.confirmed_by)
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;
CREATE TRIGGER settle_manual_transfer AFTER INSERT ON public.manual_transfer_reconciliations
  FOR EACH ROW EXECUTE FUNCTION public.settle_manual_transfer();
INSERT INTO public.payment_settlements
  (payment_id, evidence, currency, gross, fee, settled_on, payout_ref, recorded_by)
SELECT DISTINCT ON (m.payment_id) m.payment_id, 'bank', m.currency, m.received_amount, 0, m.value_date,
       btrim(m.bank_reference), m.confirmed_by
  FROM public.manual_transfer_reconciliations m ORDER BY m.payment_id, m.confirmed_at DESC;

-- ═══════════════════════════════════════════════════════════════
-- ٣) التحويل وأسطره
-- ═══════════════════════════════════════════════════════════════
CREATE SEQUENCE public.transfer_batch_no_seq;
CREATE TABLE public.transfer_batches (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_no          TEXT NOT NULL UNIQUE DEFAULT 'TB-' || lpad(nextval('public.transfer_batch_no_seq')::text, 6, '0'),
  setting_id        UUID NOT NULL REFERENCES public.transfer_settings(id) ON DELETE RESTRICT,
  country_code      TEXT NOT NULL REFERENCES public.countries(code),
  org_id            UUID NOT NULL REFERENCES public.care_organizations(id) ON DELETE RESTRICT,
  currency          TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  month             DATE NOT NULL CHECK (month = date_trunc('month', month)::date),
  status            TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'submitted', 'authorised', 'recorded', 'cancelled')),
  prepared_by       UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  editors           UUID[] NOT NULL CHECK (cardinality(editors) >= 1),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_by      UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  submitted_at      TIMESTAMPTZ,
  lines_hash        TEXT,
  total             NUMERIC(14,2),
  fee_total         NUMERIC(14,2),
  authorised_by     UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  authorised_at     TIMESTAMPTZ,
  bank_ref          TEXT CHECK (bank_ref IS NULL OR length(btrim(bank_ref)) BETWEEN 3 AND 120),
  bank_amount       NUMERIC(14,2),
  transferred_on    DATE,
  recorded_at       TIMESTAMPTZ,
  received_on       DATE,
  -- ما وصل وما عاد يُكتبان كما في كشف البنك: ثلاثة كسورٍ في ما قسّمه ISO إلى ألف (`money_scale`).
  received_amount   NUMERIC CHECK (received_amount > 0 AND received_amount < 1e14 AND received_amount = round(received_amount, 3)),
  received_currency TEXT CHECK (received_currency ~ '^[A-Z]{3}$'),
  received_by       UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  received_at       TIMESTAMPTZ,
  -- وصل بعملةٍ أخرى: سعر المنصّة يوم سُجّل (فارغٌ = لا سعر)، ومن قبِل المبلغ حين لا يوافقه السعر.
  received_fx        NUMERIC(20,10) CHECK (received_fx > 0),
  received_fx_on     DATE,
  -- صفّ السعر نفسه: من كتبه يُعرف منه، فلا يُقاس المال بسعرٍ كتبه من له يدٌ في تحويله.
  received_fx_id     UUID REFERENCES public.fx_rates(id) ON DELETE RESTRICT,
  received_ok_by     UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  received_ok_at     TIMESTAMPTZ,
  received_ok_reason TEXT CHECK (received_ok_reason IS NULL OR length(btrim(received_ok_reason)) BETWEEN 5 AND 500),
  closed_at         TIMESTAMPTZ,
  cancelled_by      UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  cancelled_at      TIMESTAMPTZ,
  cancel_reason     TEXT CHECK (cancel_reason IS NULL OR length(btrim(cancel_reason)) BETWEEN 5 AND 500),
  CONSTRAINT ck_transfer_batch_two_people CHECK (
    authorised_by IS NULL OR (authorised_by <> prepared_by AND NOT (authorised_by = ANY (editors)))),
  CONSTRAINT ck_transfer_batch_submitted CHECK (status NOT IN ('submitted', 'authorised', 'recorded')
    OR (submitted_by IS NOT NULL AND lines_hash IS NOT NULL AND total > 0)),
  CONSTRAINT ck_transfer_batch_authorised CHECK (
    (status IN ('authorised', 'recorded')) = (authorised_by IS NOT NULL AND authorised_at IS NOT NULL)),
  CONSTRAINT ck_transfer_batch_recorded CHECK ((status = 'recorded')
    = (bank_ref IS NOT NULL AND bank_amount IS NOT NULL AND transferred_on IS NOT NULL AND recorded_at IS NOT NULL)),
  CONSTRAINT ck_transfer_batch_exact CHECK (bank_amount IS NULL OR bank_amount = total),
  CONSTRAINT ck_transfer_batch_received CHECK (
    num_nonnulls(received_on, received_amount, received_currency, received_by, received_at) IN (0, 5)
    AND (received_on IS NULL OR status = 'recorded')),
  CONSTRAINT ck_transfer_batch_received_ok CHECK (
    num_nonnulls(received_ok_by, received_ok_at, received_ok_reason) IN (0, 3)
    AND (received_ok_by IS NULL OR (received_by IS NOT NULL AND received_ok_by <> received_by))),
  CONSTRAINT ck_transfer_batch_closed CHECK (closed_at IS NULL OR status = 'recorded'),
  CONSTRAINT ck_transfer_batch_cancelled CHECK ((status = 'cancelled') = (cancelled_by IS NOT NULL))
);
-- تحويلٌ مفتوحٌ واحد لكلّ جهةٍ وعملة، ومرجع البنك لا يُستعمل مرّتين.
CREATE UNIQUE INDEX uq_transfer_batch_open ON public.transfer_batches (org_id, currency)
  WHERE status IN ('draft', 'submitted', 'authorised');
CREATE UNIQUE INDEX uq_transfer_batch_bank_ref ON public.transfer_batches (lower(btrim(bank_ref)))
  WHERE bank_ref IS NOT NULL;
CREATE INDEX idx_transfer_batch_country ON public.transfer_batches (country_code, month DESC);

CREATE TABLE public.transfer_batch_lines (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id         UUID NOT NULL REFERENCES public.transfer_batches(id) ON DELETE RESTRICT,
  line_no          INTEGER NOT NULL CHECK (line_no > 0),
  payment_id       UUID REFERENCES public.sponsorship_payments(id) ON DELETE RESTRICT,
  guest_support_id UUID REFERENCES public.guest_supports(id) ON DELETE RESTRICT,
  settlement_id    UUID NOT NULL REFERENCES public.payment_settlements(id) ON DELETE RESTRICT,
  sponsorship_id   UUID NOT NULL REFERENCES public.sponsorships(id) ON DELETE RESTRICT,
  orphan_id        UUID NOT NULL REFERENCES public.orphans(id) ON DELETE RESTRICT,
  month            DATE NOT NULL CHECK (month = date_trunc('month', month)::date),
  paid             NUMERIC(12,2) NOT NULL CHECK (paid > 0),
  refunded         NUMERIC(12,2) NOT NULL CHECK (refunded >= 0 AND refunded <= paid),
  fee              NUMERIC(12,2) NOT NULL CHECK (fee >= 0),
  sent_amount      NUMERIC(12,2) NOT NULL CHECK (sent_amount > 0 AND sent_amount <= paid),
  currency         TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  resent           BOOLEAN NOT NULL DEFAULT false,
  disbursement_id  UUID,
  released_at      TIMESTAMPTZ,
  release_reason   TEXT CHECK (release_reason IN ('cancelled', 'returned')),
  CONSTRAINT uq_transfer_line_no UNIQUE (batch_id, line_no),
  CONSTRAINT ck_transfer_line_source CHECK (num_nonnulls(payment_id, guest_support_id) = 1),
  CONSTRAINT ck_transfer_line_released CHECK ((released_at IS NULL) = (release_reason IS NULL))
);
-- الدفعة لا تكون في تحويلين حيّين، مهما فعلت الدوال فوقها.
CREATE UNIQUE INDEX uq_transfer_line_payment ON public.transfer_batch_lines (payment_id)
  WHERE payment_id IS NOT NULL AND released_at IS NULL;
CREATE UNIQUE INDEX uq_transfer_line_guest ON public.transfer_batch_lines (guest_support_id)
  WHERE guest_support_id IS NOT NULL AND released_at IS NULL;
CREATE INDEX idx_transfer_line_settlement ON public.transfer_batch_lines (settlement_id);
CREATE INDEX idx_transfer_line_sponsorship ON public.transfer_batch_lines (sponsorship_id, month);
CREATE INDEX idx_transfer_line_orphan ON public.transfer_batch_lines (orphan_id);

-- أسطر المسوّدة تُبنى من جديد بحرّية؛ وبعد الرفع لا يتغيّر مبلغٌ ولا مصدر ولا يُحذف سطر.
CREATE FUNCTION public.transfer_lines_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _st TEXT;
BEGIN
  SELECT status INTO _st FROM public.transfer_batches
   WHERE id = CASE WHEN TG_OP = 'INSERT' THEN NEW.batch_id ELSE OLD.batch_id END;
  IF _st = 'draft' AND (TG_OP <> 'UPDATE' OR NEW.batch_id = OLD.batch_id) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP <> 'UPDATE'
     OR (to_jsonb(NEW) - ARRAY['disbursement_id', 'released_at', 'release_reason'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['disbursement_id', 'released_at', 'release_reason'])
     OR OLD.released_at IS NOT NULL
     OR (OLD.disbursement_id IS NOT NULL AND NEW.disbursement_id IS DISTINCT FROM OLD.disbursement_id) THEN
    RAISE EXCEPTION 'transfer_line_frozen' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transfer_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON public.transfer_batch_lines
  FOR EACH ROW EXECUTE FUNCTION public.transfer_lines_guard();

-- ═══════════════════════════════════════════════════════════════
-- ٤) صفّ كلّ دفعةٍ أُرسلت
-- ═══════════════════════════════════════════════════════════════
ALTER TABLE public.disbursements
  ADD COLUMN batch_id         UUID NOT NULL REFERENCES public.transfer_batches(id) ON DELETE RESTRICT,
  ADD COLUMN sponsorship_id   UUID NOT NULL REFERENCES public.sponsorships(id) ON DELETE RESTRICT,
  ADD COLUMN payment_id       UUID REFERENCES public.sponsorship_payments(id) ON DELETE RESTRICT,
  ADD COLUMN guest_support_id UUID REFERENCES public.guest_supports(id) ON DELETE RESTRICT,
  ADD COLUMN transferred_on   DATE NOT NULL,
  ADD COLUMN handed_on        DATE,
  ADD COLUMN handed_amount    NUMERIC(14,2) CHECK (handed_amount > 0),
  ADD COLUMN handed_currency  TEXT CHECK (handed_currency ~ '^[A-Z]{3}$'),
  ADD COLUMN handed_by        UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  ADD COLUMN handed_at        TIMESTAMPTZ,
  ADD COLUMN handover_problem TEXT CHECK (handover_problem IN ('family_unreachable', 'child_left', 'other')),
  ADD COLUMN problem_at       TIMESTAMPTZ,
  ADD COLUMN waiting_by       UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  ADD COLUMN waiting_at       TIMESTAMPTZ,
  ADD COLUMN waiting_reason   TEXT CHECK (waiting_reason IS NULL OR length(btrim(waiting_reason)) BETWEEN 5 AND 500),
  ADD COLUMN slip_path        TEXT,
  ADD COLUMN slip_object      UUID,
  ADD COLUMN slip_etag        TEXT,
  -- أعاده من يؤكّد: لا يطابق ما كُتب. تقرؤه الجهة حتى ترفع غيره.
  ADD COLUMN slip_refused_reason TEXT CHECK (slip_refused_reason IS NULL OR length(btrim(slip_refused_reason)) BETWEEN 5 AND 500),
  ADD COLUMN confirmed_by     UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  ADD COLUMN announced_at     TIMESTAMPTZ,
  ADD COLUMN returned_on      DATE,
  ADD COLUMN returned_ref     TEXT;

ALTER TABLE public.disbursements
  DROP CONSTRAINT disbursements_status_check,
  ADD CONSTRAINT disbursements_status_check
    CHECK (status IN ('transferred', 'delivered', 'waiting_family', 'returned')),
  ADD CONSTRAINT ck_disbursement_source CHECK (num_nonnulls(payment_id, guest_support_id) = 1),
  ADD CONSTRAINT ck_disbursement_handed CHECK (
    num_nonnulls(handed_on, handed_amount, handed_currency, handed_by, handed_at, slip_path, slip_object) IN (0, 7)),
  ADD CONSTRAINT ck_disbursement_delivered CHECK (status <> 'delivered' OR
    (handed_on IS NOT NULL AND confirmed_by IS NOT NULL AND confirmed_by <> handed_by)),
  ADD CONSTRAINT ck_disbursement_waiting CHECK (status <> 'waiting_family' OR
    (handover_problem IS NOT NULL AND waiting_by IS NOT NULL AND waiting_reason IS NOT NULL)),
  ADD CONSTRAINT ck_disbursement_returned CHECK (
    (status = 'returned') = (returned_on IS NOT NULL AND returned_ref IS NOT NULL)
    AND (status <> 'returned' OR handed_on IS NULL));
CREATE INDEX idx_disb_batch ON public.disbursements (batch_id);
CREATE INDEX idx_disb_sponsorship ON public.disbursements (sponsorship_id, period_start);
CREATE UNIQUE INDEX uq_disb_payment ON public.disbursements (payment_id)
  WHERE payment_id IS NOT NULL AND status <> 'returned';
CREATE UNIQUE INDEX uq_disb_guest ON public.disbursements (guest_support_id)
  WHERE guest_support_id IS NOT NULL AND status <> 'returned';
-- صورةٌ واحدة لا تخدم طفلين.
CREATE UNIQUE INDEX uq_disb_slip_object ON public.disbursements (slip_object) WHERE slip_object IS NOT NULL;
CREATE UNIQUE INDEX uq_disb_slip_etag ON public.disbursements (slip_etag) WHERE slip_etag IS NOT NULL;

ALTER TABLE public.transfer_batch_lines
  ADD CONSTRAINT transfer_batch_lines_disbursement_fkey
    FOREIGN KEY (disbursement_id) REFERENCES public.disbursements(id) ON DELETE RESTRICT;

-- ═══════════════════════════════════════════════════════════════
-- ٥) المال العائد من الجهة: اقتراحٌ ثم تأكيد
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE public.transfer_returns (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id        UUID NOT NULL REFERENCES public.transfer_batches(id) ON DELETE RESTRICT,
  -- فارغٌ حين يعود باقي المبلغ الذي لم يُسلَّم، لا نصيب طفل.
  disbursement_id UUID REFERENCES public.disbursements(id) ON DELETE RESTRICT,
  -- `shortfall`: ما لم يعد من نصيب طفلٍ عاد ناقصاً (رسم بنكٍ مثلاً)، تتحمّله الندوة بسببٍ وشخصين. لا مرجع له.
  kind            TEXT NOT NULL DEFAULT 'return' CHECK (kind IN ('return', 'shortfall')),
  -- عاد قبل أن تسجّل الجهة ما وصلها: لم يصلها قطّ، فلا يُحسب ممّا عندها، ومبلغه بعملة التحويل.
  before_receipt  BOOLEAN NOT NULL DEFAULT false,
  amount          NUMERIC NOT NULL CHECK (amount > 0 AND amount < 1e14 AND amount = round(amount, 3)),
  currency        TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  returned_on     DATE NOT NULL,
  bank_ref        TEXT CHECK (length(btrim(bank_ref)) BETWEEN 3 AND 120),
  reason          TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 500),
  state           TEXT NOT NULL DEFAULT 'proposed' CHECK (state IN ('proposed', 'confirmed', 'refused')),
  proposed_by     UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  proposed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by      UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  decided_at      TIMESTAMPTZ,
  decide_reason   TEXT CHECK (decide_reason IS NULL OR length(btrim(decide_reason)) BETWEEN 5 AND 500),
  CONSTRAINT ck_transfer_return_kind CHECK (CASE kind WHEN 'return' THEN bank_ref IS NOT NULL
    ELSE bank_ref IS NULL AND disbursement_id IS NOT NULL END),
  CONSTRAINT ck_transfer_return_two_people CHECK (decided_by IS NULL OR decided_by <> proposed_by),
  CONSTRAINT ck_transfer_return_decided CHECK ((state = 'proposed') = (decided_by IS NULL)
    AND (decided_by IS NULL) = (decided_at IS NULL))
);
CREATE UNIQUE INDEX uq_transfer_return_ref ON public.transfer_returns (lower(btrim(bank_ref))) WHERE state <> 'refused';
-- نصيبُ الطفل يعود مرّةً. ونقصُه قد يُقال على مرّتين إن صُحّح ما وصل بينهما، ولا ينتظر منه إلا واحد.
CREATE UNIQUE INDEX uq_transfer_return_row ON public.transfer_returns (disbursement_id, kind)
  WHERE disbursement_id IS NOT NULL AND (state = 'proposed' OR state = 'confirmed' AND kind = 'return');
CREATE UNIQUE INDEX uq_transfer_return_rest ON public.transfer_returns (batch_id)
  WHERE disbursement_id IS NULL AND state = 'proposed';
CREATE INDEX idx_transfer_return_batch ON public.transfer_returns (batch_id);

-- ═══════════════════════════════════════════════════════════════
-- ٦) المحجوز بقرار
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE public.transfer_exclusions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           UUID REFERENCES public.care_organizations(id) ON DELETE RESTRICT,
  orphan_id        UUID REFERENCES public.orphans(id) ON DELETE RESTRICT,
  payment_id       UUID REFERENCES public.sponsorship_payments(id) ON DELETE RESTRICT,
  guest_support_id UUID REFERENCES public.guest_supports(id) ON DELETE RESTRICT,
  reason           TEXT NOT NULL CHECK (reason IN ('review', 'amount', 'family', 'safeguarding', 'refund_due')),
  note             TEXT CHECK (note IS NULL OR length(btrim(note)) BETWEEN 5 AND 500),
  created_by       UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  lifted_by        UUID REFERENCES auth.users(id) ON DELETE RESTRICT,
  lifted_at        TIMESTAMPTZ,
  lift_reason      TEXT CHECK (lift_reason IS NULL OR length(btrim(lift_reason)) BETWEEN 5 AND 500),
  notes_cleared_at TIMESTAMPTZ,
  -- خصمٌ أخذناه بالخطأ: لا قرار فيه يُسأل ثانيةً ولا يُرسل ولا ينتظر، ولا يُنهيه إلا ردُّه.
  mistake          BOOLEAN NOT NULL DEFAULT false CHECK (NOT mistake OR reason = 'refund_due'),
  CONSTRAINT ck_transfer_exclusion_scope CHECK (num_nonnulls(org_id, orphan_id, payment_id, guest_support_id) = 1),
  -- وعدُ الردّ على الدفعة نفسها، لا على الطفل ولا الجهة.
  CONSTRAINT ck_transfer_exclusion_refund_due CHECK (reason <> 'refund_due' OR num_nonnulls(payment_id, guest_support_id) = 1),
  CONSTRAINT ck_transfer_exclusion_author CHECK (created_by IS NOT NULL OR reason = 'refund_due'),
  CONSTRAINT ck_transfer_exclusion_notes CHECK (
    (notes_cleared_at IS NULL AND note IS NOT NULL AND (lifted_at IS NULL) = (lift_reason IS NULL))
    OR (notes_cleared_at IS NOT NULL AND lifted_at IS NOT NULL AND note IS NULL AND lift_reason IS NULL))
);
CREATE UNIQUE INDEX uq_transfer_exclusion_org ON public.transfer_exclusions (org_id) WHERE org_id IS NOT NULL AND lifted_at IS NULL;
CREATE UNIQUE INDEX uq_transfer_exclusion_child ON public.transfer_exclusions (orphan_id) WHERE orphan_id IS NOT NULL AND lifted_at IS NULL;
-- على الدفعة الواحدة: حجزٌ بقرار، ووعدُ ردٍّ، ولا يحجب أحدهما الآخر.
CREATE UNIQUE INDEX uq_transfer_exclusion_payment ON public.transfer_exclusions (payment_id, (reason = 'refund_due'))
  WHERE payment_id IS NOT NULL AND lifted_at IS NULL;
CREATE UNIQUE INDEX uq_transfer_exclusion_guest ON public.transfer_exclusions (guest_support_id, (reason = 'refund_due'))
  WHERE guest_support_id IS NOT NULL AND lifted_at IS NULL;

-- يُرفع مرّة، ثم لا يتغيّر إلا بمحو نصّيه عند انتهاء مدّتهما.
CREATE FUNCTION public.transfer_exclusions_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.lifted_at IS NULL AND NEW.lifted_at IS NOT NULL
       AND (to_jsonb(NEW) - ARRAY['lifted_by', 'lifted_at', 'lift_reason'])
           = (to_jsonb(OLD) - ARRAY['lifted_by', 'lifted_at', 'lift_reason']) THEN RETURN NEW; END IF;
    IF OLD.lifted_at IS NOT NULL AND OLD.notes_cleared_at IS NULL AND NEW.notes_cleared_at IS NOT NULL
       AND (to_jsonb(NEW) - ARRAY['note', 'lift_reason', 'notes_cleared_at'])
           = (to_jsonb(OLD) - ARRAY['note', 'lift_reason', 'notes_cleared_at']) THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION 'transfer_exclusion_immutable' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER transfer_exclusions_guard BEFORE UPDATE OR DELETE ON public.transfer_exclusions
  FOR EACH ROW EXECUTE FUNCTION public.transfer_exclusions_guard();

-- ═══════════════════════════════════════════════════════════════
-- 6-ب) ما يلزم ليُعرف أين كلّ سنتٍ من كلّ دفعة (`payment_places`)
-- ═══════════════════════════════════════════════════════════════
-- ما دُفع بتحويلٍ بنكي يُردّ باليد: مديرٌ يسجّل ما خرج من البنك، ومديرٌ آخر يؤكّده في الكشف. عندها وحده
-- تُكتب الدفعة مردودة، فيصدر إشعارها ويُخبر صاحبها ويُغلق البند، كما يفعل حدث المزوّد.
CREATE TABLE public.bank_refunds (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id     UUID NOT NULL REFERENCES public.sponsorship_payments(id) ON DELETE RESTRICT,
  amount         NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  currency       TEXT NOT NULL,
  returned_on    DATE NOT NULL,
  bank_reference TEXT NOT NULL CHECK (length(bank_reference) BETWEEN 3 AND 100),
  note           TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'confirmed', 'rejected')),
  recorded_by    UUID NOT NULL,
  recorded_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by     UUID CHECK (decided_by <> recorded_by),
  decided_at     TIMESTAMPTZ,
  decision_note  TEXT,
  CHECK ((status = 'recorded') = (decided_by IS NULL))
);
-- ردٌّ واحد ينتظر التأكيد في كلّ مرّة. ودفعةٌ رُدّ بعضها ثم وُعد بباقيها يُسجَّل لها ردٌّ ثانٍ.
CREATE UNIQUE INDEX ux_bank_refunds_payment ON public.bank_refunds (payment_id) WHERE status = 'recorded';
CREATE UNIQUE INDEX ux_bank_refunds_reference ON public.bank_refunds (lower(bank_reference)) WHERE status <> 'rejected';

-- من أيّ دفعةٍ خرج كلّ تخصيصٍ لكفالة: يُثبَّت يوم يُسجَّل، من الأقدم. تخصيص الضيف والتعهّد يسمّي دفعته بنفسه.
CREATE TABLE public.fund_allocation_parts (
  allocation_id UUID NOT NULL REFERENCES public.fund_allocations(id) ON DELETE RESTRICT,
  payment_id    UUID NOT NULL REFERENCES public.sponsorship_payments(id) ON DELETE RESTRICT,
  amount        NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  PRIMARY KEY (allocation_id, payment_id)
);
CREATE INDEX idx_fund_allocation_parts_payment ON public.fund_allocation_parts (payment_id);

-- انتقل الطفل: كيف كان حكم شهر البدء على كلّ دفعةٍ عند الجهة التي دُفعت وهو عندها. مالٌ لم يُسوَّ هناك لا يصير
-- «سُوّي خارج النظام» لأن جهته الجديدة بدأت متأخّرة، وما سُوّي هناك لا يُرسل ثانيةً. أوّل حكمٍ هو الباقي.
-- و`outside` الفارغ: دُفعت عند جهةٍ بلا إعداد، فلا أحد قال أسُوّيت باليد أم لا. لا تُرسل قبل أن يقولها مدير.
CREATE TABLE public.transfer_carried (
  source_id     UUID PRIMARY KEY,
  orphan_id     UUID NOT NULL REFERENCES public.orphans(id) ON DELETE CASCADE,
  from_org      UUID,
  outside       BOOLEAN,
  moved_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at    TIMESTAMPTZ,
  decide_reason TEXT,
  CONSTRAINT ck_transfer_carried_decided CHECK (decided_at IS NULL OR (outside IS NOT NULL AND decide_reason IS NOT NULL))
);
CREATE INDEX idx_transfer_carried_orphan ON public.transfer_carried (orphan_id);

-- سؤال «أين هذه الدفعة» يُجاب بمصدرها، دفعةً كانت أو شهرَ ضيف: فهرسٌ واحد لكلّ جدول.
CREATE UNIQUE INDEX idx_transfer_line_live ON public.transfer_batch_lines ((COALESCE(payment_id, guest_support_id))) WHERE released_at IS NULL;
CREATE INDEX idx_transfer_line_returned ON public.transfer_batch_lines ((COALESCE(payment_id, guest_support_id))) WHERE release_reason = 'returned';
CREATE UNIQUE INDEX idx_payment_settlement_live ON public.payment_settlements ((COALESCE(payment_id, guest_support_id))) WHERE voided_at IS NULL;
CREATE INDEX idx_transfer_exclusion_source ON public.transfer_exclusions ((COALESCE(payment_id, guest_support_id)))
  WHERE lifted_at IS NULL AND COALESCE(payment_id, guest_support_id) IS NOT NULL;

-- ═══════════════════════════════════════════════════════════════
-- ٧) الإيصالات: كلّ مسارٍ أصدره الخادم مسجَّل، فلا ملفّ بلا نهاية
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE public.transfer_slips (
  path            TEXT PRIMARY KEY CHECK (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}-slip\.(jpg|png|webp|pdf)$'),
  disbursement_id UUID NOT NULL REFERENCES public.disbursements(id) ON DELETE RESTRICT,
  issued_to       UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  issued_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  object_id       UUID,
  etag            TEXT,
  used_at         TIMESTAMPTZ,
  -- المبلغ الذي سُجّل بها، ومتى ردّها من يؤكّد: الصورة نفسها لا تشهد لمبلغٍ آخر، ولا تعود بعد ردّها.
  used_amount     NUMERIC(14,2),
  refused_at      TIMESTAMPTZ,
  deleted_at      TIMESTAMPTZ
);
CREATE INDEX idx_transfer_slips_row ON public.transfer_slips (disbursement_id);
CREATE INDEX idx_transfer_slips_live ON public.transfer_slips (issued_at) WHERE deleted_at IS NULL;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('transfer-slips', 'transfer-slips', false, 10485760,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;
-- لا سياسة لأيّ عميل: الرفع برابطٍ يوقّعه الخادم بعد فحص القاعدة، والقراءة من
-- `transfer_slip_open` التي تسجّل. وهذه لصاحب الدوال وحده، ليقرأ وجود الملفّ وبصمته.
CREATE POLICY "transfer_slips_owner_read" ON storage.objects FOR SELECT TO postgres
  USING (bucket_id = 'transfer-slips');

-- ═══════════════════════════════════════════════════════════════
-- ٨) السجلّ: للإضافة فقط
-- ═══════════════════════════════════════════════════════════════
CREATE TABLE public.transfer_audit (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor        UUID,
  action       TEXT NOT NULL,
  entity       TEXT NOT NULL CHECK (entity IN ('setting', 'settlement', 'payment', 'batch', 'line', 'return', 'exclusion',
                                               'charge_stop', 'country', 'child')),
  entity_id    UUID,
  country_code TEXT,
  reason       TEXT,
  detail       JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX idx_transfer_audit_entity ON public.transfer_audit (entity, entity_id, id);
CREATE INDEX idx_transfer_audit_action ON public.transfer_audit (action, entity_id);
CREATE FUNCTION public.transfer_audit_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION 'transfer_audit_append_only' USING ERRCODE = '42501'; END $$;
CREATE TRIGGER transfer_audit_no_change BEFORE UPDATE OR DELETE ON public.transfer_audit
  FOR EACH ROW EXECUTE FUNCTION public.transfer_audit_guard();
CREATE TRIGGER transfer_audit_no_truncate BEFORE TRUNCATE ON public.transfer_audit
  FOR EACH STATEMENT EXECUTE FUNCTION public.transfer_audit_guard();

CREATE FUNCTION public.transfer_log(_action TEXT, _entity TEXT, _entity_id UUID, _country TEXT,
                                    _reason TEXT DEFAULT NULL, _detail JSONB DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.transfer_audit (actor, action, entity, entity_id, country_code, reason, detail)
  VALUES (auth.uid(), _action, _entity, _entity_id, _country, _reason, COALESCE(_detail, '{}'::jsonb));
$$;

-- حدثٌ في خطّ الطفل يخصّ كفالةً بعينها لا يقرؤه إلا صاحبها (السياسة في الهجرة التالية).
ALTER TABLE public.timeline_events
  ADD COLUMN sponsorship_id UUID REFERENCES public.sponsorships(id) ON DELETE CASCADE;

-- ═══════════════════════════════════════════════════════════════
-- ٩) الأبواب مغلقة: لا قراءة ولا كتابة إلا من الدوال
-- ═══════════════════════════════════════════════════════════════
ALTER TABLE public.transfer_settings    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_settlements  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_batches     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_batch_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_returns     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_exclusions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_slips       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_audit       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_refunds         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fund_allocation_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfer_carried     ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.transfer_settings, public.payment_settlements, public.transfer_batches,
              public.transfer_batch_lines, public.transfer_returns, public.transfer_exclusions,
              public.transfer_slips, public.transfer_audit, public.bank_refunds, public.fund_allocation_parts,
              public.transfer_carried
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.transfer_batch_no_seq, public.transfer_audit_id_seq FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.transfer_settings_guard(), public.payment_settlements_guard(),
              public.settle_manual_transfer(), public.transfer_lines_guard(),
              public.transfer_exclusions_guard(), public.transfer_audit_guard(),
              public.transfer_log(TEXT, TEXT, UUID, TEXT, TEXT, JSONB)
  FROM PUBLIC, anon, authenticated;
