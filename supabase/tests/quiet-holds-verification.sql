-- =====================================================================
-- ما نوقفه لا يُعرف ممّن لا ينبغي أن يعرفه — إثبات (20261230120000)
-- =====================================================================
-- ١) صاحب الجهة والوليّ وفريق الدولة يقرؤون الحروف نفسها لكفالةٍ جارية وكفالةٍ أوقفنا
-- تحصيلها: كلّ جدولٍ يملكون قراءته، وكلّ دالّةٍ تُنادى بلا مُعامل أو بمعرّف الطفل أو
-- كفالته أو جهته أو دولته. القائمة من الفهرس لا من اليد، فدالّةٌ جديدة تُكشف وحدها.
-- ٢) المدير العادي يقرأ الحروف نفسها لملفٍّ جُمّد للمراجعة وملفٍّ جُمّد لحماية طفل.
\set ON_ERROR_STOP on
BEGIN;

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
-- مُشغِّل `updated_at` يكتب وقت المعاملة، وهو واحدٌ فيها: تاريخٌ أقدم يكشف أيّ كتابةٍ على الصفّ.
ALTER TABLE public.orphans DISABLE TRIGGER USER;
UPDATE public.orphans SET updated_at = now() - interval '40 days'
 WHERE id::text LIKE 'c1a20000%';
ALTER TABLE public.orphans ENABLE TRIGGER USER;

-- كلّ ما يقرؤه المستدعي: مفتاحٌ لكلّ جدولٍ ونداء، وقيمته النصّ كما وصل أو نصّ الرفض.
-- كلّ نداءٍ في معاملةٍ فرعية تُرجَع، فلا يبقى لدالّةٍ تكتب أثرٌ يلوّن ما بعدها.
CREATE FUNCTION pg_temp.reads(_n INT, _aal TEXT) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE _r RECORD; _out jsonb := '{}'; _v TEXT; _a TEXT; _args TEXT[];
        _child TEXT := '''c1a20000-0000-4000-8000-000000000001''::uuid';
BEGIN
  PERFORM set_config('request.jwt.claims', format(
    '{"sub":"c1a00000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"%s"}', _n, _aal), true);
  PERFORM set_config('role', 'authenticated', true);
  FOR _r IN
    SELECT c.oid::regclass::text AS k, format('SELECT string_agg(x::text, E''\n'' ORDER BY x::text) FROM (SELECT %s FROM %s) x',
             string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum), c.oid::regclass) AS q
      FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'v', 'm', 'p')
       AND has_column_privilege('authenticated', c.oid, a.attnum, 'SELECT')
     GROUP BY c.oid
  LOOP
    BEGIN EXECUTE _r.q INTO _v; EXCEPTION WHEN OTHERS THEN _v := 'refused: ' || SQLERRM; END;
    _out := _out || jsonb_build_object('table ' || _r.k, _v);
  END LOOP;
  FOR _r IN
    SELECT p.oid::regprocedure::text AS k, p.proname, p.pronargs - p.pronargdefaults AS need, p.pronargs AS n,
           p.proargtypes[0]::regtype::text AS t0, p.proargtypes[1]::regtype::text AS t1
      FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.prorettype <> 'trigger'::regtype
       AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
  LOOP
    _args := CASE WHEN _r.need = 0 THEN ARRAY[''] ELSE '{}'::text[] END;
    IF _r.need <= 1 AND _r.n >= 1 AND _r.t0 = 'uuid' THEN
      _args := _args || _child || ARRAY['''c1a30000-0000-4000-8000-000000000001''::uuid',
                                        '''c1a10000-0000-4000-8000-000000000001''::uuid'];
    ELSIF _r.need <= 1 AND _r.n >= 1 AND _r.t0 = 'text' THEN
      _args := _args || ARRAY['''SD''', '''open''', '''SPV-1'''];
    END IF;
    IF _r.need <= 2 AND _r.n >= 2 AND _r.t0 = 'text' AND _r.t1 = 'text' THEN
      _args := _args || ARRAY['NULL, ''SD''', '''SPV'', ''SD'''];
    ELSIF _r.need <= 2 AND _r.n >= 2 AND _r.t0 = 'uuid' AND _r.t1 = 'text' THEN
      _args := _args || (_child || ', ''EUR''');
    ELSIF _r.need = 2 AND _r.t0 = 'text' AND _r.t1 = 'uuid' THEN
      _args := _args || ('''orphan'', ' || _child);
    END IF;
    FOREACH _a IN ARRAY _args LOOP
      BEGIN
        EXECUTE format('SELECT string_agg(x::text, E''\n'') FROM public.%I(%s) x', _r.proname, _a) INTO _v;
        RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = COALESCE(_v, '');
      EXCEPTION WHEN SQLSTATE 'ZZ001' THEN _v := SQLERRM;
                WHEN OTHERS THEN _v := 'refused: ' || SQLERRM;
      END;
      _out := _out || jsonb_build_object(_r.k || ' <- ' || _a, _v);
    END LOOP;
  END LOOP;
  PERFORM set_config('role', 'postgres', true);
  RETURN _out;
END $fn$;

DO $$
DECLARE _who RECORD; _one jsonb; _two jsonb; _held jsonb; _diff TEXT; _keys INT; _changed INT := 0;
BEGIN
  FOR _who IN SELECT * FROM (VALUES (3, 'aal1', 'صاحب الجهة'), (4, 'aal1', 'الوليّ'), (5, 'aal2', 'مشرف الدولة'),
                                    (6, 'aal1', 'مُدخل البيانات'), (7, 'aal1', 'المطّلع')) v(n, aal, label) LOOP
    _one := pg_temp.reads(_who.n, _who.aal);
    _two := pg_temp.reads(_who.n, _who.aal);
    BEGIN
      -- كما يكتبها حدث المزوّد أو إيقافنا نحن: موقوفة بلا موعد عودة.
      UPDATE public.sponsorships SET status = 'paused', paused_until = NULL
       WHERE id = 'c1a30000-0000-4000-8000-000000000001';
      _held := pg_temp.reads(_who.n, _who.aal);
      RAISE EXCEPTION USING ERRCODE = 'ZZ002', MESSAGE = 'undo';
    EXCEPTION WHEN SQLSTATE 'ZZ002' THEN NULL;
    END;
    SELECT count(*), string_agg(k || E'\n    قبل: ' || left(COALESCE(_one->>k, 'NULL'), 300)
                                  || E'\n    بعد: ' || left(COALESCE(_held->>k, 'NULL'), 300), E'\n')
             FILTER (WHERE _held->k IS DISTINCT FROM _one->k)
      INTO _keys, _diff
      FROM jsonb_object_keys(_one) k WHERE _one->k = _two->k;
    IF _diff IS NOT NULL THEN
      RAISE EXCEPTION E'FAIL — % يعرف أنّ التحصيل أُوقف من:\n%', _who.label, _diff;
    END IF;
    -- المقارنة لا تُثبت شيئاً إن كانت فارغة: ما تعرضه شاشته حاضرٌ فيها وثابت.
    IF _keys < 300 OR NOT (_one->k_must = _two->k_must) OR (_one->>k_must) NOT LIKE '%SPV-1%'
       FROM (SELECT CASE _who.n WHEN 3 THEN 'org_orphans() <- ' WHEN 4 THEN 'guardian_children_overview() <- '
                    ELSE 'admin_child_overview(uuid) <- ''c1a20000-0000-4000-8000-000000000001''::uuid' END AS k_must) m THEN
      RAISE EXCEPTION 'FAIL — المقارنة لم تقرأ شاشة % (% قراءة)', _who.label, _keys;
    END IF;
    IF (_one->>'table sponsorships') IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL — % يقرأ صفوف الكفالات مباشرة', _who.label;
    END IF;
    RAISE NOTICE 'PASS — % يقرأ الحروف نفسها لكفالةٍ جارية وموقوفة (% قراءة)', _who.label, _keys;
  END LOOP;

  -- والميزان يعمل: الكافل نفسه يرى الفرق، والإدارة تراه.
  _one := pg_temp.reads(2, 'aal1');
  UPDATE public.sponsorships SET status = 'paused', paused_until = NULL
   WHERE id = 'c1a30000-0000-4000-8000-000000000001';
  _held := pg_temp.reads(2, 'aal1');
  IF _one->'table sponsorships' = _held->'table sponsorships' THEN
    RAISE EXCEPTION 'FAIL — الكافل لا يرى إيقاف كفالته';
  END IF;
  _held := pg_temp.reads(1, 'aal2');
  IF (_held->>('admin_child_overview(uuid) <- ''c1a20000-0000-4000-8000-000000000001''::uuid')) NOT LIKE '%"paused": 1%' THEN
    RAISE EXCEPTION 'FAIL — الإدارة لا ترى الموقوفة باسمها';
  END IF;
  RAISE NOTICE 'PASS — الكافل والإدارة وحدهما يريان الإيقاف';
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
        PERFORM set_config('request.jwt.claims', _admin, true);
        _r := public.admin_orphan_freeze(_o, _secret, _code);
        IF (_r->>'ok')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — لم يُجمَّد: %', _r; END IF;
        _safe := pg_temp.reads(_who.n, _who.aal);
        RAISE EXCEPTION USING ERRCODE = 'ZZ003', MESSAGE = 'undo';
      EXCEPTION WHEN SQLSTATE 'ZZ003' THEN NULL;
      END;
      IF _code = 'review' THEN _again := _review; _review := _safe; END IF;
    END LOOP;
    SELECT string_agg(k || E'\n    مراجعة: ' || left(COALESCE(_review->>k, 'NULL'), 300)
                        || E'\n    حماية: ' || left(COALESCE(_safe->>k, 'NULL'), 300), E'\n') INTO _diff
      FROM jsonb_object_keys(_review) k WHERE _review->k = _again->k AND _safe->k IS DISTINCT FROM _review->k;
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
  RAISE NOTICE 'PASS — المراجعة والحماية لا يرفعهما إلا المسؤول، والأوراق للإدارة كلّها';
END $$;

ROLLBACK;
