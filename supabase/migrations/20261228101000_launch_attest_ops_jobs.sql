-- =====================================================================
-- جاهزية الإطلاق: إقرارات يدوية مدقّقة، وعمر آخر تشغيلٍ ناجح لكلّ مهمّة،
-- ونسخة المخطط على القاعدة (مراجعة الجاهزية، العائق ٣).
-- ---------------------------------------------------------------------
-- * `launch_attestations` إلحاقٌ فقط: مشرفٌ يُقرّ ببندٍ خارج الكود (النسخ
--   الاحتياطي وPITR مع تاريخ تمرين الاستعادة، قالب الرمز، SMTP، المجدول،
--   الاستبقاء، الموافقة القانونية، موافقة الصور…) بسببٍ مكتوب، ويُسحب الإقرار
--   بسببٍ أيضاً. على طريقة `admin_email_auth_set`.
-- * `ops_job_runs` إلحاقٌ فقط: كلّ مسارٍ مجدول يسجّل نجاحه أو فشله بالعميل
--   المميّز (`ops_job_record`)، والإدارة تقرأ عمر آخر نجاح (`admin_ops_job_ages`).
-- * `admin_schema_version`: أحدث هجرةٍ مسجّلة على القاعدة، تقارنها اللوحة بما
--   يعرفه البناء.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.launch_attestations (
  id        BIGSERIAL PRIMARY KEY,
  item      TEXT NOT NULL CHECK (item IN ('otp_template', 'smtp', 'child_protection',
              'retention_policy', 'legal_approval', 'wamy_vector_logo', 'official_sources',
              'scheduler', 'backup_pitr', 'photo_consent')),
  state     TEXT NOT NULL CHECK (state IN ('attested', 'revoked')),
  note      TEXT NOT NULL CHECK (length(note) BETWEEN 5 AND 500),
  drill_on  DATE,
  actor     UUID NOT NULL,
  at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (item <> 'backup_pitr' OR state <> 'attested' OR drill_on IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_launch_attestations_item ON public.launch_attestations(item, id DESC);
ALTER TABLE public.launch_attestations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.launch_attestations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.launch_attestations_id_seq FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.launch_attestations TO service_role;

CREATE OR REPLACE FUNCTION public.launch_append_only()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN RAISE EXCEPTION '%_append_only', TG_TABLE_NAME USING ERRCODE = '42501'; END $$;
REVOKE ALL ON FUNCTION public.launch_append_only() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS launch_attestations_frozen ON public.launch_attestations;
CREATE TRIGGER launch_attestations_frozen BEFORE UPDATE OR DELETE ON public.launch_attestations
  FOR EACH ROW EXECUTE FUNCTION public.launch_append_only();
DROP TRIGGER IF EXISTS launch_attestations_no_truncate ON public.launch_attestations;
CREATE TRIGGER launch_attestations_no_truncate BEFORE TRUNCATE ON public.launch_attestations
  FOR EACH STATEMENT EXECUTE FUNCTION public.launch_append_only();

CREATE OR REPLACE FUNCTION public.admin_launch_attest(_item TEXT, _state TEXT, _note TEXT,
  _drill_on DATE DEFAULT NULL)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id BIGINT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _state NOT IN ('attested', 'revoked')
     OR length(btrim(COALESCE(_note, ''))) NOT BETWEEN 5 AND 500
     OR (_item = 'backup_pitr' AND _state = 'attested'
         AND (_drill_on IS NULL OR _drill_on > current_date)) THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023';
  END IF;
  BEGIN
    INSERT INTO public.launch_attestations (item, state, note, drill_on, actor)
    VALUES (_item, _state, btrim(_note), CASE WHEN _state = 'attested' THEN _drill_on END, auth.uid())
    RETURNING id INTO _id;
  EXCEPTION WHEN check_violation THEN
    RAISE EXCEPTION 'bad_input' USING ERRCODE = '22023';
  END;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.admin_launch_attest(TEXT, TEXT, TEXT, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_launch_attest(TEXT, TEXT, TEXT, DATE) TO authenticated;

-- آخر حالٍ لكلّ بند، ومن أقرّ به (بريدٌ مقنّع) ومتى.
CREATE OR REPLACE FUNCTION public.admin_launch_attest_overview()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('item', r.item, 'state', r.state,
           'note', r.note, 'drill_on', r.drill_on, 'at', r.at,
           'by', public.mask_email(u.email), 'mine', r.actor = auth.uid()) ORDER BY r.item)
    FROM (SELECT DISTINCT ON (item) * FROM public.launch_attestations ORDER BY item, id DESC) r
    LEFT JOIN auth.users u ON u.id = r.actor), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.admin_launch_attest_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_launch_attest_overview() TO authenticated;

-- ---------------------------------------------------------------------
-- تشغيلات المهامّ المجدولة
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ops_job_runs (
  id   BIGSERIAL PRIMARY KEY,
  job  TEXT NOT NULL CHECK (job IN ('ops', 'dispatch', 'reconcile', 'retention')),
  ok   BOOLEAN NOT NULL,
  at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ops_job_runs_ok ON public.ops_job_runs(job, at DESC) WHERE ok;
ALTER TABLE public.ops_job_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ops_job_runs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.ops_job_runs_id_seq FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ops_job_runs TO service_role;
DROP TRIGGER IF EXISTS ops_job_runs_frozen ON public.ops_job_runs;
CREATE TRIGGER ops_job_runs_frozen BEFORE UPDATE OR DELETE ON public.ops_job_runs
  FOR EACH ROW EXECUTE FUNCTION public.launch_append_only();
DROP TRIGGER IF EXISTS ops_job_runs_no_truncate ON public.ops_job_runs;
CREATE TRIGGER ops_job_runs_no_truncate BEFORE TRUNCATE ON public.ops_job_runs
  FOR EACH STATEMENT EXECUTE FUNCTION public.launch_append_only();

CREATE OR REPLACE FUNCTION public.ops_job_record(_job TEXT, _ok BOOLEAN)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.ops_job_runs (job, ok) VALUES (_job, COALESCE(_ok, false));
$$;
REVOKE ALL ON FUNCTION public.ops_job_record(TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ops_job_record(TEXT, BOOLEAN) TO service_role;

-- عمر آخر نجاحٍ لكلّ مهمّة بالدقائق؛ null إن لم تنجح قطّ.
CREATE OR REPLACE FUNCTION public.admin_ops_job_ages()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT jsonb_agg(jsonb_build_object('job', j.job, 'last_ok_at', l.at,
            'age_minutes', floor(extract(epoch FROM now() - l.at) / 60)) ORDER BY j.job)
    FROM unnest(ARRAY['dispatch', 'ops', 'reconcile', 'retention']) j(job)
    LEFT JOIN LATERAL (SELECT r.at FROM public.ops_job_runs r
                        WHERE r.job = j.job AND r.ok ORDER BY r.at DESC LIMIT 1) l ON true);
END $$;
REVOKE ALL ON FUNCTION public.admin_ops_job_ages() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ops_job_ages() TO authenticated;

-- أحدث هجرةٍ في سجلّ Supabase؛ null حيث لا سجلّ (قاعدة اختبار).
CREATE OR REPLACE FUNCTION public.admin_schema_version()
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _v TEXT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF to_regclass('supabase_migrations.schema_migrations') IS NULL THEN RETURN NULL; END IF;
  EXECUTE 'SELECT max(version)::text FROM supabase_migrations.schema_migrations' INTO _v;
  RETURN _v;
END $$;
REVOKE ALL ON FUNCTION public.admin_schema_version() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_schema_version() TO authenticated;
