-- ما ينتظر تأكيد الإدارة: بعد 0010 صار `confirm_disbursement_delivery` للإدارة وحدها،
-- والجهة ترفع مستند الوصول في مجلّد الطفل (`<orphan>/other-<ts>-delivery-<id>-…`) ولا تؤكّد.
-- هذه القراءة تعرض للمشرف (aal2) التحويلات بانتظار التأكيد ومسارات مستنداتها المرفوعة؛
-- الرابط نفسه يُوقَّع لاحقاً بعميل المشرف عبر سياسة الخزنة (`can_reach_orphan_folder`)،
-- فلا كشفٌ عامّ جديد، ولا صورة طفل.
CREATE OR REPLACE FUNCTION public.admin_pending_deliveries()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_pending_deliveries: not authorised' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(r.row ORDER BY r.created_at)
      FROM (
        SELECT d.created_at, jsonb_build_object(
                 'id', d.id, 'orphan_id', d.orphan_id, 'orphan', o.display_name,
                 'country', o.country_code, 'org', c.name,
                 'amount', d.amount, 'currency', d.currency,
                 'period_start', d.period_start, 'created_at', d.created_at,
                 'proofs', COALESCE((
                   SELECT jsonb_agg(jsonb_build_object('path', s.name, 'uploaded_at', s.created_at)
                                    ORDER BY s.created_at DESC)
                     FROM storage.objects s
                    WHERE s.bucket_id = 'orphan-documents'
                      AND s.name LIKE d.orphan_id::text || '/%delivery-' || d.id::text || '-%'), '[]'::jsonb)
               ) AS row
          FROM public.disbursements d
          JOIN public.orphans o ON o.id = d.orphan_id
          LEFT JOIN public.care_organizations c ON c.id = d.org_id
         WHERE d.status = 'transferred'
         ORDER BY d.created_at
         LIMIT 200
      ) r), '[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_pending_deliveries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_pending_deliveries() TO authenticated;
