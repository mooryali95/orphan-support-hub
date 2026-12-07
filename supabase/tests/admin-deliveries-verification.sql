-- تأكيد الوصول من الإدارة (بعد 0010) — إثبات: القائمة للمشرف بجلسة aal2 وحدها،
-- تعرض مستند الجهة المرفوع في مجلّد الطفل، والتأكيد للإدارة لا للجهة.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('f7a00000-0000-4000-8000-000000000001', 'dl-admin@example.test', '{}'::jsonb),
  ('f7a00000-0000-4000-8000-000000000002', 'dl-org@example.test', '{"role":"care_org"}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('f7a00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.care_organizations (id, owner_id, name, status)
VALUES ('f7b00000-0000-4000-8000-00000000000a', 'f7a00000-0000-4000-8000-000000000002', 'جهة التسليم', 'approved');
INSERT INTO public.orphans (id, code, display_name, org_id, created_by, country, region, city, gender,
                            birth_date, education_stage, monthly_need, status, approved_at)
VALUES ('f7c00000-0000-4000-8000-000000000001', 'DL-1', 'طفل التسليم', 'f7b00000-0000-4000-8000-00000000000a',
        'f7a00000-0000-4000-8000-000000000002', 'ألبانيا', 'تيرانا', 'مدينة', 'male',
        (now() - interval '8 years')::date, 'ابتدائي', 100, 'approved', now());
INSERT INTO public.disbursements (id, org_id, orphan_id, amount, currency, period_start, period_end, status)
VALUES ('f7d00000-0000-4000-8000-000000000001', 'f7b00000-0000-4000-8000-00000000000a',
        'f7c00000-0000-4000-8000-000000000001', 40, 'EUR',
        date_trunc('month', now() - interval '1 month')::date,
        (date_trunc('month', now()) - interval '1 day')::date, 'transferred');
INSERT INTO storage.objects (bucket_id, name) VALUES
  ('orphan-documents', 'f7c00000-0000-4000-8000-000000000001/other-1700000000000-delivery-f7d00000-0000-4000-8000-000000000001-receipt.jpg'),
  ('orphan-documents', 'f7c00000-0000-4000-8000-000000000001/id-1700000000000-passport.jpg');

DO $$
DECLARE _j JSONB; _ok BOOLEAN; _path TEXT;
BEGIN
  -- غير المشرف مرفوض
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claims',
      '{"sub":"f7a00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}', true);
    PERFORM public.admin_pending_deliveries();
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM LIKE '%not authorised%';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — الجهة قرأت قائمة الإدارة'; END IF;

  -- المشرف بجلسة aal1 مرفوض بـ mfa_required
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claims',
      '{"sub":"f7a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
    PERFORM public.admin_pending_deliveries();
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'mfa_required';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — المشرف قرأ القائمة دون عامل ثانٍ'; END IF;

  -- المشرف بجلسة aal2 يرى التحويل ومستند الوصول وحده، لا وثائق الطفل الأخرى
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"f7a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);
  SELECT x INTO _j FROM jsonb_array_elements(public.admin_pending_deliveries()) x
   WHERE x->>'id' = 'f7d00000-0000-4000-8000-000000000001';
  RESET ROLE;
  IF _j IS NULL OR jsonb_array_length(_j->'proofs') <> 1
     OR (_j->>'amount')::numeric <> 40 OR _j->>'currency' <> 'EUR' OR _j->>'org' <> 'جهة التسليم' THEN
    RAISE EXCEPTION 'FAIL — القائمة لا تعرض التحويل ومستنده: %', _j;
  END IF;
  IF _j::text LIKE '%passport%' OR _j ? 'photo_url' THEN
    RAISE EXCEPTION 'FAIL — القائمة كشفت وثيقةً أو صورةً لا تخصّ التسليم: %', _j;
  END IF;
  _path := _j->'proofs'->0->>'path';

  -- الجهة لا تؤكّد (delivery_denied)
  _ok := false;
  BEGIN
    SET LOCAL ROLE authenticated;
    PERFORM set_config('request.jwt.claims',
      '{"sub":"f7a00000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}', true);
    PERFORM public.confirm_disbursement_delivery('f7d00000-0000-4000-8000-000000000001', _path, NULL);
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM = 'delivery_denied';
  END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — الجهة أكّدت الوصول بنفسها'; END IF;

  -- المشرف يؤكّد بالمسار المعروض، فتخرج من القائمة
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"f7a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);
  PERFORM public.confirm_disbursement_delivery('f7d00000-0000-4000-8000-000000000001', _path, 'راجعت المستند');
  _j := public.admin_pending_deliveries();
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_j) x WHERE x->>'id' = 'f7d00000-0000-4000-8000-000000000001')
     OR NOT EXISTS (SELECT 1 FROM public.disbursements WHERE id = 'f7d00000-0000-4000-8000-000000000001'
                     AND status = 'delivered' AND delivery_proof_path = _path) THEN
    RAISE EXCEPTION 'FAIL — تأكيد المشرف لم يُسجَّل أو بقي في القائمة';
  END IF;
  RAISE NOTICE 'PASS — قائمة التسليم للمشرف بجلسة aal2، بمستند الجهة وحده، والتأكيد للإدارة';
END $$;
ROLLBACK;
