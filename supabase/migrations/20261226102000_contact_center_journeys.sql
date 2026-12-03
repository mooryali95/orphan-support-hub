-- =====================================================================
-- مركز التواصل، المرحلة الرابعة، المجموعة ٢: محرّك الرحلات على المطابقة
-- ---------------------------------------------------------------------
-- الرحلة سلسلة خطوات تبدأ بحدث وتمشي مع الوقت لكل جهة على حدة.
--
--   • cc_journeys: نسخ مرقّمة لكل مفتاح، بالعينين مثل القوالب: يكتبها مدير، ويعتمدها
--     مدير آخر لم يكتب أي نسخة منها ولم يرسلها، على البصمة التي رآها، بعد مراجعة أخلاقية.
--     أي حفظ بعد الاعتماد يبطله ويفتح نسخة جديدة.
--   • cc_journey_steps: خطوات النسخة (مهلة بالساعات ومفتاح قالب حملة معتمد). لا تتغيّر
--     إلا والنسخة مسودة.
--   • cc_journey_enrollments: لكل جهة في رحلة حالتها (active، completed، exited) وخطوتها
--     وموعدها التالي وسبب خروجها. cc_journey_events سجلّ لا يُعدّل.
--
-- رحلتان للنظام (system) تنقلان ما كان قائماً بسلوكه نفسه، ولا يحرّرهما مدير:
--   • guest_reminders: تذكيرات الضيف تمرّ بخطوات الرحلة لكن الكتابة تبقى في مساراتها المسمّاة
--     (guest_enqueue_monthly_reminders ثم guest_enqueue_reminders) بحدودها: ثلاث رسائل
--     على الأكثر مع الإيصال، وأول تقرير، واليوم السابع، وما قبل الشهر الثاني بين اليوم ٢١
--     و٢٣ للكفالة الشهرية، ولا شيء بعد اليوم ٢٣، مع التعليق وقائمة الإيقاف. المحرّك يسجّل
--     الالتحاق والخطوات والخروج فقط.
--   • exit_followup: الإشعار الثاني بعد خروج طفل، بالمهلة والنص والاقتراح نفسها، يمرّ الآن
--     بـ cc_enqueue (غرض الخدمة) فتسري البوابة والإيقافات.
--
-- رحلة يكتبها المدير: الحدث office_report_published (نشر تقرير مكتب)، لغرض الأثر، للكافلين
-- وحدهم. السحب لا يأخذ إلا كفالة نشطة لم تنتهِ لحظة السحب، وكل خطوة تعيد الفحص قبل الإرسال،
-- فلا تصل الرحلة كافلاً انتهت كفالته. لا تعمل تحت تعليق البريد، وكل إرسال عبر cc_enqueue.
-- =====================================================================

-- ---------------------------------------------------------------------
-- ١) الجداول
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cc_journey_triggers (
  key        TEXT PRIMARY KEY,
  purpose    TEXT NOT NULL REFERENCES public.cc_purposes(key),
  system     BOOLEAN NOT NULL,
  label_ar   TEXT NOT NULL,
  label_en   TEXT NOT NULL
);
INSERT INTO public.cc_journey_triggers (key, purpose, system, label_ar, label_en) VALUES
  ('guest_support_paid', 'transactional', true, 'دفع ضيف لم يربط دعمه بعد', 'A guest paid and has not claimed yet'),
  ('child_exit', 'service', true, 'انتهاء كفالة بخروج الطفل', 'A sponsorship ended because the child left'),
  ('office_report_published', 'impact', false, 'نشر تقرير مكتب في بلد الطفل المكفول', 'An office report was published in the sponsored child''s country')
ON CONFLICT (key) DO NOTHING;
ALTER TABLE public.cc_journey_triggers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cc_journey_triggers FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.cc_journey_triggers TO service_role;
DROP TRIGGER IF EXISTS cc_journey_triggers_frozen ON public.cc_journey_triggers;
CREATE TRIGGER cc_journey_triggers_frozen BEFORE UPDATE OR DELETE ON public.cc_journey_triggers
  FOR EACH ROW EXECUTE FUNCTION public.append_only();

CREATE TABLE IF NOT EXISTS public.cc_journeys (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key             TEXT NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{2,40}$'),
  version         INTEGER NOT NULL CHECK (version >= 1),
  trigger         TEXT NOT NULL REFERENCES public.cc_journey_triggers(key),
  purpose         TEXT NOT NULL REFERENCES public.cc_purposes(key),
  system          BOOLEAN NOT NULL DEFAULT false,
  name_ar         TEXT NOT NULL CHECK (length(btrim(name_ar)) BETWEEN 2 AND 120),
  name_en         TEXT NOT NULL CHECK (length(btrim(name_en)) BETWEEN 2 AND 120),
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review','approved','void')),
  content_hash    TEXT NOT NULL DEFAULT '',
  created_by      UUID,
  editors         UUID[] NOT NULL DEFAULT '{}',
  submitted_by    UUID,
  submitted_at    TIMESTAMPTZ,
  submitted_hash  TEXT,
  approved_by     UUID,
  approved_at     TIMESTAMPTZ,
  ethics_ack      BOOLEAN NOT NULL DEFAULT false,
  voided_at       TIMESTAMPTZ,
  review_note     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (key, version),
  CHECK (system OR status <> 'approved'
         OR (approved_by IS NOT NULL AND ethics_ack AND submitted_hash = content_hash)),
  CHECK (system OR status <> 'in_review' OR (submitted_by IS NOT NULL AND submitted_hash = content_hash))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cc_journey_approved ON public.cc_journeys (key) WHERE status = 'approved';
CREATE UNIQUE INDEX IF NOT EXISTS uq_cc_journey_open ON public.cc_journeys (key) WHERE status IN ('draft','in_review');
ALTER TABLE public.cc_journeys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cc_journeys FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.cc_journeys TO service_role;

CREATE TABLE IF NOT EXISTS public.cc_journey_steps (
  journey_id    UUID NOT NULL REFERENCES public.cc_journeys(id) ON DELETE CASCADE,
  step_no       INTEGER NOT NULL CHECK (step_no BETWEEN 1 AND 5),
  key           TEXT NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  -- الساعات من الالتحاق للخطوة الأولى، ومن الخطوة السابقة لما بعدها.
  wait_hours    INTEGER NOT NULL CHECK (wait_hours BETWEEN 0 AND 2160),
  -- مفتاح قالب حملة معتمد؛ خطوات رحلات النظام تكتبها مساراتها فلا قالب لها.
  template_key  TEXT,
  note          TEXT CHECK (note IS NULL OR length(note) <= 300),
  PRIMARY KEY (journey_id, step_no),
  UNIQUE (journey_id, key)
);
ALTER TABLE public.cc_journey_steps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cc_journey_steps FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.cc_journey_steps TO service_role;

CREATE TABLE IF NOT EXISTS public.cc_journey_enrollments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journey_key   TEXT NOT NULL,
  journey_id    UUID NOT NULL REFERENCES public.cc_journeys(id),
  entity        TEXT NOT NULL CHECK (entity IN ('guest_support','sponsorship','office_report')),
  entity_id     UUID NOT NULL,
  -- '00000000-…' حين لا جهة بعد (ضيف): يبقى المفتاح الفريد صالحاً.
  contact_id    UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  -- الكفالة التي أدخلت الكافل رحلة التقرير: يُعاد فحصها قبل كل خطوة.
  sponsorship_id UUID,
  state         TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','completed','exited')),
  step          INTEGER NOT NULL DEFAULT 0,
  last_step     TEXT,
  next_at       TIMESTAMPTZ,
  exit_reason   TEXT,
  enrolled_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (journey_key, entity, entity_id, contact_id),
  CHECK (state = 'active' OR exit_reason IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_cc_journey_due ON public.cc_journey_enrollments (journey_key, next_at) WHERE state = 'active';
ALTER TABLE public.cc_journey_enrollments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cc_journey_enrollments FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.cc_journey_enrollments TO service_role;

CREATE TABLE IF NOT EXISTS public.cc_journey_events (
  id             BIGSERIAL PRIMARY KEY,
  enrollment_id  UUID NOT NULL REFERENCES public.cc_journey_enrollments(id),
  event          TEXT NOT NULL CHECK (event IN ('enrolled','step','completed','exited')),
  step_key       TEXT,
  outcome        TEXT,
  notification_id UUID,
  at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_cc_journey_events ON public.cc_journey_events (enrollment_id, at);
ALTER TABLE public.cc_journey_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cc_journey_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.cc_journey_events TO service_role;
REVOKE ALL ON SEQUENCE public.cc_journey_events_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SEQUENCE public.cc_journey_events_id_seq TO service_role;
DROP TRIGGER IF EXISTS cc_journey_events_frozen ON public.cc_journey_events;
CREATE TRIGGER cc_journey_events_frozen BEFORE UPDATE OR DELETE ON public.cc_journey_events
  FOR EACH ROW EXECUTE FUNCTION public.append_only();
DROP TRIGGER IF EXISTS cc_journey_events_no_truncate ON public.cc_journey_events;
CREATE TRIGGER cc_journey_events_no_truncate BEFORE TRUNCATE ON public.cc_journey_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.append_only();

-- ---------------------------------------------------------------------
-- ٢) البصمة والحرّاس
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cc_journey_hash(_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(j.key, j.version, j.trigger, j.purpose,
           j.name_ar, j.name_en,
           COALESCE((SELECT jsonb_agg(jsonb_build_array(s.step_no, s.key, s.wait_hours, s.template_key, s.note)
                                      ORDER BY s.step_no)
                       FROM public.cc_journey_steps s WHERE s.journey_id = j.id), '[]'::jsonb))::text,
         'UTF8')), 'hex')
    FROM public.cc_journeys j WHERE j.id = _id
$$;
REVOKE ALL ON FUNCTION public.cc_journey_hash(UUID) FROM PUBLIC, anon, authenticated;

-- المعتمد والمبطل لا يتغيّر محتواهما؛ الانتقال الوحيد المسموح: معتمد إلى مبطل.
CREATE OR REPLACE FUNCTION public.cc_journey_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'cc_journeys_append_only' USING ERRCODE = '42501'; END IF;
  IF OLD.status IN ('approved','void') THEN
    IF OLD.status = 'void' OR NEW.status <> 'void'
       OR (NEW.key, NEW.version, NEW.trigger, NEW.purpose, NEW.name_ar, NEW.name_en, NEW.content_hash,
           NEW.approved_by, NEW.system)
          IS DISTINCT FROM
          (OLD.key, OLD.version, OLD.trigger, OLD.purpose, OLD.name_ar, OLD.name_en, OLD.content_hash,
           OLD.approved_by, OLD.system) THEN
      RAISE EXCEPTION 'journey_frozen' USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cc_journey_guard ON public.cc_journeys;
CREATE TRIGGER cc_journey_guard BEFORE UPDATE OR DELETE ON public.cc_journeys
  FOR EACH ROW EXECUTE FUNCTION public.cc_journey_guard();

CREATE OR REPLACE FUNCTION public.cc_journey_steps_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _st TEXT;
BEGIN
  SELECT status INTO _st FROM public.cc_journeys
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.journey_id ELSE NEW.journey_id END;
  IF _st IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'journey_frozen' USING ERRCODE = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER IF EXISTS cc_journey_steps_guard ON public.cc_journey_steps;
CREATE TRIGGER cc_journey_steps_guard BEFORE INSERT OR UPDATE OR DELETE ON public.cc_journey_steps
  FOR EACH ROW EXECUTE FUNCTION public.cc_journey_steps_guard();

-- رحلتا النظام: تُكتبان مسودةً ثم تُجمَّدان معتمدتين، فلا يمسّهما حفظ بعد ذلك.
DO $$
DECLARE _g UUID; _x UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.cc_journeys WHERE key = 'guest_reminders') THEN
    INSERT INTO public.cc_journeys (key, version, trigger, purpose, system, name_ar, name_en)
    VALUES ('guest_reminders', 1, 'guest_support_paid', 'transactional', true,
            'تذكيرات الضيف قبل الربط', 'Guest reminders before claiming')
    RETURNING id INTO _g;
    INSERT INTO public.cc_journey_steps (journey_id, step_no, key, wait_hours, note) VALUES
      (_g, 1, 'first_report', 0, 'أول تقرير منشور في بلد الدعم بعد الدفع؛ ليس للكفالة الشهرية'),
      (_g, 2, 'day7', 168, 'اليوم السابع بعد الدفع'),
      (_g, 3, 'before_second', 504, 'الكفالة الشهرية: بين اليوم ٢١ و٢٣، قبل الشهر الثاني');
    UPDATE public.cc_journeys SET content_hash = public.cc_journey_hash(_g) WHERE id = _g;
    UPDATE public.cc_journeys SET status = 'approved', approved_at = now() WHERE id = _g;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_journeys WHERE key = 'exit_followup') THEN
    INSERT INTO public.cc_journeys (key, version, trigger, purpose, system, name_ar, name_en)
    VALUES ('exit_followup', 1, 'child_exit', 'service', true,
            'الإشعار الثاني بعد خروج الطفل', 'Second notice after a child leaves')
    RETURNING id INTO _x;
    INSERT INTO public.cc_journey_steps (journey_id, step_no, key, wait_hours, note) VALUES
      (_x, 1, 'suggest', 72, 'ثلاثة أيام، أو أربعة عشر يوماً في الوفاة؛ طفل ينتظر بالعملة نفسها بلا التزام');
    UPDATE public.cc_journeys SET content_hash = public.cc_journey_hash(_x) WHERE id = _x;
    UPDATE public.cc_journeys SET status = 'approved', approved_at = now() WHERE id = _x;
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- ٣) أدوات المحرّك
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cc_journey_event(_e UUID, _event TEXT, _step TEXT, _outcome TEXT, _n UUID DEFAULT NULL)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.cc_journey_events (enrollment_id, event, step_key, outcome, notification_id)
  VALUES (_e, _event, _step, _outcome, _n)
$$;
REVOKE ALL ON FUNCTION public.cc_journey_event(UUID, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_journey_end(_e UUID, _state TEXT, _reason TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.cc_journey_enrollments
     SET state = _state, exit_reason = _reason, next_at = NULL, updated_at = now()
   WHERE id = _e AND state = 'active';
  IF FOUND THEN
    PERFORM public.cc_journey_event(_e, CASE WHEN _state = 'completed' THEN 'completed' ELSE 'exited' END,
                                    NULL, _reason);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.cc_journey_end(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- ٤) رحلة النظام: تذكيرات الضيف (السلوك في مساراته المسمّاة كما هو)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cc_journey_run_guest(_limit INTEGER DEFAULT 200)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _j UUID; _hash TEXT; _r JSONB; _e RECORD; _x RECORD;
BEGIN
  -- النسخة المعتمدة المجمّدة هي التي تحكم: خطواتها ومفاتيحها وأوقاتها. نسخة مفقودة أو
  -- محتوى لا يطابق بصمته المعتمدة يوقف التذكيرات (لا يرسل خارج نسخة معتمدة) ويُبلّغ.
  SELECT id, content_hash INTO _j, _hash FROM public.cc_journeys
   WHERE key = 'guest_reminders' AND status = 'approved' AND system;
  IF _j IS NULL OR _hash IS DISTINCT FROM public.cc_journey_hash(_j)
     OR (SELECT array_agg(key ORDER BY step_no) FROM public.cc_journey_steps WHERE journey_id = _j)
        IS DISTINCT FROM ARRAY['first_report','day7','before_second'] THEN
    RETURN jsonb_build_object('error', 'guest_journey_unapproved', 'monthly', 0, 'reminders', 0);
  END IF;

  -- التحاق: كل دعم ضيف مدفوع لم يُربط وما زال في نافذة الأيام الثلاثة والعشرين.
  WITH ins AS (
    INSERT INTO public.cc_journey_enrollments (journey_key, journey_id, entity, entity_id, next_at)
    SELECT 'guest_reminders', _j, 'guest_support', g.id, g.paid_at
      FROM public.guest_supports g
     WHERE g.status = 'paid' AND g.claimed_by IS NULL AND g.payer_email IS NOT NULL
       AND g.paid_at > now() - interval '23 days'
    ON CONFLICT (journey_key, entity, entity_id, contact_id) DO NOTHING
    RETURNING id)
  INSERT INTO public.cc_journey_events (enrollment_id, event, outcome)
  SELECT id, 'enrolled', 'paid' FROM ins;

  -- الخطوات نفسها، بالترتيب نفسه وفي معاملة واحدة كما كانت في المطابقة.
  _r := public.guest_enqueue_guest_reminders(_limit);

  -- تسجيل ما أُرسل في هذا التشغيل خطوةً في الرحلة.
  FOR _e IN
    SELECT e.id, n.guest_mail, n.id AS nid
      FROM public.notifications n
      JOIN public.cc_journey_enrollments e
        ON e.journey_key = 'guest_reminders' AND e.entity = 'guest_support' AND e.entity_id = n.entity_id
     WHERE n.entity = 'guest_support' AND n.created_at = now()
       AND n.guest_mail IN ('first_report','day7','before_second')
       AND NOT EXISTS (SELECT 1 FROM public.cc_journey_events v WHERE v.notification_id = n.id)
  LOOP
    -- رقم الخطوة من النسخة المعتمدة نفسها، لا عدّاد حر.
    UPDATE public.cc_journey_enrollments
       SET step = GREATEST(step, (SELECT s.step_no FROM public.cc_journey_steps s
                                   WHERE s.journey_id = _j AND s.key = _e.guest_mail)),
           journey_id = _j, last_step = _e.guest_mail, updated_at = now()
     WHERE id = _e.id;
    PERFORM public.cc_journey_event(_e.id, 'step', _e.guest_mail, 'enqueued', _e.nid);
  END LOOP;

  -- الخروج: رُبط الدعم، أو لم يعد مدفوعاً، أو انتهت النافذة.
  FOR _x IN
    SELECT e.id, g.claimed_by, g.status::text AS status, g.paid_at
      FROM public.cc_journey_enrollments e
      LEFT JOIN public.guest_supports g ON g.id = e.entity_id
     WHERE e.journey_key = 'guest_reminders' AND e.state = 'active'
       AND (g.id IS NULL OR g.claimed_by IS NOT NULL OR g.status <> 'paid'
            OR g.paid_at <= now() - interval '23 days')
  LOOP
    PERFORM public.cc_journey_end(_x.id,
      CASE WHEN _x.claimed_by IS NOT NULL OR (_x.status = 'paid') THEN 'completed' ELSE 'exited' END,
      CASE WHEN _x.claimed_by IS NOT NULL THEN 'claimed'
           WHEN _x.status = 'paid' THEN 'window_closed'
           ELSE 'status_' || COALESCE(_x.status, 'missing') END);
  END LOOP;
  RETURN _r;
END $$;
REVOKE ALL ON FUNCTION public.cc_journey_run_guest(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_journey_run_guest(INTEGER) TO service_role;

-- ---------------------------------------------------------------------
-- ٥) رحلة النظام: الإشعار الثاني بعد خروج الطفل، عبر cc_enqueue
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.send_due_exit_followups()
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _j UUID; _f RECORD; _c RECORD; _n INTEGER := 0; _e UUID; _contact UUID; _res JSONB;
        _title TEXT; _body TEXT; _link TEXT; _entity TEXT; _eid UUID;
BEGIN
  SELECT id INTO _j FROM public.cc_journeys WHERE key = 'exit_followup' AND status = 'approved';

  INSERT INTO public.cc_journey_enrollments (journey_key, journey_id, entity, entity_id, sponsorship_id, next_at)
  SELECT 'exit_followup', _j, 'sponsorship', f.sponsorship_id, f.sponsorship_id, f.due_at
    FROM public.sponsor_exit_followups f
   WHERE f.sent_at IS NULL
  ON CONFLICT (journey_key, entity, entity_id, contact_id) DO NOTHING;

  FOR _f IN SELECT * FROM public.sponsor_exit_followups
             WHERE sent_at IS NULL AND due_at <= now()
             ORDER BY due_at FOR UPDATE SKIP LOCKED LOOP
    SELECT id INTO _e FROM public.cc_journey_enrollments
     WHERE journey_key = 'exit_followup' AND entity = 'sponsorship' AND entity_id = _f.sponsorship_id;

    SELECT s.id, s.display_name, s.gap, s.currency INTO _c
      FROM public.suggest_orphans_for_amount(_f.amount, _f.orphan_id, 10) s
     WHERE s.currency = _f.currency
       AND NOT EXISTS (SELECT 1 FROM public.sponsorships x
                        WHERE x.orphan_id = s.id AND x.sponsor_id = _f.sponsor_id
                          AND x.status IN ('pending_payment', 'active', 'paused'))
     LIMIT 1;

    IF _c.id IS NOT NULL THEN
      _title := 'طفلٌ ينتظر كافلاً';
      _body := 'إن أردت أن يستمرّ عطاؤك: ' || _c.display_name || ' ينتظر من يكفله، والمتبقّي من احتياجه الشهري '
               || trim(to_char(_c.gap, 'FM999999990.##')) || ' ' || _c.currency
               || '. لا التزام عليك؛ اختر متى شئت.';
      _link := '/orphans/' || _c.id; _entity := 'orphan'; _eid := _c.id;
    ELSE
      _title := 'أطفالٌ ينتظرون كافلاً';
      _body := 'إن أردت أن يستمرّ عطاؤك، في الدليل ملفاتٌ معتمدة تنتظر. لا التزام عليك؛ اختر متى شئت.';
      _link := '/orphans'; _entity := NULL; _eid := NULL;
    END IF;

    _contact := public.cc_member_contact(_f.sponsor_id);
    _res := NULL;
    IF _contact IS NOT NULL THEN
      BEGIN
        _res := public.cc_enqueue(_contact, 'service', 'other', _title, _body, _link, _entity, _eid,
                                  'email', 'anonymous', NULL, 'journey:exit_followup:' || _f.sponsorship_id);
      EXCEPTION WHEN SQLSTATE 'P0002' OR SQLSTATE '22023' OR SQLSTATE '42501' THEN
        _res := jsonb_build_object('state', 'refused', 'reason', SQLERRM);
      END;
    END IF;

    UPDATE public.sponsor_exit_followups SET sent_at = now(), suggested_orphan = _c.id
     WHERE sponsorship_id = _f.sponsorship_id;
    IF _e IS NOT NULL THEN
      UPDATE public.cc_journey_enrollments
         SET contact_id = COALESCE(_contact, contact_id), step = 1, last_step = 'suggest', updated_at = now()
       WHERE id = _e;
      PERFORM public.cc_journey_event(_e, 'step', 'suggest',
        COALESCE(_res->>'state', 'no_contact'), NULLIF(_res->>'id', '')::uuid);
      PERFORM public.cc_journey_end(_e,
        CASE WHEN _res ? 'id' THEN 'completed' ELSE 'exited' END,
        CASE WHEN _res ? 'id' THEN 'done' WHEN _res IS NULL THEN 'no_contact' ELSE 'refused' END);
    END IF;
    _n := _n + 1;
    _c := NULL; _e := NULL;
  END LOOP;
  RETURN _n;
END $fn$;
REVOKE ALL ON FUNCTION public.send_due_exit_followups() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_due_exit_followups() TO service_role;

-- ---------------------------------------------------------------------
-- ٦) رحلات يكتبها المدير: نشر تقرير مكتب، للكافلين النشطين وحدهم
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cc_journey_render(_t public.cc_campaign_templates, _country TEXT)
RETURNS TABLE (title TEXT, body TEXT) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.cc_campaign_render(_t.subject_ar, _country, 'ar') || ' · '
           || public.cc_campaign_render(_t.subject_en, _country, 'en'),
         public.cc_campaign_render(_t.body_ar, _country, 'ar') || E'\n\n'
           || public.cc_campaign_render(_t.body_en, _country, 'en')
$$;
REVOKE ALL ON FUNCTION public.cc_journey_render(public.cc_campaign_templates, TEXT) FROM PUBLIC, anon, authenticated;

-- الكفالة صالحة للرحلة: نشطة ولم تنتهِ. يُسأل عند السحب وقبل كل خطوة.
CREATE OR REPLACE FUNCTION public.cc_journey_sponsorship_live(_s UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.sponsorships s
                  WHERE s.id = _s AND s.status = 'active' AND s.ended_at IS NULL)
$$;
REVOKE ALL ON FUNCTION public.cc_journey_sponsorship_live(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_journey_run_reports(_limit INTEGER DEFAULT 200)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _held BOOLEAN; _j public.cc_journeys; _d RECORD; _e RECORD; _s public.cc_journey_steps;
        _nx public.cc_journey_steps; _t public.cc_campaign_templates; _contact UUID; _id UUID;
        _res JSONB; _title TEXT; _body TEXT; _enrolled INTEGER := 0; _sent INTEGER := 0; _exited INTEGER := 0;
        _budget INTEGER := GREATEST(COALESCE(_limit, 0), 0); _steps INTEGER := GREATEST(COALESCE(_limit, 0), 0);
BEGIN
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
  IF COALESCE(_held, true) THEN
    RETURN jsonb_build_object('held', true, 'enrolled', 0, 'sent', 0, 'exited', 0);
  END IF;

  FOR _j IN SELECT * FROM public.cc_journeys
             WHERE trigger = 'office_report_published' AND status = 'approved' AND NOT system LOOP
    -- السحب: تقارير نُشرت بعد اعتماد هذه النسخة وفي الأيام الأربعة عشر الأخيرة، والكفالات
    -- النشطة التي لم تنتهِ الآن في بلد التقرير. الكفالة المنتهية قبل السحب لا تدخل.
    FOR _d IN
      SELECT * FROM (
      SELECT DISTINCT ON (r.id, s.sponsor_id) r.id AS report_id, s.id AS sponsorship_id, s.sponsor_id,
             r.published_at
        FROM public.office_reports r
        JOIN public.offices f ON f.id = r.office_id
        JOIN public.orphans o ON o.country_code = f.country_code
        JOIN public.sponsorships s ON s.orphan_id = o.id
       WHERE r.status = 'published' AND r.published_at >= _j.approved_at
         AND r.published_at > now() - interval '14 days'
         AND public.cc_journey_sponsorship_live(s.id)
         AND NOT EXISTS (SELECT 1 FROM public.cc_journey_enrollments e
                          JOIN public.cc_contacts c ON c.id = e.contact_id
                         WHERE e.journey_key = _j.key AND e.entity = 'office_report'
                           AND e.entity_id = r.id AND c.user_id = s.sponsor_id)
       ORDER BY r.id, s.sponsor_id, s.created_at) q
       ORDER BY q.published_at, q.report_id, q.sponsor_id
    LOOP
      -- سقف واحد عبر كل الرحلات في التشغيل، والأقدم نشراً أولاً (الترتيب أدناه).
      EXIT WHEN _budget <= 0;
      _contact := public.cc_member_contact(_d.sponsor_id);
      CONTINUE WHEN _contact IS NULL;
      SELECT * INTO _s FROM public.cc_journey_steps WHERE journey_id = _j.id AND step_no = 1;
      INSERT INTO public.cc_journey_enrollments
        (journey_key, journey_id, entity, entity_id, contact_id, sponsorship_id, next_at)
      VALUES (_j.key, _j.id, 'office_report', _d.report_id, _contact, _d.sponsorship_id,
              now() + make_interval(hours => _s.wait_hours))
      ON CONFLICT (journey_key, entity, entity_id, contact_id) DO NOTHING
      RETURNING id INTO _id;
      IF _id IS NOT NULL THEN
        PERFORM public.cc_journey_event(_id, 'enrolled', NULL, 'report_published');
        _enrolled := _enrolled + 1; _budget := _budget - 1;
      END IF;
      _id := NULL;
    END LOOP;

    -- الخطوات المستحقة.
    FOR _e IN
      SELECT e.*, f.country_code
        FROM public.cc_journey_enrollments e
        JOIN public.office_reports r ON r.id = e.entity_id
        JOIN public.offices f ON f.id = r.office_id
       WHERE e.journey_key = _j.key AND e.state = 'active' AND e.next_at <= now()
       ORDER BY e.next_at
       LIMIT GREATEST(_steps, 0)
       FOR UPDATE OF e SKIP LOCKED
    LOOP
      _steps := _steps - 1;
      IF NOT public.cc_journey_sponsorship_live(_e.sponsorship_id) THEN
        PERFORM public.cc_journey_end(_e.id, 'exited', 'sponsorship_ended');
        _exited := _exited + 1; CONTINUE;
      END IF;
      SELECT * INTO _s FROM public.cc_journey_steps WHERE journey_id = _e.journey_id AND step_no = _e.step + 1;
      IF NOT FOUND THEN
        PERFORM public.cc_journey_end(_e.id, 'completed', 'done'); CONTINUE;
      END IF;
      _t := public.cc_template_approved(_s.template_key);
      IF _t.id IS NULL OR _t.purpose <> _j.purpose THEN
        PERFORM public.cc_journey_end(_e.id, 'exited', 'template_unavailable');
        _exited := _exited + 1; CONTINUE;
      END IF;
      SELECT r.title, r.body INTO _title, _body FROM public.cc_journey_render(_t, _e.country_code) r;
      BEGIN
        _res := public.cc_enqueue(_e.contact_id, _j.purpose, 'report_published', _title, _body,
                                  '/dashboard', 'office_report', _e.entity_id, 'email', _t.min_level, NULL,
                                  'journey:' || _j.key || ':' || _e.entity_id || ':' || _s.key);
      EXCEPTION WHEN SQLSTATE 'P0002' OR SQLSTATE '22023' OR SQLSTATE '42501' THEN
        PERFORM public.cc_journey_event(_e.id, 'step', _s.key, 'refused');
        PERFORM public.cc_journey_end(_e.id, 'exited', 'refused');
        _exited := _exited + 1; CONTINUE;
      END;
      PERFORM public.cc_journey_event(_e.id, 'step', _s.key, _res->>'state', NULLIF(_res->>'id', '')::uuid);
      _sent := _sent + 1;
      SELECT * INTO _nx FROM public.cc_journey_steps WHERE journey_id = _e.journey_id AND step_no = _e.step + 2;
      IF FOUND THEN
        UPDATE public.cc_journey_enrollments
           SET step = step + 1, last_step = _s.key, next_at = now() + make_interval(hours => _nx.wait_hours),
               updated_at = now()
         WHERE id = _e.id;
      ELSE
        UPDATE public.cc_journey_enrollments SET step = step + 1, last_step = _s.key, updated_at = now()
         WHERE id = _e.id;
        PERFORM public.cc_journey_end(_e.id, 'completed', 'done');
      END IF;
      _nx := NULL;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('held', false, 'enrolled', _enrolled, 'sent', _sent, 'exited', _exited);
END $$;
REVOKE ALL ON FUNCTION public.cc_journey_run_reports(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_journey_run_reports(INTEGER) TO service_role;

-- النداء الواحد من المطابقة: رحلتا النظام بسلوكهما، ثم رحلات المدير وفشلها لا يوقف غيرها.
CREATE OR REPLACE FUNCTION public.cc_journeys_tick(_limit INTEGER DEFAULT 200)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _followups INTEGER; _guest JSONB; _reports JSONB;
BEGIN
  _followups := public.send_due_exit_followups();
  _guest := public.cc_journey_run_guest(_limit);
  BEGIN
    _reports := public.cc_journey_run_reports(_limit);
  EXCEPTION WHEN OTHERS THEN
    _reports := jsonb_build_object('error', SQLSTATE);
  END;
  RETURN jsonb_build_object('followups', _followups,
    'monthly', COALESCE((_guest->>'monthly')::int, 0),
    'reminders', COALESCE((_guest->>'reminders')::int, 0),
    'reports', _reports);
END $$;
REVOKE ALL ON FUNCTION public.cc_journeys_tick(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cc_journeys_tick(INTEGER) TO service_role;

-- ---------------------------------------------------------------------
-- ٧) التأليف بالعينين (للمدير وحده، وكل خطوة في cc_audit)
-- ---------------------------------------------------------------------
-- _steps: [{"key":"first","wait_hours":0,"template_key":"impact_report"}, …]
CREATE OR REPLACE FUNCTION public.cc_journey_check(_key TEXT, _trigger TEXT, _name_ar TEXT, _name_en TEXT, _steps JSONB)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _s JSONB; _n INTEGER;
BEGIN
  IF _key IS NULL OR _key !~ '^[a-z][a-z0-9_]{2,40}$' THEN RETURN 'bad_key'; END IF;
  IF EXISTS (SELECT 1 FROM public.cc_journeys WHERE key = _key AND system) THEN RETURN 'system_journey'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_journey_triggers WHERE key = _trigger AND NOT system) THEN
    RETURN 'bad_trigger';
  END IF;
  IF length(btrim(COALESCE(_name_ar, ''))) NOT BETWEEN 2 AND 120
     OR length(btrim(COALESCE(_name_en, ''))) NOT BETWEEN 2 AND 120 THEN RETURN 'bad_text'; END IF;
  IF jsonb_typeof(_steps) IS DISTINCT FROM 'array' THEN RETURN 'bad_steps'; END IF;
  _n := jsonb_array_length(_steps);
  IF _n NOT BETWEEN 1 AND 5 THEN RETURN 'bad_steps'; END IF;
  IF (SELECT count(DISTINCT s->>'key') FROM jsonb_array_elements(_steps) s) <> _n THEN RETURN 'bad_steps'; END IF;
  FOR _s IN SELECT * FROM jsonb_array_elements(_steps) LOOP
    IF COALESCE(_s->>'key', '') !~ '^[a-z][a-z0-9_]{1,40}$'
       OR jsonb_typeof(_s->'wait_hours') IS DISTINCT FROM 'number'
       OR (_s->>'wait_hours')::numeric NOT BETWEEN 0 AND 2160
       OR (_s->>'wait_hours')::numeric <> trunc((_s->>'wait_hours')::numeric)
       OR COALESCE(_s->>'template_key', '') !~ '^[a-z][a-z0-9_]{2,40}$' THEN
      RETURN 'bad_steps';
    END IF;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.cc_journey_check(TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_journey_save(_key TEXT, _trigger TEXT, _name_ar TEXT, _name_en TEXT, _steps JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _me UUID := auth.uid(); _last public.cc_journeys; _e TEXT; _id UUID; _ver INTEGER; _purpose TEXT;
        _s JSONB; _i INTEGER := 0;
BEGIN
  PERFORM public.cc_tpl_admin();
  _e := public.cc_journey_check(_key, _trigger, _name_ar, _name_en, _steps);
  IF _e IS NOT NULL THEN RAISE EXCEPTION '%', _e USING ERRCODE = '22023'; END IF;
  SELECT purpose INTO _purpose FROM public.cc_journey_triggers WHERE key = _trigger;
  PERFORM pg_advisory_xact_lock(hashtext('cc_journey:' || _key));
  SELECT * INTO _last FROM public.cc_journeys WHERE key = _key ORDER BY version DESC LIMIT 1 FOR UPDATE;

  IF FOUND AND _last.status IN ('draft','in_review') THEN
    UPDATE public.cc_journeys SET status = 'draft', submitted_by = NULL, submitted_at = NULL,
      submitted_hash = NULL WHERE id = _last.id;
    DELETE FROM public.cc_journey_steps WHERE journey_id = _last.id;
    UPDATE public.cc_journeys SET trigger = _trigger, purpose = _purpose,
      name_ar = btrim(_name_ar), name_en = btrim(_name_en),
      editors = CASE WHEN _me = ANY (editors) THEN editors ELSE editors || _me END
    WHERE id = _last.id RETURNING id, version INTO _id, _ver;
  ELSE
    IF FOUND AND _last.status = 'approved' THEN
      UPDATE public.cc_journeys SET status = 'void', voided_at = now() WHERE id = _last.id;
      PERFORM public.cc_log('journey_void', NULL, jsonb_build_object('key', _key,
        'version', _last.version, 'by_edit', true));
    END IF;
    INSERT INTO public.cc_journeys (key, version, trigger, purpose, name_ar, name_en, created_by, editors)
    VALUES (_key, COALESCE(_last.version, 0) + 1, _trigger, _purpose, btrim(_name_ar), btrim(_name_en),
            COALESCE(_last.created_by, _me),
            CASE WHEN _last.id IS NULL THEN ARRAY[_me]
                 WHEN _me = ANY (_last.editors) THEN _last.editors ELSE _last.editors || _me END)
    RETURNING id, version INTO _id, _ver;
  END IF;
  FOR _s IN SELECT * FROM jsonb_array_elements(_steps) LOOP
    _i := _i + 1;
    INSERT INTO public.cc_journey_steps (journey_id, step_no, key, wait_hours, template_key)
    VALUES (_id, _i, _s->>'key', (_s->>'wait_hours')::int, _s->>'template_key');
  END LOOP;
  UPDATE public.cc_journeys SET content_hash = public.cc_journey_hash(_id) WHERE id = _id;
  PERFORM public.cc_log('journey_save', NULL, jsonb_build_object('key', _key, 'version', _ver));
  RETURN jsonb_build_object('id', _id, 'key', _key, 'version', _ver, 'status', 'draft');
END $$;
REVOKE ALL ON FUNCTION public.cc_journey_save(TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_journey_save(TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_journey_row(_id UUID)
RETURNS public.cc_journeys LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _j public.cc_journeys;
BEGIN
  SELECT * INTO _j FROM public.cc_journeys WHERE id = _id AND NOT system FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  RETURN _j;
END $$;
REVOKE ALL ON FUNCTION public.cc_journey_row(UUID) FROM PUBLIC, anon, authenticated;

-- كل خطوة تحتاج قالباً معتمداً الآن، بغرض الرحلة، ومتغيّره الوحيد الممكن countryName.
CREATE OR REPLACE FUNCTION public.cc_journey_templates_ok(_j public.cc_journeys)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _s public.cc_journey_steps; _t public.cc_campaign_templates;
BEGIN
  FOR _s IN SELECT * FROM public.cc_journey_steps WHERE journey_id = _j.id ORDER BY step_no LOOP
    _t := public.cc_template_approved(_s.template_key);
    IF _t.id IS NULL THEN RETURN 'template_not_approved'; END IF;
    IF _t.purpose <> _j.purpose THEN RETURN 'template_purpose'; END IF;
    IF NOT (_t.vars <@ ARRAY['countryName']::text[]) THEN RETURN 'template_vars'; END IF;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.cc_journey_templates_ok(public.cc_journeys) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cc_journey_submit(_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _j public.cc_journeys; _e TEXT;
BEGIN
  PERFORM public.cc_tpl_admin();
  _j := public.cc_journey_row(_id);
  IF _j.status <> 'draft' THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  _e := public.cc_journey_templates_ok(_j);
  IF _e IS NOT NULL THEN RAISE EXCEPTION '%', _e USING ERRCODE = '22023'; END IF;
  UPDATE public.cc_journeys SET status = 'in_review', submitted_by = auth.uid(), submitted_at = now(),
    submitted_hash = content_hash, review_note = NULL
  WHERE id = _j.id;
  PERFORM public.cc_log('journey_submit', NULL, jsonb_build_object('key', _j.key, 'version', _j.version));
  RETURN jsonb_build_object('id', _j.id, 'status', 'in_review', 'content_hash', _j.content_hash);
END $$;
REVOKE ALL ON FUNCTION public.cc_journey_submit(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_journey_submit(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_journey_approve(_id UUID, _hash TEXT, _ethics_ack BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _me UUID := auth.uid(); _j public.cc_journeys; _e TEXT;
BEGIN
  PERFORM public.cc_tpl_admin();
  _j := public.cc_journey_row(_id);
  IF _j.status <> 'in_review' THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  IF _me = _j.created_by OR _me = ANY (_j.editors) OR _me = _j.submitted_by THEN
    RAISE EXCEPTION 'four_eyes' USING ERRCODE = '42501';
  END IF;
  IF _hash IS DISTINCT FROM _j.content_hash OR public.cc_journey_hash(_j.id) <> _j.content_hash THEN
    RAISE EXCEPTION 'stale' USING ERRCODE = '40001';
  END IF;
  IF _ethics_ack IS NOT TRUE THEN RAISE EXCEPTION 'ethics_ack_required' USING ERRCODE = '22023'; END IF;
  _e := public.cc_journey_templates_ok(_j);
  IF _e IS NOT NULL THEN RAISE EXCEPTION '%', _e USING ERRCODE = '22023'; END IF;
  UPDATE public.cc_journeys SET status = 'approved', approved_by = _me, approved_at = now(), ethics_ack = true
   WHERE id = _j.id;
  PERFORM public.cc_log('journey_approve', NULL, jsonb_build_object('key', _j.key,
    'version', _j.version, 'content_hash', _j.content_hash));
  RETURN jsonb_build_object('id', _j.id, 'status', 'approved');
END $$;
REVOKE ALL ON FUNCTION public.cc_journey_approve(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_journey_approve(UUID, TEXT, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.cc_journey_return(_id UUID, _note TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _j public.cc_journeys;
BEGIN
  PERFORM public.cc_tpl_admin();
  IF length(btrim(COALESCE(_note, ''))) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'note_required' USING ERRCODE = '22023';
  END IF;
  _j := public.cc_journey_row(_id);
  IF _j.status <> 'in_review' THEN RAISE EXCEPTION 'bad_state' USING ERRCODE = '55000'; END IF;
  UPDATE public.cc_journeys SET status = 'draft', submitted_by = NULL, submitted_at = NULL,
    submitted_hash = NULL, review_note = btrim(_note)
  WHERE id = _j.id;
  PERFORM public.cc_log('journey_return', NULL, jsonb_build_object('key', _j.key, 'version', _j.version));
  RETURN jsonb_build_object('id', _j.id, 'status', 'draft');
END $$;
REVOKE ALL ON FUNCTION public.cc_journey_return(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_journey_return(UUID, TEXT) TO authenticated;

-- القائمة: النسخ وخطواتها وأعداد الالتحاق بالحالة. أعداد فقط، بلا جهات.
CREATE OR REPLACE FUNCTION public.cc_journey_list()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _me UUID := auth.uid();
BEGIN
  PERFORM public.cc_tpl_admin();
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', j.id, 'key', j.key, 'version', j.version, 'trigger', j.trigger, 'purpose', j.purpose,
      'system', j.system, 'name_ar', j.name_ar, 'name_en', j.name_en, 'status', j.status,
      'content_hash', j.content_hash, 'review_note', j.review_note, 'approved_at', j.approved_at,
      'voided_at', j.voided_at, 'updated_at', j.updated_at,
      'i_edited', (_me = j.created_by OR _me = ANY (j.editors) OR _me IS NOT DISTINCT FROM j.submitted_by),
      'steps', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', s.key, 'wait_hours', s.wait_hours,
                  'template_key', s.template_key, 'note', s.note) ORDER BY s.step_no)
                FROM public.cc_journey_steps s WHERE s.journey_id = j.id), '[]'::jsonb),
      'counts', jsonb_build_object(
        'active', (SELECT count(*) FROM public.cc_journey_enrollments e WHERE e.journey_id = j.id AND e.state = 'active'),
        'completed', (SELECT count(*) FROM public.cc_journey_enrollments e WHERE e.journey_id = j.id AND e.state = 'completed'),
        'exited', (SELECT count(*) FROM public.cc_journey_enrollments e WHERE e.journey_id = j.id AND e.state = 'exited')))
      ORDER BY j.system DESC, j.key, j.version DESC)
    FROM (SELECT * FROM public.cc_journeys ORDER BY updated_at DESC LIMIT 200) j), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.cc_journey_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cc_journey_list() TO authenticated;
