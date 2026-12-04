-- =====================================================================
-- جاهزية المصادقة الثنائية لفريق الدولة قبل نهاية المهلة
-- ---------------------------------------------------------------------
-- staff_mfa_grace_end() تاريخٌ ثابت (20261228103000): بعده يفقد مُدخل البيانات
-- بلا عاملٍ ثانٍ موثَّق الوصولَ. admin_staff_mfa_readiness يعدّ من لم يوثّق
-- بعد (بلا بريدٍ ولا اسم)، ويعرضه صفّ «ما بقي قبل الإطلاق» بخطوته في الدليل،
-- فيُنبَّه الفريق قبل التاريخ لا بعده.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.admin_staff_mfa_readiness()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'grace_end', public.staff_mfa_grace_end(),
    'days_left', public.staff_mfa_grace_end() - current_date,
    'without_mfa', (SELECT count(DISTINCT s.user_id) FROM public.country_staff s
                     WHERE NOT EXISTS (SELECT 1 FROM auth.mfa_factors f
                                        WHERE f.user_id = s.user_id AND f.status = 'verified')),
    'countries', COALESCE((SELECT jsonb_agg(DISTINCT s.country_code ORDER BY s.country_code)
                             FROM public.country_staff s
                            WHERE NOT EXISTS (SELECT 1 FROM auth.mfa_factors f
                                               WHERE f.user_id = s.user_id AND f.status = 'verified')),
                          '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_staff_mfa_readiness() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_staff_mfa_readiness() TO authenticated;
