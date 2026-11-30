-- =====================================================================
-- مكتب المدخل «أعمالي»: مسودّات على الخادم وتلميحات التكرار
-- ---------------------------------------------------------------------
-- - كل دالّة تفحص country_can قبل أي قراءة، فلا تعرف دولةٌ أخرى شيئاً.
-- - المسودّة ملك كاتبها وحده، بلا رقم الهوية ولا أي حقلٍ خارج القائمة.
-- - المسودّة لا تُعتمد ولا تدخل السجل: الرفع يمرّ بالمسار القائم، ومن رفع
--   لا يحسم ما رفعه (الإدارة ليست مستثناة).
-- - التلميح على golden_canon وgolden_distance، يُعيد اسم العرض والرمز وحدهما
--   (ما تعرضه قوائم الدولة أصلاً)، ولا يدمج شيئاً.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.desk_drafts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL DEFAULT auth.uid(),
  country_code  TEXT NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  entry         JSONB NOT NULL DEFAULT '{}'::jsonb
                CHECK (NOT (entry ?| ARRAY['nationalId', 'national_id', 'id_number'])),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ NOT NULL DEFAULT now() + interval '3 days'
);
CREATE INDEX IF NOT EXISTS desk_drafts_owner_idx ON public.desk_drafts (user_id, country_code, updated_at DESC);
ALTER TABLE public.desk_drafts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS desk_drafts_own ON public.desk_drafts;
CREATE POLICY desk_drafts_own ON public.desk_drafts FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.country_can(country_code, 'import'));
REVOKE ALL ON public.desk_drafts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.desk_drafts TO authenticated;

-- الحقول المسموحة وحدها تُحفظ، نصوصاً قصيرة.
CREATE OR REPLACE FUNCTION public.desk_draft_clean(_entry JSONB)
RETURNS JSONB LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT COALESCE(jsonb_object_agg(k, left(btrim(_entry->>k), 80)), '{}'::jsonb)
    FROM unnest(ARRAY['displayName', 'gender', 'birthYear', 'region', 'wamyRef']) k
   WHERE jsonb_typeof(_entry->k) = 'string' AND btrim(_entry->>k) <> '';
$fn$;

CREATE OR REPLACE FUNCTION public.desk_draft_save(_country TEXT, _entry JSONB, _id UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _clean JSONB; _out UUID;
BEGIN
  IF NOT public.country_can(_country, 'import') THEN
    RAISE EXCEPTION 'country_forbidden' USING ERRCODE = '42501';
  END IF;
  _clean := public.desk_draft_clean(COALESCE(_entry, '{}'::jsonb));
  IF _clean = '{}'::jsonb THEN RETURN jsonb_build_object('ok', false, 'code', 'draft_empty'); END IF;
  DELETE FROM public.desk_drafts WHERE user_id = auth.uid() AND expires_at < now();
  IF _id IS NOT NULL THEN
    UPDATE public.desk_drafts SET entry = _clean, updated_at = now(), expires_at = now() + interval '3 days'
     WHERE id = _id AND user_id = auth.uid() AND country_code = _country
    RETURNING id INTO _out;
    IF _out IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'draft_missing'); END IF;
  ELSE
    IF (SELECT count(*) FROM public.desk_drafts WHERE user_id = auth.uid() AND country_code = _country) >= 200 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'draft_limit');
    END IF;
    INSERT INTO public.desk_drafts (user_id, country_code, entry)
    VALUES (auth.uid(), _country, _clean) RETURNING id INTO _out;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', _out);
END $fn$;

CREATE OR REPLACE FUNCTION public.desk_draft_list(_country TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.country_can(_country, 'import') THEN
    RAISE EXCEPTION 'country_forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((SELECT jsonb_agg(x) FROM (
    SELECT jsonb_build_object('id', d.id, 'entry', d.entry, 'updated_at', d.updated_at,
                              'expires_at', d.expires_at) AS x
      FROM public.desk_drafts d
     WHERE d.user_id = auth.uid() AND d.country_code = _country AND d.expires_at >= now()
     ORDER BY d.updated_at DESC LIMIT 200) s), '[]'::jsonb);
END $fn$;

CREATE OR REPLACE FUNCTION public.desk_draft_delete(_country TEXT, _id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.country_can(_country, 'import') THEN
    RAISE EXCEPTION 'country_forbidden' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.desk_drafts WHERE id = _id AND user_id = auth.uid() AND country_code = _country;
  RETURN jsonb_build_object('ok', true);
END $fn$;

-- «same» يطابق بعد التوحيد، و«near» على بُعد حرفٍ (أو حرفين لاسمٍ من ثمانية فأكثر).
CREATE OR REPLACE FUNCTION public.desk_duplicate_hints(_country TEXT, _name TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _c TEXT; _max INTEGER;
BEGIN
  IF NOT public.country_can(_country, 'import') THEN
    RAISE EXCEPTION 'country_forbidden' USING ERRCODE = '42501';
  END IF;
  _c := public.golden_canon(left(COALESCE(_name, ''), 120));
  IF _c IS NULL OR char_length(_c) < 3 THEN RETURN '[]'::jsonb; END IF;
  _max := CASE WHEN char_length(_c) >= 8 THEN 2 ELSE 1 END;
  RETURN COALESCE((SELECT jsonb_agg(x ORDER BY rk, code) FROM (
    SELECT jsonb_build_object('id', o.id, 'code', o.code, 'name', o.display_name,
                              'kind', CASE WHEN public.golden_canon(o.display_name) = _c THEN 'same' ELSE 'near' END) AS x,
           CASE WHEN public.golden_canon(o.display_name) = _c THEN 0 ELSE 1 END AS rk, o.code
      FROM public.orphans o
     WHERE o.country_code = _country
       AND abs(char_length(public.golden_canon(o.display_name)) - char_length(_c)) <= _max
       AND public.golden_distance(public.golden_canon(o.display_name), _c) BETWEEN 0 AND _max
     ORDER BY rk, o.code LIMIT 3) s), '[]'::jsonb);
END $fn$;

DO $grants$
DECLARE _f TEXT;
BEGIN
  FOREACH _f IN ARRAY ARRAY['desk_draft_clean(JSONB)', 'desk_draft_save(TEXT, JSONB, UUID)',
                            'desk_draft_list(TEXT)', 'desk_draft_delete(TEXT, UUID)',
                            'desk_duplicate_hints(TEXT, TEXT)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', _f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', _f);
  END LOOP;
END $grants$;
