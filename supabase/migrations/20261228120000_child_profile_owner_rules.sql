-- =====================================================================
-- قرارات المالك على ملفّ الطفل الكامل، وتطابق دولة الطفل وجهته عند الإدخال
-- (docs/design/child-profile-access.ar.md، 8 ديسمبر 2026)
-- ---------------------------------------------------------------------
-- 1) الهوية والتحديثات `trusted_sponsor` عند الإطلاق؛ الصور والتعليم والأنشطة بمنح؛ الصحّة مغلقة.
-- 2) المنح لكافلٍ نشطٍ لهذا الطفل وحده (`not_sponsor` لغيره)، ولا يعمل منحٌ بعد انتهاء الكفالة.
-- 3) الصور بعينين: مشرفٌ يقترح (`child_profile_photo_proposals`) ومشرفٌ آخر يعتمد أو يرفض
--    (`admin_child_profile_photo_settle`، aal2، بسبب)؛ والأقسام الأخرى مشرفٌ واحد.
-- 4) الانتهاء الافتراضيّ سنة، ويُجدَّد بـ`admin_child_profile_renew` (منحٌ جديد يحمل `renewed_from`
--    ويُسحب القديم، مسجَّلاً).
-- 5) الصور تحتاج موافقة الوليّ الموثَّقة لهذا الطفل (`orphans.photo_consent = 'granted'`، تُسجَّل عبر
--    `record_photo_consent` بإقرارٍ موثَّق) قبل أيّ اقتراحٍ أو اعتمادٍ أو تجديدٍ أو عرض.
-- 6) احتفاظ `child_profile_audit` 24 شهراً في `data_retention_policy`، ويكنسه
--    `child_profile_audit_sweep` من التسوية كسجلّ الاطّلاع.
-- 7) حسم الطلب يُعلَم به الكافل عبر `cc_enqueue` (غرض service، بلا اسم الطفل ولا صورته، رابط الصفحة).
-- 8) إدخالات الملخّص الصحّي حرجة: تنتظر حسم غير كاتبها (مشرف الدولة أو الإدارة)؛ وغيرها تُنشر.
-- 9) الإدخال: الطفل وجهته في دولةٍ واحدة، إلا استثناءً يسجّله مشرفٌ بسبب (`intake_country_exceptions`).
-- =====================================================================

-- ── 1) المستويات عند الإطلاق ─────────────────────────────────────────
UPDATE public.child_profile_sections SET level = 'trusted_sponsor', updated_at = now()
 WHERE section IN ('identity', 'updates') AND level = 'grant';

-- ── السجلّ: أفعالٌ جديدة، وكنسٌ بالاحتفاظ وحده ──────────────────────
ALTER TABLE public.child_profile_audit DROP CONSTRAINT IF EXISTS child_profile_audit_action_check;
ALTER TABLE public.child_profile_audit ADD CONSTRAINT child_profile_audit_action_check CHECK (action IN (
  'read', 'grant', 'revoke', 'request', 'decide', 'tag_set', 'tag_revoke', 'section_level', 'entry_add',
  'propose', 'settle', 'renew', 'entry_settle'));

CREATE OR REPLACE FUNCTION public.child_profile_audit_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('kahatayn.child_profile_audit_sweep', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'child_profile_audit_append_only' USING ERRCODE = '42501';
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_audit_guard() FROM PUBLIC, anon, authenticated;

INSERT INTO public.data_retention_policy (entity, basis, retain_months, note) VALUES
  ('child_profile_audit', 'legitimate_interest', 24,
   'سجلّ ملفّ الطفل الكامل: القراءات والطلبات والمنح والسحب والوسوم؛ يُمحى بعد 24 شهراً.')
ON CONFLICT (entity) DO UPDATE
  SET basis = EXCLUDED.basis, retain_months = EXCLUDED.retain_months, note = EXCLUDED.note, updated_at = now();

CREATE OR REPLACE FUNCTION public.child_profile_audit_sweep()
RETURNS INTEGER LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _n INTEGER;
BEGIN
  PERFORM set_config('kahatayn.child_profile_audit_sweep', 'on', true);
  DELETE FROM public.child_profile_audit
   WHERE at < now() - make_interval(months => (
     SELECT COALESCE(retain_months, 24) FROM public.data_retention_policy WHERE entity = 'child_profile_audit'));
  GET DIAGNOSTICS _n = ROW_COUNT;
  PERFORM set_config('kahatayn.child_profile_audit_sweep', 'off', true);
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_audit_sweep() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.child_profile_audit_sweep() TO service_role;

-- ── المنح: أصل التجديد ───────────────────────────────────────────────
ALTER TABLE public.child_profile_grants ADD COLUMN IF NOT EXISTS renewed_from UUID
  REFERENCES public.child_profile_grants(id);

-- ── اقتراحات منح الصور (عينان) ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.child_profile_photo_proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  orphan_id UUID NOT NULL REFERENCES public.orphans(id) ON DELETE CASCADE,
  viewer_id UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
  tags TEXT[] NOT NULL DEFAULT '{}',
  request_id UUID REFERENCES public.child_profile_requests(id),
  proposed_by UUID NOT NULL,
  proposed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  settled_by UUID,
  settled_at TIMESTAMPTZ,
  settle_reason TEXT CHECK (settle_reason IS NULL OR length(settle_reason) <= 500),
  grant_id UUID REFERENCES public.child_profile_grants(id),
  CONSTRAINT child_profile_photo_proposals_four_eyes CHECK (settled_by IS NULL OR settled_by <> proposed_by)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_child_profile_photo_proposals_pending
  ON public.child_profile_photo_proposals (orphan_id, viewer_id) WHERE status = 'pending';
ALTER TABLE public.child_profile_photo_proposals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.child_profile_photo_proposals FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.child_profile_photo_proposals TO service_role;

-- ── إدخالات الأقسام: الملخّص الصحّي ينتظر حسم غير كاتبه ─────────────
ALTER TABLE public.child_profile_entries
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published'
    CHECK (status IN ('published', 'pending', 'rejected')),
  ADD COLUMN IF NOT EXISTS settled_by UUID,
  ADD COLUMN IF NOT EXISTS settled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS settle_note TEXT CHECK (settle_note IS NULL OR length(settle_note) <= 500);
ALTER TABLE public.child_profile_entries DROP CONSTRAINT IF EXISTS child_profile_entries_settler;
ALTER TABLE public.child_profile_entries ADD CONSTRAINT child_profile_entries_settler
  CHECK (settled_by IS NULL OR settled_by IS DISTINCT FROM created_by);

-- ── مساعدات ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.child_profile_photo_consent_ok(_orphan UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.orphans o
                  WHERE o.id = _orphan AND o.photo_consent = 'granted' AND o.photo_consent_doc IS NOT NULL);
$$;
REVOKE ALL ON FUNCTION public.child_profile_photo_consent_ok(UUID) FROM PUBLIC, anon, authenticated;

-- القرار الواحد، بقرارات المالك: الكفالة النشطة شرطٌ لكلّ منح، والصور بموافقة الوليّ.
CREATE OR REPLACE FUNCTION public.child_profile_can(_user UUID, _orphan UUID, _section TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _level TEXT;
BEGIN
  IF _user IS NULL OR _orphan IS NULL THEN RETURN false; END IF;
  SELECT level INTO _level FROM public.child_profile_sections WHERE section = _section;
  IF _level IS NULL OR _level = 'closed' THEN RETURN false; END IF;
  IF NOT public.child_profile_active_sponsor(_user, _orphan) THEN RETURN false; END IF;
  IF _section = 'photos' AND NOT public.child_profile_photo_consent_ok(_orphan) THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM public.child_profile_grants g
              WHERE g.orphan_id = _orphan AND g.viewer_id = _user AND g.section = _section
                AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > now())) THEN
    RETURN true;
  END IF;
  RETURN _level = 'trusted_sponsor' AND public.child_viewer_has_tag(_user, 'wamy_trusted');
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_can(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- الانتهاء الافتراضيّ سنة؛ لا منح لغير كافلٍ نشط ولا صور بلا موافقة (حارسٌ أخير تحت كلّ مسار).
CREATE OR REPLACE FUNCTION public.child_profile_insert_grant(
  _orphan UUID, _viewer UUID, _section TEXT, _expires TIMESTAMPTZ, _reason TEXT,
  _tags TEXT[], _request UUID)
RETURNS UUID LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _id UUID; _exp TIMESTAMPTZ := COALESCE(_expires, now() + interval '1 year');
BEGIN
  IF NOT public.child_profile_active_sponsor(_viewer, _orphan) THEN
    RAISE EXCEPTION 'not_sponsor' USING ERRCODE = '42501';
  END IF;
  IF _section = 'photos' AND NOT public.child_profile_photo_consent_ok(_orphan) THEN
    RAISE EXCEPTION 'photo_consent_required' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.child_profile_grants (orphan_id, viewer_id, section, expires_at, reason, tags,
                                           request_id, granted_by)
  VALUES (_orphan, _viewer, _section, _exp, btrim(_reason), public.child_profile_tags_clean(_tags),
          _request, auth.uid())
  RETURNING id INTO _id;
  INSERT INTO public.child_profile_audit (actor, action, orphan_id, viewer_id, section, grant_id,
                                          request_id, reason, detail)
  VALUES (auth.uid(), 'grant', _orphan, _viewer, _section, _id, _request, btrim(_reason),
          jsonb_build_object('expires_at', _exp, 'tags', public.child_profile_tags_clean(_tags)));
  RETURN _id;
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_insert_grant(UUID, UUID, TEXT, TIMESTAMPTZ, TEXT, TEXT[], UUID)
  FROM PUBLIC, anon, authenticated;

-- اقتراح منح صور (لا يفتح شيئاً حتى يعتمده مشرفٌ آخر).
CREATE OR REPLACE FUNCTION public.child_profile_propose_photos(
  _orphan UUID, _viewer UUID, _expires TIMESTAMPTZ, _reason TEXT, _tags TEXT[], _request UUID)
RETURNS UUID LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _id UUID; _exp TIMESTAMPTZ := COALESCE(_expires, now() + interval '1 year');
BEGIN
  INSERT INTO public.child_profile_photo_proposals (orphan_id, viewer_id, expires_at, reason, tags,
                                                    request_id, proposed_by)
  VALUES (_orphan, _viewer, _exp, btrim(_reason), public.child_profile_tags_clean(_tags), _request, auth.uid())
  RETURNING id INTO _id;
  INSERT INTO public.child_profile_audit (actor, action, orphan_id, viewer_id, section, request_id, reason, detail)
  VALUES (auth.uid(), 'propose', _orphan, _viewer, 'photos', _request, btrim(_reason),
          jsonb_build_object('proposal', _id, 'expires_at', _exp));
  RETURN _id;
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_propose_photos(UUID, UUID, TIMESTAMPTZ, TEXT, TEXT[], UUID)
  FROM PUBLIC, anon, authenticated;

-- إعلام الكافل بحسم طلبه: عبر البوابة الواحدة، بلا اسم الطفل ولا صورته، ورابط الصفحة وحده.
CREATE OR REPLACE FUNCTION public.child_profile_notify_decision(_request UUID, _approved BOOLEAN)
RETURNS VOID LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _r public.child_profile_requests; _contact UUID;
BEGIN
  SELECT * INTO _r FROM public.child_profile_requests WHERE id = _request;
  IF _r.id IS NULL THEN RETURN; END IF;
  _contact := public.cc_member_contact(_r.requester_id);
  IF _contact IS NULL THEN RETURN; END IF;
  BEGIN
    PERFORM public.cc_enqueue(_contact, 'service', 'other'::public.notification_kind,
      CASE WHEN _approved THEN 'قُبل طلبك في ملفّ الطفل' ELSE 'حُسم طلبك في ملفّ الطفل' END,
      CASE WHEN _approved THEN 'نظرت الإدارة في طلبك ووافقت عليه. افتح صفحة الملفّ لترى ما أُتيح لك.'
           ELSE 'نظرت الإدارة في طلبك ولم توافق عليه الآن. تجد التفصيل في صفحة الملفّ.' END,
      '/children/' || _r.orphan_id || '/profile', 'child_profile_request', _r.id,
      'email', 'anonymous', NULL, 'child_profile_decision:' || _r.id);
  EXCEPTION WHEN SQLSTATE 'P0002' OR SQLSTATE '22023' OR SQLSTATE '42501' THEN NULL;
  END;
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_notify_decision(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;

-- ── المنح المباشر ────────────────────────────────────────────────────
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
  IF NOT public.child_profile_active_sponsor(_viewer, _orphan) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_sponsor');
  END IF;
  IF _section = 'photos' THEN
    IF NOT public.child_profile_photo_consent_ok(_orphan) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'photo_consent_required');
    END IF;
    IF EXISTS (SELECT 1 FROM public.child_profile_photo_proposals
                WHERE orphan_id = _orphan AND viewer_id = _viewer AND status = 'pending') THEN
      RETURN jsonb_build_object('ok', false, 'code', 'proposal_pending');
    END IF;
    RETURN jsonb_build_object('ok', true, 'pending', true, 'proposal_id',
      public.child_profile_propose_photos(_orphan, _viewer, _expires, _reason, _tags, NULL));
  END IF;
  RETURN jsonb_build_object('ok', true, 'id',
    public.child_profile_insert_grant(_orphan, _viewer, _section, _expires, _reason, _tags, NULL));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_child_profile_grant(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_child_profile_grant(UUID, TEXT, TEXT, TIMESTAMPTZ, TEXT, TEXT[]) TO authenticated;

-- ── حسم الطلب: الصور تصير اقتراحاً، وغيرها منحاً؛ والرفض يُعلَم به ─────
CREATE OR REPLACE FUNCTION public.admin_child_profile_decide(
  _request UUID, _approve BOOLEAN, _note TEXT, _expires TIMESTAMPTZ DEFAULT NULL,
  _tags TEXT[] DEFAULT '{}')
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _r public.child_profile_requests; _grant UUID; _prop UUID;
BEGIN
  PERFORM public.child_profile_admin_strong();
  IF length(btrim(COALESCE(_note, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  SELECT * INTO _r FROM public.child_profile_requests WHERE id = _request FOR UPDATE;
  IF _r.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  IF _r.status <> 'pending' THEN RETURN jsonb_build_object('ok', false, 'code', 'already_decided'); END IF;
  IF EXISTS (SELECT 1 FROM public.child_profile_photo_proposals
              WHERE request_id = _r.id AND status = 'pending') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'proposal_pending');
  END IF;
  IF _approve THEN
    IF (SELECT level FROM public.child_profile_sections WHERE section = _r.section) = 'closed' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'section_closed');
    END IF;
    IF _expires IS NOT NULL AND _expires <= now() THEN
      RETURN jsonb_build_object('ok', false, 'code', 'expiry_past');
    END IF;
    IF NOT public.child_profile_active_sponsor(_r.requester_id, _r.orphan_id) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'not_sponsor');
    END IF;
    IF _r.section = 'photos' THEN
      IF NOT public.child_profile_photo_consent_ok(_r.orphan_id) THEN
        RETURN jsonb_build_object('ok', false, 'code', 'photo_consent_required');
      END IF;
      _prop := public.child_profile_propose_photos(_r.orphan_id, _r.requester_id, _expires, _note,
                                                   COALESCE(_tags, '{}') || ARRAY['request'], _r.id);
      RETURN jsonb_build_object('ok', true, 'pending', true, 'proposal_id', _prop);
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
  PERFORM public.child_profile_notify_decision(_r.id, _approve);
  RETURN jsonb_build_object('ok', true, 'grant_id', _grant);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_child_profile_decide(UUID, BOOLEAN, TEXT, TIMESTAMPTZ, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_child_profile_decide(UUID, BOOLEAN, TEXT, TIMESTAMPTZ, TEXT[]) TO authenticated;

-- ── العين الثانية على الصور ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_child_profile_photo_settle(_proposal UUID, _approve BOOLEAN, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _p public.child_profile_photo_proposals; _grant UUID;
BEGIN
  PERFORM public.child_profile_admin_strong();
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  SELECT * INTO _p FROM public.child_profile_photo_proposals WHERE id = _proposal FOR UPDATE;
  IF _p.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  IF _p.status <> 'pending' THEN RETURN jsonb_build_object('ok', false, 'code', 'already_decided'); END IF;
  IF _p.proposed_by = auth.uid() THEN RETURN jsonb_build_object('ok', false, 'code', 'same_admin'); END IF;
  IF _approve THEN
    IF NOT public.child_profile_active_sponsor(_p.viewer_id, _p.orphan_id) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'not_sponsor');
    END IF;
    IF NOT public.child_profile_photo_consent_ok(_p.orphan_id) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'photo_consent_required');
    END IF;
    IF (SELECT level FROM public.child_profile_sections WHERE section = 'photos') = 'closed' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'section_closed');
    END IF;
    _grant := public.child_profile_insert_grant(_p.orphan_id, _p.viewer_id, 'photos',
                GREATEST(_p.expires_at, now() + interval '1 minute'), _p.reason, _p.tags, _p.request_id);
  END IF;
  UPDATE public.child_profile_photo_proposals
     SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
         settled_by = auth.uid(), settled_at = now(), settle_reason = btrim(_reason), grant_id = _grant
   WHERE id = _p.id;
  INSERT INTO public.child_profile_audit (actor, action, orphan_id, viewer_id, section, grant_id, request_id,
                                          reason, detail)
  VALUES (auth.uid(), 'settle', _p.orphan_id, _p.viewer_id, 'photos', _grant, _p.request_id, btrim(_reason),
          jsonb_build_object('proposal', _p.id, 'approved', _approve, 'proposed_by', _p.proposed_by));
  IF _p.request_id IS NOT NULL THEN
    UPDATE public.child_profile_requests
       SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
           decided_by = auth.uid(), decided_at = now(), decision_note = btrim(_reason)
     WHERE id = _p.request_id AND status = 'pending';
    INSERT INTO public.child_profile_audit (actor, action, orphan_id, viewer_id, section, grant_id,
                                            request_id, reason, detail)
    VALUES (auth.uid(), 'decide', _p.orphan_id, _p.viewer_id, 'photos', _grant, _p.request_id, btrim(_reason),
            jsonb_build_object('approved', _approve, 'proposal', _p.id));
    PERFORM public.child_profile_notify_decision(_p.request_id, _approve);
  END IF;
  RETURN jsonb_build_object('ok', true, 'grant_id', _grant);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_child_profile_photo_settle(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_child_profile_photo_settle(UUID, BOOLEAN, TEXT) TO authenticated;

-- ── التجديد: منحٌ جديد يحمل أصله، والقديم يُسحب ──────────────────────
CREATE OR REPLACE FUNCTION public.admin_child_profile_renew(_grant UUID, _until TIMESTAMPTZ, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _g public.child_profile_grants; _new UUID; _exp TIMESTAMPTZ;
BEGIN
  PERFORM public.child_profile_admin_strong();
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  SELECT * INTO _g FROM public.child_profile_grants WHERE id = _grant FOR UPDATE;
  IF _g.id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  IF _g.revoked_at IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'already_revoked'); END IF;
  IF (SELECT level FROM public.child_profile_sections WHERE section = _g.section) = 'closed' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'section_closed');
  END IF;
  IF NOT public.child_profile_active_sponsor(_g.viewer_id, _g.orphan_id) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_sponsor');
  END IF;
  IF _g.section = 'photos' AND NOT public.child_profile_photo_consent_ok(_g.orphan_id) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'photo_consent_required');
  END IF;
  _exp := COALESCE(_until, GREATEST(now(), COALESCE(_g.expires_at, now())) + interval '1 year');
  IF _exp <= now() THEN RETURN jsonb_build_object('ok', false, 'code', 'expiry_past'); END IF;
  UPDATE public.child_profile_grants
     SET revoked_at = now(), revoked_by = auth.uid(), revoke_reason = 'renewed: ' || btrim(_reason)
   WHERE id = _g.id;
  INSERT INTO public.child_profile_grants (orphan_id, viewer_id, section, expires_at, reason, tags,
                                           request_id, granted_by, renewed_from)
  VALUES (_g.orphan_id, _g.viewer_id, _g.section, _exp, btrim(_reason), _g.tags, _g.request_id,
          auth.uid(), _g.id)
  RETURNING id INTO _new;
  INSERT INTO public.child_profile_audit (actor, action, orphan_id, viewer_id, section, grant_id, request_id,
                                          reason, detail)
  VALUES (auth.uid(), 'renew', _g.orphan_id, _g.viewer_id, _g.section, _new, _g.request_id, btrim(_reason),
          jsonb_build_object('from', _g.id, 'expires_at', _exp, 'previous_expires_at', _g.expires_at));
  RETURN jsonb_build_object('ok', true, 'id', _new, 'expires_at', _exp);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_child_profile_renew(UUID, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_child_profile_renew(UUID, TIMESTAMPTZ, TEXT) TO authenticated;

-- ── اقتراحات الصور المعلّقة للوحة الإدارة (بريدٌ مقنَّع، بلا بيانات الطفل) ──
CREATE OR REPLACE FUNCTION public.admin_child_profile_proposals(_orphan UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  PERFORM public.child_profile_admin_strong();
  RETURN jsonb_build_object('ok', true, 'me', auth.uid(), 'proposals', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', p.id, 'orphan_id', p.orphan_id, 'code', o.code, 'viewer', public.mask_email(u.email),
      'reason', p.reason, 'tags', to_jsonb(p.tags), 'request_id', p.request_id,
      'expires_at', p.expires_at, 'proposed_at', p.proposed_at,
      'mine', p.proposed_by = auth.uid(),
      'consent', public.child_profile_photo_consent_ok(p.orphan_id)) ORDER BY p.proposed_at)
    FROM public.child_profile_photo_proposals p
    JOIN public.orphans o ON o.id = p.orphan_id
    LEFT JOIN auth.users u ON u.id = p.viewer_id
   WHERE p.status = 'pending' AND (_orphan IS NULL OR p.orphan_id = _orphan)), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_child_profile_proposals(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_child_profile_proposals(UUID) TO authenticated;

-- ── الإدخالات: الكتابة، والحسم، والقائمة لفريق الدولة ────────────────
CREATE OR REPLACE FUNCTION public.child_profile_entry_add(_orphan UUID, _section TEXT, _body TEXT, _date DATE DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _country TEXT := (SELECT country_code FROM public.orphans WHERE id = _orphan); _id UUID;
        _status TEXT := CASE WHEN _section = 'health_summary' THEN 'pending' ELSE 'published' END;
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
  IF _date IS NOT NULL AND _date > current_date THEN
    RETURN jsonb_build_object('ok', false, 'code', 'future_date');
  END IF;
  INSERT INTO public.child_profile_entries (orphan_id, section, body, entry_date, created_by, status)
  VALUES (_orphan, _section, btrim(_body), COALESCE(_date, current_date), auth.uid(), _status)
  RETURNING id INTO _id;
  INSERT INTO public.child_profile_audit (actor, action, orphan_id, section, detail)
  VALUES (auth.uid(), 'entry_add', _orphan, _section, jsonb_build_object('entry', _id, 'status', _status));
  RETURN jsonb_build_object('ok', true, 'id', _id, 'status', _status);
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_entry_add(UUID, TEXT, TEXT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.child_profile_entry_add(UUID, TEXT, TEXT, DATE) TO authenticated;

CREATE OR REPLACE FUNCTION public.child_profile_entry_settle(_entry UUID, _approve BOOLEAN, _note TEXT)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _e public.child_profile_entries; _country TEXT;
BEGIN
  SELECT * INTO _e FROM public.child_profile_entries WHERE id = _entry FOR UPDATE;
  _country := (SELECT country_code FROM public.orphans WHERE id = _e.orphan_id);
  IF auth.uid() IS NULL OR _e.id IS NULL OR _country IS NULL OR NOT public.country_can(_country, 'manage') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  IF _e.status <> 'pending' THEN RETURN jsonb_build_object('ok', false, 'code', 'already_decided'); END IF;
  IF _e.created_by = auth.uid() THEN RETURN jsonb_build_object('ok', false, 'code', 'same_person'); END IF;
  IF length(btrim(COALESCE(_note, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  UPDATE public.child_profile_entries
     SET status = CASE WHEN _approve THEN 'published' ELSE 'rejected' END,
         settled_by = auth.uid(), settled_at = now(), settle_note = btrim(_note)
   WHERE id = _e.id;
  INSERT INTO public.child_profile_audit (actor, action, orphan_id, section, reason, detail)
  VALUES (auth.uid(), 'entry_settle', _e.orphan_id, _e.section, btrim(_note),
          jsonb_build_object('entry', _e.id, 'approved', _approve));
  RETURN jsonb_build_object('ok', true);
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_entry_settle(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.child_profile_entry_settle(UUID, BOOLEAN, TEXT) TO authenticated;

-- قائمة الإدخالات لفريق الدولة (قراءة)؛ النصّ لمن يرفع، والقارئ يرى البيانات الوصفية وحدها.
CREATE OR REPLACE FUNCTION public.child_profile_entries_list(_orphan UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _country TEXT := (SELECT country_code FROM public.orphans WHERE id = _orphan);
        _body BOOLEAN; _manage BOOLEAN;
BEGIN
  IF auth.uid() IS NULL OR _country IS NULL OR NOT public.country_can(_country, 'read') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  _body := public.country_can(_country, 'upload');
  _manage := public.country_can(_country, 'manage');
  RETURN jsonb_build_object('ok', true, 'can_write', _body, 'can_settle', _manage,
    'entries', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', e.id, 'section', e.section, 'status', e.status, 'date', e.entry_date,
        'body', CASE WHEN _body THEN e.body END,
        'mine', e.created_by = auth.uid(), 'created_at', e.created_at) ORDER BY e.created_at DESC)
      FROM (SELECT * FROM public.child_profile_entries WHERE orphan_id = _orphan
             ORDER BY created_at DESC LIMIT 100) e), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_entries_list(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.child_profile_entries_list(UUID) TO authenticated;

-- العرض لا يأخذ إلا المنشور من الإدخالات.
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
               WHERE orphan_id = _o.id AND section = _section AND status = 'published'
               ORDER BY entry_date DESC, created_at DESC LIMIT 50) e), '[]'::jsonb))
  END;
END $fn$;
REVOKE ALL ON FUNCTION public.child_profile_section_data(public.orphans, TEXT) FROM PUBLIC, anon, authenticated;

-- =====================================================================
-- 9) الإدخال: دولة الطفل دولة جهته، إلا باستثناءٍ مكتوب
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.intake_country_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.care_organizations(id) ON DELETE CASCADE,
  country_code TEXT NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  reason TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 10 AND 500),
  recorded_by UUID NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  revoked_by UUID,
  revoke_reason TEXT CHECK (revoke_reason IS NULL OR length(revoke_reason) <= 500)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_intake_country_exceptions_live
  ON public.intake_country_exceptions (org_id, country_code) WHERE revoked_at IS NULL;
ALTER TABLE public.intake_country_exceptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.intake_country_exceptions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.intake_country_exceptions TO service_role;

CREATE OR REPLACE FUNCTION public.intake_country_exceptions_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.revoked_at IS NOT NULL
     OR (to_jsonb(NEW) - 'revoked_at' - 'revoked_by' - 'revoke_reason')
        IS DISTINCT FROM (to_jsonb(OLD) - 'revoked_at' - 'revoked_by' - 'revoke_reason') THEN
    RAISE EXCEPTION 'intake_exception_immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.intake_country_exceptions_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_intake_country_exceptions_guard ON public.intake_country_exceptions;
CREATE TRIGGER trg_intake_country_exceptions_guard BEFORE UPDATE OR DELETE ON public.intake_country_exceptions
  FOR EACH ROW EXECUTE FUNCTION public.intake_country_exceptions_guard();

CREATE OR REPLACE FUNCTION public.admin_intake_country_exception_set(
  _org UUID, _country TEXT, _on BOOLEAN, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _c TEXT := upper(btrim(COALESCE(_country, ''))); _id UUID;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 10 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.care_organizations WHERE id = _org)
     OR NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _c) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  IF _c = (SELECT country_code FROM public.care_organizations WHERE id = _org) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'same_country');
  END IF;
  IF _on THEN
    IF EXISTS (SELECT 1 FROM public.intake_country_exceptions
                WHERE org_id = _org AND country_code = _c AND revoked_at IS NULL) THEN
      RETURN jsonb_build_object('ok', true, 'changed', false);
    END IF;
    INSERT INTO public.intake_country_exceptions (org_id, country_code, reason, recorded_by)
    VALUES (_org, _c, btrim(_reason), auth.uid()) RETURNING id INTO _id;
  ELSE
    UPDATE public.intake_country_exceptions
       SET revoked_at = now(), revoked_by = auth.uid(), revoke_reason = btrim(_reason)
     WHERE org_id = _org AND country_code = _c AND revoked_at IS NULL
     RETURNING id INTO _id;
    IF _id IS NULL THEN RETURN jsonb_build_object('ok', true, 'changed', false); END IF;
  END IF;
  PERFORM public.write_audit(CASE WHEN _on THEN 'intake.country_exception_set' ELSE 'intake.country_exception_revoked' END,
    'care_organization', _org, jsonb_build_object('country', _c, 'exception', _id, 'reason', btrim(_reason)));
  RETURN jsonb_build_object('ok', true, 'changed', true, 'id', _id);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_intake_country_exception_set(UUID, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_intake_country_exception_set(UUID, TEXT, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.intake_country_exception_live(_org UUID, _country TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.intake_country_exceptions
                  WHERE org_id = _org AND country_code = _country AND revoked_at IS NULL);
$$;
REVOKE ALL ON FUNCTION public.intake_country_exception_live(UUID, TEXT) FROM PUBLIC, anon, authenticated;
-- يناديه intake_country (INVOKER) من create_orphan_intake وsave_orphan_draft بجلسة الجهة.
GRANT EXECUTE ON FUNCTION public.intake_country_exception_live(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.intake_country(_requested TEXT, _org UUID)
RETURNS TABLE (code TEXT, name_ar TEXT, currency TEXT)
LANGUAGE plpgsql STABLE SET search_path = public AS $fn$
DECLARE _code TEXT := NULLIF(upper(btrim(COALESCE(_requested, ''))), '');
        _org_code TEXT;
BEGIN
  SELECT co.country_code INTO _org_code FROM public.care_organizations co WHERE co.id = _org;
  IF _code IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.countries c
                    WHERE c.code = _code AND c.status IN ('active', 'emergency')) THEN
      RAISE EXCEPTION 'intake: country % is not an operating country', _code USING ERRCODE = '22023';
    END IF;
    IF _org_code IS NOT NULL AND _code <> _org_code
       AND NOT public.intake_country_exception_live(_org, _code) THEN
      RAISE EXCEPTION 'intake_country_mismatch' USING ERRCODE = '22023',
        DETAIL = format('child %s, organisation %s', _code, _org_code);
    END IF;
  ELSE
    _code := _org_code;
  END IF;
  IF _code IS NULL THEN RETURN; END IF;
  RETURN QUERY
    SELECT c.code, c.name_ar,
           COALESCE(c.currency, (SELECT s.currency FROM public.platform_settings s WHERE s.id))
      FROM public.countries c WHERE c.code = _code;
END $fn$;
REVOKE ALL ON FUNCTION public.intake_country(TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.intake_country(TEXT, UUID) TO authenticated;
