-- سجلّ القرارات وسجلّ التدقيق: من لا اسم له يُعرض بريده مقنّعاً لا كاملاً. فيهما كافلون لا موظّفون وحدهم، والسجلّ
-- يقرؤه كلّ مدير. ومرشّح الفعل يقبل الأفعال ذات النقطة («disbursement.created»)، وكان يرفضها فلا تُرشَّح.
-- وسجلّ التدقيق يعيد رمز ملفّ الطفل لا معرّفه، سواءٌ كُتب الكيان «orphan» أو «orphans»: كان الأوّل يُعيد المعرّف
-- بلا رمز. الجسمان كما كانا (20261230120000 و20261209110000) إلا هذه الأسطر.
-- ومن جمّد ملفّاً أو رفع تجميده لا يُسمّى لغير مسؤول الحماية إلا في «وثائق» (`freeze_actor_hidden`): اسمه يقول
-- إنّه تجميد حماية. والشاشة تقول «الإدارة»، سواءٌ كان مراجعةً أو حماية.
CREATE OR REPLACE FUNCTION public.admin_decision_log(_orphan uuid DEFAULT NULL::uuid, _kind text DEFAULT NULL::text, _before_at timestamp with time zone DEFAULT NULL::timestamp with time zone, _before_id text DEFAULT NULL::text, _limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _n INTEGER := LEAST(GREATEST(COALESCE(_limit, 30), 1), 100); _rows JSONB;
        _officer BOOLEAN := public.cc_is_safeguarding_officer();
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF _kind IS NOT NULL AND _kind NOT IN ('decisions', 'security') THEN
    RAISE EXCEPTION 'kind_unknown' USING ERRCODE = '22023';
  END IF;
  WITH ev AS (
    (SELECT l.id::text AS id, 'audit' AS src, l.created_at AS at, l.actor_id AS actor, l.action,
            CASE WHEN l.entity = 'orphans' THEN l.entity_id END AS orphan_id,
            l.meta->>'field' AS field, l.meta->'was' AS was, l.meta->'value' AS val,
            -- ما يُفهم به القرار؛ الملاحظة الحرّة لا تُعاد.
            jsonb_strip_nulls(jsonb_build_object(
              'choice', l.meta->>'choice', 'signal', l.meta->>'signal', 'severity', l.meta->>'severity',
              'status', l.meta->>'status', 'decision', l.meta->>'decision', 'from', l.meta->>'from',
              'to', l.meta->>'to', 'role', l.meta->>'role', 'records', l.meta->'records',
              'country', l.meta->>'country')) AS detail
       FROM public.audit_log l
      WHERE COALESCE(_kind, 'decisions') = 'decisions'
        AND (_orphan IS NULL OR (l.entity = 'orphans' AND l.entity_id = _orphan))
        AND (_before_at IS NULL OR (l.created_at, l.id::text) < (_before_at, _before_id))
      ORDER BY l.created_at DESC, l.id DESC LIMIT _n + 1)
    UNION ALL
    -- «أُبقيت القيمة»: الحسم بـkeep لا يكتب سطر تدقيق، فيُقرأ من التعارض نفسه.
    (SELECT d.id::text, 'conflict', d.resolved_at, d.resolved_by, 'golden_conflict_keep', d.orphan_id,
            d.field, d.current_value, COALESCE(d.proposed_value, d.office_value, d.wamy_value), '{}'::jsonb
       FROM public.data_conflicts d
      WHERE d.resolution = 'kept' AND d.resolved_at IS NOT NULL
        AND COALESCE(_kind, 'decisions') = 'decisions'
        AND (_orphan IS NULL OR d.orphan_id = _orphan)
        AND (_before_at IS NULL OR (d.resolved_at, d.id::text) < (_before_at, _before_id))
      ORDER BY d.resolved_at DESC, d.id DESC LIMIT _n + 1)
    UNION ALL
    (SELECT 'i' || lpad(g.id::text, 19, '0'), 'security', g.at,
            CASE WHEN _officer OR NOT public.freeze_actor_hidden(g.kind, g.detail) THEN g.actor END,
            g.kind, g.orphan_id, NULL, NULL, NULL,
            jsonb_strip_nulls(jsonb_build_object('action', g.detail->>'action', 'code', g.detail->>'code',
                                                 'unnamed', CASE WHEN NOT _officer AND public.freeze_actor_hidden(g.kind, g.detail) THEN true END,
                                                 'reason', CASE WHEN g.kind <> 'sec_orphan_frozen' OR _officer
                                                                  THEN g.detail->>'reason' END)) AS detail
       FROM public.integrity_log g
      WHERE g.kind LIKE 'sec\_%' AND COALESCE(_kind, 'security') = 'security'
        AND (_orphan IS NULL OR g.orphan_id = _orphan)
        AND (_before_at IS NULL OR (g.at, 'i' || lpad(g.id::text, 19, '0')) < (_before_at, _before_id))
      ORDER BY g.at DESC, g.id DESC LIMIT _n + 1)
  ), page AS (
    SELECT ev.*, COALESCE(NULLIF(btrim(p.full_name), ''), public.mask_email(u.email)) AS actor_name,
           o.code AS code, o.country_code AS country
      FROM ev
      LEFT JOIN public.profiles p ON p.id = ev.actor
      LEFT JOIN auth.users u ON u.id = ev.actor
      LEFT JOIN public.orphans o ON o.id = ev.orphan_id
     ORDER BY ev.at DESC, ev.id DESC
     LIMIT _n + 1)
  SELECT jsonb_agg(jsonb_build_object(
           'id', id, 'src', src, 'at', at, 'actor', actor_name, 'action', action, 'orphan_id', orphan_id,
           'code', code, 'country', COALESCE(country, detail->>'country'), 'field', field,
           'from', was, 'to', val, 'detail', detail) ORDER BY at DESC, id DESC)
    INTO _rows FROM page;
  _rows := COALESCE(_rows, '[]'::jsonb);
  RETURN jsonb_build_object(
    'rows', CASE WHEN jsonb_array_length(_rows) > _n THEN _rows - _n ELSE _rows END,
    'has_more', jsonb_array_length(_rows) > _n);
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
  IF _action IS NOT NULL AND _action !~ '^[a-z_]{2,60}([.][a-z_]{2,60})?$' THEN RAISE EXCEPTION 'filter_invalid' USING ERRCODE = '22023'; END IF;
  IF _entity IS NOT NULL AND _entity !~ '^[a-z_]{2,60}$' THEN RAISE EXCEPTION 'filter_invalid' USING ERRCODE = '22023'; END IF;
  IF _country IS NOT NULL AND _country !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'filter_invalid' USING ERRCODE = '22023'; END IF;

  WITH page AS (
    SELECT l.id, l.created_at, l.actor_id, l.action, l.entity,
           -- معرّف الطفل لا يُعاد؛ رمز الملفّ يكفي للتتبّع.
           CASE WHEN l.entity IN ('orphan', 'orphans') THEN NULL ELSE l.entity_id END AS entity_id,
           o.code AS code, COALESCE(o.country_code, l.meta->>'country') AS country,
           jsonb_strip_nulls(jsonb_build_object(
             'field', l.meta->>'field', 'choice', l.meta->>'choice', 'signal', l.meta->>'signal',
             'severity', l.meta->>'severity', 'status', l.meta->>'status', 'decision', l.meta->>'decision',
             'from', l.meta->>'from', 'to', l.meta->>'to', 'role', l.meta->>'role',
             'source', l.meta->>'source', 'reevaluated', l.meta->'reevaluated')) AS detail
      FROM public.audit_log l
      LEFT JOIN public.orphans o ON l.entity IN ('orphan', 'orphans') AND o.id = l.entity_id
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
           'actor', COALESCE(NULLIF(btrim(pr.full_name), ''), public.mask_email(u.email)),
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

-- سجلّ الاطّلاع يجيب «من فتح ملفّ هذا الطفل؟»: الموظّف يُسمّى، فبريدٌ مقنّع لا يُسأل عنه أحد. والكافل يبقى مقنّعاً.
CREATE FUNCTION public.access_viewer_name(_viewer uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE(
      CASE WHEN public.has_role(u.id, 'admin') OR EXISTS (SELECT 1 FROM public.country_staff s WHERE s.user_id = u.id)
             THEN left(NULLIF(btrim(p.full_name), ''), 80) END,
      public.mask_email(u.email))
    FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id WHERE u.id = _viewer
$fn$;
REVOKE ALL ON FUNCTION public.access_viewer_name(uuid) FROM PUBLIC, anon, authenticated;

DO $patch$
DECLARE _r RECORD; _def TEXT;
BEGIN
  FOR _r IN SELECT * FROM (VALUES
    (1, 'public.child_access_summary(uuid)', $a$'viewer', public.mask_email(u.email),$a$,
        $b$'viewer', public.access_viewer_name(u.id),$b$),
    (2, 'public.admin_records(text,text,text,integer,integer)', $a$l.viewed_at AS created_at, l.scopes, u.email,$a$,
        $b$l.viewed_at AS created_at, l.scopes, l.viewer_id, u.email,$b$),
    (3, 'public.admin_records(text,text,text,integer,integer)', $a$'viewer', public.mask_email(b.email),$a$,
        $b$'viewer', public.access_viewer_name(b.viewer_id),$b$)
  ) v(n, fn, old, new) ORDER BY n
  LOOP
    _def := pg_get_functiondef(_r.fn::regprocedure);
    IF length(_def) - length(replace(_def, _r.old, '')) <> length(_r.old) THEN
      RAISE EXCEPTION 'patch failed: % (%)', _r.fn, _r.n;
    END IF;
    EXECUTE replace(_def, _r.old, _r.new);
  END LOOP;
END $patch$;
