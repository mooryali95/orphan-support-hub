-- سدّ ثغرات الإطلاق (المجموعة 1 من المرحلة 4 لمركز التواصل).
--
-- 1) admin_safeguarding_officer_ready: هل يوجد مسؤول حماية فعّال مسمّى، لقائمة «ما بقي قبل
--    الإطلاق». للمدير وحده، يعيد العدد وبريداً مقنّعاً، لا معرّفاً ولا بريداً صريحاً.
-- 2) profiles.payer_country: دولة الدافع التي اختارها الكافل صراحةً وهو مسجّل الدخول، تُكتب
--    لصفّه وحده عبر set_my_payer_country، وتُقرأ عبر my_payer_country، فتُرجعها خطوة الحساب
--    في getPayerCountry.
-- 3) cc_contacts.is_sample وcc_is_sample: جهات التجربة والعيّنات لا تدخل شريحةً ولا حملة.
--    العلامة صريحة يضعها مدير بسبب (cc_contact_mark_sample، مدقّقة)، والقاعدة تضيف كلّ جهة
--    مرتبطة بدعم ضيفٍ عبر المزوّد التجريبي fake. cc_segment_gate يرفضها بسبب 'sample' قبل
--    أيّ فحصٍ آخر، فتُستبعد من المعاينة والتجميد والإرسال معاً.

-- 1) مسؤول الحماية للجاهزية
CREATE OR REPLACE FUNCTION public.admin_safeguarding_officer_ready()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'active', (SELECT count(*) FROM public.cc_safeguarding_officers o
                 JOIN auth.users u ON u.id = o.user_id
                WHERE o.revoked_at IS NULL),
    'named', COALESCE((SELECT jsonb_agg(public.mask_email(u.email) ORDER BY o.granted_at)
                 FROM public.cc_safeguarding_officers o JOIN auth.users u ON u.id = o.user_id
                WHERE o.revoked_at IS NULL), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.admin_safeguarding_officer_ready() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_safeguarding_officer_ready() TO authenticated;

-- 2) دولة الدافع على الحساب
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS payer_country TEXT
  CHECK (payer_country IS NULL OR payer_country ~ '^[A-Z]{2}$');
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS payer_country_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.set_my_payer_country(_code TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid UUID := auth.uid(); _c TEXT := NULLIF(upper(btrim(COALESCE(_code, ''))), '');
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF _c IS NOT NULL AND _c !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'bad_country' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.profiles (id, payer_country, payer_country_at)
  VALUES (_uid, _c, now())
  ON CONFLICT (id) DO UPDATE SET payer_country = EXCLUDED.payer_country,
    payer_country_at = now(), updated_at = now();
  RETURN _c;
END $$;
REVOKE ALL ON FUNCTION public.set_my_payer_country(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_payer_country(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.my_payer_country()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT payer_country FROM public.profiles WHERE id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.my_payer_country() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_payer_country() TO authenticated;

-- 3) جهات العيّنة خارج الشرائح والحملات
ALTER TABLE public.cc_contacts ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.cc_is_sample(_contact UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT c.is_sample FROM public.cc_contacts c WHERE c.id = _contact), false)
      OR EXISTS (SELECT 1 FROM public.cc_identity_links l
                   JOIN public.guest_supports g ON g.id::text = l.value
                  WHERE l.contact_id = _contact AND l.type = 'guest_support'
                    AND g.provider = 'fake');
$$;
REVOKE ALL ON FUNCTION public.cc_is_sample(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_contact_mark_sample(_contact UUID, _sample BOOLEAN, _reason TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _reason IS NULL OR length(btrim(_reason)) < 3 THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;
  UPDATE public.cc_contacts SET is_sample = COALESCE(_sample, false), updated_at = now()
   WHERE id = _contact;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  PERFORM public.cc_log('mark_sample', _contact,
    jsonb_build_object('sample', COALESCE(_sample, false), 'reason', btrim(_reason)));
END $$;
REVOKE ALL ON FUNCTION public.cc_contact_mark_sample(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_contact_mark_sample(UUID, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_segment_gate(_contact UUID, _purpose TEXT, _min_level TEXT)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _r TEXT;
BEGIN
  IF public.cc_is_sample(_contact) THEN RETURN 'sample'; END IF;
  _r := public.cc_gate(_contact, 'email', _purpose, NULL, false, _min_level);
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
