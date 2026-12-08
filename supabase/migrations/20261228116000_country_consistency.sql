-- =====================================================================
-- اتّساق الدولة: التعهّد والتسليم والصرف في دولة الطفل نفسها
-- ---------------------------------------------------------------------
-- العَرَض: طفلةٌ في مصر يظهر لكافلها «سُلِّم في تيرانا». السبب أنّ الدولة
-- كانت تُؤخذ من العميل أو تُستنتج من الأسماء. هنا تصير الدولة رمزاً يُشتقّ
-- من السجلّ نفسه، وتمنع قيودٌ في القاعدة كلَّ خلطٍ بين الدول:
--   ١) `care_organizations.country_code` (مفتاحٌ إلى countries) يُملأ لما لم
--      يُملأ حين يكون واضحاً: كلّ أطفال الجهة في دولةٍ واحدة، أو نصّ منطقتها أو
--      مدينتها يطابق دولةً واحدة بالرمز أو الاسم. وما التبس يبقى فارغاً.
--   ٢) `create_support_pledge` يأخذ دولة الطفل (ثم مجموعته) والجهة من سجلّها،
--      ولا يقبل دولة العميل إلا حين لا يعرف السجلّ دولة.
--   ٣) مشغّلات: التعهّد والدعم الضيف بدولة هدفه (الطفل أو المجموعة أو الجهة)،
--      والصرف بين جهةٍ وطفلٍ من دولةٍ واحدة،
--      وتسليم التعهّد من مكتبٍ في دولة التعهّد.
--   ٤) لا تتغيّر دولة طفلٍ له كفالةٌ مفتوحة أو حجزُ ضيفٍ قائم.
--   ٥) `my_office_report_months` يطابق على رمز دولة الطفل لا على اسمه، و
--      `sponsorship_ledger` و`my_pledges` يُعيدان الرمز، ومكانُ التسليم في
--      `my_pledges` هو دولة المكتب المسلِّم من سجلّ التسليم نفسه.
-- الدوال المساعدة لا تُمنح لأيّ عميل؛ والدوال التي يناديها العميل تُمنح صراحةً كما كانت.
-- =====================================================================

-- ١) رمز دولة الجهة -----------------------------------------------------
WITH by_children AS (
  SELECT o.org_id, min(o.country_code) AS cc
    FROM public.orphans o
   WHERE o.org_id IS NOT NULL AND o.country_code IS NOT NULL
   GROUP BY o.org_id
  HAVING count(DISTINCT o.country_code) = 1
)
UPDATE public.care_organizations c SET country_code = b.cc
  FROM by_children b
 WHERE b.org_id = c.id AND c.country_code IS NULL;

WITH by_text AS (
  SELECT c.id, min(k.code) AS cc
    FROM public.care_organizations c
    JOIN public.countries k
      ON k.code = upper(btrim(c.region)) OR k.name_ar = btrim(c.region)
      OR lower(k.name_local) = lower(btrim(c.region))
      OR k.code = upper(btrim(c.city)) OR k.name_ar = btrim(c.city)
      OR lower(k.name_local) = lower(btrim(c.city))
   WHERE c.country_code IS NULL
   GROUP BY c.id
  HAVING count(DISTINCT k.code) = 1
)
UPDATE public.care_organizations c SET country_code = t.cc
  FROM by_text t
 WHERE t.id = c.id AND c.country_code IS NULL;

CREATE INDEX IF NOT EXISTS idx_care_organizations_country ON public.care_organizations(country_code);

-- ٢) دولة هدف التعهّد من سجلّه ------------------------------------------
-- دولة الهدف كما يعرفها السجلّ: الطفل، ثم مجموعته؛ المجموعة؛ الجهة. NULL حين لا يُعرف.
CREATE OR REPLACE FUNCTION public.target_country_code(_orphan UUID, _group UUID, _org UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT CASE
    WHEN _orphan IS NOT NULL THEN
      (SELECT COALESCE(o.country_code, g.country_code)
         FROM public.orphans o LEFT JOIN public.mirror_groups g ON g.id = o.group_id
        WHERE o.id = _orphan)
    WHEN _group IS NOT NULL THEN (SELECT g.country_code FROM public.mirror_groups g WHERE g.id = _group)
    WHEN _org IS NOT NULL THEN (SELECT c.country_code FROM public.care_organizations c WHERE c.id = _org)
  END
$fn$;
REVOKE ALL ON FUNCTION public.target_country_code(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_support_pledge(
  _kind TEXT, _target_type TEXT, _target TEXT, _amount NUMERIC,
  _country TEXT DEFAULT NULL, _note TEXT DEFAULT NULL,
  _currency TEXT DEFAULT 'EUR', _elapsed INTEGER DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _uid UUID := auth.uid();
  _id UUID;
  _orphan UUID; _group UUID; _org UUID; _region TEXT; _cc TEXT;
  _cur TEXT := upper(btrim(COALESCE(_currency, 'EUR')));
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'auth_required' USING ERRCODE = '42501'; END IF;
  IF _cur !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'invalid_currency'; END IF;

  IF _target_type = 'orphan' THEN
    -- طفلٌ معتمدٌ فقط؛ ودولته من سجلّه (ثم مجموعته). دولة العميل لا تُقبل إلا حين لا يعرفها السجلّ.
    SELECT o.id INTO _orphan FROM public.orphans o
     WHERE o.id = _target::UUID AND o.status = 'approved';
    IF _orphan IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
    _cc := COALESCE(public.target_country_code(_orphan, NULL, NULL), _country);
  ELSIF _target_type = 'group' THEN
    SELECT g.id, g.country_code INTO _group, _cc FROM public.mirror_groups g
     WHERE g.id = _target::UUID AND g.deleted_at IS NULL;
    IF _group IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
  ELSIF _target_type = 'institution' THEN
    SELECT c.id, c.country_code INTO _org, _cc FROM public.care_organizations c
     WHERE c.id = _target::UUID AND c.status = 'approved';
    IF _org IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
    _cc := COALESCE(_cc, _country);
  ELSIF _target_type = 'region' THEN
    _region := NULLIF(btrim(_target), '');
    IF _region IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
    _cc := _country;
  ELSIF _target_type = 'country' THEN
    _cc := COALESCE(NULLIF(btrim(_target), ''), _country);
  ELSE
    RAISE EXCEPTION 'invalid_target_type';
  END IF;

  -- الدعم لا يُفتح إلا في دولةٍ مفعّلة أو من دول الشبكة.
  IF _cc IS NULL OR NOT EXISTS (SELECT 1 FROM public.countries
                                 WHERE code = _cc AND (status = 'active' OR in_network)) THEN
    RAISE EXCEPTION 'country_not_active';
  END IF;

  INSERT INTO public.support_pledges
    (supporter_id, kind, target_type, orphan_id, group_id, org_id, country_code, region,
     amount, currency, note, elapsed_seconds)
  VALUES (_uid, _kind, _target_type, _orphan, _group, _org, _cc, _region,
          _amount, _cur, NULLIF(btrim(_note), ''),
          CASE WHEN _elapsed IS NULL THEN NULL ELSE LEAST(86400, GREATEST(0, _elapsed)) END)
  RETURNING id INTO _id;
  RETURN _id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_support_pledge(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_support_pledge(TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, INTEGER)
  TO authenticated;

-- ٣) القيود --------------------------------------------------------------
-- التعهّد والدعم الضيف: الدولة المحفوظة هي دولة الهدف حين يعرفها السجلّ.
CREATE OR REPLACE FUNCTION public.guard_support_country()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _cc TEXT := public.target_country_code(NEW.orphan_id, NEW.group_id, NEW.org_id);
BEGIN
  IF _cc IS NOT NULL AND NEW.country_code IS DISTINCT FROM _cc THEN
    RAISE EXCEPTION 'country_mismatch' USING ERRCODE = '23514',
      DETAIL = format('%s: target country %s, row country %s', TG_TABLE_NAME, _cc, NEW.country_code);
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guard_support_country() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_support_pledges_country ON public.support_pledges;
CREATE TRIGGER trg_support_pledges_country
  BEFORE INSERT OR UPDATE OF country_code, orphan_id, group_id, org_id ON public.support_pledges
  FOR EACH ROW EXECUTE FUNCTION public.guard_support_country();

DROP TRIGGER IF EXISTS trg_guest_supports_country ON public.guest_supports;
CREATE TRIGGER trg_guest_supports_country
  BEFORE INSERT OR UPDATE OF country_code, orphan_id, group_id, org_id ON public.guest_supports
  FOR EACH ROW EXECUTE FUNCTION public.guard_support_country();

-- الصرف: الجهة والطفل من دولةٍ واحدة حين يُعرف كلاهما.
CREATE OR REPLACE FUNCTION public.guard_disbursement_country()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _org TEXT; _child TEXT;
BEGIN
  IF NEW.org_id IS NULL OR NEW.orphan_id IS NULL THEN RETURN NEW; END IF;
  SELECT country_code INTO _org FROM public.care_organizations WHERE id = NEW.org_id;
  SELECT country_code INTO _child FROM public.orphans WHERE id = NEW.orphan_id;
  IF _org IS NOT NULL AND _child IS NOT NULL AND _org <> _child THEN
    RAISE EXCEPTION 'country_mismatch' USING ERRCODE = '23514',
      DETAIL = format('disbursements: org %s, child %s', _org, _child);
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guard_disbursement_country() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_disbursements_country ON public.disbursements;
CREATE TRIGGER trg_disbursements_country
  BEFORE INSERT OR UPDATE OF org_id, orphan_id ON public.disbursements
  FOR EACH ROW EXECUTE FUNCTION public.guard_disbursement_country();

-- تسليم التعهّد: من مكتبٍ في دولة التعهّد.
CREATE OR REPLACE FUNCTION public.guard_pledge_delivery_country()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _office TEXT; _pledge TEXT;
BEGIN
  SELECT country_code INTO _office FROM public.offices WHERE id = NEW.office_id;
  SELECT country_code INTO _pledge FROM public.support_pledges WHERE id = NEW.pledge_id;
  IF _office IS NOT NULL AND _pledge IS NOT NULL AND _office <> _pledge THEN
    RAISE EXCEPTION 'country_mismatch' USING ERRCODE = '23514',
      DETAIL = format('pledge_deliveries: office %s, pledge %s', _office, _pledge);
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guard_pledge_delivery_country() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_pledge_deliveries_country ON public.pledge_deliveries;
CREATE TRIGGER trg_pledge_deliveries_country
  BEFORE INSERT OR UPDATE OF office_id, pledge_id ON public.pledge_deliveries
  FOR EACH ROW EXECUTE FUNCTION public.guard_pledge_delivery_country();

-- الطفل: لا تتغيّر دولته وله كفالةٌ مفتوحة أو حجزُ ضيفٍ قائم. (تسجيل جهةٍ طفلاً في دولةٍ
-- مجاورة يبقى مسموحاً كما في الإدخال؛ والمال وحده يُشترط فيه اتّحاد الدولة: الصرف أعلاه.)
CREATE OR REPLACE FUNCTION public.guard_orphan_country()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.country_code IS NOT NULL
     AND NEW.country_code IS DISTINCT FROM OLD.country_code
     AND (EXISTS (SELECT 1 FROM public.sponsorships s
                   WHERE s.orphan_id = NEW.id AND s.status IN ('pending_payment', 'active', 'paused'))
          OR EXISTS (SELECT 1 FROM public.guest_supports g
                      WHERE g.orphan_id = NEW.id AND g.kind = 'child_monthly' AND g.status = 'paid'
                        AND g.reserved_until IS NOT NULL AND g.reserved_until > now())) THEN
    RAISE EXCEPTION 'child_country_locked' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.guard_orphan_country() FROM PUBLIC, anon, authenticated;

-- يُسمّى ليعمل بعد `trg_sync_orphan_country_code` (المشغّلات السابقة تعمل بترتيب أسمائها)،
-- فيرى الرمز بعد اشتقاقه من المجموعة أو نصّ الدولة.
DROP TRIGGER IF EXISTS trg_zz_orphans_country_guard ON public.orphans;
CREATE TRIGGER trg_zz_orphans_country_guard
  BEFORE INSERT OR UPDATE OF country, country_code, group_id, org_id ON public.orphans
  FOR EACH ROW EXECUTE FUNCTION public.guard_orphan_country();

-- ٤) القراءات بالرمز -------------------------------------------------------
CREATE OR REPLACE FUNCTION public.my_office_report_months()
RETURNS TABLE (code TEXT, name_ar TEXT, name_local TEXT, month TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
#variable_conflict use_column
DECLARE _uid UUID := auth.uid();
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH mine AS (
    -- رمز دولة الطفل وحده (أو نصّ دولته حين يكون رمزاً)، لا اسمه.
    SELECT COALESCE(o.country_code, upper(btrim(o.country))) AS cc
      FROM public.sponsorships s
      JOIN public.orphans o ON o.id = s.orphan_id
     WHERE s.sponsor_id = _uid
    UNION
    SELECT p.country_code FROM public.support_pledges p WHERE p.supporter_id = _uid
  )
  SELECT DISTINCT c.code, c.name_ar, c.name_local,
         to_char(r.published_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM')
    FROM public.office_reports r
    JOIN public.offices f ON f.id = r.office_id
    JOIN public.countries c ON c.code = f.country_code
   WHERE r.status = 'published'
     AND r.published_at IS NOT NULL
     AND f.country_code IN (SELECT cc FROM mine)
   ORDER BY 1, 4;
END
$fn$;
REVOKE ALL ON FUNCTION public.my_office_report_months() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_office_report_months() TO authenticated;

CREATE OR REPLACE FUNCTION public.my_pledges()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', p.id, 'kind', p.kind, 'target_type', p.target_type, 'amount', p.amount,
           'currency', p.currency, 'status', p.status, 'created_at', p.created_at,
           'country_code', p.country_code,
           'target', CASE p.target_type
                       WHEN 'orphan' THEN (SELECT display_name FROM public.orphans WHERE id = p.orphan_id)
                       WHEN 'group' THEN (SELECT name FROM public.mirror_groups WHERE id = p.group_id)
                       WHEN 'institution' THEN (SELECT name FROM public.care_organizations WHERE id = p.org_id)
                       WHEN 'region' THEN p.region
                       ELSE (SELECT name_ar FROM public.countries WHERE code = p.country_code)
                     END,
           'deliveries', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                             'stage', d.stage, 'at', d.created_at, 'documented', d.proof_path IS NOT NULL,
                             -- مكان التسليم من سجلّه نفسه: دولة المكتب المسلِّم
                             'place', k.name_ar, 'place_code', f.country_code)
                           ORDER BY d.created_at, (d.stage = 'delivered'))
                             FROM public.pledge_deliveries d
                             JOIN public.offices f ON f.id = d.office_id
                             LEFT JOIN public.countries k ON k.code = f.country_code
                            WHERE d.pledge_id = p.id), '[]'::jsonb))
         ORDER BY p.created_at DESC), '[]'::jsonb)
    FROM public.support_pledges p
   WHERE p.supporter_id = auth.uid();
$fn$;
REVOKE ALL ON FUNCTION public.my_pledges() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_pledges() TO authenticated;

-- السجلّ كما هو حرفاً إلا رمز دولة الطفل في `orphan`.
CREATE OR REPLACE FUNCTION public.sponsorship_ledger(_sponsorship UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _s public.sponsorships; _o public.orphans; _months JSONB; _from DATE; _to DATE;
BEGIN
  SELECT * INTO _s FROM public.sponsorships WHERE id = _sponsorship;
  IF _s.id IS NULL OR NOT (_s.sponsor_id = auth.uid() OR public.is_admin()) THEN
    RAISE EXCEPTION 'ledger_denied' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO _o FROM public.orphans WHERE id = _s.orphan_id;

  _from := date_trunc('month', COALESCE(_s.started_at, _s.created_at))::date;
  _to := CASE WHEN _s.status IN ('cancelled', 'completed')
              THEN date_trunc('month', COALESCE(_s.ended_at, now()))::date
              ELSE (date_trunc('month', now()) + interval '1 month')::date END;

  SELECT COALESCE(jsonb_agg(row_to_json(m)::jsonb || jsonb_build_object(
           'payments', public.month_payments(_s.id, m.month),
           'receipt', CASE WHEN m.upcoming OR (m.paid = 0 AND m.delivery_status IS NULL) THEN NULL
                           ELSE public.ledger_receipt_v2(_s.id, m.month, m.paid, m.payment_status,
                                                         m.delivery_status, m.delivered_at,
                                                         public.month_payment_refs(_s.id, m.month)) END)
         ORDER BY m.month DESC), '[]'::jsonb) INTO _months
    FROM (
      SELECT to_char(g.m, 'YYYY-MM') AS month,
             g.m > date_trunc('month', now()) AS upcoming,
             _s.amount AS due,
             (SELECT COALESCE(sum(p.amount), 0) FROM public.sponsorship_payments p
               WHERE p.sponsorship_id = _s.id AND p.status = 'paid'
                 AND date_trunc('month', COALESCE(p.period_start, p.paid_at::date)) = g.m) AS paid,
             (SELECT p.status::text FROM public.sponsorship_payments p
               WHERE p.sponsorship_id = _s.id
                 AND date_trunc('month', COALESCE(p.period_start, p.paid_at::date, p.created_at::date)) = g.m
               ORDER BY (p.status = 'paid') DESC, p.created_at DESC LIMIT 1) AS payment_status,
             (SELECT d.status FROM public.disbursements d
               WHERE d.orphan_id = _s.orphan_id
                 AND g.m BETWEEN date_trunc('month', COALESCE(d.period_start, d.created_at::date))
                             AND date_trunc('month', COALESCE(d.period_end, d.period_start, d.created_at::date))
               ORDER BY (d.status = 'delivered') DESC, d.created_at DESC LIMIT 1) AS delivery_status,
             (SELECT d.delivered_at FROM public.disbursements d
               WHERE d.orphan_id = _s.orphan_id AND d.status = 'delivered'
                 AND g.m BETWEEN date_trunc('month', COALESCE(d.period_start, d.created_at::date))
                             AND date_trunc('month', COALESCE(d.period_end, d.period_start, d.created_at::date))
               ORDER BY d.delivered_at DESC LIMIT 1) AS delivered_at
        FROM generate_series(_from, _to, interval '1 month') AS g(m)
    ) m;

  RETURN jsonb_build_object(
    'sponsorship', jsonb_build_object(
      'id', _s.id, 'amount', _s.amount, 'currency', _s.currency, 'status', _s.status,
      'type', _s.type, 'started_at', _s.started_at, 'next_charge_at', _s.next_charge_at,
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
    'totals', jsonb_build_object(
      'paid', (SELECT COALESCE(sum(amount), 0) FROM public.sponsorship_payments
                WHERE sponsorship_id = _s.id AND status = 'paid'),
      'months_paid', (SELECT count(*) FROM jsonb_array_elements(_months) x WHERE (x->>'paid')::numeric > 0),
      'months_delivered', (SELECT count(*) FROM jsonb_array_elements(_months) x
                            WHERE x->>'delivery_status' = 'delivered')));
END $fn$;
REVOKE ALL ON FUNCTION public.sponsorship_ledger(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sponsorship_ledger(UUID) TO authenticated;
