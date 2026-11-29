CREATE TABLE public.admin_test_accounts (
  user_id uuid PRIMARY KEY,
  email text NOT NULL,
  full_name text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid
);
GRANT SELECT ON public.admin_test_accounts TO authenticated;
GRANT ALL ON public.admin_test_accounts TO service_role;
ALTER TABLE public.admin_test_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_test_accounts_read ON public.admin_test_accounts FOR SELECT TO authenticated USING ((select public.is_admin()));
CREATE INDEX admin_test_accounts_active_created_idx ON public.admin_test_accounts (created_at DESC, user_id) WHERE deleted_at IS NULL;
CREATE INDEX admin_test_accounts_created_by_idx ON public.admin_test_accounts (created_by);
CREATE INDEX admin_test_accounts_deleted_by_idx ON public.admin_test_accounts (deleted_by);
COMMENT ON TABLE public.admin_test_accounts IS 'Server-managed registry: only accounts created by the admin test tool may be retired; auth soft deletion preserves linked business records.';