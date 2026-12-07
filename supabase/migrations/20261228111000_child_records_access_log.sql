-- =====================================================================
-- مساحة «الأطفال» في الإدارة، وسجلّ الاطّلاع على ملفّ الطفل الخاصّ
-- ---------------------------------------------------------------------
-- 1) `child_access_log` (20261123200000) يصير سجلّاً للإلحاق وحده: نوع المطّلع
--    (admin · country_staff · sponsor · org · other) ودولة الطفل يحسبهما الخادم لا
--    العميل، وسطرٌ واحد لكلّ مطّلعٍ على كلّ طفلٍ في الساعة، ولا عنوان IP. يكتبه
--    `child_access_record` وحده (داخليّ، لا يُمنح لأحد)، من قراءتَي الملفّ الخاصّ:
--    `orphan_view` (التفصيل) و`country_child_file` (ملفّ الفريق).
-- 2) `child_access_summary`: للمشرف بجلسة aal2، ولمشرف الدولة (`country_can … manage`)؛
--    غيرهما وملفٌّ مجهول وملفٌّ في دولةٍ أخرى `not_found` سواء. لا يصل الكافلَ ولا العموم.
-- 3) `admin_children_search` و`admin_child_overview`: قراءةٌ فقط، بنطاق `country_can … read`.
--    الإضافة والتعديل يبقيان في طرقهما: سجلّ WAMY وطابور الربط، والإدخال، و`golden_evaluate`.
-- 4) الاحتفاظ: 24 شهراً في `data_retention_policy`، ويمحو `child_access_log_sweep` ما قبلها.
-- =====================================================================

ALTER TABLE public.child_access_log
  ADD COLUMN IF NOT EXISTS viewer_kind TEXT NOT NULL DEFAULT 'other'
    CHECK (viewer_kind IN ('admin', 'country_staff', 'sponsor', 'org', 'other')),
  ADD COLUMN IF NOT EXISTS country_code TEXT;
UPDATE public.child_access_log l SET country_code = o.country_code
  FROM public.orphans o WHERE o.id = l.orphan_id AND l.country_code IS NULL;
CREATE INDEX IF NOT EXISTS idx_child_access_log_dedupe
  ON public.child_access_log (orphan_id, viewer_id, viewed_at DESC);

-- للإلحاق وحده: لا تعديل أبداً، ولا حذف إلا من كنس الاحتفاظ.
CREATE OR REPLACE FUNCTION public.child_access_log_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('kahatayn.child_access_sweep', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'child_access_log_append_only' USING ERRCODE = '42501';
END $fn$;
REVOKE ALL ON FUNCTION public.child_access_log_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_child_access_log_guard ON public.child_access_log;
CREATE TRIGGER trg_child_access_log_guard BEFORE UPDATE OR DELETE ON public.child_access_log
  FOR EACH ROW EXECUTE FUNCTION public.child_access_log_guard();
REVOKE ALL ON public.child_access_log FROM PUBLIC, anon, authenticated;

-- الكاتب الوحيد. النوع من الأدوار في القاعدة، فلا يُنتحل.
CREATE OR REPLACE FUNCTION public.child_access_record(_orphan UUID, _scopes TEXT[])
RETURNS VOID LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _uid UUID := auth.uid(); _o public.orphans; _kind TEXT;
BEGIN
  IF _uid IS NULL THEN RETURN; END IF;
  SELECT * INTO _o FROM public.orphans WHERE id = _orphan;
  IF _o.id IS NULL THEN RETURN; END IF;
  -- سطرٌ لكلّ مطّلعٍ وطفلٍ في الساعة؛ القفل يمنع سطرين من طلبين متزامنين.
  PERFORM pg_advisory_xact_lock(hashtextextended(_uid::text || ':' || _orphan::text, 7));
  IF EXISTS (SELECT 1 FROM public.child_access_log l
              WHERE l.orphan_id = _orphan AND l.viewer_id = _uid
                AND l.viewed_at > now() - interval '1 hour') THEN
    RETURN;
  END IF;
  _kind := CASE
    WHEN public.has_role(_uid, 'admin') THEN 'admin'
    WHEN EXISTS (SELECT 1 FROM public.country_staff s
                  WHERE s.user_id = _uid AND s.country_code = _o.country_code) THEN 'country_staff'
    WHEN EXISTS (SELECT 1 FROM public.care_organizations c
                  WHERE c.id = _o.org_id AND c.owner_id = _uid) THEN 'org'
    WHEN EXISTS (SELECT 1 FROM public.sponsorships s
                  WHERE s.orphan_id = _orphan AND s.sponsor_id = _uid) THEN 'sponsor'
    ELSE 'other' END;
  INSERT INTO public.child_access_log (viewer_id, orphan_id, scopes, viewer_kind, country_code)
  VALUES (_uid, _orphan, COALESCE(_scopes, '{}'), _kind, _o.country_code);
END $fn$;
REVOKE ALL ON FUNCTION public.child_access_record(UUID, TEXT[]) FROM PUBLIC, anon, authenticated;

-- التفصيل: الغلاف نفسه، بالكاتب الموحّد.
CREATE OR REPLACE FUNCTION public.orphan_view(_orphan UUID)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _out JSONB := public.orphan_view_core(_orphan); _scopes TEXT[];
BEGIN
  IF auth.uid() IS NOT NULL AND _out ? 'detail' THEN
    SELECT COALESCE(array_agg(x), '{}') INTO _scopes
      FROM jsonb_array_elements_text(COALESCE(_out->'scopes', '[]'::jsonb)) x;
    PERFORM public.child_access_record(_orphan, _scopes);
  END IF;
  RETURN _out;
END $fn$;
REVOKE ALL ON FUNCTION public.orphan_view(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.orphan_view(UUID) TO anon, authenticated;

-- ملفّ الفريق: البدن كما في 20261127200000، ويُسجَّل الاطّلاع بعد اجتياز النطاق.
CREATE OR REPLACE FUNCTION public.country_child_file(_orphan UUID)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _country TEXT; _o public.orphans;
BEGIN
  _country := (SELECT country_code FROM public.orphans WHERE id = _orphan);
  IF NOT public.country_can(_country, 'read') THEN
    RAISE EXCEPTION 'country_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO _o FROM public.orphans WHERE id = _orphan;
  IF _o.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'orphan_unknown'); END IF;
  PERFORM public.child_access_record(_o.id, ARRAY['team_file']);

  RETURN jsonb_build_object(
    'id', _o.id, 'code', _o.code, 'name', _o.display_name, 'country', _o.country_code,
    'status', _o.status, 'trust', public.golden_trust(_o.id)->>'state',
    'office_mode', public.golden_office_mode(_o.country_code),
    'fields', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'field', fa.field, 'field_group', fa.field_group, 'risk', fa.risk,
        'owner', public.golden_effective_owner(fa.owner, public.golden_office_mode(_o.country_code)),
        'value', s.value, 'from_role', s.from_role, 'applied_at', s.applied_at,
        'pinned', s.pinned_until_after IS NOT NULL,
        'wamy', (SELECT jsonb_build_object('value', w.value, 'observed_at', w.observed_at, 'source', w.source)
                   FROM public.orphan_field_observations w
                  WHERE w.orphan_id = _o.id AND w.field = fa.field AND w.role = 'wamy'),
        'office', (SELECT jsonb_build_object('value', f.value, 'observed_at', f.observed_at, 'source', f.source)
                     FROM public.orphan_field_observations f
                    WHERE f.orphan_id = _o.id AND f.field = fa.field AND f.role = 'office'),
        'open_conflict', EXISTS (SELECT 1 FROM public.data_conflicts d
                                  WHERE d.orphan_id = _o.id AND d.field = fa.field AND d.status = 'open'))
        ORDER BY fa.sort_order)
      FROM public.field_authority fa
      LEFT JOIN public.orphan_field_state s ON s.orphan_id = _o.id AND s.field = fa.field
     WHERE s.orphan_id IS NOT NULL
        OR EXISTS (SELECT 1 FROM public.orphan_field_observations x WHERE x.orphan_id = _o.id AND x.field = fa.field)),
      '[]'::jsonb),
    'history', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'field', h.field, 'role', h.role, 'source', h.source, 'value', h.value, 'was', h.was,
        'changed', h.changed, 'observed_at', h.observed_at, 'received_at', h.received_at) ORDER BY h.id DESC)
      FROM (SELECT * FROM public.orphan_field_history WHERE orphan_id = _o.id ORDER BY id DESC LIMIT 200) h),
      '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.country_child_file(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.country_child_file(UUID) TO authenticated;

-- عتبة التنبيه: مطّلعون مختلفون على طفلٍ واحد خلال 24 ساعة.
CREATE OR REPLACE FUNCTION public.child_access_alert_threshold()
RETURNS INTEGER LANGUAGE sql IMMUTABLE AS $$ SELECT 6 $$;
REVOKE ALL ON FUNCTION public.child_access_alert_threshold() FROM PUBLIC, anon, authenticated;

-- من يقرأ السجلّ: المشرف بجلسة aal2، أو مشرف الدولة. غير ذلك not_found.
CREATE OR REPLACE FUNCTION public.child_access_reader(_country TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF public.has_role(auth.uid(), 'admin') THEN
    IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
      RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
    END IF;
    RETURN true;
  END IF;
  RETURN _country IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.country_staff s
     WHERE s.user_id = auth.uid() AND s.country_code = _country AND s.role = 'supervisor')
    AND public.country_can(_country, 'manage');
END $fn$;
REVOKE ALL ON FUNCTION public.child_access_reader(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.child_access_summary(_orphan UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _country TEXT := (SELECT country_code FROM public.orphans WHERE id = _orphan);
        _distinct24 INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  IF _country IS NULL OR NOT public.child_access_reader(_country) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  SELECT count(DISTINCT viewer_id) INTO _distinct24 FROM public.child_access_log
   WHERE orphan_id = _orphan AND viewed_at > now() - interval '24 hours';
  RETURN jsonb_build_object(
    'ok', true,
    'total', (SELECT count(*) FROM public.child_access_log WHERE orphan_id = _orphan),
    'distinct_viewers', (SELECT count(DISTINCT viewer_id) FROM public.child_access_log WHERE orphan_id = _orphan),
    'distinct_24h', _distinct24,
    'threshold', public.child_access_alert_threshold(),
    'alert', _distinct24 >= public.child_access_alert_threshold(),
    'by_kind', COALESCE((SELECT jsonb_object_agg(viewer_kind, jsonb_build_object('views', n, 'viewers', v))
                           FROM (SELECT viewer_kind, count(*) n, count(DISTINCT viewer_id) v
                                   FROM public.child_access_log WHERE orphan_id = _orphan
                                  GROUP BY viewer_kind) k), '{}'::jsonb),
    'recent', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                  'viewer', public.mask_email(u.email), 'kind', r.viewer_kind, 'at', r.viewed_at)
                  ORDER BY r.viewed_at DESC)
                FROM (SELECT * FROM public.child_access_log WHERE orphan_id = _orphan
                       ORDER BY viewed_at DESC LIMIT 20) r
                LEFT JOIN auth.users u ON u.id = r.viewer_id), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.child_access_summary(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.child_access_summary(UUID) TO authenticated;

-- بحث «الأطفال»: الدولة والحالة ومستوى التوثيق. بلا صورٍ ولا مواقع.
CREATE OR REPLACE FUNCTION public.admin_children_search(
  _q TEXT DEFAULT NULL, _country TEXT DEFAULT NULL, _status TEXT DEFAULT NULL,
  _level TEXT DEFAULT NULL, _limit INTEGER DEFAULT 50, _offset INTEGER DEFAULT 0)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _lim INTEGER := LEAST(GREATEST(COALESCE(_limit, 50), 1), 100);
  _off INTEGER := GREATEST(COALESCE(_offset, 0), 0);
  _c TEXT := NULLIF(btrim(COALESCE(_country, '')), '');
  _st TEXT := NULLIF(btrim(COALESCE(_status, '')), '');
  _lv TEXT := NULLIF(btrim(COALESCE(_level, '')), '');
  _pat TEXT := CASE WHEN NULLIF(btrim(COALESCE(_q, '')), '') IS NULL THEN NULL
                    ELSE '%' || replace(replace(replace(btrim(_q), '\', '\\'), '%', '\%'), '_', '\_') || '%' END;
BEGIN
  IF NOT public.is_admin() AND (_c IS NULL OR NOT public.country_can(_c, 'read')) THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH base AS (
      SELECT o.id, o.code, o.display_name, o.country_code, o.status::text AS status,
             o.monthly_need, o.funded_monthly, o.currency, o.created_at,
             CASE WHEN t->>'state' = 'verified' AND t->>'basis' = 'two_sources' THEN 'two_sources'
                  WHEN t->>'state' = 'verified' THEN 'primary_source'
                  ELSE 'under_review' END AS level,
             t->>'state' AS trust
        FROM public.orphans o, LATERAL (SELECT public.golden_trust(o.id) AS t) x
       WHERE (_c IS NULL OR o.country_code = _c)
         AND (_st IS NULL OR o.status::text = _st)
         AND (_pat IS NULL OR o.code ILIKE _pat OR o.display_name ILIKE _pat))
    SELECT jsonb_build_object(
      'total', (SELECT count(*) FROM base WHERE _lv IS NULL OR level = _lv),
      'rows', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', b.id, 'code', b.code, 'name', b.display_name, 'country', b.country_code,
          'status', b.status, 'level', b.level, 'trust', b.trust,
          'need', b.monthly_need, 'funded', b.funded_monthly, 'currency', b.currency,
          'sponsors', (SELECT count(*) FROM public.sponsorships s
                        WHERE s.orphan_id = b.id AND s.status IN ('active', 'paused')),
          'open_conflicts', (SELECT count(*) FROM public.data_conflicts d
                              WHERE d.orphan_id = b.id AND d.status = 'open'))
          ORDER BY b.created_at DESC)
        FROM (SELECT * FROM base WHERE _lv IS NULL OR level = _lv
               ORDER BY created_at DESC LIMIT _lim OFFSET _off) b), '[]'::jsonb)));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_children_search(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_children_search(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;

-- نظرةٌ واحدة على الملفّ: الاحتياجات، والكفالات، والتوثيق، وخطّ التحديثات (بلا وسائط).
CREATE OR REPLACE FUNCTION public.admin_child_overview(_orphan UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _o public.orphans;
BEGIN
  SELECT * INTO _o FROM public.orphans WHERE id = _orphan;
  IF _o.id IS NULL OR NOT public.country_can(_o.country_code, 'read') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  RETURN jsonb_build_object(
    'ok', true, 'id', _o.id, 'code', _o.code, 'name', _o.display_name,
    'country', _o.country_code, 'status', _o.status,
    'currency', COALESCE(_o.currency, (SELECT p.currency FROM public.platform_settings p LIMIT 1)),
    'need', _o.monthly_need, 'funded', _o.funded_monthly,
    'org', (SELECT c.name FROM public.care_organizations c WHERE c.id = _o.org_id),
    'verification', public.public_verification(_o.id),
    'trust', public.golden_trust(_o.id)->>'state',
    'accepts', public.golden_accepts_new_support(_o.id),
    'documents', public.orphan_verification(_o.id),
    'needs', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'category', n.category, 'title', n.title, 'amount', n.monthly_amount) ORDER BY n.created_at)
      FROM public.orphan_needs n WHERE n.orphan_id = _o.id), '[]'::jsonb),
    'sponsorships', COALESCE((SELECT jsonb_object_agg(status, n)
      FROM (SELECT s.status::text AS status, count(*) n FROM public.sponsorships s
             WHERE s.orphan_id = _o.id GROUP BY 1) x), '{}'::jsonb),
    'open_conflicts', (SELECT count(*) FROM public.data_conflicts d
                        WHERE d.orphan_id = _o.id AND d.status = 'open'),
    'updates', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', u.id, 'kind', u.kind, 'status', u.status, 'caption', u.caption_ar,
        'created_at', u.created_at, 'reviewed_at', u.reviewed_at) ORDER BY u.created_at DESC)
      FROM (SELECT * FROM public.child_updates WHERE orphan_id = _o.id
             ORDER BY created_at DESC LIMIT 30) u), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_child_overview(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_child_overview(UUID) TO authenticated;

-- الاحتفاظ: سنتان، ثم يُمحى ما قبلهما (خدمة وحدها، من التسوية).
INSERT INTO public.data_retention_policy (entity, basis, retain_months, note) VALUES
  ('child_access_log', 'legitimate_interest', 24,
   'سجلّ الاطّلاع على ملفّ الطفل الخاصّ: من ومتى وبأيّ صفة، بلا IP؛ يُمحى بعد 24 شهراً.')
ON CONFLICT (entity) DO UPDATE
  SET basis = EXCLUDED.basis, retain_months = EXCLUDED.retain_months, note = EXCLUDED.note, updated_at = now();

CREATE OR REPLACE FUNCTION public.child_access_log_sweep()
RETURNS INTEGER LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _n INTEGER;
BEGIN
  PERFORM set_config('kahatayn.child_access_sweep', 'on', true);
  DELETE FROM public.child_access_log
   WHERE viewed_at < now() - make_interval(months => (
     SELECT COALESCE(retain_months, 24) FROM public.data_retention_policy WHERE entity = 'child_access_log'));
  GET DIAGNOSTICS _n = ROW_COUNT;
  PERFORM set_config('kahatayn.child_access_sweep', 'off', true);
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.child_access_log_sweep() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.child_access_log_sweep() TO service_role;

-- التبويب القديم «سجلّ الاطّلاع» (`admin_records('access_log')`): بريدٌ مقنّع وجلسة aal2،
-- كملخّص الطفل. يُرقَّع البدن القائم بدل نسخه.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.admin_records(text,text,text,integer,integer)'::regprocedure);
BEGIN
  _def := replace(_def, E'  IF _kind = ''orphans'' THEN',
    E'  IF _kind = ''access_log'' AND COALESCE(auth.jwt()->>''aal'', '''') <> ''aal2'' THEN\n    RAISE EXCEPTION ''mfa_required'' USING ERRCODE = ''42501'';\n  END IF;\n\n  IF _kind = ''orphans'' THEN');
  _def := replace(_def, E'''viewer'', b.email', E'''viewer'', public.mask_email(b.email)');
  IF position('mfa_required' in _def) = 0 OR position('mask_email(b.email)' in _def) = 0 THEN
    RAISE EXCEPTION 'admin_records patch failed';
  END IF;
  EXECUTE _def;
END $patch$;
