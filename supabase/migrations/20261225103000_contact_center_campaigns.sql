-- =====================================================================
-- مركز التواصل، المرحلة الثالثة، المجموعة ٣: الحملات بالعينين وضوابط الإرسال
-- (docs/design/contact-center.ar.md، المرحلة الثالثة).
--
--  * الحملة تربط لقطة شريحة مجمّدة (cc_segment_snapshots) بنسخة قالب معتمدة
--    (cc_campaign_templates)، ولها غرض وقناة. يكتبها مدير، ويعتمدها مدير آخر ليس منشئها
--    ولا أحد محرّريها ولا مقدّمها، على بصمة الإعداد التي رآها (config_hash).
--  * تعديل حملة معتمدة لم تبدأ يبطل اعتمادها ويعيدها مسودة؛ الحملة الجارية لا تُعدّل.
--  * المجموعة الضابطة: نسبة ثابتة (0 إلى 50٪) تُختار حتمياً عند الاعتماد وتُسجَّل، ولا يُرسل
--    لها شيء أبداً.
--  * التقييد: دفعة بحجم محدّد كل عدد محدّد من الدقائق (cc_campaigns_tick من reconcile).
--  * وقت الهدوء: لا إرسال من 21:00 إلى 08:00 بتوقيت بلد المستلم (cc_country_zones؛ البلد
--    متعدّد المناطق يجب أن تكون كل مناطقه المسجّلة خارج وقت الهدوء، والبلد غير المسجّل
--    يُعامل بتوقيت الرياض). المستلم في وقت الهدوء يبقى في الطابور للدفعة التالية.
--  * السقوف: comm_can_send لكل مستلم قبل الإدراج، ثم cc_enqueue وحدها تكتب الرسالة
--    (فالسقف يمنع جمع التبرعات الثالث في ثلاثين يوماً، والإيقاف والتعليق يسريان).
--  * الإيقاف الآلي: حين تتجاوز الشكاوى أو الارتدادات الصلبة نسبتها من الرسائل المدرجة
--    (المقام لا يقلّ عن ١٠٠) تتوقف الحملة، ولا يستأنفها إلا مدير ليس منشئها ولا محرّرها، بسبب
--    مكتوب؛ الاستئناف يقرّ بالأحداث السابقة (ack_*) فلا يُحسب بعده إلا الجديد.
--  * النتائج أعداد فقط، بلا عنوان ولا اسم ولا طفل.
-- =====================================================================

-- 1) مناطق التوقيت لكل بلد، ثابتة كالكتالوج.
CREATE TABLE public.cc_country_zones (
  code    TEXT PRIMARY KEY CHECK (code ~ '^[A-Z]{2}$'),
  zones   TEXT[] NOT NULL CHECK (cardinality(zones) BETWEEN 1 AND 4),
  name_en TEXT NOT NULL CHECK (length(btrim(name_en)) BETWEEN 2 AND 60)
);
INSERT INTO public.cc_country_zones (code, zones, name_en) VALUES
  ('SA', '{Asia/Riyadh}', 'Saudi Arabia'), ('TD', '{Africa/Ndjamena}', 'Chad'),
  ('NE', '{Africa/Niamey}', 'Niger'), ('SD', '{Africa/Khartoum}', 'Sudan'),
  ('KE', '{Africa/Nairobi}', 'Kenya'), ('DJ', '{Africa/Djibouti}', 'Djibouti'),
  ('SN', '{Africa/Dakar}', 'Senegal'), ('GN', '{Africa/Conakry}', 'Guinea'),
  ('MR', '{Africa/Nouakchott}', 'Mauritania'), ('EG', '{Africa/Cairo}', 'Egypt'),
  ('NG', '{Africa/Lagos}', 'Nigeria'), ('KG', '{Asia/Bishkek}', 'Kyrgyzstan'),
  ('TH', '{Asia/Bangkok}', 'Thailand'), ('CM', '{Africa/Douala}', 'Cameroon'),
  ('ML', '{Africa/Bamako}', 'Mali'), ('ID', '{Asia/Jakarta,Asia/Jayapura}', 'Indonesia'),
  ('BD', '{Asia/Dhaka}', 'Bangladesh'), ('BA', '{Europe/Sarajevo}', 'Bosnia and Herzegovina'),
  ('BR', '{America/Sao_Paulo,America/Manaus}', 'Brazil'), ('PS', '{Asia/Gaza}', 'Palestine'),
  ('AL', '{Europe/Tirane}', 'Albania'), ('XK', '{Europe/Belgrade}', 'Kosovo'),
  ('MK', '{Europe/Skopje}', 'North Macedonia'), ('ET', '{Africa/Addis_Ababa}', 'Ethiopia'),
  ('TZ', '{Africa/Dar_es_Salaam}', 'Tanzania'), ('RW', '{Africa/Kigali}', 'Rwanda'),
  ('CI', '{Africa/Abidjan}', 'Côte d''Ivoire'), ('SO', '{Africa/Mogadishu}', 'Somalia'),
  ('YE', '{Asia/Aden}', 'Yemen'), ('PH', '{Asia/Manila}', 'Philippines'),
  ('IQ', '{Asia/Baghdad}', 'Iraq'), ('ZA', '{Africa/Johannesburg}', 'South Africa'),
  ('MY', '{Asia/Kuala_Lumpur}', 'Malaysia'), ('TJ', '{Asia/Dushanbe}', 'Tajikistan'),
  ('UG', '{Africa/Kampala}', 'Uganda'), ('LK', '{Asia/Colombo}', 'Sri Lanka'),
  ('PK', '{Asia/Karachi}', 'Pakistan'), ('AE', '{Asia/Dubai}', 'United Arab Emirates'),
  ('KW', '{Asia/Kuwait}', 'Kuwait'), ('QA', '{Asia/Qatar}', 'Qatar'),
  ('BH', '{Asia/Bahrain}', 'Bahrain'), ('OM', '{Asia/Muscat}', 'Oman'),
  ('JO', '{Asia/Amman}', 'Jordan'), ('TR', '{Europe/Istanbul}', 'Türkiye'),
  ('MA', '{Africa/Casablanca}', 'Morocco'), ('DZ', '{Africa/Algiers}', 'Algeria'),
  ('TN', '{Africa/Tunis}', 'Tunisia'), ('GB', '{Europe/London}', 'United Kingdom'),
  ('DE', '{Europe/Berlin}', 'Germany'), ('FR', '{Europe/Paris}', 'France'),
  ('US', '{America/New_York,America/Los_Angeles}', 'United States'),
  ('CA', '{America/Toronto,America/Vancouver}', 'Canada'),
  ('AU', '{Australia/Sydney,Australia/Perth}', 'Australia');
CREATE TRIGGER cc_country_zones_no_change BEFORE INSERT OR UPDATE OR DELETE ON public.cc_country_zones
  FOR EACH ROW EXECUTE FUNCTION public.cc_tpl_frozen();
CREATE TRIGGER cc_country_zones_no_truncate BEFORE TRUNCATE ON public.cc_country_zones
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_tpl_frozen();

-- وقت الهدوء: صحيح إن كانت أيّ منطقة للبلد بين 21:00 و08:00 محلياً. مرآته quietAt.
CREATE OR REPLACE FUNCTION public.cc_quiet_at(_country TEXT, _at TIMESTAMPTZ)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM unnest(COALESCE((SELECT z.zones FROM public.cc_country_zones z WHERE z.code = _country),
                                  '{Asia/Riyadh}'::text[])) tz
     WHERE extract(hour FROM _at AT TIME ZONE tz) >= 21 OR extract(hour FROM _at AT TIME ZONE tz) < 8)
$$;
REVOKE ALL ON FUNCTION public.cc_quiet_at(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- 2) الحملات
CREATE TABLE public.cc_campaigns (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar             TEXT NOT NULL CHECK (length(btrim(name_ar)) BETWEEN 2 AND 120),
  name_en             TEXT CHECK (name_en IS NULL OR length(btrim(name_en)) BETWEEN 2 AND 120),
  segment_id          UUID NOT NULL REFERENCES public.cc_segments(id),
  snapshot_id         UUID NOT NULL REFERENCES public.cc_segment_snapshots(id),
  template_id         UUID NOT NULL REFERENCES public.cc_campaign_templates(id),
  purpose             TEXT NOT NULL CHECK (purpose IN ('impact','fundraising','survey','partner')),
  channel             TEXT NOT NULL DEFAULT 'email' CHECK (channel = 'email'),
  holdout_pct         INTEGER NOT NULL DEFAULT 10 CHECK (holdout_pct BETWEEN 0 AND 50),
  batch_size          INTEGER NOT NULL DEFAULT 200 CHECK (batch_size BETWEEN 1 AND 2000),
  batch_minutes       INTEGER NOT NULL DEFAULT 15 CHECK (batch_minutes BETWEEN 5 AND 1440),
  complaint_limit_pct NUMERIC(5,2) NOT NULL DEFAULT 0.30 CHECK (complaint_limit_pct > 0 AND complaint_limit_pct <= 5),
  bounce_limit_pct    NUMERIC(5,2) NOT NULL DEFAULT 3.00 CHECK (bounce_limit_pct > 0 AND bounce_limit_pct <= 20),
  starts_at           TIMESTAMPTZ NOT NULL,
  status              TEXT NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft','in_review','approved','running','paused','completed','cancelled')),
  config_hash         TEXT NOT NULL DEFAULT '',
  created_by          UUID NOT NULL,
  editors             UUID[] NOT NULL DEFAULT '{}',
  submitted_by        UUID,
  submitted_hash      TEXT,
  approved_by         UUID,
  approved_at         TIMESTAMPTZ,
  review_note         TEXT CHECK (review_note IS NULL OR length(review_note) <= 1000),
  paused_reason       TEXT CHECK (paused_reason IS NULL OR length(paused_reason) <= 500),
  paused_at           TIMESTAMPTZ,
  auto_paused         BOOLEAN NOT NULL DEFAULT false,
  ack_complaints      INTEGER NOT NULL DEFAULT 0,
  ack_bounces         INTEGER NOT NULL DEFAULT 0,
  last_batch_at       TIMESTAMPTZ,
  started_at          TIMESTAMPTZ,
  finished_at         TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX cc_campaigns_due_idx ON public.cc_campaigns (starts_at) WHERE status IN ('approved','running');

CREATE OR REPLACE FUNCTION public.cc_campaign_hash(_c public.cc_campaigns)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(_c.name_ar, _c.name_en, _c.segment_id, _c.snapshot_id,
    _c.template_id, _c.purpose, _c.channel, _c.holdout_pct, _c.batch_size, _c.batch_minutes,
    _c.complaint_limit_pct, _c.bounce_limit_pct, _c.starts_at)::text, 'UTF8')), 'hex')
$$;

-- الحارس: البصمة تُحسب دائماً، ولا يتغيّر إعداد حملة بعد اعتمادها ولا تُحذف.
CREATE OR REPLACE FUNCTION public.cc_campaign_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'cc_campaign_frozen' USING ERRCODE = '42501'; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.created_by <> OLD.created_by OR NOT (OLD.editors <@ NEW.editors) THEN
      RAISE EXCEPTION 'cc_campaign_frozen' USING ERRCODE = '42501';
    END IF;
    IF OLD.status IN ('approved','running','paused','completed','cancelled')
       AND NEW.status <> 'draft' AND public.cc_campaign_hash(NEW) <> OLD.config_hash THEN
      RAISE EXCEPTION 'cc_campaign_frozen' USING ERRCODE = '42501';
    END IF;
    IF OLD.status IN ('running','paused','completed','cancelled') AND NEW.status IN ('draft','in_review') THEN
      RAISE EXCEPTION 'cc_campaign_frozen' USING ERRCODE = '42501';
    END IF;
    IF OLD.status IN ('completed','cancelled') AND NEW.status <> OLD.status THEN
      RAISE EXCEPTION 'cc_campaign_frozen' USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.config_hash := public.cc_campaign_hash(NEW);
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER cc_campaigns_guard BEFORE INSERT OR UPDATE OR DELETE ON public.cc_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.cc_campaign_guard();
CREATE TRIGGER cc_campaigns_no_truncate BEFORE TRUNCATE ON public.cc_campaigns
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_template_no_truncate();

-- 3) المستلمون: المجموعة الضابطة مسجّلة ولا تُرسل.
CREATE TABLE public.cc_campaign_recipients (
  campaign_id     UUID NOT NULL REFERENCES public.cc_campaigns(id),
  contact_id      UUID NOT NULL REFERENCES public.cc_contacts(id),
  country         TEXT,
  arm             TEXT NOT NULL CHECK (arm IN ('send','holdout')),
  state           TEXT NOT NULL CHECK (state IN ('queued','enqueued','skipped','holdout','cancelled')),
  reason          TEXT,
  notification_id UUID,
  address_hash    TEXT CHECK (address_hash IS NULL OR address_hash ~ '^[0-9a-f]{64}$'),
  decided_at      TIMESTAMPTZ,
  complaint       BOOLEAN NOT NULL DEFAULT false,
  hard_bounce     BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (campaign_id, contact_id),
  CHECK ((arm = 'holdout') = (state = 'holdout')),
  CHECK (notification_id IS NULL OR arm = 'send')
);
CREATE INDEX cc_campaign_recipients_queue_idx ON public.cc_campaign_recipients (campaign_id) WHERE state = 'queued';
CREATE INDEX cc_campaign_recipients_hash_idx ON public.cc_campaign_recipients (address_hash) WHERE state = 'enqueued';

CREATE OR REPLACE FUNCTION public.cc_campaign_recipient_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.arm <> NEW.arm OR OLD.contact_id <> NEW.contact_id
     OR OLD.campaign_id <> NEW.campaign_id OR OLD.state = 'holdout'
     OR (OLD.state <> 'queued' AND NEW.state <> OLD.state) THEN
    RAISE EXCEPTION 'cc_campaign_frozen' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cc_campaign_recipients_guard BEFORE UPDATE OR DELETE ON public.cc_campaign_recipients
  FOR EACH ROW EXECUTE FUNCTION public.cc_campaign_recipient_guard();
CREATE TRIGGER cc_campaign_recipients_no_truncate BEFORE TRUNCATE ON public.cc_campaign_recipients
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_template_no_truncate();

-- 4) سجل الحملة، إلحاقي.
CREATE TABLE public.cc_campaign_audit (
  id          BIGSERIAL PRIMARY KEY,
  campaign_id UUID NOT NULL REFERENCES public.cc_campaigns(id),
  actor       UUID,
  action      TEXT NOT NULL CHECK (action IN ('save','submit','approve','return','pause','auto_pause',
                                              'resume','cancel','start','complete')),
  detail      JSONB NOT NULL DEFAULT '{}'::jsonb,
  at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER cc_campaign_audit_append_only BEFORE UPDATE OR DELETE ON public.cc_campaign_audit
  FOR EACH ROW EXECUTE FUNCTION public.cc_template_no_truncate();
CREATE TRIGGER cc_campaign_audit_no_truncate BEFORE TRUNCATE ON public.cc_campaign_audit
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_template_no_truncate();

ALTER TABLE public.cc_country_zones       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_campaigns           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_campaign_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_campaign_audit      ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_country_zones, public.cc_campaigns, public.cc_campaign_recipients,
  public.cc_campaign_audit FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.cc_campaign_audit_id_seq FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_campaign_log(_id UUID, _action TEXT, _detail JSONB)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.cc_campaign_audit (campaign_id, actor, action, detail)
  VALUES (_id, auth.uid(), _action, COALESCE(_detail, '{}'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.cc_campaign_log(UUID, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

-- 5) الفحص المشترك للإعداد. يرجع NULL أو رمز الخطأ. مرآته checkCampaign.
--    القالب يجب أن يكون معتمداً بالغرض نفسه، ولا يستعمل إلا countryName (لا بيانات أخرى في
--    سياق الحملة)، واللقطة من الشريحة نفسها وبالغرض نفسه.
CREATE OR REPLACE FUNCTION public.cc_campaign_check(_c public.cc_campaigns)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_campaign_templates; _s public.cc_segment_snapshots;
BEGIN
  SELECT * INTO _s FROM public.cc_segment_snapshots WHERE id = _c.snapshot_id;
  IF NOT FOUND OR _s.segment_id <> _c.segment_id THEN RETURN 'bad_snapshot'; END IF;
  IF _s.purpose <> _c.purpose THEN RETURN 'purpose_mismatch'; END IF;
  SELECT * INTO _t FROM public.cc_campaign_templates WHERE id = _c.template_id;
  IF NOT FOUND OR _t.status <> 'approved' THEN RETURN 'template_not_approved'; END IF;
  IF _t.purpose <> _c.purpose THEN RETURN 'purpose_mismatch'; END IF;
  IF NOT (_t.vars <@ ARRAY['countryName']) THEN RETURN 'unsupported_var'; END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_check(public.cc_campaigns) FROM PUBLIC, anon, authenticated;

-- العرض: countryName وحده، بالاسم العربي أو الإنجليزي.
CREATE OR REPLACE FUNCTION public.cc_campaign_render(_text TEXT, _country TEXT, _locale TEXT)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT regexp_replace(_text, '\{\{\s*countryName\s*\}\}',
    replace(COALESCE(CASE WHEN _locale = 'en'
                          THEN (SELECT z.name_en FROM public.cc_country_zones z WHERE z.code = _country)
                          ELSE (SELECT c.name_ar FROM public.countries c WHERE c.code = _country) END,
                     CASE WHEN _locale = 'en' THEN 'your community' ELSE 'مجتمعك' END), '\', '\\'), 'g')
$$;
REVOKE ALL ON FUNCTION public.cc_campaign_render(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_campaign_row(_id UUID)
RETURNS public.cc_campaigns LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_campaigns;
BEGIN
  PERFORM public.cc_tpl_admin();
  SELECT * INTO _c FROM public.cc_campaigns WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  RETURN _c;
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_row(UUID) FROM PUBLIC, anon, authenticated;

-- 6) الحفظ: مسودة جديدة، أو تعديل مسودة أو حملة قيد الاعتماد أو معتمدة لم تبدأ (فيبطل اعتمادها).
CREATE OR REPLACE FUNCTION public.cc_campaign_save(
  _id UUID, _name_ar TEXT, _name_en TEXT, _snapshot UUID, _template UUID,
  _holdout INTEGER, _batch_size INTEGER, _batch_minutes INTEGER,
  _complaint_pct NUMERIC, _bounce_pct NUMERIC, _starts_at TIMESTAMPTZ)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _me UUID := auth.uid(); _c public.cc_campaigns; _s public.cc_segment_snapshots; _e TEXT; _was TEXT;
BEGIN
  PERFORM public.cc_tpl_admin();
  SELECT * INTO _s FROM public.cc_segment_snapshots WHERE id = _snapshot;
  IF NOT FOUND THEN RAISE EXCEPTION 'bad_snapshot' USING ERRCODE = '22023'; END IF;
  IF _starts_at IS NULL OR _starts_at < now() - INTERVAL '5 minutes' THEN
    RAISE EXCEPTION 'bad_schedule' USING ERRCODE = '22023';
  END IF;
  IF _id IS NULL THEN
    _c.id := gen_random_uuid(); _c.created_by := _me; _c.editors := ARRAY[_me]; _c.status := 'draft';
  ELSE
    _c := public.cc_campaign_row(_id);
    IF _c.status NOT IN ('draft','in_review','approved') THEN
      RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000';
    END IF;
  END IF;
  _was := _c.status;
  _c.name_ar := btrim(_name_ar); _c.name_en := NULLIF(btrim(COALESCE(_name_en, '')), '');
  _c.segment_id := _s.segment_id; _c.snapshot_id := _snapshot; _c.template_id := _template;
  _c.purpose := _s.purpose; _c.channel := 'email';
  _c.holdout_pct := _holdout; _c.batch_size := _batch_size; _c.batch_minutes := _batch_minutes;
  _c.complaint_limit_pct := _complaint_pct; _c.bounce_limit_pct := _bounce_pct; _c.starts_at := _starts_at;
  IF _c.purpose NOT IN ('impact','fundraising','survey','partner') THEN
    RAISE EXCEPTION 'bad_purpose' USING ERRCODE = '22023';
  END IF;
  _e := public.cc_campaign_check(_c);
  IF _e IS NOT NULL THEN RAISE EXCEPTION '%', _e USING ERRCODE = '22023'; END IF;
  BEGIN
    IF _id IS NULL THEN
      INSERT INTO public.cc_campaigns (id, name_ar, name_en, segment_id, snapshot_id, template_id, purpose,
        channel, holdout_pct, batch_size, batch_minutes, complaint_limit_pct, bounce_limit_pct, starts_at,
        created_by, editors)
      VALUES (_c.id, _c.name_ar, _c.name_en, _c.segment_id, _c.snapshot_id, _c.template_id, _c.purpose,
        'email', _c.holdout_pct, _c.batch_size, _c.batch_minutes, _c.complaint_limit_pct,
        _c.bounce_limit_pct, _c.starts_at, _me, ARRAY[_me]);
    ELSE
      UPDATE public.cc_campaigns SET
        name_ar = _c.name_ar, name_en = _c.name_en, segment_id = _c.segment_id, snapshot_id = _c.snapshot_id,
        template_id = _c.template_id, purpose = _c.purpose, holdout_pct = _c.holdout_pct,
        batch_size = _c.batch_size, batch_minutes = _c.batch_minutes,
        complaint_limit_pct = _c.complaint_limit_pct, bounce_limit_pct = _c.bounce_limit_pct,
        starts_at = _c.starts_at, status = 'draft', submitted_by = NULL, submitted_hash = NULL,
        approved_by = NULL, approved_at = NULL,
        editors = CASE WHEN _me = ANY (editors) THEN editors ELSE editors || _me END
      WHERE id = _c.id;
    END IF;
  EXCEPTION WHEN check_violation OR not_null_violation OR numeric_value_out_of_range THEN
    RAISE EXCEPTION 'bad_config' USING ERRCODE = '22023';
  END;
  PERFORM public.cc_campaign_log(_c.id, 'save', jsonb_build_object('was', _was,
    'voided_approval', COALESCE(_was = 'approved', false)));
  RETURN jsonb_build_object('id', _c.id, 'status', 'draft');
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_save(UUID, TEXT, TEXT, UUID, UUID, INTEGER, INTEGER, INTEGER,
  NUMERIC, NUMERIC, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_campaign_save(UUID, TEXT, TEXT, UUID, UUID, INTEGER, INTEGER, INTEGER,
  NUMERIC, NUMERIC, TIMESTAMPTZ) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_campaign_submit(_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_campaigns := public.cc_campaign_row(_id); _e TEXT;
BEGIN
  IF _c.status <> 'draft' THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  _e := public.cc_campaign_check(_c);
  IF _e IS NOT NULL THEN RAISE EXCEPTION '%', _e USING ERRCODE = '22023'; END IF;
  UPDATE public.cc_campaigns SET status = 'in_review', submitted_by = auth.uid(),
    submitted_hash = config_hash,
    editors = CASE WHEN auth.uid() = ANY (editors) THEN editors ELSE editors || auth.uid() END
   WHERE id = _id RETURNING * INTO _c;
  PERFORM public.cc_campaign_log(_id, 'submit', jsonb_build_object('hash', _c.config_hash));
  RETURN jsonb_build_object('id', _id, 'status', 'in_review', 'config_hash', _c.config_hash);
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_submit(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_campaign_submit(UUID) TO authenticated;

-- العينان: المعتمد مدير ليس المنشئ ولا محرّراً ولا المقدّم، على البصمة التي رآها.
CREATE OR REPLACE FUNCTION public.cc_campaign_approve(_id UUID, _hash TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _me UUID := auth.uid(); _c public.cc_campaigns := public.cc_campaign_row(_id); _e TEXT;
BEGIN
  IF _c.status <> 'in_review' THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  IF _me = _c.created_by OR _me = ANY (_c.editors) OR _me IS NOT DISTINCT FROM _c.submitted_by THEN
    RAISE EXCEPTION 'four_eyes' USING ERRCODE = '42501';
  END IF;
  IF _hash IS DISTINCT FROM _c.config_hash OR _c.submitted_hash IS DISTINCT FROM _c.config_hash THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = '40001';
  END IF;
  _e := public.cc_campaign_check(_c);
  IF _e IS NOT NULL THEN RAISE EXCEPTION '%', _e USING ERRCODE = '22023'; END IF;
  UPDATE public.cc_campaigns SET status = 'approved', approved_by = _me, approved_at = now(), review_note = NULL
   WHERE id = _id;
  PERFORM public.cc_campaign_log(_id, 'approve', jsonb_build_object('hash', _hash));
  RETURN jsonb_build_object('id', _id, 'status', 'approved');
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_approve(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_campaign_approve(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_campaign_return(_id UUID, _note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_campaigns := public.cc_campaign_row(_id);
BEGIN
  IF _c.status <> 'in_review' THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  IF length(btrim(COALESCE(_note, ''))) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'note_required' USING ERRCODE = '22023';
  END IF;
  UPDATE public.cc_campaigns SET status = 'draft', review_note = btrim(_note),
    submitted_by = NULL, submitted_hash = NULL WHERE id = _id;
  PERFORM public.cc_campaign_log(_id, 'return', jsonb_build_object('note', btrim(_note)));
  RETURN jsonb_build_object('id', _id, 'status', 'draft');
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_return(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_campaign_return(UUID, TEXT) TO authenticated;

-- الإيقاف: أيّ مدير، بسبب مكتوب، فوراً.
CREATE OR REPLACE FUNCTION public.cc_campaign_pause(_id UUID, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_campaigns := public.cc_campaign_row(_id);
BEGIN
  IF _c.status NOT IN ('approved','running') THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'note_required' USING ERRCODE = '22023';
  END IF;
  UPDATE public.cc_campaigns SET status = 'paused', paused_reason = btrim(_reason), paused_at = now(),
    auto_paused = false WHERE id = _id;
  PERFORM public.cc_campaign_log(_id, 'pause', jsonb_build_object('reason', btrim(_reason)));
  RETURN jsonb_build_object('id', _id, 'status', 'paused');
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_pause(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_campaign_pause(UUID, TEXT) TO authenticated;

-- الاستئناف بالعينين: مدير ليس المنشئ ولا محرّراً، بسبب مكتوب. يقرّ بالشكاوى والارتدادات حتى الآن.
CREATE OR REPLACE FUNCTION public.cc_campaign_resume(_id UUID, _note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _me UUID := auth.uid(); _c public.cc_campaigns := public.cc_campaign_row(_id); _e TEXT;
BEGIN
  IF _c.status <> 'paused' THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  IF _me = _c.created_by OR _me = ANY (_c.editors) OR _me IS NOT DISTINCT FROM _c.submitted_by THEN RAISE EXCEPTION 'four_eyes' USING ERRCODE = '42501'; END IF;
  IF length(btrim(COALESCE(_note, ''))) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'note_required' USING ERRCODE = '22023';
  END IF;
  _e := public.cc_campaign_check(_c);
  IF _e IS NOT NULL THEN RAISE EXCEPTION '%', _e USING ERRCODE = '22023'; END IF;
  UPDATE public.cc_campaigns SET status = CASE WHEN started_at IS NULL THEN 'approved' ELSE 'running' END,
    paused_reason = NULL, paused_at = NULL, auto_paused = false,
    ack_complaints = (SELECT count(*) FROM public.cc_campaign_recipients WHERE campaign_id = _id AND complaint),
    ack_bounces = (SELECT count(*) FROM public.cc_campaign_recipients WHERE campaign_id = _id AND hard_bounce)
   WHERE id = _id RETURNING * INTO _c;
  PERFORM public.cc_campaign_log(_id, 'resume', jsonb_build_object('note', btrim(_note)));
  RETURN jsonb_build_object('id', _id, 'status', _c.status);
END $$;

CREATE OR REPLACE FUNCTION public.cc_campaign_cancel(_id UUID, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_campaigns := public.cc_campaign_row(_id);
BEGIN
  IF _c.status IN ('completed','cancelled') THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'note_required' USING ERRCODE = '22023';
  END IF;
  UPDATE public.cc_campaign_recipients SET state = 'cancelled', decided_at = now()
   WHERE campaign_id = _id AND state = 'queued';
  UPDATE public.cc_campaigns SET status = 'cancelled', finished_at = now(), paused_reason = btrim(_reason)
   WHERE id = _id;
  PERFORM public.cc_campaign_log(_id, 'cancel', jsonb_build_object('reason', btrim(_reason)));
  RETURN jsonb_build_object('id', _id, 'status', 'cancelled');
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_cancel(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_campaign_cancel(UUID, TEXT) TO authenticated;

-- 7) حدود السمعة: يرجع 'complaints' أو 'hard_bounces' أو NULL. المقام لا يقلّ عن ١٠٠ رسالة،
--    فشكوى واحدة في أول عشر رسائل لا توقف حملة. مرآته campaignBreach.
CREATE OR REPLACE FUNCTION public.cc_campaign_breach(_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN (x.complaints - c.ack_complaints) * 100.0 / GREATEST(x.sent, 100) > c.complaint_limit_pct THEN 'complaints'
    WHEN (x.bounces - c.ack_bounces) * 100.0 / GREATEST(x.sent, 100) > c.bounce_limit_pct THEN 'hard_bounces' END
    FROM public.cc_campaigns c,
         LATERAL (SELECT count(*) FILTER (WHERE r.state = 'enqueued') AS sent,
                         count(*) FILTER (WHERE r.complaint) AS complaints,
                         count(*) FILTER (WHERE r.hard_bounce) AS bounces
                    FROM public.cc_campaign_recipients r WHERE r.campaign_id = c.id) x
   WHERE c.id = _id
$$;
REVOKE ALL ON FUNCTION public.cc_campaign_breach(UUID) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.cc_campaign_resume(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_campaign_resume(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_campaign_auto_pause(_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _why TEXT := public.cc_campaign_breach(_id);
BEGIN
  IF _why IS NULL THEN RETURN false; END IF;
  UPDATE public.cc_campaigns SET status = 'paused', auto_paused = true, paused_at = now(),
    paused_reason = _why WHERE id = _id AND status IN ('approved','running');
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM public.cc_campaign_log(_id, 'auto_pause', jsonb_build_object('reason', _why));
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_auto_pause(UUID) FROM PUBLIC, anon, authenticated;

-- حدث المزوّد (cc_provider_event) يُنسب إلى مستلمي الحملات بهاش العنوان وحده خلال ثلاثين يوماً.
CREATE OR REPLACE FUNCTION public.cc_campaign_provider_event()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _cid UUID;
BEGIN
  IF NEW.type NOT IN ('complaint','hard_bounce') OR NEW.address_hash IS NULL THEN RETURN NEW; END IF;
  FOR _cid IN
    UPDATE public.cc_campaign_recipients r
       SET complaint = r.complaint OR NEW.type = 'complaint',
           hard_bounce = r.hard_bounce OR NEW.type = 'hard_bounce'
     WHERE r.address_hash = NEW.address_hash AND r.state = 'enqueued'
       AND r.decided_at > now() - INTERVAL '30 days'
    RETURNING r.campaign_id
  LOOP
    PERFORM public.cc_campaign_auto_pause(_cid);
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_provider_event() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cc_provider_events_campaigns AFTER INSERT ON public.cc_provider_events
  FOR EACH ROW EXECUTE FUNCTION public.cc_campaign_provider_event();

-- البدء يبني قائمة المستلمين من اللقطة ويختار المجموعة الضابطة حتمياً (ترتيب md5 للمعرّفين)
-- بالعدد floor(n × النسبة / 100)، فتبقى مسجّلة ولا تُرسل.
CREATE OR REPLACE FUNCTION public.cc_campaign_build(_c public.cc_campaigns)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n INTEGER; _hold INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM public.cc_campaign_recipients WHERE campaign_id = _c.id) THEN RETURN 0; END IF;
  SELECT count(*) INTO _n FROM public.cc_segment_members WHERE snapshot_id = _c.snapshot_id;
  _hold := floor(_n * _c.holdout_pct / 100.0)::INTEGER;
  INSERT INTO public.cc_campaign_recipients (campaign_id, contact_id, country, arm, state)
  SELECT _c.id, m.contact_id, m.country,
         CASE WHEN m.rn <= _hold THEN 'holdout' ELSE 'send' END,
         CASE WHEN m.rn <= _hold THEN 'holdout' ELSE 'queued' END
    FROM (SELECT sm.contact_id, sm.country,
                 row_number() OVER (ORDER BY md5(_c.id::text || sm.contact_id::text)) AS rn
            FROM public.cc_segment_members sm WHERE sm.snapshot_id = _c.snapshot_id) m;
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_build(public.cc_campaigns) FROM PUBLIC, anon, authenticated;

-- 8) الدفعة: يناديها reconcile بدور الخدمة. لا شيء أثناء تعليق البريد.
CREATE OR REPLACE FUNCTION public.cc_campaigns_tick(_now TIMESTAMPTZ DEFAULT now())
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_campaigns; _t public.cc_campaign_templates; _r public.cc_campaign_recipients;
        _k public.cc_contacts; _reason TEXT; _res JSONB; _done INTEGER; _e TEXT;
        _enq INTEGER := 0; _skip INTEGER := 0; _runs INTEGER := 0;
BEGIN
  IF COALESCE((SELECT email_on_hold FROM public.platform_settings WHERE id), true) THEN
    RETURN jsonb_build_object('held', true, 'campaigns', 0, 'enqueued', 0, 'skipped', 0);
  END IF;
  FOR _c IN
    SELECT * FROM public.cc_campaigns c
     WHERE c.status IN ('approved','running') AND c.starts_at <= _now
       AND (c.last_batch_at IS NULL OR c.last_batch_at <= _now - make_interval(mins => c.batch_minutes))
     ORDER BY c.starts_at FOR UPDATE SKIP LOCKED
  LOOP
    _e := public.cc_campaign_check(_c);
    IF _e IS NOT NULL THEN
      UPDATE public.cc_campaigns SET status = 'paused', auto_paused = true, paused_at = now(),
        paused_reason = _e WHERE id = _c.id;
      PERFORM public.cc_campaign_log(_c.id, 'auto_pause', jsonb_build_object('reason', _e));
      CONTINUE;
    END IF;
    IF public.cc_campaign_auto_pause(_c.id) THEN CONTINUE; END IF;
    IF _c.status = 'approved' THEN
      UPDATE public.cc_campaigns SET status = 'running', started_at = _now WHERE id = _c.id;
      PERFORM public.cc_campaign_log(_c.id, 'start',
        jsonb_build_object('members', public.cc_campaign_build(_c)));
    END IF;
    SELECT * INTO _t FROM public.cc_campaign_templates WHERE id = _c.template_id;
    _runs := _runs + 1; _done := 0;
    FOR _r IN
      SELECT * FROM public.cc_campaign_recipients r
       WHERE r.campaign_id = _c.id AND r.state = 'queued' AND NOT public.cc_quiet_at(r.country, _now)
       ORDER BY r.contact_id FOR UPDATE SKIP LOCKED
    LOOP
      EXIT WHEN _done >= _c.batch_size;
      -- السقوف والإيقاف والموافقة عبر comm_can_send، ثم مستوى القالب وموافقة من لا حساب له.
      _reason := public.comm_can_send(_r.contact_id, _c.channel, _c.purpose);
      IF _reason = 'ok' THEN
        _reason := public.cc_segment_gate(_r.contact_id, _c.purpose, _t.min_level);
      END IF;
      _res := NULL;
      IF _reason = 'ok' THEN
        SELECT * INTO _k FROM public.cc_contacts WHERE id = public.cc_resolve(_r.contact_id);
        BEGIN
          _res := public.cc_enqueue(_k.id, _c.purpose, 'other'::public.notification_kind,
            public.cc_campaign_render(CASE WHEN _k.locale = 'en' THEN _t.subject_en ELSE _t.subject_ar END,
                                      _r.country, _k.locale),
            public.cc_campaign_render(CASE WHEN _k.locale = 'en' THEN _t.body_en ELSE _t.body_ar END,
                                      _r.country, _k.locale),
            NULL, 'campaign', _c.id, _c.channel, _t.min_level, _c.id, 'campaign:' || _c.id::text,
            CASE WHEN _k.user_id IS NULL THEN public.cc_contact_email(_k.id) END);
          _reason := CASE WHEN _res->>'state' IN ('pending','duplicate') THEN 'ok'
                          ELSE COALESCE(_res->>'reason', 'skipped') END;
        EXCEPTION WHEN OTHERS THEN _reason := left(SQLERRM, 60); _res := NULL;
        END;
      END IF;
      IF _reason = 'ok' THEN
        UPDATE public.cc_campaign_recipients SET state = 'enqueued', decided_at = _now,
          notification_id = (_res->>'id')::uuid, address_hash = public.cc_contact_address_hash(_k.id)
         WHERE campaign_id = _c.id AND contact_id = _r.contact_id;
        _done := _done + 1; _enq := _enq + 1;
      ELSE
        UPDATE public.cc_campaign_recipients SET state = 'skipped', reason = _reason, decided_at = _now,
          notification_id = (_res->>'id')::uuid
         WHERE campaign_id = _c.id AND contact_id = _r.contact_id;
        _skip := _skip + 1;
      END IF;
    END LOOP;
    UPDATE public.cc_campaigns SET last_batch_at = _now WHERE id = _c.id;
    IF NOT EXISTS (SELECT 1 FROM public.cc_campaign_recipients WHERE campaign_id = _c.id AND state = 'queued') THEN
      UPDATE public.cc_campaigns SET status = 'completed', finished_at = _now WHERE id = _c.id;
      PERFORM public.cc_campaign_log(_c.id, 'complete', '{}'::jsonb);
    END IF;
  END LOOP;
  RETURN jsonb_build_object('held', false, 'campaigns', _runs, 'enqueued', _enq, 'skipped', _skip);
END $$;
REVOKE ALL ON FUNCTION public.cc_campaigns_tick(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_campaigns_tick(TIMESTAMPTZ) TO service_role;

-- 9) القراءة للمدير: أعداد فقط.
CREATE OR REPLACE FUNCTION public.cc_campaign_counts(_id UUID)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'total', count(*),
    'holdout', count(*) FILTER (WHERE r.state = 'holdout'),
    'queued', count(*) FILTER (WHERE r.state = 'queued'),
    'enqueued', count(*) FILTER (WHERE r.state = 'enqueued'),
    'skipped', count(*) FILTER (WHERE r.state = 'skipped'),
    'cancelled', count(*) FILTER (WHERE r.state = 'cancelled'),
    'sent', count(*) FILTER (WHERE n.email_state = 'sent'),
    'failed', count(*) FILTER (WHERE n.email_state = 'failed'),
    'complaints', count(*) FILTER (WHERE r.complaint),
    'hard_bounces', count(*) FILTER (WHERE r.hard_bounce),
    'skip_reasons', COALESCE((SELECT jsonb_object_agg(x.reason, x.n) FROM (
        SELECT COALESCE(r2.reason, 'skipped') AS reason, count(*) AS n FROM public.cc_campaign_recipients r2
         WHERE r2.campaign_id = _id AND r2.state = 'skipped' GROUP BY 1) x), '{}'::jsonb))
    FROM public.cc_campaign_recipients r
    LEFT JOIN public.notifications n ON n.id = r.notification_id AND r.state = 'enqueued'
   WHERE r.campaign_id = _id
$$;
REVOKE ALL ON FUNCTION public.cc_campaign_counts(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_campaign_list()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _me UUID := auth.uid();
BEGIN
  PERFORM public.cc_tpl_admin();
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', c.id, 'name_ar', c.name_ar, 'name_en', c.name_en, 'status', c.status, 'purpose', c.purpose,
      'segment_id', c.segment_id, 'segment_name', s.name_ar, 'snapshot_id', c.snapshot_id,
      'snapshot_version', sn.version, 'snapshot_count', sn.member_count,
      'template_id', c.template_id, 'template_key', t.key, 'template_version', t.version,
      'template_status', t.status,
      'holdout_pct', c.holdout_pct, 'batch_size', c.batch_size, 'batch_minutes', c.batch_minutes,
      'complaint_limit_pct', c.complaint_limit_pct, 'bounce_limit_pct', c.bounce_limit_pct,
      'starts_at', c.starts_at, 'config_hash', c.config_hash, 'review_note', c.review_note,
      'paused_reason', c.paused_reason, 'auto_paused', c.auto_paused,
      'started_at', c.started_at, 'finished_at', c.finished_at, 'updated_at', c.updated_at,
      'mine', _me = c.created_by OR _me = ANY (c.editors),
      'counts', public.cc_campaign_counts(c.id)) ORDER BY c.updated_at DESC)
    FROM public.cc_campaigns c
    JOIN public.cc_segments s ON s.id = c.segment_id
    JOIN public.cc_segment_snapshots sn ON sn.id = c.snapshot_id
    JOIN public.cc_campaign_templates t ON t.id = c.template_id), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_campaign_list() TO authenticated;

-- الخيارات: آخر لقطة لكل شريحة قائمة بغرض حملة، والقوالب المعتمدة الصالحة للحملات.
CREATE OR REPLACE FUNCTION public.cc_campaign_options()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.cc_tpl_admin();
  RETURN jsonb_build_object(
    'snapshots', COALESCE((SELECT jsonb_agg(jsonb_build_object('snapshot_id', x.id, 'segment_id', x.segment_id,
        'segment_name', x.name_ar, 'version', x.version, 'purpose', x.purpose, 'count', x.member_count,
        'frozen_at', x.frozen_at) ORDER BY x.frozen_at DESC)
      FROM (SELECT DISTINCT ON (sn.segment_id) sn.*, s.name_ar FROM public.cc_segment_snapshots sn
              JOIN public.cc_segments s ON s.id = sn.segment_id
             WHERE s.archived_at IS NULL AND sn.purpose IN ('impact','fundraising','survey','partner')
             ORDER BY sn.segment_id, sn.frozen_at DESC) x), '[]'::jsonb),
    'templates', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'key', t.key, 'version', t.version,
        'purpose', t.purpose, 'min_level', t.min_level) ORDER BY t.key)
      FROM public.cc_campaign_templates t
     WHERE t.status = 'approved' AND t.purpose IN ('impact','fundraising','survey','partner')
       AND t.vars <@ ARRAY['countryName']), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_options() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_campaign_options() TO authenticated;

-- المعاينة: النص بعرض بلد مثال، والأعداد المتوقعة، وسبب المنع الآن لكل عضو (أعداد فقط)،
-- والبلدان التي في وقت الهدوء الآن.
CREATE OR REPLACE FUNCTION public.cc_campaign_preview(_id UUID)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _c public.cc_campaigns; _t public.cc_campaign_templates; _n INTEGER; _country TEXT;
BEGIN
  PERFORM public.cc_tpl_admin();
  SELECT * INTO _c FROM public.cc_campaigns WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO _t FROM public.cc_campaign_templates WHERE id = _c.template_id;
  SELECT count(*) INTO _n FROM public.cc_segment_members WHERE snapshot_id = _c.snapshot_id;
  SELECT m.country INTO _country FROM public.cc_segment_members m
   WHERE m.snapshot_id = _c.snapshot_id AND m.country IS NOT NULL GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 1;
  RETURN jsonb_build_object(
    'subject_ar', public.cc_campaign_render(_t.subject_ar, _country, 'ar'),
    'body_ar', public.cc_campaign_render(_t.body_ar, _country, 'ar'),
    'subject_en', public.cc_campaign_render(_t.subject_en, _country, 'en'),
    'body_en', public.cc_campaign_render(_t.body_en, _country, 'en'),
    'sample_country', _country,
    'members', _n,
    'holdout', floor(_n * _c.holdout_pct / 100.0)::INTEGER,
    'check', public.cc_campaign_check(_c),
    'gate_now', COALESCE((SELECT jsonb_object_agg(g.reason, g.n) FROM (
        SELECT CASE WHEN x.r = 'ok' THEN public.cc_segment_gate(x.contact_id, _c.purpose, _t.min_level)
                    ELSE x.r END AS reason, count(*) AS n
          FROM (SELECT m.contact_id, public.comm_can_send(m.contact_id, 'email', _c.purpose) AS r
                  FROM public.cc_segment_members m WHERE m.snapshot_id = _c.snapshot_id) x
         GROUP BY 1) g), '{}'::jsonb),
    'quiet_now', COALESCE((SELECT jsonb_agg(DISTINCT m.country) FROM public.cc_segment_members m
       WHERE m.snapshot_id = _c.snapshot_id AND public.cc_quiet_at(m.country, now())), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.cc_campaign_preview(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_campaign_preview(UUID) TO authenticated;
