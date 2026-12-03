-- =====================================================================
-- مركز التواصل، المرحلة الأولى، المجموعة ١: الجهات والهوية والتدقيق.
-- Contact center phase 1, group 1: contacts, identity links, merge proposals, audit.
-- التصميم: docs/design/contact-center.ar.md (القسم ٣ والمرحلة الأولى).
--
-- القواعد:
--  * cc_contacts لا يحفظ البريد نصاً: email_hash وحده (sha256 للبريد المطبّع).
--    النص الصريح يبقى في مصدره (auth.users، guest_supports).
--  * الربط حتمي فقط (معرّف المستخدم، الدعم، التعهّد، المطالبة). لا دمج آلي:
--    الدمج اقتراح يعتمده مشرف غير المقترح، ويمكن التراجع عنه.
--  * RLS مفعّلة بلا أيّ سياسة للعميل؛ القراءة عبر دوال تفحص is_admin أو
--    country_can(بلد الجهة، 'read')، والبلد يُفحص قبل أيّ شيء آخر فيتلقى
--    فريق دولة أخرى نفس «غير موجود».
--  * cc_audit للإضافة فقط.
--  * مشغّلات المزامنة لا تُسقط أبداً مسار المال أو التسجيل: الخطأ يُسجَّل تحذيراً،
--    وcc_backfill() يعيد البناء متى شئنا.
-- =====================================================================

-- 0) تطبيع البريد وهاشه (يطابق src/lib/contact-center/identity.ts).
CREATE OR REPLACE FUNCTION public.cc_email_hash(_email TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN _email IS NULL OR position('@' IN btrim(_email)) = 0 THEN NULL
              ELSE encode(sha256(convert_to(lower(btrim(_email)), 'UTF8')), 'hex') END
$$;

-- 1) الجداول
CREATE TABLE public.cc_contacts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind          TEXT NOT NULL CHECK (kind IN ('member','guest','lead','partner','past_donor')),
  user_id       UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  email_hash    TEXT UNIQUE CHECK (email_hash IS NULL OR email_hash ~ '^[0-9a-f]{64}$'),
  locale        TEXT NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar','en')),
  country       TEXT CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
  payer_country TEXT CHECK (payer_country IS NULL OR payer_country ~ '^[A-Z]{2}$'),
  lifecycle     TEXT NOT NULL DEFAULT 'lead'
                CHECK (lifecycle IN ('lead','guest_paid','claimed','active','at_risk','lapsed','reactivated')),
  source        TEXT NOT NULL CHECK (source IN ('auth','guest_support','support_pledge','admin')),
  merged_into   UUID REFERENCES public.cc_contacts(id),
  erased_at     TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (merged_into IS NULL OR merged_into <> id)
);
CREATE INDEX cc_contacts_country_idx ON public.cc_contacts (country) WHERE merged_into IS NULL;

CREATE TABLE public.cc_identity_links (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id  UUID NOT NULL REFERENCES public.cc_contacts(id),
  type        TEXT NOT NULL CHECK (type IN ('user_id','guest_support','support_pledge')),
  value       TEXT NOT NULL,
  verified_by TEXT NOT NULL CHECK (verified_by IN ('auth','claim','payment','pledge','merge')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (type, value)
);
CREATE INDEX cc_identity_links_contact_idx ON public.cc_identity_links (contact_id);

CREATE TABLE public.cc_merge_proposals (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_contact  UUID NOT NULL REFERENCES public.cc_contacts(id),
  into_contact  UUID NOT NULL REFERENCES public.cc_contacts(id),
  reason        TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
  state         TEXT NOT NULL DEFAULT 'proposed' CHECK (state IN ('proposed','approved','rejected','undone')),
  proposed_by   UUID NOT NULL,
  approved_by   UUID,
  decided_at    TIMESTAMPTZ,
  undone_by     UUID,
  undone_at     TIMESTAMPTZ,
  undo_payload  JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (from_contact <> into_contact),
  CHECK (approved_by IS NULL OR approved_by <> proposed_by)
);
CREATE UNIQUE INDEX cc_merge_open_uq ON public.cc_merge_proposals (from_contact) WHERE state = 'proposed';

CREATE TABLE public.cc_audit (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor      UUID,
  action     TEXT NOT NULL,
  contact_id UUID,
  detail     JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE OR REPLACE FUNCTION public.cc_audit_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'cc_audit_append_only' USING ERRCODE = '42501'; END $$;
CREATE TRIGGER cc_audit_no_change BEFORE UPDATE OR DELETE ON public.cc_audit
  FOR EACH ROW EXECUTE FUNCTION public.cc_audit_immutable();
CREATE TRIGGER cc_audit_no_truncate BEFORE TRUNCATE ON public.cc_audit
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_audit_immutable();

ALTER TABLE public.cc_contacts        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_identity_links  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_merge_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_audit           ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_contacts, public.cc_identity_links, public.cc_merge_proposals, public.cc_audit
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.cc_audit_id_seq FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_log(_action TEXT, _contact UUID, _detail JSONB)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.cc_audit (actor, action, contact_id, detail)
  VALUES (auth.uid(), _action, _contact, COALESCE(_detail, '{}'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.cc_log(TEXT, UUID, JSONB) FROM PUBLIC, anon, authenticated;

-- 2) الحلّ: جهةٌ مدموجة تُتبَع إلى وجهتها.
CREATE OR REPLACE FUNCTION public.cc_resolve(_id UUID)
RETURNS UUID LANGUAGE sql STABLE SET search_path = public AS $$
  WITH RECURSIVE r(id, nxt, d) AS (
    SELECT c.id, c.merged_into, 0 FROM public.cc_contacts c WHERE c.id = _id
    UNION ALL
    SELECT c.id, c.merged_into, r.d + 1 FROM r JOIN public.cc_contacts c ON c.id = r.nxt WHERE r.d < 20)
  SELECT id FROM r ORDER BY d DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.cc_resolve(UUID) FROM PUBLIC, anon, authenticated;

-- 3) إعادة حساب البلد ودورة الحياة من المصادر المرتبطة وحدها.
CREATE OR REPLACE FUNCTION public.cc_refresh(_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_contacts; _country TEXT; _payer TEXT; _life TEXT;
        _active BOOLEAN; _claimed BOOLEAN; _paid BOOLEAN; _past BOOLEAN;
BEGIN
  SELECT * INTO _c FROM public.cc_contacts WHERE id = _id;
  IF NOT FOUND OR _c.merged_into IS NOT NULL OR _c.erased_at IS NOT NULL THEN RETURN; END IF;

  WITH gs AS (
    SELECT g.* FROM public.guest_supports g
      JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
     WHERE l.contact_id = _id
  ), sp AS (
    SELECT p.* FROM public.support_pledges p
      JOIN public.cc_identity_links l ON l.type = 'support_pledge' AND l.value = p.id::text
     WHERE l.contact_id = _id
  ), ev AS (
    SELECT country_code, payer_country, created_at FROM gs WHERE status <> 'pending_payment'
    UNION ALL SELECT country_code, payer_country, created_at FROM sp
  )
  SELECT (SELECT country_code FROM ev ORDER BY created_at DESC LIMIT 1),
         (SELECT payer_country FROM ev WHERE payer_country IS NOT NULL ORDER BY created_at DESC LIMIT 1),
         EXISTS (SELECT 1 FROM sp WHERE status = 'active')
           OR (_c.user_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.sponsorships s
                                                    WHERE s.sponsor_id = _c.user_id AND s.status = 'active')),
         EXISTS (SELECT 1 FROM gs WHERE status = 'claimed'),
         EXISTS (SELECT 1 FROM gs WHERE status IN ('paid','past_due')),
         EXISTS (SELECT 1 FROM sp) OR EXISTS (SELECT 1 FROM gs WHERE status <> 'pending_payment')
           OR (_c.user_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.sponsor_id = _c.user_id))
    INTO _country, _payer, _active, _claimed, _paid, _past;

  _life := CASE WHEN _active THEN 'active'
                WHEN _claimed THEN 'claimed'
                WHEN _paid THEN 'guest_paid'
                WHEN _past THEN 'lapsed'
                ELSE 'lead' END;

  UPDATE public.cc_contacts
     SET country = COALESCE(_country, country),
         payer_country = COALESCE(_payer, payer_country),
         lifecycle = _life,
         kind = CASE WHEN kind = 'partner' THEN kind
                     WHEN user_id IS NOT NULL THEN 'member'
                     WHEN _past AND NOT _paid THEN 'past_donor'
                     WHEN _paid OR _claimed THEN 'guest'
                     ELSE kind END,
         updated_at = now()
   WHERE id = _id
     AND (country, payer_country, lifecycle, kind) IS DISTINCT FROM
         (COALESCE(_country, country), COALESCE(_payer, payer_country), _life, kind);
END $$;
REVOKE ALL ON FUNCTION public.cc_refresh(UUID) FROM PUBLIC, anon, authenticated;

-- 4) جهة العضو: بمعرّف المستخدم. البريد يُحفظ هاشه فقط إن كان مؤكَّداً وغير
--    محجوز لجهة أخرى؛ التصادم يُسجَّل للتدقيق ولا يُدمج آلياً.
CREATE OR REPLACE FUNCTION public.cc_member_contact(_uid UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID; _hash TEXT; _confirmed BOOLEAN; _other UUID;
BEGIN
  IF _uid IS NULL THEN RETURN NULL; END IF;
  SELECT public.cc_email_hash(u.email), u.email_confirmed_at IS NOT NULL
    INTO _hash, _confirmed FROM auth.users u WHERE u.id = _uid;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT id INTO _id FROM public.cc_contacts WHERE user_id = _uid;
  IF _id IS NULL THEN
    INSERT INTO public.cc_contacts (kind, user_id, source) VALUES ('member', _uid, 'auth')
    RETURNING id INTO _id;
  END IF;
  INSERT INTO public.cc_identity_links (contact_id, type, value, verified_by)
  VALUES (_id, 'user_id', _uid::text, 'auth') ON CONFLICT (type, value) DO NOTHING;

  IF _confirmed AND _hash IS NOT NULL THEN
    SELECT id INTO _other FROM public.cc_contacts WHERE email_hash = _hash AND id <> _id;
    IF _other IS NULL THEN
      UPDATE public.cc_contacts SET email_hash = _hash, updated_at = now()
       WHERE id = _id AND email_hash IS DISTINCT FROM _hash;
    ELSIF public.cc_resolve(_other) <> _id
          AND NOT EXISTS (SELECT 1 FROM public.cc_audit a
                           WHERE a.action = 'email_collision' AND a.contact_id = _id
                             AND a.detail->>'other' = _other::text) THEN
      PERFORM public.cc_log('email_collision', _id, jsonb_build_object('other', _other));
    END IF;
  END IF;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.cc_member_contact(UUID) FROM PUBLIC, anon, authenticated;

-- 5) دعم الضيف: المطالَب به يتبع حساب المطالِب؛ غيره يتبع هاش بريد الدافع.
CREATE OR REPLACE FUNCTION public.cc_link_guest_support(_gid UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _g public.guest_supports; _id UUID; _hash TEXT; _by TEXT; _old UUID;
BEGIN
  SELECT * INTO _g FROM public.guest_supports WHERE id = _gid;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF _g.claimed_by IS NOT NULL THEN
    _id := public.cc_member_contact(_g.claimed_by); _by := 'claim';
  ELSE
    _hash := public.cc_email_hash(_g.payer_email);
    IF _hash IS NULL THEN RETURN NULL; END IF;
    SELECT public.cc_resolve(id) INTO _id FROM public.cc_contacts WHERE email_hash = _hash;
    IF _id IS NULL THEN
      INSERT INTO public.cc_contacts (kind, email_hash, source) VALUES ('guest', _hash, 'guest_support')
      RETURNING id INTO _id;
    END IF;
    _by := 'payment';
  END IF;
  IF _id IS NULL THEN RETURN NULL; END IF;

  SELECT contact_id INTO _old FROM public.cc_identity_links
   WHERE type = 'guest_support' AND value = _gid::text;
  IF _old IS NULL THEN
    INSERT INTO public.cc_identity_links (contact_id, type, value, verified_by)
    VALUES (_id, 'guest_support', _gid::text, _by);
  ELSIF _old <> _id AND _by = 'claim' THEN
    -- المطالبة ربطٌ حتمي يثبت الملكية: ينقل الدعم وحده، ولا يدمج الجهتين.
    UPDATE public.cc_identity_links SET contact_id = _id, verified_by = 'claim'
     WHERE type = 'guest_support' AND value = _gid::text;
    PERFORM public.cc_log('relink_claim', _id, jsonb_build_object('guest_support', _gid, 'from', _old));
    PERFORM public.cc_refresh(_old);
  END IF;
  PERFORM public.cc_refresh(_id);
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.cc_link_guest_support(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_link_pledge(_pid UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid UUID; _id UUID;
BEGIN
  SELECT supporter_id INTO _uid FROM public.support_pledges WHERE id = _pid;
  _id := public.cc_member_contact(_uid);
  IF _id IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.cc_identity_links (contact_id, type, value, verified_by)
  VALUES (_id, 'support_pledge', _pid::text, 'pledge') ON CONFLICT (type, value) DO NOTHING;
  PERFORM public.cc_refresh(public.cc_resolve(_id));
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.cc_link_pledge(UUID) FROM PUBLIC, anon, authenticated;

-- 6) التعبئة: idempotent، للمشرف أو دور الخدمة. تُشغَّل مرة هنا.
CREATE OR REPLACE FUNCTION public.cc_backfill()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r RECORD; _before INTEGER; _out JSONB;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT count(*) INTO _before FROM public.cc_contacts;
  -- auth.users وprofiles: كل حساب له ملف أو لا، جهة عضو واحدة.
  FOR _r IN SELECT u.id FROM auth.users u ORDER BY u.created_at, u.id LOOP
    PERFORM public.cc_member_contact(_r.id);
  END LOOP;
  FOR _r IN SELECT p.id FROM public.profiles p
             WHERE NOT EXISTS (SELECT 1 FROM public.cc_contacts c WHERE c.user_id = p.id) LOOP
    PERFORM public.cc_member_contact(_r.id);
  END LOOP;
  FOR _r IN SELECT p.id FROM public.support_pledges p ORDER BY p.created_at LOOP
    PERFORM public.cc_link_pledge(_r.id);
  END LOOP;
  FOR _r IN SELECT g.id FROM public.guest_supports g ORDER BY g.created_at LOOP
    PERFORM public.cc_link_guest_support(_r.id);
  END LOOP;
  FOR _r IN SELECT c.id FROM public.cc_contacts c WHERE c.merged_into IS NULL LOOP
    PERFORM public.cc_refresh(_r.id);
  END LOOP;
  _out := jsonb_build_object(
    'contacts', (SELECT count(*) FROM public.cc_contacts),
    'created', (SELECT count(*) FROM public.cc_contacts) - _before,
    'links', (SELECT count(*) FROM public.cc_identity_links));
  PERFORM public.cc_log('backfill', NULL, _out);
  RETURN _out;
END $$;
REVOKE ALL ON FUNCTION public.cc_backfill() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_backfill() TO authenticated, service_role;

-- 7) المزامنة المستمرة. لا تُسقط أبداً تسجيلاً أو دفعاً.
CREATE OR REPLACE FUNCTION public.cc_sync_trigger()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    IF TG_TABLE_SCHEMA = 'auth' THEN
      PERFORM public.cc_member_contact(NEW.id);
    ELSIF TG_TABLE_NAME = 'guest_supports' THEN
      PERFORM public.cc_link_guest_support(NEW.id);
    ELSIF TG_TABLE_NAME = 'support_pledges' THEN
      PERFORM public.cc_link_pledge(NEW.id);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'cc_sync % failed: %', TG_TABLE_NAME, SQLERRM;
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cc_sync_trigger() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_cc_sync_user AFTER INSERT OR UPDATE OF email, email_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.cc_sync_trigger();
CREATE TRIGGER trg_cc_sync_guest AFTER INSERT OR UPDATE OF payer_email, claimed_by, status ON public.guest_supports
  FOR EACH ROW EXECUTE FUNCTION public.cc_sync_trigger();
CREATE TRIGGER trg_cc_sync_pledge AFTER INSERT OR UPDATE OF status ON public.support_pledges
  FOR EACH ROW EXECUTE FUNCTION public.cc_sync_trigger();

-- 8) الرؤية: المشرف يرى الكل؛ فريق الدولة يرى جهات دولته فقط، والجهة بلا بلد للمشرف وحده.
CREATE OR REPLACE FUNCTION public.cc_can_see(_country TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin() OR (_country IS NOT NULL AND public.country_can(_country, 'read'))
$$;
REVOKE ALL ON FUNCTION public.cc_can_see(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_contact_card(_id UUID)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'id', c.id, 'kind', c.kind, 'lifecycle', c.lifecycle, 'country', c.country,
    'payer_country', c.payer_country, 'locale', c.locale, 'merged_into', c.merged_into,
    'created_at', c.created_at,
    'email_masked', public.mask_email(COALESCE(
        (SELECT u.email FROM auth.users u WHERE u.id = c.user_id),
        (SELECT g.payer_email FROM public.guest_supports g
           JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
          WHERE l.contact_id = c.id AND g.payer_email IS NOT NULL
          ORDER BY g.created_at DESC LIMIT 1))),
    'links', COALESCE((SELECT jsonb_object_agg(t, n) FROM (
        SELECT l.type t, count(*) n FROM public.cc_identity_links l
         WHERE l.contact_id = c.id GROUP BY l.type) x), '{}'::jsonb))
  FROM public.cc_contacts c WHERE c.id = _id
$$;
REVOKE ALL ON FUNCTION public.cc_contact_card(UUID) FROM PUBLIC, anon, authenticated;

-- بحث مقنّع: بريد كامل (يطابق بالهاش، بلا محارف بدل) أو تصفية بالبلد والنوع.
CREATE OR REPLACE FUNCTION public.cc_contact_search(_email TEXT DEFAULT NULL, _country TEXT DEFAULT NULL,
                                                   _kind TEXT DEFAULT NULL, _limit INTEGER DEFAULT 50)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _hash TEXT := public.cc_email_hash(_email);
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_admin() OR EXISTS (
       SELECT 1 FROM public.country_staff s WHERE s.user_id = auth.uid())) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF _email IS NOT NULL AND _hash IS NULL THEN RAISE EXCEPTION 'bad_email' USING ERRCODE = '22023'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(public.cc_contact_card(c.id) ORDER BY c.created_at DESC)
      FROM (SELECT c.id, c.created_at FROM public.cc_contacts c
             WHERE public.cc_can_see(c.country)
               AND c.merged_into IS NULL AND c.erased_at IS NULL
               AND (_hash IS NULL OR c.email_hash = _hash
                    OR c.id IN (SELECT public.cc_resolve(x.id) FROM public.cc_contacts x WHERE x.email_hash = _hash))
               AND (_country IS NULL OR c.country = _country)
               AND (_kind IS NULL OR c.kind = _kind)
             ORDER BY c.created_at DESC LIMIT LEAST(GREATEST(COALESCE(_limit, 50), 1), 200)) c),
    '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.cc_contact_search(TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_contact_search(TEXT, TEXT, TEXT, INTEGER) TO authenticated;

-- بطاقة جهة: خارج النطاق ومعدومة يعطيان الخطأ نفسه.
CREATE OR REPLACE FUNCTION public.cc_contact_get(_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _country TEXT;
BEGIN
  SELECT country INTO _country FROM public.cc_contacts WHERE id = _id AND erased_at IS NULL;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT public.cc_can_see(_country) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  RETURN public.cc_contact_card(_id);
END $$;
REVOKE ALL ON FUNCTION public.cc_contact_get(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_contact_get(UUID) TO authenticated;

-- 9) الدمج: اقتراح ثم اعتماد من مشرف آخر، ويمكن التراجع.
CREATE OR REPLACE FUNCTION public.cc_merge_propose(_from UUID, _into UUID, _reason TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _from IS NULL OR _into IS NULL OR _from = _into
     OR (SELECT count(*) FROM public.cc_contacts
          WHERE id IN (_from, _into) AND merged_into IS NULL AND erased_at IS NULL) <> 2 THEN
    RAISE EXCEPTION 'bad_contacts' USING ERRCODE = '22023';
  END IF;
  IF (SELECT user_id FROM public.cc_contacts WHERE id = _from) IS NOT NULL THEN
    -- حسابٌ لا يُدمج في غيره: الوجهة تبقى صاحبة الحساب.
    RAISE EXCEPTION 'from_is_member' USING ERRCODE = '22023';
  END IF;
  IF _reason IS NULL OR length(btrim(_reason)) < 3 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.cc_merge_proposals (from_contact, into_contact, reason, proposed_by)
  VALUES (_from, _into, btrim(_reason), auth.uid()) RETURNING id INTO _id;
  PERFORM public.cc_log('merge_propose', _from, jsonb_build_object('proposal', _id, 'into', _into));
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.cc_merge_decide(_proposal UUID, _approve BOOLEAN)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _p public.cc_merge_proposals; _moved JSONB;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _p FROM public.cc_merge_proposals WHERE id = _proposal FOR UPDATE;
  IF NOT FOUND OR _p.state <> 'proposed' THEN RAISE EXCEPTION 'not_open' USING ERRCODE = '22023'; END IF;
  IF _p.proposed_by = auth.uid() THEN RAISE EXCEPTION 'second_admin_required' USING ERRCODE = '42501'; END IF;
  IF NOT _approve THEN
    UPDATE public.cc_merge_proposals SET state = 'rejected', approved_by = auth.uid(), decided_at = now()
     WHERE id = _proposal;
    PERFORM public.cc_log('merge_reject', _p.from_contact, jsonb_build_object('proposal', _proposal));
    RETURN 'rejected';
  END IF;
  PERFORM 1 FROM public.cc_contacts WHERE id IN (_p.from_contact, _p.into_contact) FOR UPDATE;
  IF (SELECT count(*) FROM public.cc_contacts WHERE id IN (_p.from_contact, _p.into_contact)
        AND merged_into IS NULL AND erased_at IS NULL) <> 2 THEN
    RAISE EXCEPTION 'bad_contacts' USING ERRCODE = '22023';
  END IF;
  WITH m AS (
    UPDATE public.cc_identity_links SET contact_id = _p.into_contact
     WHERE contact_id = _p.from_contact RETURNING id)
  SELECT COALESCE(jsonb_agg(id), '[]'::jsonb) INTO _moved FROM m;
  UPDATE public.cc_contacts SET merged_into = _p.into_contact, updated_at = now() WHERE id = _p.from_contact;
  UPDATE public.cc_merge_proposals
     SET state = 'approved', approved_by = auth.uid(), decided_at = now(),
         undo_payload = jsonb_build_object('links', _moved)
   WHERE id = _proposal;
  PERFORM public.cc_refresh(_p.into_contact);
  PERFORM public.cc_log('merge_approve', _p.into_contact,
    jsonb_build_object('proposal', _proposal, 'from', _p.from_contact, 'links', jsonb_array_length(_moved)));
  RETURN 'approved';
END $$;

CREATE OR REPLACE FUNCTION public.cc_merge_undo(_proposal UUID, _reason TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _p public.cc_merge_proposals;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _reason IS NULL OR length(btrim(_reason)) < 3 THEN RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023'; END IF;
  SELECT * INTO _p FROM public.cc_merge_proposals WHERE id = _proposal FOR UPDATE;
  IF NOT FOUND OR _p.state <> 'approved' THEN RAISE EXCEPTION 'not_approved' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.cc_contacts WHERE merged_into = _p.from_contact) THEN
    RAISE EXCEPTION 'undo_later_merge_first' USING ERRCODE = '22023';
  END IF;
  -- يعود ما نُقل وحده؛ ما ارتبط بالوجهة بعد الدمج (مطالبة لاحقة مثلاً) يبقى لها.
  UPDATE public.cc_identity_links SET contact_id = _p.from_contact
   WHERE contact_id = _p.into_contact
     AND id IN (SELECT (x #>> '{}')::uuid FROM jsonb_array_elements(_p.undo_payload->'links') x)
     AND verified_by <> 'claim';
  UPDATE public.cc_contacts SET merged_into = NULL, updated_at = now() WHERE id = _p.from_contact;
  UPDATE public.cc_merge_proposals SET state = 'undone', undone_by = auth.uid(), undone_at = now()
   WHERE id = _proposal;
  PERFORM public.cc_refresh(_p.from_contact);
  PERFORM public.cc_refresh(_p.into_contact);
  PERFORM public.cc_log('merge_undo', _p.from_contact,
    jsonb_build_object('proposal', _proposal, 'into', _p.into_contact, 'reason', btrim(_reason)));
  RETURN 'undone';
END $$;

CREATE OR REPLACE FUNCTION public.cc_merge_proposals_open()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', p.id, 'state', p.state, 'reason', p.reason, 'proposed_by', p.proposed_by,
      'approved_by', p.approved_by, 'created_at', p.created_at,
      'mine', p.proposed_by = auth.uid(),
      'from', public.cc_contact_card(p.from_contact), 'into', public.cc_contact_card(p.into_contact))
      ORDER BY p.created_at DESC)
    FROM public.cc_merge_proposals p WHERE p.state IN ('proposed','approved')), '[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.cc_merge_propose(UUID, UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cc_merge_decide(UUID, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cc_merge_undo(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cc_merge_proposals_open() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_merge_propose(UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cc_merge_decide(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cc_merge_undo(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cc_merge_proposals_open() TO authenticated;

-- 10) التعبئة الأولى.
DO $$ BEGIN PERFORM public.cc_backfill(); END $$;
