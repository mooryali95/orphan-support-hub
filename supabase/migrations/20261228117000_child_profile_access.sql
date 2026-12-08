-- =====================================================================
-- ملفّ الطفل الكامل وإفصاحه الديناميكيّ بيد الإدارة (docs/design/child-profile-access.ar.md)
-- ---------------------------------------------------------------------
-- قرار المالك (8 ديسمبر 2026): لكلّ طفلٍ ملفٌّ كامل (الهوية، الصور، التعليم، ملخّص صحّي،
-- الأنشطة، التحديثات) يُحدَّث باستمرار، ولا يراه إلا من تأذن له الإدارة.
--
-- 1) المنع هو الأصل. لكلّ قسمٍ مستوى إفصاح في `child_profile_sections`:
--    closed (للفريق وحده، ولا يُمنح) · grant (بمنحٍ صريح فقط) · trusted_sponsor (منحٌ صريح،
--    أو كافلٌ نشط لهذا الطفل موسومٌ «موثوق لدى الندوة» `wamy_trusted`).
-- 2) المنح لكلّ مطّلعٍ ولكلّ طفلٍ ولكلّ قسم (`child_profile_grants`)، بانتهاءٍ اختياريّ، يكتبه
--    مشرفٌ بجلسة aal2 بسبب، ويُسحب بسبب، ويحمل وسوماً للتصفية، ويحمل الطلب الذي نشأ منه.
-- 3) الكافل يطلب قسماً بسبب (`child_profile_requests`)، والإدارة تحسم؛ القبول يُنشئ منحاً
--    موسوماً بالطلب (`request_id` ووسم `request`).
-- 4) كلّ قراءةٍ للملفّ تمرّ بـ`child_access_record` (سجلّ الاطّلاع الموحّد، سطرٌ في الساعة)
--    وتُكتب كلّها في `child_profile_audit` (للإلحاق وحده) بالأقسام التي رُئيت.
-- 5) الصور: الدالّة تعيد مسارات الخزنة فقط، والخادم يوقّعها لدقائق بعد اجتياز الفحص.
--    لا شيء من هذا في العرض العامّ ولا الضيف ولا الإشعارات ولا المساعد ولا التجربة.
-- جداولٌ بلا سياسة عميل؛ كلّ وصولٍ عبر دوالّ DEFINER بمنحٍ صريح.
-- =====================================================================

-- ── الأقسام ومستوياتها ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.child_profile_sections (
  section TEXT PRIMARY KEY CHECK (section IN ('identity', 'photos', 'education',
                                              'health_summary', 'activities', 'updates')),
  level TEXT NOT NULL DEFAULT 'grant' CHECK (level IN ('closed', 'grant', 'trusted_sponsor')),
  sort_order INTEGER NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.child_profile_sections (section, level, sort_order) VALUES
  ('identity', 'grant', 1), ('photos', 'grant', 2), ('education', 'grant', 3),
  ('health_summary', 'closed', 4), ('activities', 'grant', 5), ('updates', 'grant', 6)
ON CONFLICT (section) DO NOTHING;

-- ── محتوى الأقسام النصّية (التعليم، الملخّص الصحّي، الأنشطة) ───────────
CREATE TABLE IF NOT EXISTS public.child_profile_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orphan_id UUID NOT NULL REFERENCES public.orphans(id) ON DELETE CASCADE,
  section TEXT NOT NULL CHECK (section IN ('education', 'health_summary', 'activities')),
  body TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  entry_date DATE NOT NULL DEFAULT current_date,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_child_profile_entries ON public.child_profile_entries (orphan_id, section, entry_date DESC);

-- ── وسوم المطّلعين («موثوق لدى الندوة» وغيره) ─────────────────────────
CREATE TABLE IF NOT EXISTS public.child_viewer_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  tag TEXT NOT NULL CHECK (tag ~ '^[a-z0-9_]{2,40}$'),
  reason TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
  set_by UUID NOT NULL,
  set_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  revoked_by UUID
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_child_viewer_tags_live
  ON public.child_viewer_tags (user_id, tag) WHERE revoked_at IS NULL;

-- ── الطلبات ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.child_profile_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orphan_id UUID NOT NULL REFERENCES public.orphans(id) ON DELETE CASCADE,
  requester_id UUID NOT NULL,
  section TEXT NOT NULL REFERENCES public.child_profile_sections(section),
  reason TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 10 AND 500),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by UUID,
  decided_at TIMESTAMPTZ,
  decision_note TEXT CHECK (decision_note IS NULL OR length(decision_note) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT child_profile_requests_decision CHECK (
    (status = 'pending' AND decided_by IS NULL AND decided_at IS NULL)
    OR (status <> 'pending' AND decided_by IS NOT NULL AND decided_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_child_profile_requests_pending
  ON public.child_profile_requests (orphan_id, requester_id, section) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_child_profile_requests_status ON public.child_profile_requests (status, created_at);

-- ── المنح ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.child_profile_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orphan_id UUID NOT NULL REFERENCES public.orphans(id) ON DELETE CASCADE,
  viewer_id UUID NOT NULL,
  section TEXT NOT NULL REFERENCES public.child_profile_sections(section),
  expires_at TIMESTAMPTZ,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
  tags TEXT[] NOT NULL DEFAULT '{}',
  request_id UUID REFERENCES public.child_profile_requests(id),
  granted_by UUID NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  revoked_by UUID,
  revoke_reason TEXT CHECK (revoke_reason IS NULL OR length(revoke_reason) <= 500),
  CONSTRAINT child_profile_grants_tags CHECK (
    cardinality(tags) <= 10 AND array_to_string(tags, ',') ~ '^([a-z0-9_]{2,40}(,[a-z0-9_]{2,40})*)?$')
);
CREATE INDEX IF NOT EXISTS idx_child_profile_grants_lookup
  ON public.child_profile_grants (orphan_id, viewer_id, section) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_child_profile_grants_tags ON public.child_profile_grants USING gin (tags);

-- ── السجلّ (للإلحاق وحده) ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.child_profile_audit (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor UUID,
  action TEXT NOT NULL CHECK (action IN ('read', 'grant', 'revoke', 'request', 'decide',
                                         'tag_set', 'tag_revoke', 'section_level', 'entry_add')),
  orphan_id UUID,
  viewer_id UUID,
  section TEXT,
  grant_id UUID,
  request_id UUID,
  reason TEXT,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_child_profile_audit_orphan ON public.child_profile_audit (orphan_id, at DESC);

CREATE OR REPLACE FUNCTION public.child_profile_audit_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  RAISE EXCEPTION 'child_profile_audit_append_only' USING ERRCODE = '42501';
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_audit_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_child_profile_audit_guard ON public.child_profile_audit;
CREATE TRIGGER trg_child_profile_audit_guard BEFORE UPDATE OR DELETE ON public.child_profile_audit
  FOR EACH ROW EXECUTE FUNCTION public.child_profile_audit_guard();

-- المنح لا يُحذف ولا يُعدَّل إلا سحبُه (مرّةً واحدة).
CREATE OR REPLACE FUNCTION public.child_profile_grants_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'child_profile_grant_immutable' USING ERRCODE = '42501';
  END IF;
  IF OLD.revoked_at IS NOT NULL
     OR (to_jsonb(NEW) - 'revoked_at' - 'revoked_by' - 'revoke_reason')
        IS DISTINCT FROM (to_jsonb(OLD) - 'revoked_at' - 'revoked_by' - 'revoke_reason') THEN
    RAISE EXCEPTION 'child_profile_grant_immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_grants_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_child_profile_grants_guard ON public.child_profile_grants;
CREATE TRIGGER trg_child_profile_grants_guard BEFORE UPDATE OR DELETE ON public.child_profile_grants
  FOR EACH ROW EXECUTE FUNCTION public.child_profile_grants_guard();

-- لا سياسة عميل: RLS مفعّل والصلاحيات مسحوبة.
DO $$
DECLARE _t TEXT;
BEGIN
  FOREACH _t IN ARRAY ARRAY['child_profile_sections', 'child_profile_entries', 'child_viewer_tags',
                            'child_profile_requests', 'child_profile_grants', 'child_profile_audit'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', _t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', _t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', _t);
  END LOOP;
END $$;
REVOKE ALL ON SEQUENCE public.child_profile_audit_id_seq FROM PUBLIC, anon, authenticated;

-- ── مساعدات داخلية (لا تُمنح لعميل) ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.child_profile_admin_strong()
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_admin_strong() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.child_viewer_has_tag(_user UUID, _tag TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.child_viewer_tags t
                  WHERE t.user_id = _user AND t.tag = _tag AND t.revoked_at IS NULL);
$$;
REVOKE ALL ON FUNCTION public.child_viewer_has_tag(UUID, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.child_profile_active_sponsor(_user UUID, _orphan UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.sponsorships s
                  WHERE s.sponsor_id = _user AND s.orphan_id = _orphan
                    AND s.status::text IN ('active', 'paused') AND s.ended_at IS NULL);
$$;
REVOKE ALL ON FUNCTION public.child_profile_active_sponsor(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- القرار الواحد: هل يرى هذا المطّلعُ هذا القسمَ من هذا الطفل الآن؟ المنع هو الأصل.
CREATE OR REPLACE FUNCTION public.child_profile_can(_user UUID, _orphan UUID, _section TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _level TEXT;
BEGIN
  IF _user IS NULL OR _orphan IS NULL THEN RETURN false; END IF;
  SELECT level INTO _level FROM public.child_profile_sections WHERE section = _section;
  IF _level IS NULL OR _level = 'closed' THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.child_profile_grants g
              WHERE g.orphan_id = _orphan AND g.viewer_id = _user AND g.section = _section
                AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > now())) THEN
    RETURN true;
  END IF;
  RETURN _level = 'trusted_sponsor'
     AND public.child_viewer_has_tag(_user, 'wamy_trusted')
     AND public.child_profile_active_sponsor(_user, _orphan);
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_can(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.child_profile_user_by_email(_email TEXT)
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.id FROM auth.users u
   WHERE lower(u.email) = lower(btrim(COALESCE(_email, ''))) AND u.email_confirmed_at IS NOT NULL
   LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.child_profile_user_by_email(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.child_profile_section_ok(_s TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT _s IN ('identity', 'photos', 'education', 'health_summary', 'activities', 'updates');
$$;
REVOKE ALL ON FUNCTION public.child_profile_section_ok(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.child_profile_tags_clean(_tags TEXT[])
RETURNS TEXT[] LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(array_agg(DISTINCT lower(btrim(t)) ORDER BY lower(btrim(t))), '{}')
    FROM unnest(COALESCE(_tags, '{}')) t WHERE btrim(t) <> '';
$$;
REVOKE ALL ON FUNCTION public.child_profile_tags_clean(TEXT[]) FROM PUBLIC, anon, authenticated;

-- ── قسمٌ واحد من الملفّ (البناء؛ لا فحص هنا، يناديه من فحص) ───────────
CREATE OR REPLACE FUNCTION public.child_profile_section_data(_o public.orphans, _section TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  RETURN CASE _section
    WHEN 'identity' THEN jsonb_build_object(
      'name', _o.display_name, 'gender', _o.gender, 'birth_date', _o.birth_date,
      'city', _o.city, 'region', _o.region, 'country', _o.country_code)
    WHEN 'photos' THEN jsonb_build_object('items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', u.id, 'kind', u.kind, 'path', u.storage_path, 'poster_path', u.poster_path,
        'caption', u.caption_ar, 'at', u.reviewed_at) ORDER BY u.reviewed_at DESC)
      FROM (SELECT * FROM public.child_updates
             WHERE orphan_id = _o.id AND status = 'approved' AND kind IN ('photo', 'video')
               AND guardian_consent ORDER BY reviewed_at DESC LIMIT 30) u), '[]'::jsonb))
    WHEN 'updates' THEN jsonb_build_object('items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', u.id, 'kind', u.kind, 'caption', u.caption_ar, 'at', u.reviewed_at) ORDER BY u.reviewed_at DESC)
      FROM (SELECT * FROM public.child_updates
             WHERE orphan_id = _o.id AND status = 'approved' ORDER BY reviewed_at DESC LIMIT 50) u), '[]'::jsonb))
    ELSE jsonb_build_object(
      'stage', CASE WHEN _section = 'education' THEN _o.education_stage END,
      'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', e.id, 'body', e.body, 'date', e.entry_date)
                                         ORDER BY e.entry_date DESC, e.created_at DESC)
        FROM (SELECT * FROM public.child_profile_entries
               WHERE orphan_id = _o.id AND section = _section
               ORDER BY entry_date DESC, created_at DESC LIMIT 50) e), '[]'::jsonb))
  END;
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_section_data(public.orphans, TEXT) FROM PUBLIC, anon, authenticated;

-- ── قراءة الملفّ: ما مُنح وحده، وكلّ قراءةٍ تُسجَّل ─────────────────────
CREATE OR REPLACE FUNCTION public.child_profile_view(_orphan UUID)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _uid UUID := auth.uid(); _o public.orphans; _sec RECORD;
        _out JSONB := '{}'::jsonb; _seen TEXT[] := '{}'; _locked TEXT[] := '{}';
BEGIN
  IF _uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  SELECT * INTO _o FROM public.orphans WHERE id = _orphan;
  IF _o.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  FOR _sec IN SELECT section, level FROM public.child_profile_sections ORDER BY sort_order LOOP
    IF public.child_profile_can(_uid, _o.id, _sec.section) THEN
      _out := _out || jsonb_build_object(_sec.section, public.child_profile_section_data(_o, _sec.section));
      _seen := _seen || _sec.section;
    ELSIF _sec.level <> 'closed' THEN
      _locked := _locked || _sec.section;
    END IF;
  END LOOP;
  -- لا منح ولا كفالة: لا يعلم أنّ الملفّ موجود.
  IF cardinality(_seen) = 0 AND NOT public.child_profile_active_sponsor(_uid, _o.id) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  IF cardinality(_seen) > 0 THEN
    PERFORM public.child_access_record(_o.id, (SELECT array_agg('profile:' || s) FROM unnest(_seen) s));
    INSERT INTO public.child_profile_audit (actor, action, orphan_id, viewer_id, detail)
    VALUES (_uid, 'read', _o.id, _uid, jsonb_build_object('sections', to_jsonb(_seen)));
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', _o.id, 'code', _o.code,
                            'sections', _out, 'granted', to_jsonb(_seen), 'requestable', to_jsonb(_locked),
                            'requests', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                'id', r.id, 'section', r.section, 'status', r.status,
                                'at', r.created_at, 'decided_at', r.decided_at) ORDER BY r.created_at DESC)
                              FROM public.child_profile_requests r
                             WHERE r.orphan_id = _o.id AND r.requester_id = _uid), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_view(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.child_profile_view(UUID) TO authenticated;

-- ── طلب الكافل ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.child_profile_request(_orphan UUID, _section TEXT, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _uid UUID := auth.uid(); _level TEXT; _id UUID;
BEGIN
  IF _uid IS NULL OR NOT public.child_profile_active_sponsor(_uid, _orphan) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  SELECT level INTO _level FROM public.child_profile_sections WHERE section = _section;
  IF _level IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'bad_section'); END IF;
  IF _level = 'closed' THEN RETURN jsonb_build_object('ok', false, 'code', 'section_closed'); END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 10 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  IF public.child_profile_can(_uid, _orphan, _section) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_granted');
  END IF;
  IF EXISTS (SELECT 1 FROM public.child_profile_requests
              WHERE orphan_id = _orphan AND requester_id = _uid AND section = _section AND status = 'pending') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_pending');
  END IF;
  IF (SELECT count(*) FROM public.child_profile_requests
       WHERE requester_id = _uid AND created_at > now() - interval '1 day') >= 5 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'rate_limited');
  END IF;
  INSERT INTO public.child_profile_requests (orphan_id, requester_id, section, reason)
  VALUES (_orphan, _uid, _section, btrim(_reason)) RETURNING id INTO _id;
  INSERT INTO public.child_profile_audit (actor, action, orphan_id, viewer_id, section, request_id, reason)
  VALUES (_uid, 'request', _orphan, _uid, _section, _id, btrim(_reason));
  RETURN jsonb_build_object('ok', true, 'id', _id);
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_request(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.child_profile_request(UUID, TEXT, TEXT) TO authenticated;

-- ── أعمال الإدارة (aal2، بسبب، مسجَّلة) ───────────────────────────────
CREATE OR REPLACE FUNCTION public.child_profile_insert_grant(
  _orphan UUID, _viewer UUID, _section TEXT, _expires TIMESTAMPTZ, _reason TEXT,
  _tags TEXT[], _request UUID)
RETURNS UUID LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _id UUID;
BEGIN
  INSERT INTO public.child_profile_grants (orphan_id, viewer_id, section, expires_at, reason, tags,
                                           request_id, granted_by)
  VALUES (_orphan, _viewer, _section, _expires, btrim(_reason), public.child_profile_tags_clean(_tags),
          _request, auth.uid())
  RETURNING id INTO _id;
  INSERT INTO public.child_profile_audit (actor, action, orphan_id, viewer_id, section, grant_id,
                                          request_id, reason, detail)
  VALUES (auth.uid(), 'grant', _orphan, _viewer, _section, _id, _request, btrim(_reason),
          jsonb_build_object('expires_at', _expires, 'tags', public.child_profile_tags_clean(_tags)));
  RETURN _id;
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_insert_grant(UUID, UUID, TEXT, TIMESTAMPTZ, TEXT, TEXT[], UUID)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_child_profile_grant(
  _orphan UUID, _viewer_email TEXT, _section TEXT, _expires TIMESTAMPTZ, _reason TEXT,
  _tags TEXT[] DEFAULT '{}')
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _viewer UUID; _level TEXT;
BEGIN
  PERFORM public.child_profile_admin_strong();
  IF NOT EXISTS (SELECT 1 FROM public.orphans WHERE id = _orphan) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  SELECT level INTO _level FROM public.child_profile_sections WHERE section = _section;
  IF _level IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'bad_section'); END IF;
  IF _level = 'closed' THEN RETURN jsonb_build_object('ok', false, 'code', 'section_closed'); END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  IF _expires IS NOT NULL AND _expires <= now() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'expiry_past');
  END IF;
  _viewer := public.child_profile_user_by_email(_viewer_email);
  IF _viewer IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'viewer_unknown'); END IF;
  RETURN jsonb_build_object('ok', true, 'id',
    public.child_profile_insert_grant(_orphan, _viewer, _section, _expires, _reason, _tags, NULL));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_child_profile_grant(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_child_profile_grant(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_child_profile_revoke(_grant UUID, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.child_profile_grants;
BEGIN
  PERFORM public.child_profile_admin_strong();
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  SELECT * INTO _g FROM public.child_profile_grants WHERE id = _grant FOR UPDATE;
  IF _g.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  IF _g.revoked_at IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'already_revoked'); END IF;
  UPDATE public.child_profile_grants
     SET revoked_at = now(), revoked_by = auth.uid(), revoke_reason = btrim(_reason)
   WHERE id = _grant;
  INSERT INTO public.child_profile_audit (actor, action, orphan_id, viewer_id, section, grant_id, reason)
  VALUES (auth.uid(), 'revoke', _g.orphan_id, _g.viewer_id, _g.section, _g.id, btrim(_reason));
  RETURN jsonb_build_object('ok', true);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_child_profile_revoke(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_child_profile_revoke(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_child_profile_decide(
  _request UUID, _approve BOOLEAN, _note TEXT, _expires TIMESTAMPTZ DEFAULT NULL,
  _tags TEXT[] DEFAULT '{}')
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _r public.child_profile_requests; _grant UUID;
BEGIN
  PERFORM public.child_profile_admin_strong();
  IF length(btrim(COALESCE(_note, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  SELECT * INTO _r FROM public.child_profile_requests WHERE id = _request FOR UPDATE;
  IF _r.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  IF _r.status <> 'pending' THEN RETURN jsonb_build_object('ok', false, 'code', 'already_decided'); END IF;
  IF _approve THEN
    IF (SELECT level FROM public.child_profile_sections WHERE section = _r.section) = 'closed' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'section_closed');
    END IF;
    IF _expires IS NOT NULL AND _expires <= now() THEN
      RETURN jsonb_build_object('ok', false, 'code', 'expiry_past');
    END IF;
    _grant := public.child_profile_insert_grant(_r.orphan_id, _r.requester_id, _r.section, _expires,
                                                _note, COALESCE(_tags, '{}') || ARRAY['request'], _r.id);
  END IF;
  UPDATE public.child_profile_requests
     SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
         decided_by = auth.uid(), decided_at = now(), decision_note = btrim(_note)
   WHERE id = _r.id;
  INSERT INTO public.child_profile_audit (actor, action, orphan_id, viewer_id, section, grant_id,
                                          request_id, reason, detail)
  VALUES (auth.uid(), 'decide', _r.orphan_id, _r.requester_id, _r.section, _grant, _r.id, btrim(_note),
          jsonb_build_object('approved', _approve));
  RETURN jsonb_build_object('ok', true, 'grant_id', _grant);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_child_profile_decide(UUID, BOOLEAN, TEXT, TIMESTAMPTZ, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_child_profile_decide(UUID, BOOLEAN, TEXT, TIMESTAMPTZ, TEXT[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_viewer_tag_set(_viewer_email TEXT, _tag TEXT, _on BOOLEAN, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _viewer UUID; _t TEXT := lower(btrim(COALESCE(_tag, '')));
BEGIN
  PERFORM public.child_profile_admin_strong();
  IF _t !~ '^[a-z0-9_]{2,40}$' THEN RETURN jsonb_build_object('ok', false, 'code', 'bad_tag'); END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  _viewer := public.child_profile_user_by_email(_viewer_email);
  IF _viewer IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'viewer_unknown'); END IF;
  IF _on THEN
    IF public.child_viewer_has_tag(_viewer, _t) THEN RETURN jsonb_build_object('ok', true, 'changed', false); END IF;
    INSERT INTO public.child_viewer_tags (user_id, tag, reason, set_by) VALUES (_viewer, _t, btrim(_reason), auth.uid());
  ELSE
    UPDATE public.child_viewer_tags SET revoked_at = now(), revoked_by = auth.uid()
     WHERE user_id = _viewer AND tag = _t AND revoked_at IS NULL;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', true, 'changed', false); END IF;
  END IF;
  INSERT INTO public.child_profile_audit (actor, action, viewer_id, reason, detail)
  VALUES (auth.uid(), CASE WHEN _on THEN 'tag_set' ELSE 'tag_revoke' END, _viewer, btrim(_reason),
          jsonb_build_object('tag', _t));
  RETURN jsonb_build_object('ok', true, 'changed', true);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_viewer_tag_set(TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_viewer_tag_set(TEXT, TEXT, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_child_profile_section_set(_section TEXT, _level TEXT, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _old TEXT;
BEGIN
  PERFORM public.child_profile_admin_strong();
  IF _level NOT IN ('closed', 'grant', 'trusted_sponsor') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_level');
  END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  SELECT level INTO _old FROM public.child_profile_sections WHERE section = _section FOR UPDATE;
  IF _old IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'bad_section'); END IF;
  UPDATE public.child_profile_sections SET level = _level, updated_by = auth.uid(), updated_at = now()
   WHERE section = _section;
  INSERT INTO public.child_profile_audit (actor, action, section, reason, detail)
  VALUES (auth.uid(), 'section_level', _section, btrim(_reason), jsonb_build_object('from', _old, 'to', _level));
  RETURN jsonb_build_object('ok', true);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_child_profile_section_set(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_child_profile_section_set(TEXT, TEXT, TEXT) TO authenticated;

-- كتابة محتوى الأقسام النصّية: فريق الدولة (رفع) أو المشرف.
CREATE OR REPLACE FUNCTION public.child_profile_entry_add(_orphan UUID, _section TEXT, _body TEXT, _date DATE DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _country TEXT := (SELECT country_code FROM public.orphans WHERE id = _orphan); _id UUID;
BEGIN
  IF auth.uid() IS NULL OR _country IS NULL OR NOT public.country_can(_country, 'upload') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  IF _section NOT IN ('education', 'health_summary', 'activities') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_section');
  END IF;
  IF length(btrim(COALESCE(_body, ''))) NOT BETWEEN 1 AND 2000 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_body');
  END IF;
  INSERT INTO public.child_profile_entries (orphan_id, section, body, entry_date, created_by)
  VALUES (_orphan, _section, btrim(_body), COALESCE(_date, current_date), auth.uid()) RETURNING id INTO _id;
  INSERT INTO public.child_profile_audit (actor, action, orphan_id, section, detail)
  VALUES (auth.uid(), 'entry_add', _orphan, _section, jsonb_build_object('entry', _id));
  RETURN jsonb_build_object('ok', true, 'id', _id);
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_entry_add(UUID, TEXT, TEXT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.child_profile_entry_add(UUID, TEXT, TEXT, DATE) TO authenticated;

-- لوحة الإدارة: المستويات، والمنح، والطلبات، مع التصفية بالوسم. بريدٌ مقنَّع، بلا بيانات الطفل.
CREATE OR REPLACE FUNCTION public.admin_child_profile_state(
  _orphan UUID DEFAULT NULL, _tag TEXT DEFAULT NULL, _viewer_tag TEXT DEFAULT NULL,
  _status TEXT DEFAULT 'pending', _include_inactive BOOLEAN DEFAULT false)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _t TEXT := NULLIF(lower(btrim(COALESCE(_tag, ''))), '');
        _vt TEXT := NULLIF(lower(btrim(COALESCE(_viewer_tag, ''))), '');
BEGIN
  PERFORM public.child_profile_admin_strong();
  RETURN jsonb_build_object(
    'ok', true,
    'sections', (SELECT jsonb_agg(jsonb_build_object('section', s.section, 'level', s.level) ORDER BY s.sort_order)
                   FROM public.child_profile_sections s),
    'grants', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', g.id, 'orphan_id', g.orphan_id, 'code', o.code, 'section', g.section,
        'viewer', public.mask_email(u.email),
        'viewer_tags', (SELECT COALESCE(jsonb_agg(vt.tag ORDER BY vt.tag), '[]'::jsonb) FROM public.child_viewer_tags vt
                         WHERE vt.user_id = g.viewer_id AND vt.revoked_at IS NULL),
        'tags', to_jsonb(g.tags), 'request_id', g.request_id, 'reason', g.reason,
        'granted_at', g.granted_at, 'expires_at', g.expires_at, 'revoked_at', g.revoked_at,
        'active', g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > now()))
        ORDER BY g.granted_at DESC)
      FROM (SELECT * FROM public.child_profile_grants g0
             WHERE (_orphan IS NULL OR g0.orphan_id = _orphan)
               AND (_t IS NULL OR _t = ANY (g0.tags))
               AND (_vt IS NULL OR public.child_viewer_has_tag(g0.viewer_id, _vt))
               AND (_include_inactive OR (g0.revoked_at IS NULL AND (g0.expires_at IS NULL OR g0.expires_at > now())))
             ORDER BY g0.granted_at DESC LIMIT 200) g
      JOIN public.orphans o ON o.id = g.orphan_id
      LEFT JOIN auth.users u ON u.id = g.viewer_id), '[]'::jsonb),
    'requests', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', r.id, 'orphan_id', r.orphan_id, 'code', o.code, 'section', r.section,
        'requester', public.mask_email(u.email),
        'requester_tags', (SELECT COALESCE(jsonb_agg(vt.tag ORDER BY vt.tag), '[]'::jsonb) FROM public.child_viewer_tags vt
                            WHERE vt.user_id = r.requester_id AND vt.revoked_at IS NULL),
        'reason', r.reason, 'status', r.status, 'created_at', r.created_at,
        'decided_at', r.decided_at, 'decision_note', r.decision_note)
        ORDER BY r.created_at)
      FROM (SELECT * FROM public.child_profile_requests r0
             WHERE (_orphan IS NULL OR r0.orphan_id = _orphan)
               AND (_status IS NULL OR r0.status = _status)
               AND (_vt IS NULL OR public.child_viewer_has_tag(r0.requester_id, _vt))
             ORDER BY r0.created_at LIMIT 200) r
      JOIN public.orphans o ON o.id = r.orphan_id
      LEFT JOIN auth.users u ON u.id = r.requester_id), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_child_profile_state(UUID, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_child_profile_state(UUID, TEXT, TEXT, TEXT, BOOLEAN) TO authenticated;
