-- نقلٌ حرفيّ لـ drizzle/migrations/0010_independent_checks_needs_consent_delivery_mfa.sql (طُبّق على الإنتاج من Lovable):
-- قفل مبالغ الاحتياج بعد المراجعة، إذن الولي بالإدارة وحدها، تأكيد التسليم بالإدارة، و admin_overview بعامل ثانٍ.

CREATE OR REPLACE FUNCTION public.guard_need_amount_review()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _orphan uuid := COALESCE(NEW.orphan_id, OLD.orphan_id); _st public.orphan_status;
BEGIN
  IF public.is_admin() OR NOT public.request_is_client() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  SELECT status INTO _st FROM public.orphans WHERE id = _orphan;
  IF _st IN ('under_review','approved','fully_sponsored') AND (
       TG_OP <> 'UPDATE' OR NEW.monthly_amount IS DISTINCT FROM OLD.monthly_amount
       OR NEW.orphan_id IS DISTINCT FROM OLD.orphan_id) THEN
    RAISE EXCEPTION 'need_amount_locked' USING ERRCODE = '42501',
      HINT = 'تغيير مبالغ الاحتياج بعد المراجعة يمرّ عبر الإدارة.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_need_amount_review() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_need_amount_review ON public.orphan_needs;
CREATE TRIGGER trg_guard_need_amount_review BEFORE INSERT OR UPDATE OR DELETE ON public.orphan_needs
  FOR EACH ROW EXECUTE FUNCTION public.guard_need_amount_review();

CREATE OR REPLACE FUNCTION public.record_enrollment_consent(_role_id uuid, _document text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _orphan UUID; _r public.enrollment_roles;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'record_enrollment_consent: تحتاج جلسة' USING ERRCODE = '42501';
  END IF;
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'توثيق إذن الولي دون حساب للإدارة بعد التحقق من الوثيقة' USING ERRCODE = '42501';
  END IF;
  IF _document IS NULL OR btrim(_document) = '' THEN
    RAISE EXCEPTION 'الإذن يحتاج وثيقةً تُثبته' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO _r FROM public.enrollment_roles WHERE id = _role_id;
  SELECT e.orphan_id INTO _orphan FROM public.program_enrollments e WHERE e.id = _r.enrollment_id;
  IF _orphan IS NULL THEN
    RAISE EXCEPTION 'دور غير موجود' USING ERRCODE = 'no_data_found';
  END IF;
  IF _r.role NOT IN ('guardian', 'trustee') THEN
    RAISE EXCEPTION 'الإذن للولي أو الوصي، لا لدورٍ آخر' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.enrollment_roles
     SET consent_at = now(), consent_document = btrim(_document)
   WHERE id = _role_id AND ended_at IS NULL;
  PERFORM public.write_audit('enrollment_role.consent_recorded', 'enrollment_role', _role_id,
    jsonb_build_object('orphan_id', _orphan, 'role', _r.role, 'document', btrim(_document)));
END $function$;

DO $$
DECLARE _def text;
BEGIN
  SELECT pg_get_functiondef('public.confirm_disbursement_delivery(uuid,text,text)'::regprocedure) INTO _def;
  _def := replace(_def, 'NOT (public.is_admin() OR public.owns_org(_d.org_id))', 'NOT public.is_admin()');
  _def := replace(_def, 'أكّدت جهة الرعاية وصول دعم', 'أكّدت الإدارة وصول دعم');
  IF position('NOT public.is_admin()' in _def) = 0 THEN RAISE EXCEPTION 'patch failed'; END IF;
  EXECUTE _def;

  SELECT pg_get_functiondef('public.admin_overview()'::regprocedure) INTO _def;
  _def := replace(_def,
    E'IF NOT public.is_admin() THEN\n    RAISE EXCEPTION ''admin_overview: not authorised''',
    E'IF NOT public.is_admin() OR COALESCE(auth.jwt()->>''aal'', '''') <> ''aal2'' THEN\n    RAISE EXCEPTION ''admin_overview: not authorised''');
  IF position('aal2' in _def) = 0 THEN RAISE EXCEPTION 'patch failed'; END IF;
  EXECUTE _def;
END $$;