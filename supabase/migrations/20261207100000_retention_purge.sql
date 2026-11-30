-- =====================================================================
-- كنس الاستبقاء المجدول: دالّةٌ واحدة تكنس الجداول التشغيلية المؤقّتة
-- ---------------------------------------------------------------------
-- المُدد في `retention_purge_config`، مزروعةً بالمُدد المقترحة ومعطّلةً
-- (enabled = false) حتى يعتمدها القسم القانوني؛ فلا يُحذف صفٌّ قبل ذلك،
-- ولا يُفعَّل هدفٌ إلا باسم من اعتمده وتاريخه.
-- كلّ استدعاءٍ يكتب سطراً في `retention_purge_runs` (إلحاقٌ فقط) بعدد ما
-- كُنس لكلّ هدف، حتى حين يكون كلّ شيءٍ معطّلاً: السطر نفسه نبضٌ داخلي،
-- والمسار ينقر HEARTBEAT_URL_RETENTION نبضاً خارجياً.
--
-- الأهداف ثابتةٌ في الدالّة، لا يُبنى اسم جدولٍ من الإعداد:
--   rate_limits                نوافذ حدّ المعدّل بعد انقضائها
--   supporter_assistant_state  حالة حجب المساعد بعد آخر تحديث
--   sso_replay                 معرّفات jti بعد انتهاء صلاحيتها
--   sso_handoff                تسليمات الجلسة بعد انتهائها
--   dispatch_runs              سجلّ تشغيلات الإرسال
--   admin_test_accounts        سجلّ حسابات الاختبار المُتقاعدة (deleted_at)؛
--                              الحساب نفسه حُذف حذفاً ليّناً من قبل، والسجلّات
--                              التجارية المرتبطة به باقية.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.retention_purge_config (
  target      TEXT PRIMARY KEY CHECK (target IN ('rate_limits', 'supporter_assistant_state', 'sso_replay',
                                                 'sso_handoff', 'dispatch_runs', 'admin_test_accounts')),
  retain_days INTEGER NOT NULL CHECK (retain_days BETWEEN 1 AND 3650),
  enabled     BOOLEAN NOT NULL DEFAULT false,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  note        TEXT NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT retention_purge_config_approved
    CHECK (NOT enabled OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
REVOKE ALL ON public.retention_purge_config FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.retention_purge_config TO authenticated;
GRANT ALL ON public.retention_purge_config TO service_role;
ALTER TABLE public.retention_purge_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS retention_purge_config_read ON public.retention_purge_config;
CREATE POLICY retention_purge_config_read ON public.retention_purge_config
  FOR SELECT TO authenticated USING ((select public.is_admin()));

INSERT INTO public.retention_purge_config (target, retain_days, note) VALUES
  ('rate_limits', 2, 'Rate limit windows, two days after the window starts.'),
  ('supporter_assistant_state', 30, 'Assistant access denial state, 30 days after its last update.'),
  ('sso_replay', 7, 'Single use SSO jti, seven days after the token expires.'),
  ('sso_handoff', 1, 'SSO session handoff, one day after it expires.'),
  ('dispatch_runs', 90, 'Dispatch run log, 90 days.'),
  ('admin_test_accounts', 30, 'Retired test account registry rows, 30 days after retirement.')
ON CONFLICT (target) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.retention_purge_runs (
  id       BIGSERIAL PRIMARY KEY,
  at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  enabled  INTEGER NOT NULL,
  deleted  BIGINT NOT NULL,
  counts   JSONB NOT NULL
);
REVOKE ALL ON SEQUENCE public.retention_purge_runs_id_seq FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS retention_purge_runs_at_idx ON public.retention_purge_runs (at DESC);
REVOKE ALL ON public.retention_purge_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.retention_purge_runs TO authenticated;
GRANT ALL ON public.retention_purge_runs TO service_role;
ALTER TABLE public.retention_purge_runs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS retention_purge_runs_read ON public.retention_purge_runs;
CREATE POLICY retention_purge_runs_read ON public.retention_purge_runs
  FOR SELECT TO authenticated USING ((select public.is_admin()));
DROP TRIGGER IF EXISTS retention_purge_runs_frozen ON public.retention_purge_runs;
CREATE TRIGGER retention_purge_runs_frozen BEFORE UPDATE OR DELETE ON public.retention_purge_runs
  FOR EACH ROW EXECUTE FUNCTION public.append_only();

CREATE OR REPLACE FUNCTION public.retention_purge()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  _c public.retention_purge_config;
  _counts JSONB := '{}'::jsonb; _n BIGINT; _total BIGINT := 0; _on INTEGER := 0;
  _cut TIMESTAMPTZ; _id BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('retention_purge'));
  FOR _c IN SELECT * FROM public.retention_purge_config ORDER BY target LOOP
    IF NOT _c.enabled THEN
      _counts := _counts || jsonb_build_object(_c.target, NULL);
      CONTINUE;
    END IF;
    _on := _on + 1;
    _cut := now() - make_interval(days => _c.retain_days);
    CASE _c.target
      WHEN 'rate_limits' THEN DELETE FROM public.rate_limits WHERE window_start < _cut;
      WHEN 'supporter_assistant_state' THEN DELETE FROM public.supporter_assistant_state WHERE updated_at < _cut;
      WHEN 'sso_replay' THEN DELETE FROM public.sso_replay WHERE expires_at < _cut;
      WHEN 'sso_handoff' THEN DELETE FROM public.sso_handoff WHERE expires_at < _cut;
      WHEN 'dispatch_runs' THEN DELETE FROM public.dispatch_runs WHERE created_at < _cut;
      WHEN 'admin_test_accounts' THEN
        DELETE FROM public.admin_test_accounts WHERE deleted_at IS NOT NULL AND deleted_at < _cut;
    END CASE;
    GET DIAGNOSTICS _n = ROW_COUNT;
    _total := _total + _n;
    _counts := _counts || jsonb_build_object(_c.target, _n);
  END LOOP;
  INSERT INTO public.retention_purge_runs (enabled, deleted, counts)
  VALUES (_on, _total, _counts) RETURNING id INTO _id;
  RETURN jsonb_build_object('ok', true, 'run_id', _id, 'enabled', _on, 'deleted', _total, 'counts', _counts);
END $fn$;
REVOKE ALL ON FUNCTION public.retention_purge() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retention_purge() TO service_role;

COMMENT ON TABLE public.retention_purge_config IS 'Retention periods for operational tables; disabled until legal approval.';
COMMENT ON TABLE public.retention_purge_runs IS 'Append only log of retention_purge runs with per target row counts; doubles as heartbeat.';
