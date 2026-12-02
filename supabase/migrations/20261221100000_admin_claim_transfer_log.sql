-- =====================================================================
-- سجلّ نقل الدعم للإدارة: صفحةٌ بعد صفحة من `guest_claim_transfers`.
--
--   • للمشرف وحده (`is_admin`)، قراءةٌ فقط.
--   • يعيد التاريخ ورقم الإيصال والمبلغ المدفوع وعملته ونوع الدعم وتلميحَي
--     البريدين المحفوظين أصلاً مقنّعين؛ لا بريد صريح ولا معرّف طفل ولا اسم.
--   • الترقيم بمؤشّر (created_at, id) تنازلياً، والحدّ بين 1 و100.
-- الدالّة السابقة `admin_guest_claim_transfers` تبقى كما هي.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.admin_guest_claim_transfer_log(
  _limit INTEGER DEFAULT 25,
  _before_at TIMESTAMPTZ DEFAULT NULL,
  _before_id UUID DEFAULT NULL)
RETURNS TABLE (id UUID, created_at TIMESTAMPTZ, receipt_no TEXT, amount NUMERIC,
               currency TEXT, kind TEXT, payer_hint TEXT, account_hint TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT x.id, x.created_at, g.receipt_no,
           COALESCE(g.paid_amount, g.amount)::NUMERIC,
           COALESCE(g.paid_currency, g.currency),
           CASE WHEN g.kind = 'child_monthly' THEN 'child_monthly' ELSE 'one_off' END,
           x.payer_hint, x.account_hint
      FROM public.guest_claim_transfers x
      JOIN public.guest_supports g ON g.id = x.guest_support_id
     WHERE _before_at IS NULL
        OR (x.created_at, x.id) < (_before_at, COALESCE(_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
     ORDER BY x.created_at DESC, x.id DESC
     LIMIT LEAST(GREATEST(COALESCE(_limit, 25), 1), 100);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_guest_claim_transfer_log(INTEGER, TIMESTAMPTZ, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_guest_claim_transfer_log(INTEGER, TIMESTAMPTZ, UUID) TO authenticated;
