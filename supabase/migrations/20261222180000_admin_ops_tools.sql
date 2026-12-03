-- =====================================================================
-- أدوات الإدارة: نسخ طرق نطاقٍ إلى دول عدّة داخل مسودة، وتمييز أسعار الصرف
-- المزروعة، وقائمة تقارير المكاتب للمراجعة والنشر من لوحة الإدارة.
-- لا يُعدَّل هنا جدول، ولا تُمسّ قاعدة الاعتماد بأربع أعين: النسخ يسجّل الناسخ
-- محرّراً للنسخة (payment_set_touch) فلا يعتمدها هو.
-- =====================================================================

-- 1) نسخ طرق نطاقٍ إلى دول عدّة، في المسودة وحدها، ذرّياً، مع التدقيق لكل دولة.
CREATE OR REPLACE FUNCTION public.admin_payment_routes_copy(_set UUID, _from TEXT, _to TEXT[])
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _status TEXT; _src JSONB; _c TEXT; _n INTEGER := 0; _before JSONB;
BEGIN
  PERFORM public.payment_admin_guard();
  SELECT status INTO _status FROM public.payment_route_sets WHERE id = _set FOR UPDATE;
  IF _status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'not_draft' USING ERRCODE = '22023'; END IF;
  IF _from IS NULL OR NOT (_from = 'DEFAULT' OR _from ~ '^[A-Z]{2}$') THEN
    RAISE EXCEPTION 'bad_scope' USING ERRCODE = '22023';
  END IF;
  IF _to IS NULL OR cardinality(_to) = 0 OR cardinality(_to) > 60 THEN
    RAISE EXCEPTION 'bad_targets' USING ERRCODE = '22023';
  END IF;
  FOREACH _c IN ARRAY _to LOOP
    IF _c IS NULL OR _c !~ '^[A-Z]{2}$' OR _c = _from THEN
      RAISE EXCEPTION 'bad_targets' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  _src := public.payment_routes_json(_set, _from, false);
  IF _src IS NULL OR jsonb_array_length(_src) = 0 THEN
    RAISE EXCEPTION 'empty_source' USING ERRCODE = '22023';
  END IF;
  FOREACH _c IN ARRAY (SELECT array_agg(DISTINCT x) FROM unnest(_to) x) LOOP
    _before := public.payment_routes_json(_set, _c, false);
    DELETE FROM public.payment_routes WHERE set_id = _set AND scope = _c;
    INSERT INTO public.payment_routes
      (set_id, scope, priority, provider_id, method_code, label_ar, label_en, currency,
       min_amount, max_amount, recurring, enabled, env)
    SELECT _set, _c, r.priority, r.provider_id, r.method_code, r.label_ar, r.label_en, r.currency,
           r.min_amount, r.max_amount, r.recurring, r.enabled, r.env
      FROM public.payment_routes r WHERE r.set_id = _set AND r.scope = _from;
    PERFORM public.payment_audit('routes_copy', _set, jsonb_build_object(
      'scope', _c, 'from', _from, 'before', _before,
      'after', public.payment_routes_json(_set, _c, false)));
    _n := _n + 1;
  END LOOP;
  PERFORM public.payment_set_touch(_set);
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.admin_payment_routes_copy(UUID, TEXT, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_payment_routes_copy(UUID, TEXT, TEXT[]) TO authenticated;

-- 2) أسعار الصرف: الصفّ المزروع (مصدره يبدأ بـ seed:) يُعلَّم، فلا يخفي الحالة الفارغة.
CREATE OR REPLACE FUNCTION public.fx_source_is_seed(_source TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$ SELECT COALESCE(_source, '') ILIKE 'seed:%' $$;

CREATE OR REPLACE FUNCTION public.admin_fx_overview()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _d INTEGER := public.fx_max_age_days();
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'max_age_days', _d,
    'rates', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'base', l.base, 'quote', l.quote, 'rate', l.rate, 'as_of', l.as_of,
               'source', l.source, 'indicative', l.indicative,
               'seed', public.fx_source_is_seed(l.source),
               'updated_at', l.created_at, 'updated_by', l.created_by,
               'fresh', l.as_of >= CURRENT_DATE - _d)
             ORDER BY l.base, l.quote)
        FROM (SELECT DISTINCT ON (base, quote) *
                FROM public.fx_rates ORDER BY base, quote, as_of DESC, created_at DESC) l),
      '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_fx_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fx_overview() TO authenticated;

-- 3) تقارير المكاتب للإدارة: كل الحالات، مع عدد الضيوف الذين ينتظرون تذكير
--    «أول تقرير منشور» في دولة التقرير. لا يُعرض متن التقرير ولا مرفقاته هنا.
CREATE OR REPLACE FUNCTION public.admin_office_reports(_status TEXT DEFAULT NULL, _limit INTEGER DEFAULT 100)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF _status IS NOT NULL AND _status NOT IN ('draft', 'submitted', 'published') THEN
    RAISE EXCEPTION 'bad_status' USING ERRCODE = '22023';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(x ORDER BY x->>'sort' DESC) FROM (
      SELECT jsonb_build_object(
               'id', r.id, 'office_id', o.id, 'office', o.name, 'country', o.country_code,
               'title', r.title, 'status', r.status,
               'period_start', r.period_start, 'period_end', r.period_end,
               'created_at', r.created_at, 'published_at', r.published_at,
               'attachments_count', cardinality(r.attachments),
               'waiting_guests', (SELECT count(*) FROM public.guest_supports g
                                   WHERE g.country_code = o.country_code
                                     AND g.status = 'paid' AND g.claimed_by IS NULL
                                     AND g.payer_email IS NOT NULL
                                     AND g.paid_at > now() - interval '23 days'
                                     AND NOT EXISTS (SELECT 1 FROM public.notifications n
                                                      WHERE n.entity_id = g.id
                                                        AND n.guest_mail = 'first_report')),
               'sort', r.updated_at) AS x
        FROM public.office_reports r JOIN public.offices o ON o.id = r.office_id
       WHERE _status IS NULL OR r.status = _status
       ORDER BY r.updated_at DESC
       LIMIT LEAST(GREATEST(COALESCE(_limit, 100), 1), 300)) q), '[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_office_reports(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_office_reports(TEXT, INTEGER) TO authenticated;
