-- =====================================================================
-- ما نوقفه لا يُعرف ممّن لا ينبغي أن يعرفه — إثبات (20261230120000)
-- =====================================================================
-- ١) صاحب الجهة والوليّ وفريق الدولة يقرؤون الحروف نفسها لكفالةٍ جارية وكفالةٍ أوقفنا
-- تحصيلها: كلّ جدولٍ يملكون قراءته، وكلّ دالّةٍ تُنادى بلا مُعامل أو بمعرّف الطفل أو
-- كفالته أو جهته أو دولته أو شريحته أو جهة تواصل كافله (`fixtures/reads.sql`).
-- ٢) المدير العادي يقرأ الحروف نفسها لملفٍّ جُمّد للمراجعة وملفٍّ جُمّد لحماية طفل.
-- ٣) وإيقاف الخصم (20261230300000) في كلّ أطواره بدوالّه نفسها، ومنها قائمة «من ليس في التحويل».
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('c1a00000-0000-4000-8000-000000000001', 'sp-admin@example.test', '{}'::jsonb),
  ('c1a00000-0000-4000-8000-000000000002', 'sp-sponsor@example.test', '{}'::jsonb),
  ('c1a00000-0000-4000-8000-000000000003', 'sp-owner@example.test', '{"role":"care_org"}'::jsonb),
  ('c1a00000-0000-4000-8000-000000000004', 'sp-guardian@example.test', '{}'::jsonb),
  ('c1a00000-0000-4000-8000-000000000005', 'sp-supervisor@example.test', '{}'::jsonb),
  ('c1a00000-0000-4000-8000-000000000006', 'sp-entry@example.test', '{}'::jsonb),
  ('c1a00000-0000-4000-8000-000000000007', 'sp-viewer@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('c1a00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.country_staff (user_id, country_code, role) VALUES
  ('c1a00000-0000-4000-8000-000000000005', 'SD', 'supervisor'),
  ('c1a00000-0000-4000-8000-000000000006', 'SD', 'data_entry'),
  ('c1a00000-0000-4000-8000-000000000007', 'SD', 'viewer');
INSERT INTO public.care_organizations (id, owner_id, name, status, country_code)
VALUES ('c1a10000-0000-4000-8000-000000000001', 'c1a00000-0000-4000-8000-000000000003', 'دار الاختبار', 'approved', 'SD');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, org_id, guardian_id, created_by,
                            country, country_code, status, approved_at, updated_at)
VALUES ('c1a20000-0000-4000-8000-000000000001', 'SPV-1', 'نورة', 200, 'EUR',
        'c1a10000-0000-4000-8000-000000000001', 'c1a00000-0000-4000-8000-000000000004',
        'c1a00000-0000-4000-8000-000000000003', 'السودان', 'SD', 'approved', now(), now() - interval '40 days'),
       ('c1a20000-0000-4000-8000-000000000002', 'SPV-2', 'هدى', 200, 'EUR',
        'c1a10000-0000-4000-8000-000000000001', 'c1a00000-0000-4000-8000-000000000004',
        'c1a00000-0000-4000-8000-000000000003', 'السودان', 'SD', 'under_review', NULL, now() - interval '40 days');
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider,
                                 provider_subscription_id, started_at)
VALUES ('c1a30000-0000-4000-8000-000000000001', 'c1a00000-0000-4000-8000-000000000002',
        'c1a20000-0000-4000-8000-000000000001', 80, 'EUR', 'active', 'creem', 'sub_spv_1', now() - interval '20 days');
INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider,
                                         provider_payment_id, paid_at)
VALUES ('c1a30000-0000-4000-8000-000000000001', 'c1a00000-0000-4000-8000-000000000002',
        80, 'EUR', 'paid', 'creem', 'ord_spv_1', now() - interval '20 days');
-- تحويلٌ مسجَّل للجهة ليس فيه هذا الطفل: اسمه في قائمة «من ليس في التحويل»، قبل الإيقاف وبعده.
SELECT pg_temp.tf_sent(pg_temp.tf_paid('c1a20000-0000-4000-8000-000000000002', 60, 'EUR', current_date - 20)) IS NOT NULL AS sent;
-- مُشغِّل `updated_at` يكتب وقت المعاملة، وهو واحدٌ فيها: تاريخٌ أقدم يكشف أيّ كتابةٍ على الصفّ.
ALTER TABLE public.orphans DISABLE TRIGGER USER;
UPDATE public.orphans SET updated_at = now() - interval '40 days'
 WHERE id::text LIKE 'c1a20000%';
ALTER TABLE public.orphans ENABLE TRIGGER USER;

-- ومركز التواصل: خمسة كفلاء بلدهم السودان من عطاءٍ عامّ، وشريحةٌ محفوظة على «عدد الكفالات النشطة».
-- خمسةٌ لأنّ ما دونها محجوبٌ عن الفريق: فإيقاف واحدةٍ يُنزل العدد إلى أربعة فيُحجب، وذلك وحده خبر.
INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
SELECT ('c1a00000-0000-4000-8000-0000000000' || n)::uuid, 'sp-donor' || n || '@example.test', now(), '{}'::jsonb
  FROM generate_series(11, 14) n;
UPDATE auth.users SET email_confirmed_at = now() WHERE id = 'c1a00000-0000-4000-8000-000000000002';
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, org_id, created_by, country, country_code,
                            status, approved_at)
SELECT ('c1a20000-0000-4000-8000-0000000000' || n)::uuid, 'SPV-' || n, 'طفل ' || n, 200, 'EUR',
       'c1a10000-0000-4000-8000-000000000001', 'c1a00000-0000-4000-8000-000000000003', 'السودان', 'SD', 'approved', now()
  FROM generate_series(11, 14) n;
INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, started_at)
SELECT ('c1a00000-0000-4000-8000-0000000000' || n)::uuid, ('c1a20000-0000-4000-8000-0000000000' || n)::uuid,
       80, 'EUR', 'active', now() - interval '20 days' FROM generate_series(11, 14) n;
ALTER TABLE public.support_pledges DISABLE TRIGGER trg_guard_pledge_currency;
-- أقدم من المعاملة، ككلّ خبرٍ قبلها: وقتٌ واحد لسطرين في «سجلّ الجهة» يجعل ترتيبهما بالصدفة.
INSERT INTO public.support_pledges (supporter_id, kind, target_type, country_code, amount, currency, status, created_at)
SELECT s.sponsor_id, 'qualification', 'country', 'SD', 30, 'EUR', 'fulfilled', now() - interval '3 days' FROM public.sponsorships s
 WHERE s.sponsor_id::text LIKE 'c1a00000%';
ALTER TABLE public.support_pledges ENABLE TRIGGER trg_guard_pledge_currency;
INSERT INTO public.cc_segments (id, name_ar, purpose, rules, country_scope, min_level, owner)
VALUES ('c1a40000-0000-4000-8000-000000000001', 'كفلاء جارون', 'service',
        '{"match":"all","conditions":[{"attr":"active_sponsorships","op":"gte","value":1}]}', ARRAY['SD'], 'anonymous',
        'c1a00000-0000-4000-8000-000000000005');
UPDATE public.notifications n SET created_at = now() - make_interval(days => 5, mins => x.i::int)
  FROM (SELECT id, row_number() OVER (ORDER BY kind, id) AS i FROM public.notifications) x WHERE x.id = n.id;
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
-- وتحويلٌ مسجَّل ليس فيه «نورة»: اسمها في «ليسوا في هذا التحويل»، ولا يختفي بالإيقاف.
SET LOCAL session_replication_role = replica;
INSERT INTO public.transfer_batches (id, setting_id, org_id, country_code, currency, month, batch_no, status, total, lines_hash,
    prepared_by, editors, submitted_by, submitted_at, authorised_by, authorised_at, bank_ref, bank_amount, transferred_on, recorded_at)
VALUES ('c1a50000-0000-4000-8000-000000000001', gen_random_uuid(), 'c1a10000-0000-4000-8000-000000000001', 'SD', 'EUR',
        date_trunc('month', now())::date, 'TB-SPV-1', 'recorded', 80, 'x', 'c1a00000-0000-4000-8000-000000000006',
        ARRAY['c1a00000-0000-4000-8000-000000000006'::uuid], 'c1a00000-0000-4000-8000-000000000006', now(),
        'c1a00000-0000-4000-8000-000000000001', now(), 'SPV-REF', 80, now()::date, now());
SET LOCAL session_replication_role = origin;

\ir fixtures/reads.sql
INSERT INTO reads_with VALUES
  ('uuid', 'c1a20000-0000-4000-8000-000000000001'), ('uuid', 'c1a30000-0000-4000-8000-000000000001'),
  ('uuid', 'c1a10000-0000-4000-8000-000000000001'), ('uuid', 'c1a40000-0000-4000-8000-000000000001'),
  ('text', 'SD'), ('text', 'open'), ('text', 'SPV-1'),
  ('text,text', 'NULL, ''SD'''), ('text,text', '''SPV'', ''SD'''),
  ('uuid,text', '''c1a20000-0000-4000-8000-000000000001''::uuid, ''EUR'''),
  ('text,uuid', '''orphan'', ''c1a20000-0000-4000-8000-000000000001''::uuid'),
  -- العيّنة خمسة أسماء مقنّعة بترتيبٍ عشوائيّ: تُطرح، وتُقارَن الأعداد.
  ('call', 'public.cc_segment_preview(''c1a40000-0000-4000-8000-000000000001'') - ''sample''');
INSERT INTO reads_with SELECT 'uuid', id::text FROM public.cc_contacts WHERE user_id = 'c1a00000-0000-4000-8000-000000000002';
CREATE FUNCTION pg_temp.u(_n INT) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT ('c1a00000-0000-4000-8000-00000000000' || _n)::uuid $$;
-- حدثٌ عاديّ على عطاء الكافل: يُعيد حساب مرحلة جهته.
CREATE FUNCTION pg_temp.gift_event() RETURNS void LANGUAGE sql AS $$
  UPDATE public.support_pledges SET status = 'active' WHERE supporter_id = 'c1a00000-0000-4000-8000-000000000002';
  UPDATE public.support_pledges SET status = 'fulfilled' WHERE supporter_id = 'c1a00000-0000-4000-8000-000000000002'
$$;

DO $$
DECLARE _who RECORD; _one jsonb; _two jsonb; _held jsonb; _diff TEXT; _keys INT;
BEGIN
  PERFORM pg_temp.gift_event();
  FOR _who IN SELECT * FROM (VALUES (3, 'aal1', 'صاحب الجهة'), (4, 'aal1', 'الوليّ'), (5, 'aal2', 'مشرف الدولة'),
                                    (6, 'aal1', 'مُدخل البيانات'), (7, 'aal1', 'المطّلع')) v(n, aal, label) LOOP
    _one := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
    _two := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
    BEGIN
      -- كما يكتبها حدث المزوّد أو إيقافنا نحن: موقوفة بلا موعد عودة.
      UPDATE public.sponsorships SET status = 'paused', paused_until = NULL
       WHERE id = 'c1a30000-0000-4000-8000-000000000001';
      PERFORM pg_temp.gift_event();
      _held := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
      RAISE EXCEPTION USING ERRCODE = 'ZZ002', MESSAGE = 'undo';
    EXCEPTION WHEN SQLSTATE 'ZZ002' THEN NULL;
    END;
    _diff := pg_temp.reads_differ(_one, _two, _held);
    SELECT count(*) INTO _keys FROM jsonb_object_keys(_one) k WHERE _one->k = _two->k;
    IF _diff IS NOT NULL THEN
      RAISE EXCEPTION E'FAIL — % يعرف أنّ التحصيل أُوقف من:\n%', _who.label, _diff;
    END IF;
    -- المقارنة لا تُثبت شيئاً إن كانت فارغة: ما تعرضه شاشته حاضرٌ فيها وثابت.
    IF _keys < 300 OR NOT (_one->k_must = _two->k_must) OR (_one->>k_must) NOT LIKE '%SPV-1%'
       FROM (SELECT CASE _who.n WHEN 3 THEN 'org_orphans() <- ' WHEN 4 THEN 'guardian_children_overview() <- '
                    ELSE 'admin_child_overview(uuid) <- ''c1a20000-0000-4000-8000-000000000001''::uuid' END AS k_must) m THEN
      RAISE EXCEPTION 'FAIL — المقارنة لم تقرأ شاشة % (% قراءة)', _who.label, _keys;
    END IF;
    -- والجهة تقرأ من ليس في التحويل بالاسم، والمشرف والمطّلع عدد الشريحة ومرحلة الكافل: حاضرةٌ في المقارنة.
    IF (_who.n = 3 AND (_one->>'org_transfer_batches() <- ') NOT LIKE '%"not_in": [%نورة%')
       OR (_who.n IN (5, 7) AND ((_one->>'public.cc_segment_preview(''c1a40000-0000-4000-8000-000000000001'') - ''sample''')
             NOT LIKE '%"matched": 5%' OR (_one->>'cc_contact_search(text,text,text,integer) <- ') NOT LIKE '%"lifecycle": "active"%')) THEN
      RAISE EXCEPTION 'FAIL — عتاد مركز التواصل والتحويل لم يظهر لـ%', _who.label;
    END IF;
    IF (_one->>'table sponsorships') IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL — % يقرأ صفوف الكفالات مباشرة', _who.label;
    END IF;
    RAISE NOTICE 'PASS — % يقرأ الحروف نفسها لكفالةٍ جارية وموقوفة (% قراءة)', _who.label, _keys;
  END LOOP;

  -- والميزان يعمل: الكافل نفسه يرى الفرق، والإدارة تراه.
  _one := pg_temp.reads(pg_temp.u(2), 'aal1');
  UPDATE public.sponsorships SET status = 'paused', paused_until = NULL
   WHERE id = 'c1a30000-0000-4000-8000-000000000001';
  _held := pg_temp.reads(pg_temp.u(2), 'aal1');
  IF _one->'table sponsorships' = _held->'table sponsorships' THEN
    RAISE EXCEPTION 'FAIL — الكافل لا يرى إيقاف كفالته';
  END IF;
  _held := pg_temp.reads(pg_temp.u(1), 'aal2');
  IF (_held->>('admin_child_overview(uuid) <- ''c1a20000-0000-4000-8000-000000000001''::uuid')) NOT LIKE '%"paused": 1%' THEN
    RAISE EXCEPTION 'FAIL — الإدارة لا ترى الموقوفة باسمها';
  END IF;
  RAISE NOTICE 'PASS — الكافل والإدارة وحدهما يريان الإيقاف';
END $$;

-- إيقافٌ بدوالّه: طُلب، ورفضه المزوّد، وأُوقف، وخُصم بالخطأ، ورُفع الحجز، ثم تابع الكافل. ستّة أطوارٍ لا يعرف
-- واحداً منها غيرُ الكافل والإدارة. الحجز على الدفعة: حجزُ الطفل كلّه يقرؤه فريق الدولة بحقّ. وبعد
-- الخصم الخطأ يُقارَن بكفالةٍ جارية خُصم شهرها: فريق الدولة يعدّ دفعاته أيّاً كان مآلها.
CREATE FUNCTION pg_temp.answer(_result TEXT) RETURNS void LANGUAGE sql AS $$
  SELECT public.mark_charge_pause_result(d.stop_id, 'pause', _result, 'HTTP 503') FROM public.charge_pauses_due() d $$;
DO $$
DECLARE _who RECORD; _step RECORD; _one jsonb; _two jsonb; _paid jsonb; _now jsonb; _diff TEXT; _s UUID := 'c1a30000-0000-4000-8000-000000000001';
        _p UUID; _seen TEXT; _states TEXT := ''; _c UUID;
        _charge TEXT := format('SELECT public.record_provider_charge(%L, ''creem'', ''ev_q'', ''ord_q'', NULL, ''sub_spv_1'', 80, ''EUR'', now())', _s);
BEGIN
  UPDATE public.sponsorships SET status = 'active' WHERE id = _s;
  INSERT INTO public.sponsorship_billing (sponsorship_id, provider, next_charge_on) VALUES (_s, 'creem', now() + interval '1 day');
  SELECT id INTO _p FROM public.sponsorship_payments WHERE sponsorship_id = _s;
  FOR _who IN SELECT * FROM (VALUES (3, 'aal1', 'صاحب الجهة'), (4, 'aal1', 'الوليّ'), (5, 'aal2', 'مشرف الدولة'),
                                    (6, 'aal1', 'مُدخل البيانات'), (7, 'aal1', 'المطّلع')) v(n, aal, label) LOOP
    -- وعند آخرهم كتم الكافل بريد الدفعات: يصله خبر الخطأ، ويقرأ المطّلع سطراً مكتوماً كسابقه.
    IF _who.n = 7 THEN
      INSERT INTO public.notification_prefs (user_id, muted_kinds) VALUES (pg_temp.u(2), '{payment_succeeded}')
      ON CONFLICT (user_id) DO UPDATE SET muted_kinds = EXCLUDED.muted_kinds;
    END IF;
    _one := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
    _two := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
    IF _who.n = 3 AND (_one->>'org_transfer_batches() <- ') NOT LIKE '%"not_in": [%نورة%' THEN
      RAISE EXCEPTION 'FAIL — المقارنة لا تقرأ قائمة «من ليس في التحويل»: %', _one->>'org_transfer_batches() <- ';
    END IF;
    BEGIN
      EXECUTE _charge;
      _paid := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
      RAISE EXCEPTION USING ERRCODE = 'ZZ004', MESSAGE = 'undo';
    EXCEPTION WHEN SQLSTATE 'ZZ004' THEN NULL;
    END;
    BEGIN
      INSERT INTO public.transfer_exclusions (payment_id, reason, note, created_by) VALUES (_p, 'amount', 'سببٌ لا يُعرض', 'c1a00000-0000-4000-8000-000000000001');
      FOR _step IN SELECT * FROM (VALUES
          (1, 'طُلب', 'SELECT public.transfer_charge_stop_tick()'),
          (2, 'رُفض ثلاثاً', 'SELECT pg_temp.answer(''error''), pg_temp.answer(''error''), pg_temp.answer(''error'')'),
          (3, 'أُوقف', 'SELECT pg_temp.answer(''ok'')'),
          (4, 'خُصم بالخطأ', _charge),
          (5, 'رُفع الحجز', format('WITH x AS (UPDATE public.transfer_exclusions SET lifted_at = now(), lift_reason = ''انتهى'' WHERE payment_id = %L RETURNING 1) SELECT pg_temp.answer(''ok''), count(*) FROM x', _p)),
          (6, 'تابع الكافل', format('SELECT public.transfer_charge_stop_tick(), public.charge_resume_begin(%L, ''c1a00000-0000-4000-8000-000000000002''), '
             || 'public.mark_charge_pause_result((SELECT id FROM public.transfer_charge_stops WHERE sponsorship_id = %L), ''resume'', ''ok'')', _s, _s))) v(n, label, run) ORDER BY n LOOP
        EXECUTE _step.run;
        SELECT _states || state || ' ' INTO _states FROM public.transfer_charge_stops WHERE sponsorship_id = _s AND _who.n = 3;
        _now := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
        IF _step.n = 4 THEN _two := _two || (SELECT jsonb_object_agg(k, _paid->k) FROM jsonb_object_keys(_one) k WHERE _one->k = _two->k); _one := _paid; END IF;
        SELECT string_agg(k || E'\n    قبل: ' || left(COALESCE(_one->>k, 'NULL'), 300)
                            || E'\n    بعد: ' || left(COALESCE(_now->>k, 'NULL'), 300), E'\n') INTO _diff
          FROM jsonb_object_keys(_one) k WHERE _one->k = _two->k AND _now->k IS DISTINCT FROM _one->k;
        IF _diff IS NOT NULL THEN
          RAISE EXCEPTION E'FAIL — % يعرف أنّ الخصم «%» من:\n%', _who.label, _step.label, _diff;
        END IF;
      END LOOP;
      RAISE EXCEPTION USING ERRCODE = 'ZZ004', MESSAGE = 'undo';
    EXCEPTION WHEN SQLSTATE 'ZZ004' THEN NULL;
    END;
    RAISE NOTICE 'PASS — % لا يلاحظ إيقاف الخصم في طورٍ من أطواره', _who.label;
  END LOOP;
  IF _states <> 'stopping stopping stopped stopping stopped restarted ' THEN
    RAISE EXCEPTION 'FAIL — المقارنة لم تمرّ بالأطوار: %', _states;
  END IF;
  -- وجهة التواصل التي يقرؤها فريق دولته: «كافلٌ جارٍ» وإن أُعيد حسابها والكفالة موقوفة.
  SELECT id INTO _c FROM public.cc_contacts WHERE user_id = 'c1a00000-0000-4000-8000-000000000002';
  UPDATE public.sponsorships SET status = 'paused', paused_until = NULL WHERE id = _s;
  PERFORM public.cc_refresh(_c);
  SELECT lifecycle || ' ' || (SELECT active_sponsorships FROM public.cc_segment_facts WHERE contact_id = _c) INTO _seen
    FROM public.cc_contacts WHERE id = _c;
  IF _seen IS DISTINCT FROM 'active 1' THEN RAISE EXCEPTION 'FAIL — جهة التواصل تقول إنّ كفالته توقّفت: %', _seen; END IF;
  UPDATE public.sponsorships SET status = 'active' WHERE id = _s;
  RAISE NOTICE 'PASS — جهة التواصل والشرائح تعدّ الموقوفة جارية';
END $$;

-- ٤) وحجزُ مال الطفل أو جهته يقرؤه غيرُ الإدارة كما يقرأ ملفّاً مجمّداً: القائمة ومرشّحاها وعدّها، والملف، وعدد كلّ
-- حالٍ في الدولة. «موثّق» و«لا يقبل كفالة» معاً لا يجتمعان لغير الحجز.
-- إلا قائمة رفع أخبار الأطفال (`child_update_children`): التجميد يمنع الرفع والحجز لا يمنعه، فخبر الطفل يبقى
-- يصل كافله. هناك يُقرأ المحتجز كغير المحتجز.
DO $$
DECLARE _who RECORD; _one jsonb; _two jsonb; _plain jsonb; _held jsonb; _diff TEXT; _kind TEXT; _news TEXT := 'child_update_children(text,text) <- ''SD''';
        _child UUID := 'c1a20000-0000-4000-8000-000000000001'; _org UUID := 'c1a10000-0000-4000-8000-000000000001';
BEGIN
  INSERT INTO public.orphan_field_observations (orphan_id, field, role, value, observed_at, source)
  SELECT id, 'display_name', 'wamy', to_jsonb(display_name), now(), 'wamy' FROM public.orphans WHERE org_id = _org;
  IF public.golden_trust(_child)->>'state' <> 'verified' THEN RAISE EXCEPTION 'العتاد: ليس موثّقاً: %', public.golden_trust(_child); END IF;
  FOR _who IN SELECT * FROM (VALUES (3, 'aal1', 'صاحب الجهة'), (4, 'aal1', 'الوليّ'), (5, 'aal2', 'مشرف الدولة'),
                                    (6, 'aal1', 'مُدخل البيانات'), (7, 'aal1', 'المطّلع')) v(n, aal, label) LOOP
    _plain := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
    -- المشرف أوسعهم قراءةً: له الحجزان، ولكلّ واحدٍ غيره حجز.
    FOREACH _kind IN ARRAY CASE _who.n WHEN 5 THEN ARRAY['الطفل', 'الجهة'] WHEN 4 THEN ARRAY['الطفل'] WHEN 6 THEN ARRAY['الطفل'] ELSE ARRAY['الجهة'] END LOOP
      BEGIN
        INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by)
        SELECT id, 'سببٌ لا يُعرض', 'documents', pg_temp.u(1) FROM public.orphans WHERE id = _child OR (_kind = 'الجهة' AND org_id = _org);
        _one := pg_temp.reads(pg_temp.u(_who.n), _who.aal); _two := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
        RAISE EXCEPTION USING ERRCODE = 'ZZ005', MESSAGE = 'undo';
      EXCEPTION WHEN SQLSTATE 'ZZ005' THEN NULL; END;
      BEGIN
        INSERT INTO public.transfer_exclusions (orphan_id, org_id, reason, note, created_by)
        VALUES (CASE _kind WHEN 'الطفل' THEN _child END, CASE _kind WHEN 'الجهة' THEN _org END, 'amount', 'سببٌ لا يُعرض', pg_temp.u(1));
        _held := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
        RAISE EXCEPTION USING ERRCODE = 'ZZ005', MESSAGE = 'undo';
      EXCEPTION WHEN SQLSTATE 'ZZ005' THEN NULL; END;
      _diff := pg_temp.reads_differ(_one - _news, _two, _held - _news);
      IF _diff IS NOT NULL THEN RAISE EXCEPTION E'FAIL — % يعرف أنّ مال % محتجز من:\n%', _who.label, _kind, _diff; END IF;
      IF _held->_news IS DISTINCT FROM _plain->_news THEN RAISE EXCEPTION 'FAIL — % يعرف الحجز من قائمة رفع الأخبار: %', _who.label, _held->_news; END IF;
      IF _who.n IN (5, 6, 7) AND ((_held->>format('admin_child_overview(uuid) <- %L::uuid', _child)) NOT LIKE '%"trust": "flagged"%'
           OR (_plain->>format('admin_child_overview(uuid) <- %L::uuid', _child)) NOT LIKE '%"trust": "verified"%') THEN
        RAISE EXCEPTION 'FAIL — العتاد لا يُظهر الحال التي نقارنها';
      END IF;
    END LOOP;
    RAISE NOTICE 'PASS — % يقرأ المال المحتجز كملفٍّ مجمّد', _who.label;
  END LOOP;
END $$;

-- قفل العملة كان يقرأ الكفالات بصلاحية صاحب الملف: بقي قائماً بعد إغلاقها دونه.
DO $$
DECLARE _ok BOOLEAN;
BEGIN
  ALTER TABLE public.sponsorships DISABLE TRIGGER USER;
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status)
  VALUES ('c1a30000-0000-4000-8000-000000000003', 'c1a00000-0000-4000-8000-000000000002',
          'c1a20000-0000-4000-8000-000000000002', 40, 'EUR', 'paused');
  ALTER TABLE public.sponsorships ENABLE TRIGGER USER;
  PERFORM set_config('request.jwt.claims',
    '{"sub":"c1a00000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal1"}', true);
  SET LOCAL ROLE authenticated;
  _ok := false;
  BEGIN
    UPDATE public.orphans SET currency = 'USD' WHERE id = 'c1a20000-0000-4000-8000-000000000002';
  EXCEPTION WHEN insufficient_privilege THEN _ok := SQLERRM LIKE '%currency is fixed%';
  END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — صاحب الجهة غيّر عملة طفلٍ له كفالةٌ قائمة'; END IF;
  -- والسؤال لا يُجيب من لا يدير الملف.
  PERFORM set_config('request.jwt.claims',
    '{"sub":"c1a00000-0000-4000-8000-000000000007","role":"authenticated","aal":"aal1"}', true);
  IF public.orphan_currency_locked('c1a20000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL — من لا يدير الملف يسأل عن كفالاته فيُجاب';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — قفل العملة قائمٌ بلا أن يقرأ صاحب الملف الكفالات';
END $$;

-- تجميد «مراجعة» و«حماية» سواءٌ عند المدير العادي من كلّ باب، ومسؤول الحماية يقرأ الحقيقة.
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('c1a00000-0000-4000-8000-000000000008', 'sp-officer@example.test', '{}'::jsonb);
INSERT INTO public.user_roles (user_id, role) VALUES ('c1a00000-0000-4000-8000-000000000008', 'admin');
INSERT INTO public.cc_safeguarding_officers (user_id, granted_by)
VALUES ('c1a00000-0000-4000-8000-000000000008', 'c1a00000-0000-4000-8000-000000000001');
DO $$
DECLARE _o UUID := 'c1a20000-0000-4000-8000-000000000001'; _r jsonb; _review jsonb; _safe jsonb; _again jsonb;
        _seq BIGINT; _diff TEXT; _code TEXT; _who RECORD; _secret CONSTANT TEXT := 'سرّ التجميد';
        _admin TEXT := '{"sub":"c1a00000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
        _officer TEXT := '{"sub":"c1a00000-0000-4000-8000-000000000008","role":"authenticated","aal":"aal2"}';
BEGIN
  -- سطرٌ من السجلّ القديم كان يحمل السبب نصّاً
  PERFORM public.log_integrity('sec_orphan_frozen', _o, jsonb_build_object('reason', _secret || ' القديم'), 'security');
  SELECT last_value INTO _seq FROM public.integrity_log_id_seq;
  FOR _who IN SELECT * FROM (VALUES (1, 'aal2', 'المدير العادي'), (5, 'aal2', 'مشرف الدولة'), (6, 'aal1', 'مُدخل البيانات'),
                                    (3, 'aal1', 'صاحب الجهة'), (2, 'aal1', 'الكافل')) v(n, aal, label) LOOP
    FOREACH _code IN ARRAY ARRAY['review', 'review', 'safeguarding'] LOOP
      BEGIN
        PERFORM setval('public.integrity_log_id_seq', _seq);
        -- الحماية يجمّد بها المسؤول والمراجعة أيّ مدير: اسمُ من جمّد لا يقول أيّهما.
        PERFORM set_config('request.jwt.claims', CASE _code WHEN 'safeguarding' THEN _officer ELSE _admin END, true);
        _r := public.admin_orphan_freeze(_o, _secret, _code);
        IF (_r->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — لم يُجمَّد: %', _r; END IF;
        _safe := pg_temp.reads(pg_temp.u(_who.n), _who.aal);
        RAISE EXCEPTION USING ERRCODE = 'ZZ003', MESSAGE = 'undo';
      EXCEPTION WHEN SQLSTATE 'ZZ003' THEN NULL;
      END;
      IF _code = 'review' THEN _again := _review; _review := _safe; END IF;
    END LOOP;
    _diff := pg_temp.reads_differ(_review, _again, _safe);
    IF _diff IS NOT NULL THEN
      RAISE EXCEPTION E'FAIL — % يميّز تجميد الحماية من:\n%', _who.label, _diff;
    END IF;
    SELECT string_agg(k, ', ') INTO _diff FROM jsonb_each_text(_safe) e(k, v) WHERE v LIKE '%' || _secret || '%';
    IF _diff IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL — % يقرأ ملاحظة التجميد من %', _who.label, _diff;
    END IF;
    IF _who.n = 1 AND (_safe->'admin_security_switches(uuid) <- ''c1a20000-0000-4000-8000-000000000001''::uuid')::text
                       NOT LIKE '%review%' THEN
      RAISE EXCEPTION 'FAIL — المقارنة لم تقرأ حال التجميد';
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS — تجميد المراجعة والحماية سواءٌ عند المدير وفريق الدولة والجهة والكافل، وملاحظته لا تصلهم';

  -- المدير لا يبدّل تجميداً لا يعرف سببه ولا يرفعه، والجواب واحدٌ في الحالين
  FOREACH _code IN ARRAY ARRAY['review', 'safeguarding'] LOOP
    PERFORM set_config('request.jwt.claims', _admin, true);
    _r := public.admin_orphan_freeze(_o, _secret, _code);
    IF public.admin_orphan_freeze(_o, 'أوراق ناقصة', 'documents')->>'code' IS DISTINCT FROM 'already_frozen'
       OR public.admin_orphan_unfreeze(_o)->>'code' IS DISTINCT FROM 'officer_only'
       OR public.golden_accepts_new_support(_o) THEN
      RAISE EXCEPTION 'FAIL — مديرٌ عادي بدّل تجميد % أو رفعه', _code;
    END IF;
    PERFORM set_config('request.jwt.claims', _officer, true);
    _r := public.admin_security_switches(_o)->'frozen';
    IF _r->>'code' IS DISTINCT FROM _code OR _r->>'reason' IS DISTINCT FROM _secret OR (_r->>'can_lift')::boolean IS NOT TRUE THEN
      RAISE EXCEPTION 'FAIL — المسؤول لا يقرأ حقيقة تجميد %: %', _code, _r;
    END IF;
    _r := public.admin_orphan_unfreeze(_o);
    IF (_r->>'ok')::boolean IS NOT TRUE OR NOT public.golden_accepts_new_support(_o) THEN
      RAISE EXCEPTION 'FAIL — المسؤول لم يرفع تجميد %: %', _code, _r;
    END IF;
  END LOOP;
  -- والمسؤول يقرأ السطر القديم، ويبقى الحقّ في سجلّ الحماية
  SET LOCAL ROLE authenticated;
  IF NOT EXISTS (SELECT 1 FROM public.integrity_log WHERE detail->>'reason' = _secret || ' القديم')
     OR (public.admin_decision_log(_o, 'security')::text) NOT LIKE '%' || _secret || ' القديم%' THEN
    RAISE EXCEPTION 'FAIL — المسؤول لا يقرأ سبب التجميد القديم';
  END IF;
  RESET ROLE;
  IF (SELECT count(*) FROM public.cc_safeguarding_audit
       WHERE subject = _o AND action IN ('freeze', 'unfreeze') AND reason LIKE 'safeguarding%') <> 2 THEN
    RAISE EXCEPTION 'FAIL — تجميد الحماية ورفعه لم يُكتبا بحقيقتهما في سجلّ الحماية';
  END IF;

  -- نقص الأوراق يقرؤه المدير بملاحظته ويرفعه؛ والرمز المجهول مرفوض
  PERFORM set_config('request.jwt.claims', _admin, true);
  IF public.admin_orphan_freeze(_o, 'x', 'hold')->>'code' IS DISTINCT FROM 'bad_code' THEN
    RAISE EXCEPTION 'FAIL — رمزٌ مجهول قُبل';
  END IF;
  _r := public.admin_orphan_freeze(_o, 'شهادة منتهية', 'documents');
  IF (public.admin_security_switches(_o)->'frozen') - 'at'
     IS DISTINCT FROM '{"code":"documents","reason":"شهادة منتهية","can_lift":true}'::jsonb
     OR (public.admin_orphan_unfreeze(_o)->>'ok')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL — تجميد الأوراق لا يقرؤه المدير أو لا يرفعه';
  END IF;
  -- من جمّد ومن رفع: لا يُسمّى لغير المسؤول إلا في الأوراق، لا في سجلّ القرارات ولا في الجدول نفسه، ويقول الصفّ إنّه حُجب.
  PERFORM set_config('request.jwt.claims', replace(_officer, 'aal2', 'aal1'), true);
  PERFORM public.admin_orphan_unfreeze(_o);
  PERFORM set_config('request.jwt.claims', _admin, true);
  SET LOCAL ROLE authenticated;
  -- بترتيب الحروف لا بترتيب لغة الخادم: تختلف من قاعدةٍ لأخرى.
  SELECT string_agg(DISTINCT (x->>'action' || ':' || COALESCE(x->'detail'->>'code', '-') || ':' || (x->>'actor' IS NOT NULL) || ':' || COALESCE(x->'detail'->>'unnamed', '-')) COLLATE "C", ' ')
    INTO _diff FROM jsonb_array_elements(public.admin_decision_log(_o, 'security')->'rows') x;
  IF _diff IS DISTINCT FROM 'sec_mfa_required:review:false:true sec_orphan_frozen:-:false:true sec_orphan_frozen:documents:true:- '
      || 'sec_orphan_frozen:review:false:true sec_orphan_unfrozen:documents:true:- sec_orphan_unfrozen:review:false:true' THEN
    RAISE EXCEPTION 'FAIL — سجلّ القرارات يسمّي من جمّد للحماية، أو يخفي من جمّد للأوراق: %', _diff;
  END IF;
  IF EXISTS (SELECT 1 FROM public.integrity_log WHERE orphan_id = _o AND public.freeze_actor_hidden(kind, detail)) THEN
    RAISE EXCEPTION 'FAIL — المدير يقرأ من الجدول من جمّد للحماية';
  END IF;
  PERFORM set_config('request.jwt.claims', _officer, true);
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.admin_decision_log(_o, 'security')->'rows') x
              WHERE x->>'actor' IS NULL AND x->'detail'->>'code' IS NOT NULL) THEN
    RAISE EXCEPTION 'FAIL — المسؤول لا يقرأ من جمّد';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — من جمّد للمراجعة أو الحماية لا يُسمّى إلا لمسؤول الحماية';
  RAISE NOTICE 'PASS — المراجعة والحماية لا يرفعهما إلا المسؤول، والأوراق للإدارة كلّها';
END $$;

-- ٥) وما بقي من طفلٍ ومن يحجزه (20261230400000): صاحب طلبٍ لم يُدفع، والزائر، ومن يطلبه الآن، يقرؤون عن طفلٍ مجمّد
-- (أوراقٌ أو مراجعةٌ أو حماية) ومحتجزٍ ماله الحروف نفسها. وما يُعرض للزائر عنه هو ما كان يُعرض وهو كغيره.
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status)
VALUES ('c1a30000-0000-4000-8000-000000000005', 'c1a00000-0000-4000-8000-000000000012', 'c1a20000-0000-4000-8000-000000000001', 120, 'EUR', 'pending_payment');
INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_checkout_id)
VALUES ('c1a30000-0000-4000-8000-000000000005', 'c1a00000-0000-4000-8000-000000000012', 120, 'EUR', 'pending', 'creem', 'ch_spv_5');
-- وطفلٌ لا أحد عليه: بابه مفتوحٌ لكافلٍ جديد ولضيف.
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, org_id, created_by, country, country_code, status, approved_at)
VALUES ('c1a20000-0000-4000-8000-000000000006', 'SPV-6', 'سلمى', 200, 'EUR', 'c1a10000-0000-4000-8000-000000000001',
        'c1a00000-0000-4000-8000-000000000003', 'السودان', 'SD', 'approved', now());
DO $$
DECLARE _o UUID := 'c1a20000-0000-4000-8000-000000000001'; _free UUID := 'c1a20000-0000-4000-8000-000000000006'; _me UUID := 'c1a00000-0000-4000-8000-000000000012'; _kind TEXT; _in JSONB; _all JSONB := '{}';
        _diff TEXT; _said TEXT;
BEGIN
  FOREACH _kind IN ARRAY ARRAY['plain', 'documents', 'documents again', 'review', 'safeguarding', 'child'] LOOP
    BEGIN
      IF _kind LIKE 'documents%' OR _kind IN ('review', 'safeguarding') THEN
        INSERT INTO public.orphan_freezes (orphan_id, reason, reason_code, frozen_by) SELECT x, 'سببٌ لا يُعرض', split_part(_kind, ' ', 1), pg_temp.u(1) FROM unnest(ARRAY[_o, _free]) x;
      ELSIF _kind <> 'plain' THEN
        INSERT INTO public.transfer_exclusions (orphan_id, reason, note, created_by) SELECT x, 'amount', 'سببٌ لا يُعرض', pg_temp.u(1) FROM unnest(ARRAY[_o, _free]) x;
      END IF;
      _in := pg_temp.reads(_me, 'aal1');
      -- الزائر: صفحة الطفل، والقائمتان، والخارطة، والاقتراح.
      PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true); PERFORM set_config('role', 'anon', true);
      _in := _in || jsonb_build_object('visitor page', public.child_offer(_o), 'visitor free page', public.child_offer(_free), 'visitor list', public.list_orphan_cards(_country => 'السودان'),
        'visitor open', public.list_orphan_cards(_country => 'السودان', _funding => 'open')->'total', 'visitor map', public.geo_stats());
      _in := _in || jsonb_build_object('visitor suggestions', (SELECT jsonb_agg(to_jsonb(x)) FROM public.suggest_orphans_for_amount(50, NULL, 48) x));
      PERFORM set_config('role', 'postgres', true);
      -- وباب الدفع: طلبُه المفتوح، وطلبٌ جديد من غيره، وضيف.
      _in := _in || jsonb_build_object('door', public.request_door('c1a30000-0000-4000-8000-000000000005'));
      BEGIN INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency) VALUES ('c1a00000-0000-4000-8000-000000000013', _free, 200, 'EUR'); _said := 'ok';
      EXCEPTION WHEN OTHERS THEN _said := SQLERRM; END;
      _in := _in || jsonb_build_object('new request', _said);
      BEGIN PERFORM public.create_guest_child_support(_free, 200, 'EUR', repeat('a', 64), repeat('b', 64)); _said := 'ok';
      EXCEPTION WHEN OTHERS THEN _said := SQLERRM; END;
      _in := _in || jsonb_build_object('guest', _said);
      RAISE EXCEPTION USING ERRCODE = 'ZZ006', MESSAGE = 'undo';
    EXCEPTION WHEN SQLSTATE 'ZZ006' THEN _all := _all || jsonb_build_object(_kind, _in); END;
  END LOOP;
  FOREACH _kind IN ARRAY ARRAY['review', 'safeguarding', 'child'] LOOP
    _diff := pg_temp.reads_differ(_all->'documents', _all->'documents again', _all->_kind);
    IF _diff IS NOT NULL THEN RAISE EXCEPTION E'FAIL — من يطلب الطفل أو يزوره يميّز (%) من:\n%', _kind, _diff; END IF;
  END LOOP;
  IF (_all->'documents'->>'my_requests() <- ') NOT LIKE '%"review"%' OR (_all->'plain'->>'my_requests() <- ') NOT LIKE '%"state"%'
     OR (_all->'plain'->>'my_requests() <- ') LIKE '%"review"%' THEN
    RAISE EXCEPTION 'FAIL — المقارنة لم تقرأ حال الطلب: % ثم %', _all->'plain'->>'my_requests() <- ', _all->'documents'->>'my_requests() <- ';
  END IF;
  IF (_all->'plain'->>'new request', _all->'plain'->>'guest', _all->'plain'->'visitor free page'->>'guest') IS DISTINCT FROM ('ok', 'ok', 'true') THEN
    RAISE EXCEPTION 'FAIL — باب الطفل الخالي ليس مفتوحاً قبل التجميد: % و%', _all->'plain'->>'new request', _all->'plain'->>'guest'; END IF;
  -- صفحة الطفل قبل المبلغ والقائمة والخارطة لا تقول شيئاً عن التجميد: كما كانت قبله.
  FOREACH _said IN ARRAY ARRAY['visitor page', 'visitor free page', 'visitor open', 'visitor map', 'door', 'child_offer(uuid,text) <- ''c1a20000-0000-4000-8000-000000000001''::uuid'] LOOP
    IF _all->'plain'->_said IS NULL OR _all->'plain'->_said IS DISTINCT FROM _all->'safeguarding'->_said THEN
      RAISE EXCEPTION 'FAIL — «%» يقول ما لا يُقال: % ثم %', _said, _all->'plain'->_said, _all->'safeguarding'->_said; END IF;
  END LOOP;
  RAISE NOTICE 'PASS — صاحب الطلب والزائر يقرآن المجمّد والمحتجز ماله بالحروف نفسها، من كلّ باب (% قراءة)', (SELECT count(*) FROM jsonb_object_keys(_all->'documents'));
END $$;

ROLLBACK;
