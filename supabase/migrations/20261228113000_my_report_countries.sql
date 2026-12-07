-- K7 «كوكبة أثرك»: هالة تقرير المكتب المنشور (docs/design/impact-constellation.ar.md).
-- قراءةٌ واحدة للكافل نفسه: لكلّ دولةٍ له فيها دعم (كفالة أو تعهّد)، رمز الدولة وأسماؤها وشهر
-- نشر كلّ تقرير مكتبٍ منشور فيها. لا عنوان ولا نصّ ولا مرفقات ولا مؤشّرات ولا بيانات طفل.
-- المطابقة على رمز الدولة: دولة الطفل (اسمٌ أو رمز في orphans.country) تُردّ إلى countries.code.

CREATE OR REPLACE FUNCTION public.my_office_report_months()
RETURNS TABLE (code TEXT, name_ar TEXT, name_local TEXT, month TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
#variable_conflict use_column
DECLARE _uid UUID := auth.uid();
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH mine AS (
    SELECT c.code AS cc
      FROM public.sponsorships s
      JOIN public.orphans o ON o.id = s.orphan_id
      JOIN public.countries c
        ON c.code = upper(btrim(o.country)) OR c.name_ar = btrim(o.country)
     WHERE s.sponsor_id = _uid
    UNION
    SELECT p.country_code FROM public.support_pledges p WHERE p.supporter_id = _uid
  )
  SELECT DISTINCT c.code, c.name_ar, c.name_local,
         to_char(r.published_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM')
    FROM public.office_reports r
    JOIN public.offices f ON f.id = r.office_id
    JOIN public.countries c ON c.code = f.country_code
   WHERE r.status = 'published'
     AND r.published_at IS NOT NULL
     AND f.country_code IN (SELECT cc FROM mine)
   ORDER BY 1, 4;
END
$fn$;

REVOKE ALL ON FUNCTION public.my_office_report_months() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_office_report_months() TO authenticated;
