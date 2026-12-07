-- O2 ثم O1 من سجلّ الأعمال.
-- O2: تأكيد وصولٍ تأخّر أكثر من `delivery_overdue_days()` (14 يوماً) بعد التحويل يُعلَّم
--     في قائمة الإدارة، وينبَّه المشرفون مرّةً واحدة لكل تحويل عبر `notify()` (من كتّاب
--     `cc_notification_writers`، فلا كاتب جديد للإشعارات)، من المطابقة الدورية.
--     الرسالة بلا اسم طفل ولا صورة: المبلغ والعملة والأيام فقط.
-- O1: ملخّصٌ أسبوعيّ للمالك في الإدارة: أعدادٌ فقط، للمشرف بجلسة aal2.

CREATE OR REPLACE FUNCTION public.delivery_overdue_days()
RETURNS INTEGER LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$ SELECT 14 $fn$;
REVOKE ALL ON FUNCTION public.delivery_overdue_days() FROM PUBLIC, anon, authenticated;

-- القائمة نفسها، وكلّ صفٍّ يحمل أيام الانتظار وعلامة التأخّر.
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
                 'days_waiting', GREATEST(0, (now()::date - d.created_at::date)),
                 'overdue', d.created_at < now() - make_interval(days => public.delivery_overdue_days()),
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

-- تنبيه المشرفين مرّة لكل تحويلٍ متأخّر. التكرار يُمنع بإشعارٍ سابق للكيان نفسه
-- (`entity = 'disbursement_overdue'`)، فتشغيلٌ ثانٍ لا يرسل شيئاً. للدور الخدمي وحده.
CREATE OR REPLACE FUNCTION public.delivery_overdue_alerts_tick(_limit INTEGER DEFAULT 200)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _d RECORD; _admin UUID; _n INTEGER := 0; _days INTEGER;
BEGIN
  FOR _d IN
    SELECT d.id, d.amount, d.currency, d.created_at
      FROM public.disbursements d
     WHERE d.status = 'transferred'
       AND d.created_at < now() - make_interval(days => public.delivery_overdue_days())
       AND NOT EXISTS (SELECT 1 FROM public.notifications n
                        WHERE n.entity = 'disbursement_overdue' AND n.entity_id = d.id)
     ORDER BY d.created_at
     LIMIT GREATEST(1, LEAST(COALESCE(_limit, 200), 500))
  LOOP
    _days := now()::date - _d.created_at::date;
    FOR _admin IN SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'admin' LOOP
      PERFORM public.notify(_admin, 'other', 'تأكيد وصولٍ متأخّر',
        format('تحويلٌ بمبلغ %s %s ينتظر تأكيد الوصول منذ %s يوماً (المهلة %s).',
               _d.amount, _d.currency, _days, public.delivery_overdue_days()),
        '/admin?tab=transfers', 'disbursement_overdue', _d.id);
    END LOOP;
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.delivery_overdue_alerts_tick(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_overdue_alerts_tick(INTEGER) TO service_role;

-- الملخّص الأسبوعي للمالك: أعدادٌ فقط، بلا اسم طفل ولا صورة ولا معرّف.
CREATE OR REPLACE FUNCTION public.admin_weekly_summary()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _since TIMESTAMPTZ := now() - interval '7 days';
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_weekly_summary: not authorised' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'since', _since,
    'new_sponsorships', (SELECT count(*) FROM public.sponsorships s
                          WHERE COALESCE(s.started_at, s.created_at) >= _since
                            AND s.status NOT IN ('pending_payment')),
    'awaiting_verification', (SELECT count(*) FROM public.orphans o
                               WHERE o.status IN ('submitted', 'under_review')),
    'pending_deliveries', (SELECT count(*) FROM public.disbursements d WHERE d.status = 'transferred'),
    'overdue_deliveries', (SELECT count(*) FROM public.disbursements d
                            WHERE d.status = 'transferred'
                              AND d.created_at < now() - make_interval(days => public.delivery_overdue_days())),
    'overdue_days', public.delivery_overdue_days());
END $fn$;
REVOKE ALL ON FUNCTION public.admin_weekly_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_weekly_summary() TO authenticated;
