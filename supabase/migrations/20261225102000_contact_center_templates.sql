-- مركز التواصل، المرحلة الثالثة، المجموعة ٢: قوالب الحملات بنسخ واعتماد، ومدقّق النبرة.
--
-- • cc_campaign_templates: لكل مفتاح نسخ مرقّمة. يكتب المسودة مدير، ويعتمدها مدير آخر ليس
--   منشئ المفتاح ولا أي محرّر لأي نسخة منه ولا من أرسلها للاعتماد، مع إقرار بالمراجعة
--   الأخلاقية وبصمة المحتوى الذي رآه.
-- • أي تعديل بعد الاعتماد يُبطل الاعتماد فوراً (void) ويفتح نسخة مسودة جديدة، فلا يبقى للمفتاح
--   قالب معتمد حتى يُعتمد من جديد. النسخة المعتمدة أو المبطلة لا تتغيّر ولا تُحذف.
-- • المتغيرات من قائمة ثابتة cc_template_vars لكل منها مستوى إفصاح، ويُفحص القالب بـ
--   cc_level_allows (مرآة renderFor في src/lib/comms/visibility.ts): متغير الطفل للخدمة والأثر
--   وحدهما وبمستوى كافل مخوّل، ومتغير فوق مستوى القالب يُرفض.
-- • مدقّق النبرة cc_tone_flags (مرآة src/lib/comms/tone.ts): عبارات الاستعجال والندرة الزائفة
--   والذنب والتشهير وتصوير الطفل بما يستغل ضعفه، بالعربية والإنجليزية. الإرسال للاعتماد والاعتماد
--   نفسه يُرفضان إن وجد شيئاً.
-- • كل خطوة في cc_audit، والجداول بلا سياسة للعميل.

-- 1) مدقّق النبرة
CREATE OR REPLACE FUNCTION public.cc_tone_normalize(_t TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(
           regexp_replace(translate(lower(COALESCE(_t, '')), 'أإآٱىة’‘', 'اااايه'''''),
                          '[' || chr(1611) || '-' || chr(1618) || chr(1600) || ']', '', 'g'),
           '\s+', ' ', 'g')
$$;

CREATE TABLE public.cc_tone_rules (
  ord      INTEGER PRIMARY KEY,
  phrase   TEXT NOT NULL UNIQUE CHECK (length(phrase) >= 3 AND phrase = public.cc_tone_normalize(phrase)),
  category TEXT NOT NULL CHECK (category IN ('urgency','scarcity','guilt','shame','exploitation'))
);

INSERT INTO public.cc_tone_rules (ord, phrase, category) VALUES
  (1, 'act now', 'urgency'),
  (2, 'last chance', 'urgency'),
  (3, 'hours left', 'urgency'),
  (4, 'before it''s too late', 'urgency'),
  (5, 'before it is too late', 'urgency'),
  (6, 'time is running out', 'urgency'),
  (7, 'don''t wait', 'urgency'),
  (8, 'expires tonight', 'urgency'),
  (9, 'countdown', 'urgency'),
  (10, 'اخر فرصه', 'urgency'),
  (11, 'الفرصه الاخيره', 'urgency'),
  (12, 'قبل فوات الاوان', 'urgency'),
  (13, 'الوقت ينفد', 'urgency'),
  (14, 'العد التنازلي', 'urgency'),
  (15, 'سارع', 'urgency'),
  (16, 'لا تتاخر', 'urgency'),
  (17, 'ساعات فقط', 'urgency'),
  (18, 'only a few left', 'scarcity'),
  (19, 'limited spots', 'scarcity'),
  (20, 'while supplies last', 'scarcity'),
  (21, 'اماكن محدوده', 'scarcity'),
  (22, 'لم يبق الا', 'scarcity'),
  (23, 'لم يتبق الا', 'scarcity'),
  (24, 'if you don''t give', 'guilt'),
  (25, 'if you do not give', 'guilt'),
  (26, 'you will regret', 'guilt'),
  (27, 'life is in your hands', 'guilt'),
  (28, 'how can you sleep', 'guilt'),
  (29, 'feel guilty', 'guilt'),
  (30, 'ستندم', 'guilt'),
  (31, 'بين يديك', 'guilt'),
  (32, 'ان لم تتبرع', 'guilt'),
  (33, 'اذا لم تتبرع', 'guilt'),
  (34, 'لو لم تتبرع', 'guilt'),
  (35, 'كيف تنام', 'guilt'),
  (36, 'shame on', 'shame'),
  (37, 'be ashamed', 'shame'),
  (38, 'everyone else has given', 'shame'),
  (39, 'عار عليك', 'shame'),
  (40, 'الا تخجل', 'shame'),
  (41, 'اين ضميرك', 'shame'),
  (42, 'الجميع تبرع الا', 'shame'),
  (43, 'will die', 'exploitation'),
  (44, 'starving child', 'exploitation'),
  (45, 'desperate child', 'exploitation'),
  (46, 'helpless child', 'exploitation'),
  (47, 'begging for', 'exploitation'),
  (48, 'سيموت', 'exploitation'),
  (49, 'ستموت', 'exploitation'),
  (50, 'يتضور جوعا', 'exploitation'),
  (51, 'يتوسل', 'exploitation'),
  (52, 'الطفل البائس', 'exploitation'),
  (53, 'لا تتركه يموت', 'exploitation');

CREATE OR REPLACE FUNCTION public.cc_tpl_frozen()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'cc_template_catalog_frozen' USING ERRCODE = '42501'; END $$;
CREATE TRIGGER cc_tone_rules_no_change BEFORE INSERT OR UPDATE OR DELETE ON public.cc_tone_rules
  FOR EACH ROW EXECUTE FUNCTION public.cc_tpl_frozen();
CREATE TRIGGER cc_tone_rules_no_truncate BEFORE TRUNCATE ON public.cc_tone_rules
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_tpl_frozen();

-- العبارات المطابقة بترتيب القائمة. لا تكشف إلا نص القائمة نفسها.
CREATE OR REPLACE FUNCTION public.cc_tone_flags(_text TEXT)
RETURNS TEXT[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(array_agg(r.phrase ORDER BY r.ord), '{}')
    FROM public.cc_tone_rules r
   WHERE strpos(public.cc_tone_normalize(_text), r.phrase) > 0
$$;

-- 2) المتغيرات المسموحة ومستوياتها (مرآة TEMPLATE_VARS في src/lib/contact-center/templates.ts)
CREATE TABLE public.cc_template_vars (
  key       TEXT PRIMARY KEY CHECK (key ~ '^[a-zA-Z]{2,30}$'),
  min_level TEXT NOT NULL CHECK (public.cc_level_rank(min_level) IS NOT NULL),
  child     BOOLEAN NOT NULL DEFAULT false,
  CHECK (NOT child OR min_level = 'authorized_sponsor')
);
INSERT INTO public.cc_template_vars (key, min_level, child) VALUES
  ('countryName', 'anonymous', false),
  ('amount', 'guest_unclaimed', false),
  ('receiptNumber', 'guest_unclaimed', false),
  ('recipientName', 'member', false),
  ('reportLink', 'member', false),
  ('childName', 'authorized_sponsor', true),
  ('childPhoto', 'authorized_sponsor', true),
  ('childId', 'authorized_sponsor', true),
  ('reportBody', 'authorized_sponsor', true);
CREATE TRIGGER cc_template_vars_no_change BEFORE INSERT OR UPDATE OR DELETE ON public.cc_template_vars
  FOR EACH ROW EXECUTE FUNCTION public.cc_tpl_frozen();
CREATE TRIGGER cc_template_vars_no_truncate BEFORE TRUNCATE ON public.cc_template_vars
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_tpl_frozen();

-- فحص القالب. يرجع NULL إن صحّ أو رمز الخطأ. الترتيب نفسه في checkTemplate.
CREATE OR REPLACE FUNCTION public.cc_template_check(
  _purpose TEXT, _min_level TEXT, _vars TEXT[],
  _subject_ar TEXT, _body_ar TEXT, _subject_en TEXT, _body_en TEXT)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _all TEXT := concat_ws(' ', _subject_ar, _body_ar, _subject_en, _body_en); _v TEXT;
        _used TEXT[]; _var public.cc_template_vars;
BEGIN
  IF _purpose IS NULL OR _purpose NOT IN ('service','impact','fundraising','survey','partner') THEN
    RETURN 'bad_purpose';
  END IF;
  IF public.cc_level_rank(_min_level) IS NULL OR _min_level = 'staff'
     OR NOT public.cc_level_allows(_min_level, _min_level, _purpose) THEN
    RETURN 'bad_level';
  END IF;
  IF length(btrim(COALESCE(_subject_ar, ''))) NOT BETWEEN 2 AND 200
     OR length(btrim(COALESCE(_subject_en, ''))) NOT BETWEEN 2 AND 200
     OR length(btrim(COALESCE(_body_ar, ''))) NOT BETWEEN 10 AND 8000
     OR length(btrim(COALESCE(_body_en, ''))) NOT BETWEEN 10 AND 8000 THEN
    RETURN 'bad_text';
  END IF;
  IF COALESCE(cardinality(_vars), 0) > 12 THEN RETURN 'bad_text'; END IF;
  SELECT COALESCE(array_agg(DISTINCT m[1]), '{}') INTO _used
    FROM regexp_matches(_all, '\{\{\s*([A-Za-z]+)\s*\}\}', 'g') m;
  -- كل «{{» يجب أن يكون متغيراً سليم الشكل
  IF (SELECT count(*) FROM regexp_matches(_all, '\{\{', 'g'))
     <> (SELECT count(*) FROM regexp_matches(_all, '\{\{\s*[A-Za-z]+\s*\}\}', 'g')) THEN
    RETURN 'bad_text';
  END IF;
  FOREACH _v IN ARRAY (COALESCE(_vars, '{}') || _used) LOOP
    IF NOT EXISTS (SELECT 1 FROM public.cc_template_vars WHERE key = _v) THEN RETURN 'unknown_var'; END IF;
  END LOOP;
  IF NOT (_used <@ COALESCE(_vars, '{}')) THEN RETURN 'undeclared_var'; END IF;
  FOR _var IN SELECT * FROM public.cc_template_vars WHERE key = ANY (_vars) ORDER BY key LOOP
    IF _var.child AND _purpose NOT IN ('service','impact') THEN RETURN 'child_var_purpose'; END IF;
    IF NOT public.cc_level_allows(_min_level, _var.min_level, _purpose) THEN RETURN 'level_too_low'; END IF;
  END LOOP;
  RETURN NULL;
END $$;

-- 3) القوالب
CREATE TABLE public.cc_campaign_templates (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key            TEXT NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{2,40}$'),
  version        INTEGER NOT NULL CHECK (version > 0),
  channel        TEXT NOT NULL DEFAULT 'email' CHECK (channel = 'email'),
  purpose        TEXT NOT NULL CHECK (purpose IN ('service','impact','fundraising','survey','partner')),
  min_level      TEXT NOT NULL,
  vars           TEXT[] NOT NULL DEFAULT '{}',
  subject_ar     TEXT NOT NULL,
  body_ar        TEXT NOT NULL,
  subject_en     TEXT NOT NULL,
  body_en        TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review','approved','void')),
  content_hash   TEXT NOT NULL DEFAULT '',
  created_by     UUID NOT NULL,
  editors        UUID[] NOT NULL DEFAULT '{}',
  submitted_by   UUID,
  submitted_at   TIMESTAMPTZ,
  submitted_hash TEXT,
  approved_by    UUID,
  approved_at    TIMESTAMPTZ,
  ethics_ack     BOOLEAN NOT NULL DEFAULT false,
  review_note    TEXT CHECK (review_note IS NULL OR length(review_note) <= 1000),
  voided_at      TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (key, version),
  CHECK (approved_by IS NULL OR (approved_by <> created_by AND NOT (approved_by = ANY (editors))
         AND approved_by IS DISTINCT FROM submitted_by)),
  CHECK ((approved_by IS NULL) = (approved_at IS NULL)),
  CHECK (status <> 'approved' OR (approved_by IS NOT NULL AND ethics_ack AND submitted_hash = content_hash)),
  CHECK (status <> 'in_review' OR (submitted_by IS NOT NULL AND submitted_hash = content_hash)),
  CHECK (status <> 'void' OR voided_at IS NOT NULL)
);
-- نسخة مفتوحة واحدة ونسخة معتمدة واحدة لكل مفتاح
CREATE UNIQUE INDEX cc_campaign_templates_open ON public.cc_campaign_templates (key)
  WHERE status IN ('draft','in_review');
CREATE UNIQUE INDEX cc_campaign_templates_approved ON public.cc_campaign_templates (key)
  WHERE status = 'approved';

CREATE OR REPLACE FUNCTION public.cc_template_hash(_t public.cc_campaign_templates)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(_t.key, _t.version, _t.channel, _t.purpose,
    _t.min_level, _t.vars, _t.subject_ar, _t.body_ar, _t.subject_en, _t.body_en)::text, 'UTF8')), 'hex')
$$;

-- الحارس: البصمة تُحسب دائماً، ولا تحقق يُتجاوز بكتابة مباشرة، والمعتمد والمبطل لا يتغيّران
-- إلا انتقال المعتمد إلى مبطل بلا مسّ المحتوى.
CREATE OR REPLACE FUNCTION public.cc_template_guard()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _e TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('approved','void') OR OLD.approved_by IS NOT NULL THEN
      RAISE EXCEPTION 'cc_template_frozen' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'void' THEN RAISE EXCEPTION 'cc_template_frozen' USING ERRCODE = '42501'; END IF;
    IF OLD.status = 'approved' THEN
      IF NEW.status <> 'void' OR public.cc_template_hash(NEW) <> OLD.content_hash
         OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
         OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
         OR NEW.editors <> OLD.editors OR NEW.created_by <> OLD.created_by THEN
        RAISE EXCEPTION 'cc_template_frozen' USING ERRCODE = '42501';
      END IF;
      NEW.content_hash := OLD.content_hash;
      RETURN NEW;
    END IF;
    IF NEW.key <> OLD.key OR NEW.version <> OLD.version OR NEW.created_by <> OLD.created_by
       OR NOT (OLD.editors <@ NEW.editors) THEN
      RAISE EXCEPTION 'cc_template_frozen' USING ERRCODE = '42501';
    END IF;
  END IF;
  _e := public.cc_template_check(NEW.purpose, NEW.min_level, NEW.vars,
                                 NEW.subject_ar, NEW.body_ar, NEW.subject_en, NEW.body_en);
  IF _e IS NOT NULL THEN RAISE EXCEPTION '%', _e USING ERRCODE = '22023'; END IF;
  NEW.content_hash := public.cc_template_hash(NEW);
  NEW.updated_at := now();
  IF NEW.status IN ('in_review','approved') AND array_length(public.cc_tone_flags(
       concat_ws(' ', NEW.subject_ar, NEW.body_ar, NEW.subject_en, NEW.body_en)), 1) > 0 THEN
    RAISE EXCEPTION 'tone_flagged' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cc_campaign_templates_guard BEFORE INSERT OR UPDATE OR DELETE ON public.cc_campaign_templates
  FOR EACH ROW EXECUTE FUNCTION public.cc_template_guard();
CREATE OR REPLACE FUNCTION public.cc_template_no_truncate()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'cc_template_frozen' USING ERRCODE = '42501'; END $$;
CREATE TRIGGER cc_campaign_templates_no_truncate BEFORE TRUNCATE ON public.cc_campaign_templates
  FOR EACH STATEMENT EXECUTE FUNCTION public.cc_template_no_truncate();

ALTER TABLE public.cc_tone_rules         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_template_vars      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cc_campaign_templates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cc_tone_rules, public.cc_template_vars, public.cc_campaign_templates
  FROM PUBLIC, anon, authenticated;

-- 4) الدوال. المدير وحده يكتب القوالب ويعتمدها؛ الحملات (المجموعة التالية) تقرأ المعتمد عبر
--    cc_template_approved وحدها.
CREATE OR REPLACE FUNCTION public.cc_tpl_admin()
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.cc_template_approved(_key TEXT)
RETURNS public.cc_campaign_templates LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM public.cc_campaign_templates WHERE key = _key AND status = 'approved'
$$;
REVOKE ALL ON FUNCTION public.cc_template_approved(TEXT) FROM PUBLIC, anon, authenticated;

-- الحفظ: مسودة جديدة، أو تعديل المسودة المفتوحة (ونسخة قيد الاعتماد تعود مسودة)، أو تعديل بعد
-- الاعتماد فيُبطل المعتمد وتُفتح نسخة جديدة. المحرّر يُضاف إلى editors ويُحمل إلى النسخ التالية.
CREATE OR REPLACE FUNCTION public.cc_template_save(
  _key TEXT, _purpose TEXT, _min_level TEXT, _vars TEXT[],
  _subject_ar TEXT, _body_ar TEXT, _subject_en TEXT, _body_en TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _me UUID := auth.uid(); _last public.cc_campaign_templates; _e TEXT; _id UUID; _ver INTEGER;
        _vs TEXT[] := (SELECT COALESCE(array_agg(DISTINCT v ORDER BY v), '{}') FROM unnest(_vars) v);
BEGIN
  PERFORM public.cc_tpl_admin();
  IF _key IS NULL OR _key !~ '^[a-z][a-z0-9_]{2,40}$' THEN RAISE EXCEPTION 'bad_key' USING ERRCODE = '22023'; END IF;
  _e := public.cc_template_check(_purpose, _min_level, _vs, _subject_ar, _body_ar, _subject_en, _body_en);
  IF _e IS NOT NULL THEN RAISE EXCEPTION '%', _e USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('cc_template:' || _key));
  SELECT * INTO _last FROM public.cc_campaign_templates WHERE key = _key ORDER BY version DESC LIMIT 1 FOR UPDATE;

  IF FOUND AND _last.status IN ('draft','in_review') THEN
    UPDATE public.cc_campaign_templates SET
      purpose = _purpose, min_level = _min_level, vars = _vs,
      subject_ar = btrim(_subject_ar), body_ar = btrim(_body_ar),
      subject_en = btrim(_subject_en), body_en = btrim(_body_en),
      status = 'draft', submitted_by = NULL, submitted_at = NULL, submitted_hash = NULL,
      editors = CASE WHEN _me = ANY (editors) THEN editors ELSE editors || _me END
    WHERE id = _last.id RETURNING id, version INTO _id, _ver;
  ELSE
    IF FOUND AND _last.status = 'approved' THEN
      UPDATE public.cc_campaign_templates SET status = 'void', voided_at = now() WHERE id = _last.id;
      PERFORM public.cc_log('template_void', NULL, jsonb_build_object('key', _key,
        'version', _last.version, 'by_edit', true));
    END IF;
    INSERT INTO public.cc_campaign_templates (key, version, purpose, min_level, vars,
      subject_ar, body_ar, subject_en, body_en, created_by, editors)
    VALUES (_key, COALESCE(_last.version, 0) + 1, _purpose, _min_level, _vs,
      btrim(_subject_ar), btrim(_body_ar), btrim(_subject_en), btrim(_body_en),
      COALESCE(_last.created_by, _me),
      CASE WHEN _last.id IS NULL THEN ARRAY[_me]
           WHEN _me = ANY (_last.editors) THEN _last.editors ELSE _last.editors || _me END)
    RETURNING id, version INTO _id, _ver;
  END IF;
  PERFORM public.cc_log('template_save', NULL, jsonb_build_object('key', _key, 'version', _ver));
  RETURN jsonb_build_object('id', _id, 'key', _key, 'version', _ver, 'status', 'draft');
END $$;
REVOKE ALL ON FUNCTION public.cc_template_save(TEXT, TEXT, TEXT, TEXT[], TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_template_save(TEXT, TEXT, TEXT, TEXT[], TEXT, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_template_row(_id UUID)
RETURNS public.cc_campaign_templates LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_campaign_templates;
BEGIN
  SELECT * INTO _t FROM public.cc_campaign_templates WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  RETURN _t;
END $$;
REVOKE ALL ON FUNCTION public.cc_template_row(UUID) FROM PUBLIC, anon, authenticated;

-- الإرسال للاعتماد: يُرفض إن وجد مدقّق النبرة شيئاً.
CREATE OR REPLACE FUNCTION public.cc_template_submit(_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_campaign_templates; _flags TEXT[];
BEGIN
  PERFORM public.cc_tpl_admin();
  _t := public.cc_template_row(_id);
  IF _t.status <> 'draft' THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  _flags := public.cc_tone_flags(concat_ws(' ', _t.subject_ar, _t.body_ar, _t.subject_en, _t.body_en));
  IF cardinality(_flags) > 0 THEN
    PERFORM public.cc_log('template_tone_refused', NULL, jsonb_build_object('key', _t.key,
      'version', _t.version, 'phrases', to_jsonb(_flags)));
    RAISE EXCEPTION 'tone_flagged' USING ERRCODE = '22023';
  END IF;
  UPDATE public.cc_campaign_templates SET status = 'in_review', submitted_by = auth.uid(),
    submitted_at = now(), submitted_hash = content_hash, review_note = NULL
  WHERE id = _t.id;
  PERFORM public.cc_log('template_submit', NULL, jsonb_build_object('key', _t.key, 'version', _t.version));
  RETURN jsonb_build_object('id', _t.id, 'status', 'in_review', 'content_hash', _t.content_hash);
END $$;
REVOKE ALL ON FUNCTION public.cc_template_submit(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_template_submit(UUID) TO authenticated;

-- الاعتماد: مدير آخر، على البصمة التي رآها، مع إقرار بالمراجعة الأخلاقية.
CREATE OR REPLACE FUNCTION public.cc_template_approve(_id UUID, _hash TEXT, _ethics_ack BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _me UUID := auth.uid(); _t public.cc_campaign_templates;
BEGIN
  PERFORM public.cc_tpl_admin();
  _t := public.cc_template_row(_id);
  IF _t.status <> 'in_review' THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  IF _me = _t.created_by OR _me = ANY (_t.editors) OR _me = _t.submitted_by THEN
    RAISE EXCEPTION 'four_eyes' USING ERRCODE = '42501';
  END IF;
  IF _hash IS DISTINCT FROM _t.content_hash THEN RAISE EXCEPTION 'stale' USING ERRCODE = '40001'; END IF;
  IF _ethics_ack IS NOT TRUE THEN RAISE EXCEPTION 'ethics_ack_required' USING ERRCODE = '22023'; END IF;
  UPDATE public.cc_campaign_templates SET status = 'approved', approved_by = _me, approved_at = now(),
    ethics_ack = true
  WHERE id = _t.id;
  PERFORM public.cc_log('template_approve', NULL, jsonb_build_object('key', _t.key,
    'version', _t.version, 'content_hash', _t.content_hash));
  RETURN jsonb_build_object('id', _t.id, 'status', 'approved');
END $$;
REVOKE ALL ON FUNCTION public.cc_template_approve(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_template_approve(UUID, TEXT, BOOLEAN) TO authenticated;

-- الإعادة إلى المؤلف بملاحظة مكتوبة. المُعيد لا يصير محرّراً.
CREATE OR REPLACE FUNCTION public.cc_template_return(_id UUID, _note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.cc_campaign_templates;
BEGIN
  PERFORM public.cc_tpl_admin();
  IF length(btrim(COALESCE(_note, ''))) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'note_required' USING ERRCODE = '22023';
  END IF;
  _t := public.cc_template_row(_id);
  IF _t.status <> 'in_review' THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  UPDATE public.cc_campaign_templates SET status = 'draft', submitted_by = NULL, submitted_at = NULL,
    submitted_hash = NULL, review_note = btrim(_note)
  WHERE id = _t.id;
  PERFORM public.cc_log('template_return', NULL, jsonb_build_object('key', _t.key, 'version', _t.version));
  RETURN jsonb_build_object('id', _t.id, 'status', 'draft');
END $$;
REVOKE ALL ON FUNCTION public.cc_template_return(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_template_return(UUID, TEXT) TO authenticated;

-- القائمة: آخر ٢٠٠ نسخة، مع علم إن كان المستدعي ممنوعاً من اعتمادها.
CREATE OR REPLACE FUNCTION public.cc_template_list()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _me UUID := auth.uid();
BEGIN
  PERFORM public.cc_tpl_admin();
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', t.id, 'key', t.key, 'version', t.version, 'purpose', t.purpose, 'min_level', t.min_level,
      'vars', to_jsonb(t.vars), 'subject_ar', t.subject_ar, 'body_ar', t.body_ar,
      'subject_en', t.subject_en, 'body_en', t.body_en, 'status', t.status,
      'content_hash', t.content_hash, 'review_note', t.review_note,
      'updated_at', t.updated_at, 'approved_at', t.approved_at, 'voided_at', t.voided_at,
      'editor_count', cardinality(t.editors),
      'i_edited', (_me = t.created_by OR _me = ANY (t.editors) OR _me IS NOT DISTINCT FROM t.submitted_by))
      ORDER BY t.key, t.version DESC)
    FROM (SELECT * FROM public.cc_campaign_templates ORDER BY updated_at DESC LIMIT 200) t), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.cc_template_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_template_list() TO authenticated;

REVOKE ALL ON FUNCTION public.cc_template_check(TEXT, TEXT, TEXT[], TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_template_check(TEXT, TEXT, TEXT[], TEXT, TEXT, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.cc_tone_flags(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_tone_flags(TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.cc_tpl_admin() FROM PUBLIC, anon, authenticated;
