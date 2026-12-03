-- =====================================================================
-- مركز التواصل، المرحلة الرابعة، المجموعة ٣: التحليلات وحقوق صاحب البيانات
-- ---------------------------------------------------------------------
--   • cc_daily_metrics: تجميع يومي (بتوقيت الرياض) لكل بلد ومقياس وعملة، يكتبه
--     cc_metrics_tick من المطابقة فقط. أعداد ومبالغ مجمّعة، لا معرّف جهة ولا طفل فيه.
--   • cc_analytics: قراءة واحدة للوحة «التواصل»: المجاميع من cc_daily_metrics، والأفواج
--     (الاحتفاظ بالكفالات حسب شهر البدء)، والقيمة الدائمة لكل عملة دون تحويل، وفحوص جودة
--     البيانات. كل عدد من ١ إلى ٤ يُخفى عن فرق الدول (cc_cell)، والمبلغ يُخفى مع عدده.
--   • cc_dsr_export: تصدير بيانات الجهة نفسها بطلب مدير وسبب مكتوب، JSON، مسجّل في
--     cc_dsr_requests وcc_audit. لا اسم طفل ولا صورته ولا معرّفه، ولا ملاحظة داخلية،
--     والبريد مقنّع.
--   • cc_dsr_erase: المحو بإخفاء الهوية. السجلات المالية تبقى بمبالغها وتواريخها، ويُحذف
--     ما يدل على الشخص: هاش البريد وعنوان المهتم وبريد الدافع ونصوص الرسائل والملاحظات،
--     ويُضاف إيقاف erasure على كل هاش معروف فلا يُراسل بعدها أبداً، ولا يعود الهاش للجهة.
--   • cc_retention_sweep: يطبّق جدول الاحتفاظ الموثّق cc_retention_policy (مجمّد).
-- =====================================================================

-- ---------------------------------------------------------------------
-- ١) المقاييس اليومية
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cc_daily_metrics (
  day      DATE NOT NULL,
  country  TEXT NOT NULL CHECK (country ~ '^[A-Z]{2}$'),  -- ZZ: بلا بلد معروف
  metric   TEXT NOT NULL CHECK (metric IN (
             'contacts_new','guests_paid','guests_claimed','sponsorships_started',
             'sponsorships_ended','messages_in','messages_out','tickets_opened',
             'tickets_resolved','first_response_minutes','first_responses',
             'gifts_count','gifts_amount')),
  currency TEXT NOT NULL DEFAULT '' CHECK (currency = '' OR currency ~ '^[A-Z]{3}$'),
  value    NUMERIC(16,2) NOT NULL CHECK (value >= 0),
  PRIMARY KEY (day, country, metric, currency)
);
CREATE TABLE IF NOT EXISTS public.cc_metrics_runs (
  day       DATE PRIMARY KEY,
  rolled_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.cc_daily_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_metrics_runs  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_daily_metrics, public.cc_metrics_runs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.cc_daily_metrics, public.cc_metrics_runs TO service_role;

CREATE OR REPLACE FUNCTION public.cc_local_day(_t TIMESTAMPTZ)
RETURNS DATE LANGUAGE sql IMMUTABLE AS $$ SELECT (_t AT TIME ZONE 'Asia/Riyadh')::date $$;

-- يعيد حساب يوم واحد كاملاً (حذف ثم إدراج)، فالتكرار آمن.
CREATE OR REPLACE FUNCTION public.cc_metrics_rollup(_day DATE)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n INTEGER;
        _from TIMESTAMPTZ := (_day::timestamp AT TIME ZONE 'Asia/Riyadh');
        _to   TIMESTAMPTZ := ((_day + 1)::timestamp AT TIME ZONE 'Asia/Riyadh');
BEGIN
  DELETE FROM public.cc_daily_metrics WHERE day = _day;
  INSERT INTO public.cc_daily_metrics (day, country, metric, currency, value)
  SELECT _day, COALESCE(x.country, 'ZZ'), x.metric, COALESCE(x.currency, ''), sum(x.v)
  FROM (
    SELECT c.country, 'contacts_new' AS metric, NULL::text AS currency, 1::numeric AS v
      FROM public.cc_contacts c
     WHERE c.created_at >= _from AND c.created_at < _to AND c.merged_into IS NULL
    UNION ALL
    SELECT g.country_code, 'guests_paid', NULL, 1 FROM public.guest_supports g
     WHERE g.paid_at >= _from AND g.paid_at < _to
    UNION ALL
    SELECT g.country_code, 'guests_claimed', NULL, 1 FROM public.guest_supports g
     WHERE g.claimed_at >= _from AND g.claimed_at < _to
    UNION ALL
    SELECT o.country, 'sponsorships_started', NULL, 1
      FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
     WHERE s.started_at >= _from AND s.started_at < _to
    UNION ALL
    SELECT o.country, 'sponsorships_ended', NULL, 1
      FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
     WHERE s.ended_at >= _from AND s.ended_at < _to
    UNION ALL
    SELECT v.country, CASE m.direction WHEN 'in' THEN 'messages_in' ELSE 'messages_out' END, NULL, 1
      FROM public.cc_messages m JOIN public.cc_conversations v ON v.id = m.conversation_id
     WHERE m.at >= _from AND m.at < _to AND m.direction IN ('in','out') AND NOT v.restricted
    UNION ALL
    SELECT t.country, 'tickets_opened', NULL, 1 FROM public.cc_tickets t
     WHERE t.created_at >= _from AND t.created_at < _to AND t.category <> 'safeguarding'
    UNION ALL
    SELECT t.country, 'tickets_resolved', NULL, 1 FROM public.cc_tickets t
     WHERE t.resolved_at >= _from AND t.resolved_at < _to AND t.category <> 'safeguarding'
    UNION ALL
    SELECT t.country, 'first_responses', NULL, 1 FROM public.cc_tickets t
     WHERE t.first_responded_at >= _from AND t.first_responded_at < _to AND t.category <> 'safeguarding'
    UNION ALL
    SELECT t.country, 'first_response_minutes', NULL,
           round(greatest(extract(epoch FROM t.first_responded_at - t.created_at), 0) / 60.0, 2)
      FROM public.cc_tickets t
     WHERE t.first_responded_at >= _from AND t.first_responded_at < _to AND t.category <> 'safeguarding'
    UNION ALL
    SELECT g.country_code, 'gifts_count', g.paid_currency, 1 FROM public.guest_supports g
     WHERE g.paid_at >= _from AND g.paid_at < _to AND g.paid_amount IS NOT NULL
       AND g.paid_currency ~ '^[A-Z]{3}$'
    UNION ALL
    SELECT g.country_code, 'gifts_amount', g.paid_currency, g.paid_amount FROM public.guest_supports g
     WHERE g.paid_at >= _from AND g.paid_at < _to AND g.paid_amount IS NOT NULL
       AND g.paid_currency ~ '^[A-Z]{3}$'
    UNION ALL
    SELECT o.country, 'gifts_count', p.currency, 1
      FROM public.sponsorship_payments p
      JOIN public.sponsorships s ON s.id = p.sponsorship_id JOIN public.orphans o ON o.id = s.orphan_id
     WHERE p.status = 'paid' AND p.paid_at >= _from AND p.paid_at < _to AND p.currency ~ '^[A-Z]{3}$'
    UNION ALL
    SELECT o.country, 'gifts_amount', p.currency, p.amount
      FROM public.sponsorship_payments p
      JOIN public.sponsorships s ON s.id = p.sponsorship_id JOIN public.orphans o ON o.id = s.orphan_id
     WHERE p.status = 'paid' AND p.paid_at >= _from AND p.paid_at < _to AND p.currency ~ '^[A-Z]{3}$'
  ) x
  WHERE x.v >= 0
  GROUP BY COALESCE(x.country, 'ZZ'), x.metric, COALESCE(x.currency, '');
  GET DIAGNOSTICS _n = ROW_COUNT;
  INSERT INTO public.cc_metrics_runs (day, rolled_at) VALUES (_day, now())
  ON CONFLICT (day) DO UPDATE SET rolled_at = now();
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.cc_metrics_rollup(DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_metrics_rollup(DATE) TO service_role;

-- من المطابقة: اليوم وأمس دائماً (تصل أحداث متأخرة)، ثم أيام الثلاثين الماضية التي لم تُجمع.
CREATE OR REPLACE FUNCTION public.cc_metrics_tick()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _today DATE := public.cc_local_day(now()); _d DATE; _days INTEGER := 0;
BEGIN
  FOR _d IN
    SELECT d::date FROM generate_series(_today - 30, _today, INTERVAL '1 day') d
     WHERE d::date >= _today - 1
        OR NOT EXISTS (SELECT 1 FROM public.cc_metrics_runs r WHERE r.day = d::date)
     ORDER BY d
  LOOP
    PERFORM public.cc_metrics_rollup(_d);
    _days := _days + 1;
  END LOOP;
  RETURN jsonb_build_object('days', _days);
END $$;
REVOKE ALL ON FUNCTION public.cc_metrics_tick() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_metrics_tick() TO service_role;

-- ---------------------------------------------------------------------
-- ٢) لوحة التحليلات: أعداد فقط، والخلايا الصغيرة مخفية عن فرق الدول
-- ---------------------------------------------------------------------
-- مبلغ يتبع عدده: إن أُخفي العدد أُخفي المبلغ.
CREATE OR REPLACE FUNCTION public.cc_cell_amount(_n BIGINT, _amount NUMERIC)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN public.cc_cell(_n) = 'null'::jsonb THEN 'null'::jsonb
              ELSE to_jsonb(round(COALESCE(_amount, 0), 2)) END
$$;
REVOKE ALL ON FUNCTION public.cc_cell_amount(BIGINT, NUMERIC) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_analytics(_country TEXT, _days INTEGER DEFAULT 30)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c TEXT := NULLIF(upper(btrim(COALESCE(_country, ''))), '');
        _d INTEGER := least(greatest(COALESCE(_days, 30), 7), 365);
        _since DATE := public.cc_local_day(now()) - least(greatest(COALESCE(_days, 30), 7), 365) + 1;
        _admin BOOLEAN := public.is_admin();
        _totals JSONB; _gifts JSONB; _cohorts JSONB; _ltv JSONB; _quality JSONB; _rolled TIMESTAMPTZ;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _c IS NOT NULL AND _c !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'bad_country' USING ERRCODE = '22023'; END IF;
  -- بلا بلد: المدير وحده. ببلد: المدير أو من يقرأ ذلك البلد.
  IF NOT (_admin OR (_c IS NOT NULL AND public.country_can(_c, 'read'))) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_object_agg(m.metric, public.cc_cell(m.v::bigint)), '{}'::jsonb) INTO _totals
    FROM (SELECT metric, sum(value) AS v FROM public.cc_daily_metrics
           WHERE day >= _since AND (_c IS NULL OR country = _c) AND currency = ''
             AND metric NOT IN ('first_response_minutes')
           GROUP BY metric) m;
  -- متوسط زمن أول رد بالدقائق، يظهر إن ظهر عدد الردود.
  _totals := _totals || jsonb_build_object('first_response_avg_minutes', (
    SELECT public.cc_cell_amount(sum(value) FILTER (WHERE metric = 'first_responses')::bigint,
             sum(value) FILTER (WHERE metric = 'first_response_minutes')
             / NULLIF(sum(value) FILTER (WHERE metric = 'first_responses'), 0))
      FROM public.cc_daily_metrics
     WHERE day >= _since AND (_c IS NULL OR country = _c)
       AND metric IN ('first_responses','first_response_minutes')));

  SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', g.currency,
           'count', public.cc_cell(g.n::bigint), 'amount', public.cc_cell_amount(g.n::bigint, g.amount))
           ORDER BY g.currency), '[]'::jsonb) INTO _gifts
    FROM (SELECT currency, sum(value) FILTER (WHERE metric = 'gifts_count') AS n,
                 sum(value) FILTER (WHERE metric = 'gifts_amount') AS amount
            FROM public.cc_daily_metrics
           WHERE day >= _since AND (_c IS NULL OR country = _c) AND currency <> ''
           GROUP BY currency) g;

  -- الأفواج: الكفالات حسب شهر البدء في آخر اثني عشر شهراً، وكم بقي نشطاً بعد ١ و٣ و٦ أشهر.
  -- خانة لم يحن وقتها تحمل "pending"، والمخفية null.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'month', to_char(k.m, 'YYYY-MM'), 'size', public.cc_cell(k.size),
           'm1', CASE WHEN k.m + INTERVAL '2 months' <= now() THEN public.cc_cell(k.r1) ELSE '"pending"'::jsonb END,
           'm3', CASE WHEN k.m + INTERVAL '4 months' <= now() THEN public.cc_cell(k.r3) ELSE '"pending"'::jsonb END,
           'm6', CASE WHEN k.m + INTERVAL '7 months' <= now() THEN public.cc_cell(k.r6) ELSE '"pending"'::jsonb END)
           ORDER BY k.m), '[]'::jsonb) INTO _cohorts
    FROM (SELECT date_trunc('month', s.started_at AT TIME ZONE 'Asia/Riyadh') AS m,
                 count(*) AS size,
                 count(*) FILTER (WHERE s.ended_at IS NULL OR s.ended_at >= s.started_at + INTERVAL '1 month') AS r1,
                 count(*) FILTER (WHERE s.ended_at IS NULL OR s.ended_at >= s.started_at + INTERVAL '3 months') AS r3,
                 count(*) FILTER (WHERE s.ended_at IS NULL OR s.ended_at >= s.started_at + INTERVAL '6 months') AS r6
            FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
           WHERE s.started_at IS NOT NULL AND s.started_at >= date_trunc('month', now()) - INTERVAL '11 months'
             AND (_c IS NULL OR o.country = _c)
           GROUP BY 1) k;

  -- القيمة الدائمة: لكل عملة على حدة، صافي المدفوع بعد الاسترداد مقسوماً على عدد الداعمين.
  SELECT COALESCE(jsonb_agg(jsonb_build_object('currency', l.currency,
           'donors', public.cc_cell(l.donors), 'total', public.cc_cell_amount(l.donors, l.total),
           'per_donor', public.cc_cell_amount(l.donors, l.total / NULLIF(l.donors, 0)))
           ORDER BY l.currency), '[]'::jsonb) INTO _ltv
    FROM (SELECT y.currency, count(DISTINCT y.donor) AS donors, sum(y.net) AS total FROM (
            SELECT g.paid_currency AS currency,
                   COALESCE(l.contact_id::text, 'g:' || g.id::text) AS donor,
                   greatest(g.paid_amount - COALESCE(g.refunded_amount, 0), 0) AS net
              FROM public.guest_supports g
              LEFT JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
             WHERE g.paid_at IS NOT NULL AND g.paid_amount IS NOT NULL AND g.paid_currency ~ '^[A-Z]{3}$'
               AND (_c IS NULL OR g.country_code = _c)
            UNION ALL
            SELECT p.currency, 'u:' || p.sponsor_id::text, p.amount
              FROM public.sponsorship_payments p
              JOIN public.sponsorships s ON s.id = p.sponsorship_id JOIN public.orphans o ON o.id = s.orphan_id
             WHERE p.status = 'paid' AND p.currency ~ '^[A-Z]{3}$' AND (_c IS NULL OR o.country = _c)
          ) y GROUP BY y.currency) l;

  -- جودة البيانات: أعداد ما يحتاج متابعة، لا أسماء.
  _quality := jsonb_build_object(
    'contacts_without_country', CASE WHEN _c IS NULL THEN public.cc_cell((
       SELECT count(*) FROM public.cc_contacts
        WHERE country IS NULL AND merged_into IS NULL AND erased_at IS NULL)) END,
    'members_without_confirmed_email', public.cc_cell((
       SELECT count(*) FROM public.cc_contacts
        WHERE kind = 'member' AND email_hash IS NULL AND merged_into IS NULL AND erased_at IS NULL
          AND (_c IS NULL OR country = _c))),
    'paid_guests_unlinked', public.cc_cell((
       SELECT count(*) FROM public.guest_supports g
        WHERE g.paid_at IS NOT NULL AND g.payer_email IS NOT NULL AND (_c IS NULL OR g.country_code = _c)
          AND NOT EXISTS (SELECT 1 FROM public.cc_identity_links l
                           WHERE l.type = 'guest_support' AND l.value = g.id::text))),
    'email_collisions_30d', public.cc_cell((
       SELECT count(*) FROM public.cc_audit a JOIN public.cc_contacts c ON c.id = a.contact_id
        WHERE a.action = 'email_collision' AND a.at > now() - INTERVAL '30 days'
          AND (_c IS NULL OR c.country = _c))),
    'open_tickets_over_30d', public.cc_cell((
       SELECT count(*) FROM public.cc_tickets t
        WHERE t.status IN ('open','pending','waiting_contact') AND t.category <> 'safeguarding'
          AND t.created_at < now() - INTERVAL '30 days' AND (_c IS NULL OR t.country = _c))),
    'bodies_past_retention', public.cc_cell((
       SELECT count(*) FROM public.cc_messages m JOIN public.cc_conversations v ON v.id = m.conversation_id
        WHERE public.cc_body_due(m.id) AND (_c IS NULL OR v.country = _c))));

  IF _c IS NOT NULL THEN _quality := _quality - 'contacts_without_country'; END IF;
  SELECT max(rolled_at) INTO _rolled FROM public.cc_metrics_runs;
  PERFORM public.cc_log('analytics_view', NULL, jsonb_build_object('country', _c, 'days', _d));
  RETURN jsonb_build_object('country', _c, 'days', _d, 'since', _since, 'rolled_at', _rolled,
    'small_hidden', NOT _admin, 'totals', _totals, 'gifts', _gifts, 'cohorts', _cohorts,
    'ltv', _ltv, 'quality', _quality);
END $$;

-- ---------------------------------------------------------------------
-- ٣) جدول الاحتفاظ (مجمّد) وكنسه
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cc_retention_policy (
  key       TEXT PRIMARY KEY,
  days      INTEGER NOT NULL CHECK (days >= 0),
  label_ar  TEXT NOT NULL,
  label_en  TEXT NOT NULL
);
INSERT INTO public.cc_retention_policy (key, days, label_ar, label_en) VALUES
  ('outbound_body', 90, 'نص الرسالة الصادرة يُحذف بعد ٩٠ يوماً وتبقى بياناتها الوصفية',
   'Outbound message text is removed after 90 days; its metadata stays'),
  ('inbound_body_after_close', 365, 'نص الوارد والملاحظات يُحذف بعد ١٢ شهراً من إغلاق التذكرة أو آخر رسالة',
   'Inbound text and notes are removed 12 months after the ticket closes or the last message'),
  ('lead_address_idle', 365, 'عنوان المهتم يُحذف بعد ١٢ شهراً بلا رسالة ولا تذكرة مفتوحة',
   'A lead''s address is removed after 12 months with no message and no open ticket'),
  ('intake_attempts', 30, 'سجل محاولات النموذج (هاشات) يُحذف بعد ٣٠ يوماً',
   'Form attempt records (hashes only) are removed after 30 days'),
  ('reply_tokens_expired', 0, 'هاشات رموز الرد تُحذف فور انتهائها',
   'Reply token hashes are removed once they expire')
ON CONFLICT (key) DO NOTHING;
ALTER TABLE public.cc_retention_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_retention_policy FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cc_retention_policy TO service_role;
DROP TRIGGER IF EXISTS cc_retention_policy_frozen ON public.cc_retention_policy;
CREATE TRIGGER cc_retention_policy_frozen BEFORE UPDATE OR DELETE ON public.cc_retention_policy
  FOR EACH ROW EXECUTE FUNCTION public.append_only();

ALTER TABLE public.cc_messages ADD COLUMN IF NOT EXISTS body_purged_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.cc_retention_days(_key TEXT)
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT days FROM public.cc_retention_policy WHERE key = _key
$$;
REVOKE ALL ON FUNCTION public.cc_retention_days(TEXT) FROM PUBLIC, anon, authenticated;

-- هل حان حذف نص هذه الرسالة؟ الصادرة بعد ٩٠ يوماً. الوارد والملاحظة بعد ١٢ شهراً من إغلاق
-- التذكرة، أو من آخر رسالة إن لم تكن تذكرة، ولا يُمسّ وارد تذكرة ما زالت مفتوحة.
CREATE OR REPLACE FUNCTION public.cc_body_due(_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.body_purged_at IS NULL AND (
    m.purge_after <= now()
    OR (m.direction = 'out'
        AND m.at < now() - make_interval(days => public.cc_retention_days('outbound_body')))
    OR (m.direction IN ('in','note') AND (
         SELECT CASE
           WHEN t.id IS NULL THEN v.last_message_at
           WHEN t.status IN ('resolved','spam') THEN COALESCE(t.resolved_at, t.updated_at)
           ELSE NULL END
           FROM public.cc_conversations v LEFT JOIN public.cc_tickets t ON t.conversation_id = v.id
          WHERE v.id = m.conversation_id)
         < now() - make_interval(days => public.cc_retention_days('inbound_body_after_close'))))
  FROM public.cc_messages m WHERE m.id = _id
$$;
REVOKE ALL ON FUNCTION public.cc_body_due(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_purged_text() RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT '[حُذف النص / text removed]'::text
$$;

CREATE OR REPLACE FUNCTION public.cc_retention_sweep(_limit INTEGER DEFAULT 5000)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _bodies INTEGER; _leads INTEGER; _attempts INTEGER; _tokens INTEGER;
        _lim INTEGER := least(greatest(COALESCE(_limit, 5000), 1), 50000);
BEGIN
  UPDATE public.cc_messages SET body = public.cc_purged_text(), body_purged_at = now()
   WHERE id IN (SELECT m.id FROM public.cc_messages m
                 WHERE m.body_purged_at IS NULL AND public.cc_body_due(m.id) LIMIT _lim);
  GET DIAGNOSTICS _bodies = ROW_COUNT;

  DELETE FROM public.lead_addresses a
   USING public.cc_contacts c
   WHERE c.id = a.contact_id AND c.kind = 'lead'
     AND a.created_at < now() - make_interval(days => public.cc_retention_days('lead_address_idle'))
     AND NOT EXISTS (SELECT 1 FROM public.cc_conversations v WHERE v.contact_id = c.id
                      AND v.last_message_at >= now() - make_interval(days => public.cc_retention_days('lead_address_idle')))
     AND NOT EXISTS (SELECT 1 FROM public.cc_tickets t JOIN public.cc_conversations v ON v.id = t.conversation_id
                      WHERE v.contact_id = c.id AND t.status NOT IN ('resolved','spam'));
  GET DIAGNOSTICS _leads = ROW_COUNT;

  DELETE FROM public.cc_intake_attempts
   WHERE at < now() - make_interval(days => public.cc_retention_days('intake_attempts'));
  GET DIAGNOSTICS _attempts = ROW_COUNT;

  DELETE FROM public.cc_reply_tokens
   WHERE expires_at < now() - make_interval(days => public.cc_retention_days('reply_tokens_expired'));
  GET DIAGNOSTICS _tokens = ROW_COUNT;

  IF _bodies + _leads + _attempts + _tokens > 0 THEN
    PERFORM public.cc_log('retention_sweep', NULL, jsonb_build_object('bodies', _bodies,
      'lead_addresses', _leads, 'intake_attempts', _attempts, 'reply_tokens', _tokens));
  END IF;
  RETURN jsonb_build_object('bodies', _bodies, 'lead_addresses', _leads,
    'intake_attempts', _attempts, 'reply_tokens', _tokens);
END $$;
REVOKE ALL ON FUNCTION public.cc_retention_sweep(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_retention_sweep(INTEGER) TO service_role;

-- ---------------------------------------------------------------------
-- ٤) طلبات صاحب البيانات
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cc_dsr_requests (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id   UUID NOT NULL REFERENCES public.cc_contacts(id),
  type         TEXT NOT NULL CHECK (type IN ('export','erasure')),
  reason       TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 10 AND 500),
  requested_by UUID NOT NULL,
  result       JSONB NOT NULL DEFAULT '{}'::jsonb,
  at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cc_dsr_requests_contact_idx ON public.cc_dsr_requests (contact_id, at DESC);
ALTER TABLE public.cc_dsr_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_dsr_requests FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS cc_dsr_requests_no_change ON public.cc_dsr_requests;
CREATE TRIGGER cc_dsr_requests_no_change BEFORE UPDATE OR DELETE ON public.cc_dsr_requests
  FOR EACH ROW EXECUTE FUNCTION public.cc_admin_append_only();
DROP TRIGGER IF EXISTS cc_dsr_requests_no_truncate ON public.cc_dsr_requests;
CREATE TRIGGER cc_dsr_requests_no_truncate BEFORE TRUNCATE ON public.cc_dsr_requests
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_admin_append_only();

-- كل هاش بريد يُعرف لهذه الجهة (هاش الجهة، وعنوان المهتم، وبريد الحساب، وبريد الدافع).
CREATE OR REPLACE FUNCTION public.cc_contact_hashes(_id UUID)
RETURNS TEXT[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(DISTINCT h) FILTER (WHERE h IS NOT NULL), '{}') FROM (
    SELECT c.email_hash AS h FROM public.cc_contacts c WHERE c.id = _id
    UNION ALL SELECT public.cc_user_email_hash(c.user_id) FROM public.cc_contacts c
               WHERE c.id = _id AND c.user_id IS NOT NULL
    UNION ALL SELECT a.email_hash FROM public.lead_addresses a WHERE a.contact_id = _id
    UNION ALL SELECT public.cc_email_hash(g.payer_email) FROM public.guest_supports g
               JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
              WHERE l.contact_id = _id) x
$$;
REVOKE ALL ON FUNCTION public.cc_contact_hashes(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_dsr_check(_id UUID, _reason TEXT)
RETURNS public.cc_contacts LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF _reason IS NULL OR length(btrim(_reason)) < 10 OR length(btrim(_reason)) > 500 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _c FROM public.cc_contacts WHERE id = _id;
  IF NOT FOUND OR _c.merged_into IS NOT NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  RETURN _c;
END $$;
REVOKE ALL ON FUNCTION public.cc_dsr_check(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- التصدير: ما يخصّ صاحب البيانات وحده. لا اسم طفل ولا صورته ولا معرّفه، ولا ملاحظة داخلية
-- (قد تذكر طفلاً)، ولا عنوان إشعار ولا نصّه، والبريد مقنّع؛ يُسلَّم إلى عنوانه المؤكَّد خارج المنصة.
CREATE OR REPLACE FUNCTION public.cc_dsr_export(_id UUID, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts; _req UUID := gen_random_uuid(); _out JSONB; _hashes TEXT[];
        _email TEXT;
BEGIN
  _c := public.cc_dsr_check(_id, _reason);
  _hashes := public.cc_contact_hashes(_id);
  IF _c.user_id IS NOT NULL THEN SELECT u.email INTO _email FROM auth.users u WHERE u.id = _c.user_id; END IF;
  IF _email IS NULL THEN SELECT a.email INTO _email FROM public.lead_addresses a WHERE a.contact_id = _id; END IF;

  _out := jsonb_build_object(
    'export_id', _req, 'generated_at', now(), 'format', 'kahatayn.dsr.v1',
    'contact', jsonb_build_object('kind', _c.kind, 'locale', _c.locale, 'country', _c.country,
       'payer_country', _c.payer_country, 'lifecycle', _c.lifecycle, 'created_at', _c.created_at,
       'erased_at', _c.erased_at, 'email_masked', public.mask_email(_email)),
    'consents', (SELECT COALESCE(jsonb_agg(jsonb_build_object('channel', e.channel, 'purpose', e.purpose,
        'action', e.action, 'basis', e.basis, 'text_version', e.text_version, 'source', e.source,
        'at', e.at) ORDER BY e.id), '[]'::jsonb)
        FROM public.cc_consent_events e WHERE e.contact_id = _id),
    'suppressions', (SELECT COALESCE(jsonb_agg(jsonb_build_object('channel', s.channel, 'scope', s.scope,
        'reason', s.reason, 'at', s.at) ORDER BY s.at), '[]'::jsonb)
        FROM public.cc_suppressions s WHERE s.address_hash = ANY (_hashes)),
    'messages', (SELECT COALESCE(jsonb_agg(jsonb_build_object('direction', m.direction,
        'channel', m.channel, 'purpose', m.purpose, 'at', m.at,
        'body', CASE WHEN m.body_purged_at IS NULL THEN m.body END,
        'attachment_names', m.attachment_names) ORDER BY m.at), '[]'::jsonb)
        FROM public.cc_messages m JOIN public.cc_conversations v ON v.id = m.conversation_id
       WHERE m.contact_id = _id AND m.direction IN ('in','out') AND NOT v.restricted),
    'tickets', (SELECT COALESCE(jsonb_agg(jsonb_build_object('status', t.status, 'category', t.category,
        'created_at', t.created_at, 'resolved_at', t.resolved_at) ORDER BY t.created_at), '[]'::jsonb)
        FROM public.cc_tickets t JOIN public.cc_conversations v ON v.id = t.conversation_id
       WHERE v.contact_id = _id AND NOT v.restricted),
    'notifications', (SELECT COALESCE(jsonb_agg(jsonb_build_object('purpose', n.purpose,
        'channel', n.channel, 'created_at', n.created_at) ORDER BY n.created_at), '[]'::jsonb)
        FROM public.notifications n
       WHERE n.contact_id = _id OR (_c.user_id IS NOT NULL AND n.user_id = _c.user_id)),
    'guest_supports', (SELECT COALESCE(jsonb_agg(jsonb_build_object('receipt_no', g.receipt_no,
        'kind', g.kind, 'country', g.country_code, 'status', g.status, 'amount', g.paid_amount,
        'currency', g.paid_currency, 'refunded_amount', g.refunded_amount, 'paid_at', g.paid_at,
        'claimed_at', g.claimed_at) ORDER BY g.created_at), '[]'::jsonb)
        FROM public.guest_supports g
        JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
       WHERE l.contact_id = _id),
    'sponsorships', (SELECT COALESCE(jsonb_agg(jsonb_build_object('country', o.country,
        'type', s.type, 'amount', s.amount, 'currency', s.currency, 'status', s.status,
        'started_at', s.started_at, 'ended_at', s.ended_at,
        'payments', (SELECT COALESCE(jsonb_agg(jsonb_build_object('amount', p.amount,
            'currency', p.currency, 'status', p.status, 'paid_at', p.paid_at,
            'period_start', p.period_start, 'period_end', p.period_end) ORDER BY p.created_at), '[]'::jsonb)
            FROM public.sponsorship_payments p WHERE p.sponsorship_id = s.id))
        ORDER BY s.created_at), '[]'::jsonb)
        FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
       WHERE _c.user_id IS NOT NULL AND s.sponsor_id = _c.user_id),
    'pledges', (SELECT COALESCE(jsonb_agg(jsonb_build_object('status', p.status,
        'created_at', p.created_at) ORDER BY p.created_at), '[]'::jsonb)
        FROM public.support_pledges p
        JOIN public.cc_identity_links l ON l.type = 'support_pledge' AND l.value = p.id::text
       WHERE l.contact_id = _id));

  INSERT INTO public.cc_dsr_requests (id, contact_id, type, reason, requested_by, result)
  VALUES (_req, _id, 'export', btrim(_reason), auth.uid(),
          jsonb_build_object('bytes', length(_out::text)));
  PERFORM public.cc_log('dsr_export', _id, jsonb_build_object('request', _req, 'reason', left(btrim(_reason), 500)));
  RETURN _out;
END $$;

-- السجلات المالية لا تُمس بمبالغها؛ يُزال ما يدل على الشخص فقط. الملاحظات للإضافة فقط
-- عادةً، والمحو وحده يستبدل نصّها، بعلامة جلسة يضعها cc_dsr_erase.
CREATE OR REPLACE FUNCTION public.cc_notes_guard()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND current_setting('cc.erasure', true) = 'on'
     AND NEW.body = public.cc_purged_text() AND NEW.id = OLD.id AND NEW.contact_id = OLD.contact_id
     AND NEW.author = OLD.author AND NEW.at = OLD.at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'cc_notes_append_only' USING ERRCODE = '42501';
END $$;
DROP TRIGGER IF EXISTS cc_notes_no_change ON public.cc_notes;
CREATE TRIGGER cc_notes_no_change BEFORE UPDATE OR DELETE ON public.cc_notes
  FOR EACH ROW EXECUTE FUNCTION public.cc_notes_guard();

-- الجهة الممحوّة لا يعود إليها هاش ولا يُرفع عنها المحو.
CREATE OR REPLACE FUNCTION public.cc_contacts_erased_guard()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.erased_at IS NOT NULL THEN
    NEW.erased_at := OLD.erased_at;
    NEW.email_hash := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cc_contacts_erased_guard ON public.cc_contacts;
CREATE TRIGGER cc_contacts_erased_guard BEFORE UPDATE ON public.cc_contacts
  FOR EACH ROW EXECUTE FUNCTION public.cc_contacts_erased_guard();

CREATE OR REPLACE FUNCTION public.cc_dsr_erase(_id UUID, _reason TEXT, _confirm BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts; _req UUID := gen_random_uuid(); _hashes TEXT[];
        _h TEXT; _msgs INTEGER; _notes INTEGER; _guests INTEGER; _leads INTEGER; _pending INTEGER;
BEGIN
  _c := public.cc_dsr_check(_id, _reason);
  IF NOT COALESCE(_confirm, false) THEN RAISE EXCEPTION 'confirm_required' USING ERRCODE = '22023'; END IF;
  -- يُقفل الصف أولاً ثم يُعاد قراءته، فلا يتسابق محوان على القراءة القديمة.
  SELECT * INTO _c FROM public.cc_contacts WHERE id = _id FOR UPDATE;
  IF _c.erased_at IS NOT NULL THEN RAISE EXCEPTION 'already_erased' USING ERRCODE = '22023'; END IF;
  -- حساب فريق أو إدارة لا يُمحى من هنا، ولا يمحو المدير نفسه.
  IF _c.user_id IS NOT NULL AND (_c.user_id = auth.uid()
       OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _c.user_id AND r.role::text <> 'sponsor')
       OR EXISTS (SELECT 1 FROM public.country_staff s WHERE s.user_id = _c.user_id)) THEN
    RAISE EXCEPTION 'staff_account' USING ERRCODE = '42501';
  END IF;
  _hashes := public.cc_contact_hashes(_id);

  -- إيقاف شامل دائم على كل هاش معروف: لا رسالة بعدها لأي غرض.
  FOREACH _h IN ARRAY _hashes LOOP
    INSERT INTO public.cc_suppressions (address_hash, channel, scope, reason, source)
    VALUES (_h, 'email', 'all', 'erasure', 'admin') ON CONFLICT DO NOTHING;
  END LOOP;

  UPDATE public.cc_messages SET body = public.cc_purged_text(), body_purged_at = now(),
         attachment_names = '{}'
   WHERE contact_id = _id AND body_purged_at IS NULL;
  GET DIAGNOSTICS _msgs = ROW_COUNT;
  UPDATE public.cc_conversations SET subject = NULL WHERE contact_id = _id;

  PERFORM set_config('cc.erasure', 'on', true);
  UPDATE public.cc_notes SET body = public.cc_purged_text()
   WHERE contact_id = _id AND body <> public.cc_purged_text();
  GET DIAGNOSTICS _notes = ROW_COUNT;
  PERFORM set_config('cc.erasure', 'off', true);

  DELETE FROM public.lead_addresses WHERE contact_id = _id;
  GET DIAGNOSTICS _leads = ROW_COUNT;

  -- بريد الدافع يزول، والمبلغ والعملة والتاريخ ورقم الإيصال تبقى للسجل المالي.
  UPDATE public.guest_supports g SET payer_email = NULL, payer_phone_e164 = NULL, updated_at = now()
    FROM public.cc_identity_links l
   WHERE l.type = 'guest_support' AND l.value = g.id::text AND l.contact_id = _id
     AND (g.payer_email IS NOT NULL OR g.payer_phone_e164 IS NOT NULL);
  GET DIAGNOSTICS _guests = ROW_COUNT;

  -- ما لم يُرسل بعد تتخطاه بوابة الإرسال (الجهة ممحوّة)، وما مضى يفقد عنوانه النصي.
  SELECT count(*) INTO _pending FROM public.notifications n
   WHERE (n.contact_id = _id OR (_c.user_id IS NOT NULL AND n.user_id = _c.user_id))
     AND n.email_state = 'pending';
  UPDATE public.notifications n SET recipient_email = NULL
   WHERE (n.contact_id = _id OR (_c.user_id IS NOT NULL AND n.user_id = _c.user_id))
     AND n.recipient_email IS NOT NULL AND n.email_state IS DISTINCT FROM 'pending';
  DELETE FROM public.guest_claim_sends cs
   USING public.guest_claim_tokens t, public.cc_identity_links l
   WHERE cs.token_hash = t.token_hash AND l.type = 'guest_support'
     AND l.value = t.guest_support_id::text AND l.contact_id = _id;

  UPDATE public.cc_contacts SET email_hash = NULL, erased_at = now(), updated_at = now()
   WHERE id = _id;

  INSERT INTO public.cc_dsr_requests (id, contact_id, type, reason, requested_by, result)
  VALUES (_req, _id, 'erasure', btrim(_reason), auth.uid(), jsonb_build_object(
    'suppressed', cardinality(_hashes), 'message_bodies', _msgs, 'notes', _notes,
    'lead_address', _leads, 'guest_supports', _guests));
  PERFORM public.cc_log('dsr_erase', _id, jsonb_build_object('request', _req,
    'reason', left(btrim(_reason), 500), 'suppressed', cardinality(_hashes)));
  RETURN jsonb_build_object('ok', true, 'request', _req, 'suppressed', cardinality(_hashes),
    'message_bodies', _msgs, 'notes', _notes, 'lead_address', _leads, 'guest_supports', _guests,
    'pending_notifications', _pending,
    -- بريد حساب العضو في auth.users لا يُمسّ هنا: يُمحى بحذف الحساب نفسه (دليل التشغيل).
    'account_email_retained', _c.user_id IS NOT NULL);
END $$;

-- سجل الطلبات لجهة: للمدير وحده، بلا نص التصدير.
CREATE OR REPLACE FUNCTION public.cc_dsr_list(_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id, 'type', r.type, 'reason', r.reason,
           'at', r.at, 'result', r.result, 'mine', r.requested_by = auth.uid()) ORDER BY r.at DESC), '[]'::jsonb)
            FROM public.cc_dsr_requests r WHERE r.contact_id = _id);
END $$;

REVOKE ALL ON FUNCTION public.cc_analytics(TEXT, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cc_dsr_export(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cc_dsr_erase(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cc_dsr_list(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_analytics(TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cc_dsr_export(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cc_dsr_erase(UUID, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cc_dsr_list(UUID) TO authenticated;
