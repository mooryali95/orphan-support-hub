-- =====================================================================
-- المصادقة الثنائية لفريق الدولة: نهايةٌ ثابتة للمهلة، وaal2 لكل حاسم
-- =====================================================================
-- مهلة 20261207100000 كانت تُمدّ بلا سقف، والمشرف (وهو حاسمٌ للتغييرات
-- الحرجة) كان يرفع ويستورد بجلسة aal1. الآن:
--   * staff_mfa_grace_end(): تاريخٌ ثابت لا تتجاوزه أيّ مهلة، ولا يمدّه مدير.
--   * staff_mfa_ok: aal2، أو مُدخل بيانات في مهلته وقبل النهاية. المشرف لا
--     يرفع ولا يستورد ولا يحسم إلا بـ aal2.
--   * admin_staff_mfa_grace_set يرفض تاريخاً بعد النهاية (grace_past_end).
--   * my_mfa_requirement تعيد grace_end وتحسب المهلة بالأقرب منهما.
-- =====================================================================
CREATE OR REPLACE FUNCTION public.staff_mfa_grace_end()
 RETURNS date LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$ SELECT DATE '2027-01-31' $$;

ALTER TABLE public.country_staff
  ALTER COLUMN mfa_grace_until SET DEFAULT (LEAST(current_date + 30, DATE '2027-01-31'));

CREATE OR REPLACE FUNCTION public.staff_mfa_ok(_role text, _grace date)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT public.session_strong()
      OR (_role = 'data_entry' AND current_date <= LEAST(_grace, public.staff_mfa_grace_end()));
$$;

CREATE OR REPLACE FUNCTION public.my_mfa_requirement()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object(
    'strong', public.session_strong(),
    'approver', public.has_role(auth.uid(), 'admin')
                OR EXISTS (SELECT 1 FROM public.country_staff s
                            WHERE s.user_id = auth.uid() AND s.role = 'supervisor'),
    'grace_until', (SELECT LEAST(min(s.mfa_grace_until), public.staff_mfa_grace_end())
                      FROM public.country_staff s
                     WHERE s.user_id = auth.uid() AND s.role = 'data_entry'),
    'grace_end', public.staff_mfa_grace_end(),
    'required', NOT public.session_strong() AND (
        public.has_role(auth.uid(), 'admin')
        OR EXISTS (SELECT 1 FROM public.country_staff s
                    WHERE s.user_id = auth.uid()
                      AND (s.role = 'supervisor'
                           OR (s.role = 'data_entry'
                               AND current_date > LEAST(s.mfa_grace_until, public.staff_mfa_grace_end()))))))
  WHERE auth.uid() IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.admin_staff_mfa_grace_set(_country text, _user uuid, _until date)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF public.approver_needs_mfa(NULL) THEN
    RETURN public.mfa_refusal('staff_mfa_grace_set', NULL, jsonb_build_object('country', _country));
  END IF;
  IF _until IS NULL OR _until > current_date + 30 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'grace_too_long');
  END IF;
  IF _until > public.staff_mfa_grace_end() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'grace_past_end');
  END IF;
  UPDATE public.country_staff SET mfa_grace_until = _until
   WHERE country_code = _country AND user_id = _user;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  RETURN jsonb_build_object('ok', true, 'grace_until', _until);
END $$;

REVOKE ALL ON FUNCTION public.staff_mfa_grace_end() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_mfa_grace_end() TO authenticated;
