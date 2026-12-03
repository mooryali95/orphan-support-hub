-- مركز التواصل، المرحلة الثالثة، المجموعة ١: كتالوج السمات ومنشئ الشرائح.
--
-- • cc_attribute_catalog: سمات ثابتة مسموح بها وحدها، لكل سمة أدنى مستوى إفصاح ونطاق أغراض،
--   ولا سمة للطفل (child_sensitive = false دائماً). الكتالوج يتغيّر بهجرة فقط.
-- • cc_segments: قواعد JSON يتحقق منها الخادم (cc_rules_check)؛ قاعدة بسمة خارج الكتالوج تُرفض.
--   تُترجم القاعدة إلى شرط SQL بقيم مقتبسة على عرض cc_segment_facts وحده، بلا SQL حرّ.
-- • المعاينة أعداد فقط، والخلايا تحت ٥ تُخفى عن فرق الدول، مع خمس عينات مقنّعة.
-- • التجميد يكتب لقطة cc_segment_snapshots وأعضاءها cc_segment_members (للإضافة فقط).
-- • العضوية تمرّ ببوابة comm_can_send (cc_gate)، والجهة بلا حساب (ضيف غير مرتبط أو مهتم)
--   لا تدخل شريحة تسويق إلا بموافقة صريحة لذلك الغرض.
-- • النطاق عبر country_can، وكل حفظ ومعاينة وتجميد يُدقَّق في cc_audit.

-- 1) الكتالوج
CREATE TABLE public.cc_attribute_catalog (
  key              TEXT PRIMARY KEY CHECK (key ~ '^[a-z_]{2,40}$'),
  value_type       TEXT NOT NULL CHECK (value_type IN ('text','int','bool')),
  ops              TEXT[] NOT NULL,
  allowed_values   TEXT[],
  min_level        TEXT NOT NULL CHECK (min_level IN ('anonymous','guest_unclaimed','partner','member','authorized_sponsor','staff')),
  allowed_purposes TEXT[] NOT NULL,
  child_sensitive  BOOLEAN NOT NULL DEFAULT false CHECK (NOT child_sensitive),
  label_ar         TEXT NOT NULL,
  label_en         TEXT NOT NULL,
  CHECK (ops <@ ARRAY['eq','neq','in','gte','lte']::TEXT[]),
  CHECK (allowed_purposes <@ ARRAY['service','impact','fundraising','survey','partner']::TEXT[])
);

INSERT INTO public.cc_attribute_catalog
  (key, value_type, ops, allowed_values, min_level, allowed_purposes, label_ar, label_en) VALUES
  ('country', 'text', '{eq,neq,in}', NULL, 'anonymous',
   '{service,impact,fundraising,survey,partner}', 'بلد الجهة', 'Contact country'),
  ('payer_country', 'text', '{eq,neq,in}', NULL, 'anonymous',
   '{service,impact,fundraising,survey,partner}', 'بلد الدافع', 'Payer country'),
  ('kind', 'text', '{eq,neq,in}', '{member,guest,lead,partner,past_donor}', 'anonymous',
   '{service,impact,fundraising,survey,partner}', 'النوع', 'Kind'),
  ('lifecycle', 'text', '{eq,neq,in}', '{lead,guest_paid,claimed,active,at_risk,lapsed,reactivated}', 'anonymous',
   '{service,impact,fundraising,survey}', 'مرحلة العلاقة', 'Lifecycle stage'),
  ('locale', 'text', '{eq,in}', '{ar,en}', 'anonymous',
   '{service,impact,fundraising,survey,partner}', 'اللغة', 'Language'),
  ('active_sponsorships', 'int', '{eq,gte,lte}', NULL, 'member',
   '{service,impact,fundraising,survey}', 'عدد الكفالات النشطة', 'Active sponsorships'),
  ('claimed', 'bool', '{eq}', NULL, 'anonymous',
   '{service,impact,fundraising,survey}', 'رُبط دعمه بحساب', 'Support claimed'),
  ('has_refund', 'bool', '{eq}', NULL, 'anonymous',
   '{service,impact}', 'له استرداد', 'Has a refund'),
  ('days_since_gift', 'int', '{gte,lte}', NULL, 'anonymous',
   '{service,impact,fundraising,survey}', 'أيام منذ آخر عطاء', 'Days since last gift');

CREATE OR REPLACE FUNCTION public.cc_catalog_frozen()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'cc_attribute_catalog_frozen' USING ERRCODE = '42501'; END $$;
CREATE TRIGGER cc_catalog_no_change BEFORE INSERT OR UPDATE OR DELETE ON public.cc_attribute_catalog
  FOR EACH ROW EXECUTE FUNCTION public.cc_catalog_frozen();
CREATE TRIGGER cc_catalog_no_truncate BEFORE TRUNCATE ON public.cc_attribute_catalog
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_catalog_frozen();

-- 2) الحقائق: عرض حيّ لكل جهة قائمة، أعمدته أسماء السمات نفسها. لا معرّف طفل فيه.
CREATE OR REPLACE VIEW public.cc_segment_facts AS
SELECT c.id AS contact_id, c.country, c.payer_country, c.kind, c.lifecycle, c.locale,
  COALESCE((SELECT count(*) FROM public.sponsorships s
             WHERE c.user_id IS NOT NULL AND s.sponsor_id = c.user_id AND s.status = 'active'), 0)::INTEGER
    AS active_sponsorships,
  EXISTS (SELECT 1 FROM public.guest_supports g
            JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
           WHERE l.contact_id = c.id AND g.claimed_at IS NOT NULL) AS claimed,
  EXISTS (SELECT 1 FROM public.guest_supports g
            JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
           WHERE l.contact_id = c.id AND (COALESCE(g.refunded_amount, 0) > 0 OR g.status = 'refunded'))
    AS has_refund,
  (SELECT (current_date - max(x.at)::date)::INTEGER FROM (
      SELECT g.paid_at AS at FROM public.guest_supports g
        JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
       WHERE l.contact_id = c.id AND g.paid_at IS NOT NULL
      UNION ALL
      SELECT p.created_at FROM public.support_pledges p
        JOIN public.cc_identity_links l ON l.type = 'support_pledge' AND l.value = p.id::text
       WHERE l.contact_id = c.id AND p.status = 'active') x) AS days_since_gift
FROM public.cc_contacts c
WHERE c.merged_into IS NULL AND c.erased_at IS NULL;
REVOKE ALL ON public.cc_segment_facts FROM PUBLIC, anon, authenticated;

-- 3) التحقق من القواعد: يرجع NULL إن صحّت، وإلا رمز السبب.
--    الشكل: {"match":"all"|"any","conditions":[{"attr":..,"op":..,"value":..}]} بحد ١٢ شرطاً.
CREATE OR REPLACE FUNCTION public.cc_rules_check(_rules JSONB, _purpose TEXT)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _cond JSONB; _a public.cc_attribute_catalog; _op TEXT; _v JSONB; _vals JSONB; _x JSONB; _n INTEGER;
BEGIN
  IF _purpose IS NULL OR _purpose NOT IN ('service','impact','fundraising','survey','partner') THEN
    RETURN 'bad_purpose';
  END IF;
  IF _rules IS NULL OR jsonb_typeof(_rules) <> 'object' THEN RETURN 'bad_rules'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(_rules) k WHERE k NOT IN ('match','conditions')) THEN
    RETURN 'bad_rules';
  END IF;
  IF COALESCE(_rules->>'match', '') NOT IN ('all','any') THEN RETURN 'bad_rules'; END IF;
  IF jsonb_typeof(_rules->'conditions') IS DISTINCT FROM 'array' THEN RETURN 'bad_rules'; END IF;
  _n := jsonb_array_length(_rules->'conditions');
  IF _n < 1 OR _n > 12 THEN RETURN 'bad_rules'; END IF;

  FOR _cond IN SELECT * FROM jsonb_array_elements(_rules->'conditions') LOOP
    IF jsonb_typeof(_cond) <> 'object' OR EXISTS (
         SELECT 1 FROM jsonb_object_keys(_cond) k WHERE k NOT IN ('attr','op','value')) THEN
      RETURN 'bad_rules';
    END IF;
    SELECT * INTO _a FROM public.cc_attribute_catalog WHERE key = _cond->>'attr';
    IF NOT FOUND THEN RETURN 'unknown_attribute'; END IF;
    IF NOT (_purpose = ANY (_a.allowed_purposes)) THEN RETURN 'attribute_purpose'; END IF;
    _op := _cond->>'op';
    IF _op IS NULL OR NOT (_op = ANY (_a.ops)) THEN RETURN 'bad_operator'; END IF;
    _v := _cond->'value';
    IF _op = 'in' THEN
      IF jsonb_typeof(_v) <> 'array' OR jsonb_array_length(_v) NOT BETWEEN 1 AND 60 THEN RETURN 'bad_value'; END IF;
      _vals := _v;
    ELSE
      _vals := jsonb_build_array(_v);
    END IF;
    FOR _x IN SELECT * FROM jsonb_array_elements(_vals) LOOP
      IF _a.value_type = 'bool' AND jsonb_typeof(_x) <> 'boolean' THEN RETURN 'bad_value'; END IF;
      IF _a.value_type = 'int' AND (jsonb_typeof(_x) <> 'number' OR (_x::text)::numeric <> trunc((_x::text)::numeric)
                                    OR (_x::text)::numeric NOT BETWEEN 0 AND 100000) THEN
        RETURN 'bad_value';
      END IF;
      IF _a.value_type = 'text' THEN
        IF jsonb_typeof(_x) <> 'string' THEN RETURN 'bad_value'; END IF;
        IF _a.allowed_values IS NOT NULL AND NOT ((_x #>> '{}') = ANY (_a.allowed_values)) THEN RETURN 'bad_value'; END IF;
        IF _a.allowed_values IS NULL AND (_x #>> '{}') !~ '^[A-Z]{2}$' THEN RETURN 'bad_value'; END IF;
      END IF;
    END LOOP;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.cc_rules_check(JSONB, TEXT) FROM PUBLIC, anon, authenticated;

-- أعلى مستوى إفصاح تطلبه سمات القاعدة.
CREATE OR REPLACE FUNCTION public.cc_rules_min_level(_rules JSONB)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT a.min_level FROM jsonb_array_elements(_rules->'conditions') c
                     JOIN public.cc_attribute_catalog a ON a.key = c->>'attr'
                    ORDER BY public.cc_level_rank(a.min_level) DESC LIMIT 1), 'anonymous')
$$;
REVOKE ALL ON FUNCTION public.cc_rules_min_level(JSONB) FROM PUBLIC, anon, authenticated;

-- الترجمة إلى شرط على cc_segment_facts f. لا تُستدعى إلا بعد cc_rules_check، فالأعمدة
-- من الكتالوج وحده والقيم مقتبسة.
CREATE OR REPLACE FUNCTION public.cc_rules_sql(_rules JSONB)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _cond JSONB; _a public.cc_attribute_catalog; _parts TEXT[] := '{}'; _lit TEXT; _col TEXT;
BEGIN
  FOR _cond IN SELECT * FROM jsonb_array_elements(_rules->'conditions') LOOP
    SELECT * INTO STRICT _a FROM public.cc_attribute_catalog WHERE key = _cond->>'attr';
    _col := format('f.%I', _a.key);
    IF _cond->>'op' = 'in' THEN
      SELECT string_agg(quote_literal(v), ',') INTO _lit FROM jsonb_array_elements_text(_cond->'value') v;
      _parts := _parts || format('%s IN (%s)', _col, _lit);
    ELSE
      _lit := CASE _a.value_type
                WHEN 'text' THEN quote_literal(_cond->>'value')
                WHEN 'int'  THEN ((_cond->>'value')::INTEGER)::TEXT
                ELSE ((_cond->>'value')::BOOLEAN)::TEXT END;
      _parts := _parts || format('%s %s %s', CASE WHEN _a.key = 'days_since_gift' THEN format('COALESCE(%s, 100001)', _col) ELSE _col END,
        CASE _cond->>'op' WHEN 'eq' THEN '=' WHEN 'neq' THEN 'IS DISTINCT FROM' WHEN 'gte' THEN '>=' ELSE '<=' END, _lit);
    END IF;
  END LOOP;
  RETURN '(' || array_to_string(_parts, CASE _rules->>'match' WHEN 'all' THEN ' AND ' ELSE ' OR ' END) || ')';
END $$;
REVOKE ALL ON FUNCTION public.cc_rules_sql(JSONB) FROM PUBLIC, anon, authenticated;

-- 4) الشرائح واللقطات
CREATE TABLE public.cc_segments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar       TEXT NOT NULL CHECK (length(btrim(name_ar)) BETWEEN 2 AND 120),
  name_en       TEXT CHECK (name_en IS NULL OR length(btrim(name_en)) BETWEEN 2 AND 120),
  purpose       TEXT NOT NULL CHECK (purpose IN ('service','impact','fundraising','survey','partner')),
  rules         JSONB NOT NULL,
  country_scope TEXT[] CHECK (country_scope IS NULL OR (cardinality(country_scope) BETWEEN 1 AND 60)),
  min_level     TEXT NOT NULL,
  version       INTEGER NOT NULL DEFAULT 1,
  owner         UUID NOT NULL,
  archived_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- الحارس الأخير: لا صف بقاعدة لم تمرّ بالتحقق، أيّاً كان الكاتب.
CREATE OR REPLACE FUNCTION public.cc_segments_validate()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _err TEXT := public.cc_rules_check(NEW.rules, NEW.purpose);
BEGIN
  IF _err IS NOT NULL THEN RAISE EXCEPTION '%', _err USING ERRCODE = '22023'; END IF;
  IF NEW.country_scope IS NOT NULL AND EXISTS (SELECT 1 FROM unnest(NEW.country_scope) c WHERE c !~ '^[A-Z]{2}$') THEN
    RAISE EXCEPTION 'bad_scope' USING ERRCODE = '22023';
  END IF;
  NEW.min_level := public.cc_rules_min_level(NEW.rules);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cc_segments_validate() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cc_segments_validate BEFORE INSERT OR UPDATE ON public.cc_segments
  FOR EACH ROW EXECUTE FUNCTION public.cc_segments_validate();

CREATE TABLE public.cc_segment_snapshots (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  segment_id    UUID NOT NULL REFERENCES public.cc_segments(id),
  version       INTEGER NOT NULL,
  purpose       TEXT NOT NULL,
  rules         JSONB NOT NULL,
  country_scope TEXT[],
  min_level     TEXT NOT NULL,
  member_count  INTEGER NOT NULL,
  frozen_by     UUID NOT NULL,
  frozen_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cc_segment_snapshots_seg_idx ON public.cc_segment_snapshots (segment_id, frozen_at DESC);

CREATE TABLE public.cc_segment_members (
  snapshot_id UUID NOT NULL REFERENCES public.cc_segment_snapshots(id),
  contact_id  UUID NOT NULL REFERENCES public.cc_contacts(id),
  country     TEXT,
  PRIMARY KEY (snapshot_id, contact_id)
);

CREATE OR REPLACE FUNCTION public.cc_segment_append_only()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '%_append_only', TG_TABLE_NAME USING ERRCODE = '42501'; END $$;
CREATE TRIGGER cc_snapshots_no_change BEFORE UPDATE OR DELETE ON public.cc_segment_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.cc_segment_append_only();
CREATE TRIGGER cc_snapshots_no_truncate BEFORE TRUNCATE ON public.cc_segment_snapshots
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_segment_append_only();
CREATE TRIGGER cc_seg_members_no_change BEFORE UPDATE OR DELETE ON public.cc_segment_members
  FOR EACH ROW EXECUTE FUNCTION public.cc_segment_append_only();
CREATE TRIGGER cc_seg_members_no_truncate BEFORE TRUNCATE ON public.cc_segment_members
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_segment_append_only();

ALTER TABLE public.cc_attribute_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_segments          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_segment_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_segment_members   ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_attribute_catalog, public.cc_segments, public.cc_segment_snapshots,
              public.cc_segment_members FROM PUBLIC, anon, authenticated;

-- 5) الصلاحية على نطاق: المدير لكل نطاق؛ فريق الدولة لنطاق محدّد كل دوله ضمن صلاحيته.
CREATE OR REPLACE FUNCTION public.cc_seg_can(_scope TEXT[], _need TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (public.is_admin() OR (
    _scope IS NOT NULL AND cardinality(_scope) > 0 AND NOT EXISTS (
      SELECT 1 FROM unnest(_scope) c WHERE NOT public.country_can(c, _need))))
$$;
REVOKE ALL ON FUNCTION public.cc_seg_can(TEXT[], TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_segment_scoped(_id UUID, _need TEXT)
RETURNS public.cc_segments LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _s public.cc_segments;
BEGIN
  SELECT * INTO _s FROM public.cc_segments WHERE id = _id AND archived_at IS NULL;
  IF NOT FOUND OR NOT public.cc_seg_can(_s.country_scope, 'read') THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF _need <> 'read' AND NOT public.cc_seg_can(_s.country_scope, 'manage') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN _s;
END $$;
REVOKE ALL ON FUNCTION public.cc_segment_scoped(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- 6) بوابة العضوية: comm_can_send بمستوى الشريحة، ثم الجهة بلا حساب تحتاج موافقة صريحة
--    لأي غرض تسويقي (الأثر ومصلحته المشروعة لا تكفي لضيف غير مرتبط أو مهتم).
CREATE OR REPLACE FUNCTION public.cc_segment_gate(_contact UUID, _purpose TEXT, _min_level TEXT)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _r TEXT := public.cc_gate(_contact, 'email', _purpose, NULL, false, _min_level);
BEGIN
  IF _r <> 'ok' THEN RETURN _r; END IF;
  IF _purpose IN ('impact','fundraising','survey','partner')
     AND (SELECT user_id FROM public.cc_contacts WHERE id = _contact) IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.cc_consent_current k
                      WHERE k.contact_id = _contact AND k.channel = 'email' AND k.purpose = _purpose
                        AND k.action IN ('grant','confirm')) THEN
    RETURN 'no_consent';
  END IF;
  RETURN 'ok';
END $$;
REVOKE ALL ON FUNCTION public.cc_segment_gate(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- المرشّحون مع سبب البوابة لكل منهم، داخل النطاق.
CREATE OR REPLACE FUNCTION public.cc_segment_eval(_s public.cc_segments)
RETURNS TABLE (contact_id UUID, country TEXT, reason TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.cc_rules_check(_s.rules, _s.purpose) IS NOT NULL THEN
    RAISE EXCEPTION 'bad_rules' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY EXECUTE format(
    'SELECT f.contact_id, f.country, public.cc_segment_gate(f.contact_id, $1, $2)
       FROM public.cc_segment_facts f
      WHERE %s AND ($3::text[] IS NULL OR f.country = ANY ($3::text[]))',
    public.cc_rules_sql(_s.rules))
  USING _s.purpose, _s.min_level, _s.country_scope;
END $$;
REVOKE ALL ON FUNCTION public.cc_segment_eval(public.cc_segments) FROM PUBLIC, anon, authenticated;

-- إخفاء الخلايا الصغيرة (١ إلى ٤) لغير المدير.
CREATE OR REPLACE FUNCTION public.cc_cell(_n BIGINT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN _n BETWEEN 1 AND 4 AND NOT public.is_admin() THEN 'null'::jsonb ELSE to_jsonb(_n) END
$$;
REVOKE ALL ON FUNCTION public.cc_cell(BIGINT) FROM PUBLIC, anon, authenticated;

-- 7) الواجهات
CREATE OR REPLACE FUNCTION public.cc_attribute_catalog_list()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_admin() OR EXISTS (
       SELECT 1 FROM public.country_staff s WHERE s.user_id = auth.uid())) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT jsonb_agg(jsonb_build_object('key', key, 'type', value_type, 'ops', ops,
            'values', allowed_values, 'min_level', min_level, 'purposes', allowed_purposes,
            'label_ar', label_ar, 'label_en', label_en) ORDER BY key)
          FROM public.cc_attribute_catalog);
END $$;
REVOKE ALL ON FUNCTION public.cc_attribute_catalog_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_attribute_catalog_list() TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_segment_save(
  _id UUID, _name_ar TEXT, _name_en TEXT, _purpose TEXT, _rules JSONB, _scope TEXT[])
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _err TEXT; _old public.cc_segments; _new UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  _err := public.cc_rules_check(_rules, _purpose);
  IF _err IS NOT NULL THEN RAISE EXCEPTION '%', _err USING ERRCODE = '22023'; END IF;
  IF _scope IS NOT NULL AND cardinality(_scope) = 0 THEN _scope := NULL; END IF;
  IF NOT public.cc_seg_can(_scope, 'manage') THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _id IS NULL THEN
    INSERT INTO public.cc_segments (name_ar, name_en, purpose, rules, country_scope, min_level, owner)
    VALUES (btrim(_name_ar), NULLIF(btrim(_name_en), ''), _purpose, _rules, _scope, 'anonymous', auth.uid())
    RETURNING id INTO _new;
  ELSE
    _old := public.cc_segment_scoped(_id, 'manage');
    UPDATE public.cc_segments SET name_ar = btrim(_name_ar), name_en = NULLIF(btrim(_name_en), ''),
           purpose = _purpose, rules = _rules, country_scope = _scope,
           version = version + 1, updated_at = now()
     WHERE id = _old.id;
    _new := _old.id;
  END IF;
  PERFORM public.cc_log('segment_save', NULL, jsonb_build_object('segment_id', _new,
    'purpose', _purpose, 'scope', _scope, 'rules', _rules));
  RETURN _new;
END $$;
REVOKE ALL ON FUNCTION public.cc_segment_save(UUID, TEXT, TEXT, TEXT, JSONB, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_segment_save(UUID, TEXT, TEXT, TEXT, JSONB, TEXT[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_segment_archive(_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s public.cc_segments := public.cc_segment_scoped(_id, 'manage');
BEGIN
  UPDATE public.cc_segments SET archived_at = now(), updated_at = now() WHERE id = _s.id;
  PERFORM public.cc_log('segment_archive', NULL, jsonb_build_object('segment_id', _s.id));
END $$;
REVOKE ALL ON FUNCTION public.cc_segment_archive(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_segment_archive(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_segment_list()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', s.id, 'name_ar', s.name_ar, 'name_en', s.name_en, 'purpose', s.purpose,
      'rules', s.rules, 'country_scope', s.country_scope, 'min_level', s.min_level,
      'version', s.version, 'updated_at', s.updated_at,
      'can_manage', public.cc_seg_can(s.country_scope, 'manage'),
      'last_snapshot', (SELECT jsonb_build_object('id', n.id, 'version', n.version,
                          'frozen_at', n.frozen_at, 'count', public.cc_cell(n.member_count))
                          FROM public.cc_segment_snapshots n WHERE n.segment_id = s.id
                         ORDER BY n.frozen_at DESC LIMIT 1)) ORDER BY s.updated_at DESC)
    FROM public.cc_segments s
   WHERE s.archived_at IS NULL AND public.cc_seg_can(s.country_scope, 'read')), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.cc_segment_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_segment_list() TO authenticated;

-- المعاينة: أعداد فقط مع تفصيل أسباب الاستبعاد والدول، وخمس عينات مقنّعة. لفريق الدولة
-- تُخفى الخلايا تحت ٥، ولا عينات إن كان المؤهَّلون أقل من ٥.
CREATE OR REPLACE FUNCTION public.cc_segment_preview(_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s public.cc_segments := public.cc_segment_scoped(_id, 'read');
        _matched BIGINT; _eligible BIGINT; _r JSONB;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS cc_seg_tmp (contact_id UUID, country TEXT, reason TEXT) ON COMMIT DROP;
  TRUNCATE cc_seg_tmp;
  INSERT INTO cc_seg_tmp SELECT * FROM public.cc_segment_eval(_s);
  SELECT count(*), count(*) FILTER (WHERE reason = 'ok') INTO _matched, _eligible FROM cc_seg_tmp;
  _r := jsonb_build_object(
    'segment_id', _s.id, 'version', _s.version, 'purpose', _s.purpose, 'min_level', _s.min_level,
    'matched', public.cc_cell(_matched), 'eligible', public.cc_cell(_eligible),
    'small_hidden', NOT public.is_admin(),
    'excluded', COALESCE((SELECT jsonb_object_agg(reason, public.cc_cell(n)) FROM (
        SELECT reason, count(*) n FROM cc_seg_tmp WHERE reason <> 'ok' GROUP BY reason) x), '{}'::jsonb),
    'by_country', COALESCE((SELECT jsonb_object_agg(COALESCE(country, '--'), public.cc_cell(n)) FROM (
        SELECT country, count(*) n FROM cc_seg_tmp WHERE reason = 'ok' GROUP BY country) x), '{}'::jsonb),
    'sample', CASE WHEN _eligible >= 5 OR public.is_admin() THEN COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'email_masked', public.mask_email(public.cc_contact_email(t.contact_id)),
        'country', t.country, 'kind', c.kind))
        FROM (SELECT * FROM cc_seg_tmp WHERE reason = 'ok' ORDER BY random() LIMIT 5) t
        JOIN public.cc_contacts c ON c.id = t.contact_id), '[]'::jsonb) ELSE '[]'::jsonb END);
  PERFORM public.cc_log('segment_preview', NULL, jsonb_build_object('segment_id', _s.id,
    'version', _s.version, 'matched', _matched, 'eligible', _eligible));
  RETURN _r;
END $$;
REVOKE ALL ON FUNCTION public.cc_segment_preview(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_segment_preview(UUID) TO authenticated;

-- التجميد: لقطة عند لحظة، بأعضاء مرّوا بالبوابة. تعليق البريد يمنع التجميد، لأن البوابة
-- حينها لا تُدخل أحداً، ولقطة فارغة تضلّل.
CREATE OR REPLACE FUNCTION public.cc_segment_freeze(_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s public.cc_segments := public.cc_segment_scoped(_id, 'manage'); _snap UUID; _n INTEGER;
BEGIN
  IF COALESCE((SELECT email_on_hold FROM public.platform_settings WHERE id), true) THEN
    RAISE EXCEPTION 'email_on_hold' USING ERRCODE = '55000';
  END IF;
  PERFORM 1 FROM public.cc_segments WHERE id = _s.id FOR UPDATE;
  CREATE TEMP TABLE IF NOT EXISTS cc_seg_tmp (contact_id UUID, country TEXT, reason TEXT) ON COMMIT DROP;
  TRUNCATE cc_seg_tmp;
  INSERT INTO cc_seg_tmp SELECT * FROM public.cc_segment_eval(_s);
  SELECT count(*) INTO _n FROM cc_seg_tmp WHERE reason = 'ok';
  INSERT INTO public.cc_segment_snapshots (segment_id, version, purpose, rules, country_scope,
                                           min_level, member_count, frozen_by)
  VALUES (_s.id, _s.version, _s.purpose, _s.rules, _s.country_scope, _s.min_level, _n, auth.uid())
  RETURNING id INTO _snap;
  INSERT INTO public.cc_segment_members (snapshot_id, contact_id, country)
  SELECT _snap, contact_id, country FROM cc_seg_tmp WHERE reason = 'ok';
  PERFORM public.cc_log('segment_freeze', NULL, jsonb_build_object('segment_id', _s.id,
    'snapshot_id', _snap, 'version', _s.version, 'count', _n));
  RETURN jsonb_build_object('snapshot_id', _snap, 'version', _s.version, 'count', public.cc_cell(_n));
END $$;
REVOKE ALL ON FUNCTION public.cc_segment_freeze(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_segment_freeze(UUID) TO authenticated;
