-- جدول احتفاظٍ واحد للمراجعة (مراجعة الإطلاق: البند العالي ٦)
-- `data_retention_policy` (بيانات المنصّة، بالأشهر) و`cc_retention_policy` (مركز التواصل،
-- بالأيام، مجمّد) يُقرآن معاً بوحدةٍ واحدة (أيام) عبر `admin_retention_schedule`،
-- للمشرف وحده، كي يعتمد القانونيّ جدولاً واحداً. لا يغيّر أيّ مدّة.

CREATE OR REPLACE FUNCTION public.admin_retention_schedule()
RETURNS TABLE (source TEXT, key TEXT, days INTEGER, basis TEXT, note TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin only' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT 'platform'::TEXT, d.entity, (d.retain_months * 30)::INTEGER, d.basis::TEXT, d.note
      FROM public.data_retention_policy d
    UNION ALL
    SELECT 'contact_center'::TEXT, c.key, c.days, 'cc_frozen'::TEXT, c.label_ar
      FROM public.cc_retention_policy c
    ORDER BY 1, 2;
END $fn$;
REVOKE ALL ON FUNCTION public.admin_retention_schedule() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_retention_schedule() TO authenticated;
