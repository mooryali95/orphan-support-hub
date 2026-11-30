-- =====================================================================
-- الحوكمة (المرحلة الثالثة): محاكاة الظلّ قبل التفعيل، وعارض audit_log
-- ---------------------------------------------------------------------
-- 1) admin_country_source_preview: يقرأ ولا يكتب. يحسب ما سيتغيّر لو نُقلت
--    الدولة إلى وضعٍ آخر: الحقول التي ينتقل مالكها، والفروق التي ستُفتح،
--    والحقول الحرجة التي ستنتظر اعتماداً بشرياً، والتحديثات التلقائية.
--    أعدادٌ فقط، بلا قيمةٍ ولا اسم طفل، والانتقال خطوةً خطوة (none ثم shadow
--    ثم active) يُعلَن هنا قبل أن يُحفظ.
-- 2) admin_audit_log: صفحات من audit_log بمرشّحات (الفعل، الكيان، الدولة،
--    المنفّذ، المدّة)، بتفاصيل من قائمةٍ مسموحة: لا قيم حقول ولا ملاحظات حرّة.
-- كلتاهما للإدارة وحدها: is_admin() داخل الدالّة، والتنفيذ لـauthenticated فقط.
-- لا جداول جديدة، فلقطة صلاحيات الجداول لا تتغيّر، والدالّتان خارج قائمة الزائر.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.admin_country_source_preview(_country text, _mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _was TEXT; _groups JSONB; _tot JSONB; _files INTEGER; _no_office INTEGER;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _country) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'country_unknown');
  END IF;
  IF _mode NOT IN ('none', 'shadow', 'active') THEN RETURN jsonb_build_object('ok', false, 'code', 'mode_unknown'); END IF;
  _was := public.golden_office_mode(_country);

  WITH fa AS (
    SELECT f.field, f.field_group, f.risk,
           public.golden_effective_owner(f.owner, _was) AS own_was,
           public.golden_effective_owner(f.owner, _mode) AS own_to
      FROM public.field_authority f WHERE f.owner <> 'platform'
  ), fv AS (
    SELECT fa.*, CASE WHEN fa.own_to = 'wamy' THEN (CASE WHEN _mode IN ('shadow', 'active') THEN 'office' END)
                      ELSE 'wamy' END AS ver_to
      FROM fa
  ), ob AS (
    SELECT o.id AS orphan_id, fv.field, fv.field_group, fv.risk, fv.own_was, fv.own_to, fv.ver_to,
           w.value AS wv, x.value AS ov, st.value AS sv
      FROM public.orphans o
      CROSS JOIN fv
      LEFT JOIN public.orphan_field_observations w ON w.orphan_id = o.id AND w.field = fv.field AND w.role = 'wamy'
      LEFT JOIN public.orphan_field_observations x ON x.orphan_id = o.id AND x.field = fv.field AND x.role = 'office'
      LEFT JOIN public.orphan_field_state st ON st.orphan_id = o.id AND st.field = fv.field
     WHERE o.country_code = _country AND (w.value IS NOT NULL OR x.value IS NOT NULL)
  ), ev AS (
    SELECT ob.*,
           CASE WHEN ob.own_to = 'wamy' THEN ob.wv ELSE ob.ov END AS nv,
           (ob.ver_to IS NOT NULL AND ob.wv IS NOT NULL AND ob.ov IS NOT NULL
             AND NOT public.golden_same(ob.wv, ob.ov)) AS disagrees
      FROM ob
  ), cl AS (
    SELECT ev.*,
           (ev.own_was <> ev.own_to AND ev.nv IS NOT NULL AND ev.sv IS NOT NULL
             AND NOT public.golden_same(ev.sv, ev.nv)) AS moves
      FROM ev
  )
  SELECT
    COALESCE((SELECT jsonb_object_agg(g.field_group, jsonb_build_object(
               'owner_was', g.own_was, 'owner_to', g.own_to, 'verifier_to', g.ver_to,
               'disagreements', COALESCE(c.dis, 0), 'holds', COALESCE(c.holds, 0), 'updates', COALESCE(c.upd, 0)))
                FROM (SELECT DISTINCT ON (field_group) field_group, own_was, own_to, ver_to
                        FROM fv ORDER BY field_group, (own_was <> own_to) DESC) g
                LEFT JOIN (SELECT field_group,
                                  count(*) FILTER (WHERE disagrees) AS dis,
                                  count(*) FILTER (WHERE moves AND risk = 'critical') AS holds,
                                  count(*) FILTER (WHERE moves AND risk <> 'critical') AS upd
                             FROM cl GROUP BY field_group) c ON c.field_group = g.field_group), '{}'::jsonb),
    jsonb_build_object(
      'disagreements', (SELECT count(*) FROM cl WHERE disagrees),
      'holds', (SELECT count(*) FROM cl WHERE moves AND risk = 'critical'),
      'updates', (SELECT count(*) FROM cl WHERE moves AND risk <> 'critical'),
      'children', (SELECT count(DISTINCT orphan_id) FROM cl WHERE disagrees OR moves))
    INTO _groups, _tot;

  SELECT count(*), count(*) FILTER (WHERE NOT EXISTS (
           SELECT 1 FROM public.orphan_field_observations f WHERE f.orphan_id = o.id AND f.role = 'office'))
    INTO _files, _no_office
    FROM public.orphans o WHERE o.country_code = _country;

  RETURN jsonb_build_object('ok', true, 'from', _was, 'to', _mode,
    'step', CASE WHEN _was = _mode THEN 'unchanged'
                 WHEN _was = 'none' AND _mode = 'active' THEN 'shadow_first'
                 ELSE 'ok' END,
    'files', _files, 'without_office', CASE WHEN _mode = 'none' THEN 0 ELSE _no_office END,
    'totals', _tot, 'groups', _groups);
END $function$;

CREATE OR REPLACE FUNCTION public.admin_audit_log(
  _action text DEFAULT NULL, _entity text DEFAULT NULL, _country text DEFAULT NULL,
  _actor uuid DEFAULT NULL, _since timestamptz DEFAULT NULL, _until timestamptz DEFAULT NULL,
  _before_at timestamptz DEFAULT NULL, _before_id uuid DEFAULT NULL, _limit integer DEFAULT 40)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _n INTEGER := LEAST(GREATEST(COALESCE(_limit, 40), 1), 100); _rows JSONB; _facets JSONB;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF _action IS NOT NULL AND _action !~ '^[a-z_]{2,60}$' THEN RAISE EXCEPTION 'filter_invalid' USING ERRCODE = '22023'; END IF;
  IF _entity IS NOT NULL AND _entity !~ '^[a-z_]{2,60}$' THEN RAISE EXCEPTION 'filter_invalid' USING ERRCODE = '22023'; END IF;
  IF _country IS NOT NULL AND _country !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'filter_invalid' USING ERRCODE = '22023'; END IF;

  WITH page AS (
    SELECT l.id, l.created_at, l.actor_id, l.action, l.entity,
           -- معرّف الطفل لا يُعاد؛ رمز الملفّ يكفي للتتبّع.
           CASE WHEN l.entity = 'orphans' THEN NULL ELSE l.entity_id END AS entity_id,
           o.code AS code, COALESCE(o.country_code, l.meta->>'country') AS country,
           jsonb_strip_nulls(jsonb_build_object(
             'field', l.meta->>'field', 'choice', l.meta->>'choice', 'signal', l.meta->>'signal',
             'severity', l.meta->>'severity', 'status', l.meta->>'status', 'decision', l.meta->>'decision',
             'from', l.meta->>'from', 'to', l.meta->>'to', 'role', l.meta->>'role',
             'source', l.meta->>'source', 'reevaluated', l.meta->'reevaluated')) AS detail
      FROM public.audit_log l
      LEFT JOIN public.orphans o ON l.entity = 'orphans' AND o.id = l.entity_id
     WHERE (_action IS NULL OR l.action = _action)
       AND (_entity IS NULL OR l.entity = _entity)
       AND (_actor IS NULL OR l.actor_id = _actor)
       AND (_country IS NULL OR COALESCE(o.country_code, l.meta->>'country') = _country)
       AND (_since IS NULL OR l.created_at >= _since)
       AND (_until IS NULL OR l.created_at < _until)
       AND (_before_at IS NULL OR (l.created_at, l.id) < (_before_at, _before_id))
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT _n + 1)
  SELECT jsonb_agg(jsonb_build_object(
           'id', p.id, 'at', p.created_at, 'actor_id', p.actor_id,
           'actor', COALESCE(NULLIF(btrim(pr.full_name), ''), u.email),
           'action', p.action, 'entity', p.entity, 'entity_id', p.entity_id,
           'code', p.code, 'country', p.country, 'detail', p.detail) ORDER BY p.created_at DESC, p.id DESC)
    INTO _rows
    FROM page p
    LEFT JOIN public.profiles pr ON pr.id = p.actor_id
    LEFT JOIN auth.users u ON u.id = p.actor_id;
  _rows := COALESCE(_rows, '[]'::jsonb);

  -- المرشّحات المتاحة تُعاد مع الصفحة الأولى وحدها.
  IF _before_at IS NULL THEN
    SELECT jsonb_build_object(
      'actions', COALESCE((SELECT jsonb_agg(a ORDER BY a) FROM (SELECT DISTINCT action AS a FROM public.audit_log) x), '[]'),
      'entities', COALESCE((SELECT jsonb_agg(e ORDER BY e) FROM (SELECT DISTINCT entity AS e FROM public.audit_log
                                                                 WHERE entity IS NOT NULL) y), '[]'))
      INTO _facets;
  END IF;

  RETURN jsonb_build_object(
    'rows', (SELECT COALESCE(jsonb_agg(r), '[]'::jsonb) FROM (
               SELECT r FROM jsonb_array_elements(_rows) WITH ORDINALITY t(r, i) WHERE i <= _n ORDER BY i) z),
    'has_more', jsonb_array_length(_rows) > _n,
    'facets', _facets);
END $function$;

CREATE INDEX IF NOT EXISTS idx_audit_action_time ON public.audit_log (action, created_at DESC, id DESC);

REVOKE ALL ON FUNCTION public.admin_country_source_preview(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_country_source_preview(text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_audit_log(text, text, text, uuid, timestamptz, timestamptz, timestamptz, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_audit_log(text, text, text, uuid, timestamptz, timestamptz, timestamptz, uuid, integer) TO authenticated;
