-- بلاغات حماية الطفل: يرفعها أيّ زائر (والدخول اختياري) عبر دالّةٍ واحدة،
-- وتُحفظ في جدولٍ لا يقرؤه إلا المشرف العام. لا منح للزائر على الجدول نفسه.
CREATE TABLE IF NOT EXISTS public.safeguarding_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concern text NOT NULL CHECK (char_length(concern) BETWEEN 20 AND 5000),
  child_ref text CHECK (child_ref IS NULL OR char_length(child_ref) <= 200),
  reporter_name text CHECK (reporter_name IS NULL OR char_length(reporter_name) <= 200),
  reporter_contact text CHECK (reporter_contact IS NULL OR char_length(reporter_contact) <= 200),
  reporter_id uuid,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_review', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.safeguarding_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.safeguarding_reports TO authenticated;
GRANT ALL ON public.safeguarding_reports TO service_role;
ALTER TABLE public.safeguarding_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS safeguarding_reports_admin_read ON public.safeguarding_reports;
CREATE POLICY safeguarding_reports_admin_read ON public.safeguarding_reports
  FOR SELECT TO authenticated USING ((select public.is_admin()));
CREATE INDEX IF NOT EXISTS safeguarding_reports_created_idx ON public.safeguarding_reports (created_at DESC);
CREATE INDEX IF NOT EXISTS safeguarding_reports_reporter_idx ON public.safeguarding_reports (reporter_id);
COMMENT ON TABLE public.safeguarding_reports IS 'Child protection concerns: written only through submit_safeguarding_report, read by admins only.';

CREATE OR REPLACE FUNCTION public.submit_safeguarding_report(
  _concern text, _child_ref text, _reporter_name text, _reporter_contact text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE _id uuid; _uid uuid := auth.uid();
BEGIN
  _concern := btrim(coalesce(_concern, ''));
  IF char_length(_concern) < 20 OR char_length(_concern) > 5000 THEN
    RAISE EXCEPTION 'concern_length' USING ERRCODE = '22023';
  END IF;
  -- حدٌّ بسيط للإغراق: عشرون بلاغاً في الساعة على مستوى المنصّة لكلّ حساب، ومئتان إجمالاً
  IF (SELECT count(*) FROM public.safeguarding_reports
       WHERE created_at > now() - interval '1 hour') >= 200
     OR (_uid IS NOT NULL AND (SELECT count(*) FROM public.safeguarding_reports
       WHERE reporter_id = _uid AND created_at > now() - interval '1 hour') >= 20) THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.safeguarding_reports (concern, child_ref, reporter_name, reporter_contact, reporter_id)
  VALUES (_concern,
          nullif(left(btrim(coalesce(_child_ref, '')), 200), ''),
          nullif(left(btrim(coalesce(_reporter_name, '')), 200), ''),
          nullif(left(btrim(coalesce(_reporter_contact, '')), 200), ''),
          _uid)
  RETURNING id INTO _id;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.submit_safeguarding_report(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_safeguarding_report(text, text, text, text) TO anon, authenticated, service_role;
