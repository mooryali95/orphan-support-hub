-- تسلسلات سجلّات الإيقاف والمراجعة والردود: تُكتب عبر دوالّ SECURITY DEFINER وحدها،
-- فلا يقرؤها الزائر ولا المسجَّل ولا يستهلكها (DB-09 في grants-verification).
REVOKE ALL ON SEQUENCE public.platform_hold_audit_id_seq FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.guest_review_log_id_seq FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.guest_refund_events_id_seq FROM PUBLIC, anon, authenticated;
