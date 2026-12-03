-- جولة صقل لمركز التواصل، المجموعة 1:
-- 1) profiles.payer_country وpayer_country_at لا يكتبهما إلا set_my_payer_country: محفّز يرفض
--    أي إدراج أو تعديل يمسّهما ما لم تضع الدالة علامة المعاملة المحلية app.payer_country_write.
--    فلا يغيّر العميل دولة الدافع بكتابة مباشرة على صفّه متجاوزاً التحقق والتاريخ.
-- 2) cc_contact_sample_state: قراءة للمدير وحده لحالة علامة العيّنة في بطاقة الجهة، تفصل
--    العلامة اليدوية عن المشتقّة من المزوّد التجريبي fake.

CREATE OR REPLACE FUNCTION public.profiles_payer_country_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF COALESCE(current_setting('app.payer_country_write', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.payer_country IS NOT NULL OR NEW.payer_country_at IS NOT NULL THEN
      RAISE EXCEPTION 'payer_country_locked' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.payer_country IS DISTINCT FROM OLD.payer_country
     OR NEW.payer_country_at IS DISTINCT FROM OLD.payer_country_at THEN
    RAISE EXCEPTION 'payer_country_locked' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.profiles_payer_country_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_payer_country_guard ON public.profiles;
CREATE TRIGGER trg_profiles_payer_country_guard
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_payer_country_guard();

CREATE OR REPLACE FUNCTION public.set_my_payer_country(_code TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid UUID := auth.uid(); _c TEXT := NULLIF(upper(btrim(COALESCE(_code, ''))), '');
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501'; END IF;
  IF _c IS NOT NULL AND _c !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'bad_country' USING ERRCODE = '22023';
  END IF;
  PERFORM set_config('app.payer_country_write', 'on', true);
  INSERT INTO public.profiles (id, payer_country, payer_country_at)
  VALUES (_uid, _c, now())
  ON CONFLICT (id) DO UPDATE SET payer_country = EXCLUDED.payer_country,
    payer_country_at = now(), updated_at = now();
  -- العلامة لا تبقى لبقية المعاملة
  PERFORM set_config('app.payer_country_write', '', true);
  RETURN _c;
END $$;
REVOKE ALL ON FUNCTION public.set_my_payer_country(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_payer_country(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_contact_sample_state(_contact UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _m BOOLEAN;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT c.is_sample INTO _m FROM public.cc_contacts c WHERE c.id = _contact;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object('marked', _m, 'sample', public.cc_is_sample(_contact));
END $$;
REVOKE ALL ON FUNCTION public.cc_contact_sample_state(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_contact_sample_state(UUID) TO authenticated;
