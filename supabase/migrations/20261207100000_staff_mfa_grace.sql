-- =====================================================================
-- المصادقة الثنائية لفريق الدولة: مهلة مُدخل البيانات
-- =====================================================================
-- المدير ومشرف الدولة يحسمان بجلسة aal2 وحدها (approver_needs_mfa و
-- country_can 'approve'/'manage'، من 20261130500000). مُدخل البيانات يرفع
-- ويستورد بلا aal2 حتى تاريخٍ محفوظ في country_staff.mfa_grace_until (ثلاثون
-- يوماً من الإضافة)، ثم لا يرفع إلا بجلسة aal2. التاريخ عمودٌ لا حساب، فيمدّه
-- المدير لحالةٍ بعينها دون تغيير القاعدة.
-- =====================================================================
ALTER TABLE public.country_staff
  ADD COLUMN IF NOT EXISTS mfa_grace_until DATE NOT NULL DEFAULT (current_date + 30);

-- عضوٌ يرفع بلا aal2: مقبولٌ ما دام في مهلته، والمشرف خارج المهلة أصلاً
-- لأنّ حسمه يحتاج aal2 في كلّ حال.
CREATE OR REPLACE FUNCTION public.staff_mfa_ok(_role text, _grace date)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT public.session_strong() OR _role <> 'data_entry' OR current_date <= _grace;
$$;

CREATE OR REPLACE FUNCTION public.country_can(_country text, _need text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.is_admin() OR EXISTS (
    SELECT 1 FROM public.country_staff s
     WHERE s.user_id = auth.uid() AND s.country_code = _country
       AND CASE _need
             WHEN 'read' THEN true
             WHEN 'import' THEN s.role IN ('supervisor', 'data_entry')
                                AND public.staff_mfa_ok(s.role, s.mfa_grace_until)
             WHEN 'upload' THEN s.role IN ('supervisor', 'data_entry')
                                AND public.staff_mfa_ok(s.role, s.mfa_grace_until)
             WHEN 'approve' THEN s.role = 'supervisor' AND public.session_strong()
             WHEN 'manage' THEN s.role = 'supervisor' AND public.session_strong()
             ELSE false END);
$function$;

-- ما تحتاجه الواجهة لتنبيه صاحب الحساب: هل يلزمه العامل الثاني ومتى.
-- required: حاسمٌ (مدير أو مشرف) أو مُدخلٌ انتهت مهلته، وجلسته دون aal2.
CREATE OR REPLACE FUNCTION public.my_mfa_requirement()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object(
    'strong', public.session_strong(),
    'approver', public.has_role(auth.uid(), 'admin')
                OR EXISTS (SELECT 1 FROM public.country_staff s
                            WHERE s.user_id = auth.uid() AND s.role = 'supervisor'),
    'grace_until', (SELECT min(s.mfa_grace_until) FROM public.country_staff s
                     WHERE s.user_id = auth.uid() AND s.role = 'data_entry'),
    'required', NOT public.session_strong() AND (
        public.has_role(auth.uid(), 'admin')
        OR EXISTS (SELECT 1 FROM public.country_staff s
                    WHERE s.user_id = auth.uid()
                      AND (s.role = 'supervisor'
                           OR (s.role = 'data_entry' AND current_date > s.mfa_grace_until)))))
  WHERE auth.uid() IS NOT NULL;
$$;

-- المدير وحده يمدّ مهلة عضو (أو يقصّرها)، بجلسة aal2.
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
  UPDATE public.country_staff SET mfa_grace_until = _until
   WHERE country_code = _country AND user_id = _user;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  RETURN jsonb_build_object('ok', true, 'grace_until', _until);
END $$;

REVOKE ALL ON FUNCTION public.staff_mfa_ok(text, date), public.my_mfa_requirement(),
  public.admin_staff_mfa_grace_set(text, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_mfa_ok(text, date), public.my_mfa_requirement(),
  public.admin_staff_mfa_grace_set(text, uuid, date) TO authenticated;
