-- =====================================================================
-- «هذا العطاء عن والدتي» (20261230110000) — إثبات:
--   المتبرّع وحده يضع الصلة ويعدّلها ويزيلها ويقرؤها؛ لا يقرؤها كافلٌ آخر ولا مالك الجهة ولا
--   وليّ الأمر ولا فريق الدولة ولا المدير ولا الزائر، ولا مفتاح الخدمة؛ واختيار الضيف قبل الدفع
--   يراه بعد المطالبة تحت الكفالة أو التعهّد الذي صار إليه، والتعديل يُبقي صفّاً واحداً؛ والمحو
--   والاحتفاظ يزيلانها؛ ولا يكتبها جدولٌ آخر ولا تذكرها دالّةٌ غير دوالّها.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.countries SET status = 'active' WHERE code = 'LK';
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at) VALUES
  ('9d100000-0000-4000-8000-000000000001', 'gd-donor@example.test', '{}'::jsonb, now()),
  ('9d100000-0000-4000-8000-000000000002', 'gd-other@example.test', '{}'::jsonb, now()),
  ('9d100000-0000-4000-8000-000000000003', 'gd-orgowner@example.test', '{"role":"care_org"}'::jsonb, now()),
  ('9d100000-0000-4000-8000-000000000004', 'gd-guardian@example.test', '{}'::jsonb, now()),
  ('9d100000-0000-4000-8000-000000000005', 'gd-staff@example.test', '{}'::jsonb, now()),
  ('9d100000-0000-4000-8000-000000000006', 'gd-admin@example.test', '{}'::jsonb, now()),
  ('9d100000-0000-4000-8000-000000000007', 'gd-guest@example.test', '{}'::jsonb, now()),
  ('9d100000-0000-4000-8000-000000000008', 'gd-office@example.test', '{}'::jsonb, now());
INSERT INTO public.user_roles (user_id, role) VALUES ('9d100000-0000-4000-8000-000000000006', 'admin');
INSERT INTO public.country_staff (user_id, country_code, role)
VALUES ('9d100000-0000-4000-8000-000000000005', 'LK', 'supervisor');
INSERT INTO public.offices (id, name, country_code, active)
VALUES ('9d500000-0000-4000-8000-000000000001', 'مكتب الاختبار', 'LK', true);
INSERT INTO public.office_members (office_id, user_id, role)
VALUES ('9d500000-0000-4000-8000-000000000001', '9d100000-0000-4000-8000-000000000008', 'manager');
INSERT INTO public.care_organizations (id, owner_id, name, status, country_code)
VALUES ('9d200000-0000-4000-8000-000000000001', '9d100000-0000-4000-8000-000000000003', 'جهة الاختبار', 'approved', 'LK');
-- المال الجديد لا يُؤخذ إلا حيث يمكن إرساله: لجهة الاختبار إعدادٌ معتمد.
SELECT pg_temp.tf_setting('9d200000-0000-4000-8000-000000000001');
INSERT INTO public.orphans (id, code, display_name, org_id, created_by, guardian_id, monthly_need, currency, status, approved_at, country, country_code) VALUES
  ('9d300000-0000-4000-8000-000000000001', 'GDD-1', 'طفلٌ أوّل', '9d200000-0000-4000-8000-000000000001',
   '9d100000-0000-4000-8000-000000000003', '9d100000-0000-4000-8000-000000000004', 100, 'USD', 'approved', now(), 'LK', 'LK'),
  ('9d300000-0000-4000-8000-000000000002', 'GDD-2', 'طفلٌ ثانٍ', '9d200000-0000-4000-8000-000000000001',
   '9d100000-0000-4000-8000-000000000003', '9d100000-0000-4000-8000-000000000004', 100, 'USD', 'approved', now(), 'LK', 'LK');
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, started_at)
VALUES ('9d400000-0000-4000-8000-000000000001', '9d100000-0000-4000-8000-000000000001',
        '9d300000-0000-4000-8000-000000000001', 40, 'USD', 'active', now());
INSERT INTO public.support_pledges (id, supporter_id, kind, target_type, country_code, amount, currency, status)
VALUES ('9d600000-0000-4000-8000-000000000001', '9d100000-0000-4000-8000-000000000001',
        'in_kind', 'country', 'LK', 50, public.unified_currency(), 'pending');

CREATE FUNCTION pg_temp.as_user(_n INT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"9d100000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"aal2"}', _n), true);
$$;
CREATE FUNCTION pg_temp.tok(_key TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT encode(sha256(convert_to(_key, 'UTF8')), 'hex') $$;
-- كم صفّاً في كلّ جدولٍ عداه يذكر صلة: يُقاس قبل كلّ شيء وبعده، فلا يكتبها سجلٌّ ولا إشعار.
CREATE FUNCTION pg_temp.traces() RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE _t RECORD; _n BIGINT; _out JSONB := '{}';
BEGIN
  FOR _t IN SELECT c.oid::regclass AS rel FROM pg_class c
             WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
               AND c.relname <> 'gift_dedications' ORDER BY 1 LOOP
    EXECUTE format('SELECT count(*) FROM %s x WHERE to_jsonb(x)::text ~ %L', _t.rel,
                   '"(mother|father|dear)"') INTO _n;
    IF _n > 0 THEN _out := _out || jsonb_build_object(_t.rel::text, _n); END IF;
  END LOOP;
  RETURN _out;
END $$;
CREATE TEMP TABLE before_traces AS SELECT pg_temp.traces() AS j;
CREATE TEMP TABLE ids (k TEXT PRIMARY KEY, v UUID NOT NULL);
GRANT SELECT ON ids TO authenticated, service_role;

-- 1) لا باب إلى الجدول إلا دوالّه
DO $$
DECLARE _role TEXT; _err TEXT;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.gift_dedications'::regclass)
     OR EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.gift_dedications'::regclass) THEN
    RAISE EXCEPTION 'FAIL — الجدول بلا حماية صفوف أو عليه سياسة';
  END IF;
  FOREACH _role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF has_table_privilege(_role, 'public.gift_dedications', 'SELECT, INSERT, UPDATE, DELETE')
       OR has_any_column_privilege(_role, 'public.gift_dedications', 'SELECT, INSERT, UPDATE') THEN
      RAISE EXCEPTION 'FAIL — % يصل إلى الجدول', _role;
    END IF;
  END LOOP;
  IF has_function_privilege('anon', 'public.set_my_gift_dedication(text,uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.my_gift_dedications()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.guest_gift_dedication_set(uuid,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.guest_gift_dedication_set(uuid,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.contact_gift_dedications(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.public_guest_receipt(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — دالّةٌ مفتوحةٌ لغير صاحبها';
  END IF;
  -- صلةٌ من ثلاث، وعطاءٌ واحد لكلّ صفّ، ولا عمود اسم
  BEGIN INSERT INTO public.gift_dedications (sponsorship_id, relation)
        VALUES ('9d400000-0000-4000-8000-000000000001', 'أمّي فاطمة'); _err := 'none';
  EXCEPTION WHEN check_violation THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — نصٌّ حرّ قُبل صلةً'; END IF;
  BEGIN INSERT INTO public.gift_dedications (sponsorship_id, pledge_id, relation)
        VALUES ('9d400000-0000-4000-8000-000000000001', '9d600000-0000-4000-8000-000000000001', 'mother'); _err := 'none';
  EXCEPTION WHEN check_violation THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — صفٌّ لعطاءين'; END IF;
  IF (SELECT array_agg(attname::text ORDER BY attnum) FROM pg_attribute
       WHERE attrelid = 'public.gift_dedications'::regclass AND attnum > 0 AND NOT attisdropped)
     <> ARRAY['id', 'sponsorship_id', 'pledge_id', 'guest_support_id', 'relation', 'created_at', 'updated_at'] THEN
    RAISE EXCEPTION 'FAIL — أعمدة الجدول تغيّرت (لا اسم يُخزَّن)';
  END IF;
  RAISE NOTICE 'PASS — لا سياسة ولا منح، وثلاث صلاتٍ بلا اسم';
END $$;

-- 2) صاحب العطاء يضع ويعدّل ويزيل
DO $$
DECLARE _r JSONB; _s UUID := '9d400000-0000-4000-8000-000000000001'; _p UUID := '9d600000-0000-4000-8000-000000000001';
        _err TEXT;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1);
  IF public.my_gift_dedications() <> '{"sponsorships": [], "pledges": []}'::jsonb THEN
    RAISE EXCEPTION 'FAIL — حالةٌ بلا اختيار: %', public.my_gift_dedications();
  END IF;
  _r := public.set_my_gift_dedication('sponsorship', _s, 'mother');
  IF _r <> '{"ok": true, "relation": "mother"}'::jsonb THEN RAISE EXCEPTION 'FAIL — الوضع: %', _r; END IF;
  _r := public.set_my_gift_dedication('pledge', _p, 'dear');
  IF public.my_gift_dedications() <> jsonb_build_object(
       'sponsorships', jsonb_build_array(jsonb_build_object('id', _s, 'relation', 'mother')),
       'pledges', jsonb_build_array(jsonb_build_object('id', _p, 'relation', 'dear'))) THEN
    RAISE EXCEPTION 'FAIL — القراءة بعد الوضع: %', public.my_gift_dedications();
  END IF;
  _r := public.set_my_gift_dedication('sponsorship', _s, 'father');
  _r := public.set_my_gift_dedication('pledge', _p, NULL);
  IF _r <> '{"ok": true, "relation": null}'::jsonb
     OR public.my_gift_dedications()->'sponsorships'->0->>'relation' <> 'father'
     OR jsonb_array_length(public.my_gift_dedications()->'pledges') <> 0 THEN
    RAISE EXCEPTION 'FAIL — التعديل أو الإزالة: %', public.my_gift_dedications();
  END IF;
  IF public.set_my_gift_dedication('sponsorship', _s, 'والدتي فاطمة')->>'code' <> 'bad_relation'
     OR public.set_my_gift_dedication('guest_support', _s, 'mother')->>'code' <> 'bad_input'
     OR public.set_my_gift_dedication(NULL, _s, 'mother')->>'code' <> 'bad_input'
     OR public.set_my_gift_dedication('pledge', _s, 'mother')->>'code' <> 'not_found' THEN
    RAISE EXCEPTION 'FAIL — مدخلٌ خاطئ لم يُرفض باسمه';
  END IF;
  IF public.my_gift_dedications()->'sponsorships'->0->>'relation' <> 'father' THEN
    RAISE EXCEPTION 'FAIL — الرفض غيّر الاختيار';
  END IF;
  RESET ROLE;
  IF (SELECT count(*) FROM public.gift_dedications) <> 1 THEN RAISE EXCEPTION 'FAIL — صفوفٌ زائدة'; END IF;
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  BEGIN PERFORM public.set_my_gift_dedication('sponsorship', _s, 'dear'); _err := 'none';
  EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — بلا جلسةٍ كتب'; END IF;
  RAISE NOTICE 'PASS — صاحب العطاء يضع ويعدّل ويزيل، والمدخل الخاطئ يُرفض باسمه';
END $$;

-- 3) لا أحد غيره: كافلٌ آخر، ومالك الجهة، والوليّ، والمشرف، والمدير، وعضو المكتب
DO $$
DECLARE _n INT; _s UUID := '9d400000-0000-4000-8000-000000000001'; _err TEXT; _r JSONB; _seen INT;
BEGIN
  FOREACH _n IN ARRAY ARRAY[2, 3, 4, 5, 6, 8] LOOP
    SET LOCAL ROLE authenticated;
    PERFORM pg_temp.as_user(_n);
    IF public.my_gift_dedications() <> '{"sponsorships": [], "pledges": []}'::jsonb THEN
      RAISE EXCEPTION 'FAIL — المستخدم % قرأ صلة غيره', _n;
    END IF;
    IF public.set_my_gift_dedication('sponsorship', _s, 'mother')->>'code' <> 'not_found'
       OR public.set_my_gift_dedication('sponsorship', _s, NULL)->>'code' <> 'not_found' THEN
      RAISE EXCEPTION 'FAIL — المستخدم % كتب صلة غيره', _n;
    END IF;
    BEGIN PERFORM 1 FROM public.gift_dedications; _err := 'none';
    EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
    IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — المستخدم % قرأ الجدول', _n; END IF;
    -- المدير وحده يقرأ صفّ الكفالة من غير صاحبها، ولا يحمل صلةً ولا أثرها؛ والجهة والوليّ لا يقرآنه أصلاً
    SELECT count(*) INTO _seen FROM public.sponsorships s WHERE s.id = _s;
    IF _seen <> (_n = 6)::int THEN RAISE EXCEPTION 'FAIL — المستخدم % يرى من صفّ الكفالة: %', _n, _seen; END IF;
    IF EXISTS (SELECT 1 FROM public.sponsorships s
                WHERE s.id = _s AND to_jsonb(s)::text ~ '(dedication|mother|father|"dear")') THEN
      RAISE EXCEPTION 'FAIL — صفّ الكفالة يحمل الصلة للمستخدم %', _n;
    END IF;
    RESET ROLE;
  END LOOP;
  -- شاشة الأطفال وسجلّ الكفالة عند المدير والمشرف بلا صلة
  FOREACH _n IN ARRAY ARRAY[5, 6] LOOP
    SET LOCAL ROLE authenticated;
    PERFORM pg_temp.as_user(_n);
    _r := public.admin_child_overview('9d300000-0000-4000-8000-000000000001');
    RESET ROLE;
    IF _r IS NULL OR _r::text ~ '(dedication|"mother"|"father"|"dear")' THEN
      RAISE EXCEPTION 'FAIL — ملفّ الطفل يذكر الصلة أو لم يُقرأ: %', _r;
    END IF;
  END LOOP;
  IF (SELECT relation FROM public.gift_dedications WHERE sponsorship_id = _s) <> 'father' THEN
    RAISE EXCEPTION 'FAIL — تغيّرت بيد غيره';
  END IF;
  RAISE NOTICE 'PASS — لا يقرؤها ولا يكتبها كافلٌ آخر ولا جهةٌ ولا وليٌّ ولا مكتبٌ ولا مشرفٌ ولا مدير';
END $$;

-- 4) الضيف: قبل الدفع وحده، ثم يراها بعد المطالبة، والتعديل يُبقي صفّاً واحداً
DO $$
DECLARE _cur TEXT := public.unified_currency(); _g UUID; _p UUID; _r JSONB;
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 50, _cur, 'LK', pg_temp.tok('g1'));
  INSERT INTO ids VALUES ('g1', _g);
  SET LOCAL ROLE service_role;
  IF public.guest_gift_dedication_set(_g, 'والدتي')->>'code' <> 'bad_relation'
     OR public.guest_gift_dedication_set(_g, NULL)->>'code' <> 'bad_relation'
     OR public.guest_gift_dedication_set(gen_random_uuid(), 'mother')->>'code' <> 'not_found' THEN
    RAISE EXCEPTION 'FAIL — مدخل الضيف الخاطئ قُبل';
  END IF;
  _r := public.guest_gift_dedication_set(_g, 'father');
  _r := public.guest_gift_dedication_set(_g, 'mother');
  IF _r <> '{"ok": true, "relation": "mother"}'::jsonb THEN RAISE EXCEPTION 'FAIL — اختيار الضيف: %', _r; END IF;
  _r := public.public_guest_receipt(_g, pg_temp.tok('g1'));
  IF _r->>'dedication' <> 'mother' OR public.public_guest_receipt(_g, pg_temp.tok('other')) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — إيصال الضيف: %', _r;
  END IF;
  RESET ROLE;
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_g1');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_g1', 'ord_g1', 'cus_g1', NULL, 'gd-guest@example.test', 50, _cur, now());
  SET LOCAL ROLE service_role;
  IF public.guest_gift_dedication_set(_g, 'dear')->>'code' <> 'not_found'
     OR public.public_guest_receipt(_g, pg_temp.tok('g1'))->>'dedication' <> 'mother' THEN
    RAISE EXCEPTION 'FAIL — تغيّرت بلا حسابٍ بعد الدفع';
  END IF;
  RESET ROLE;

  -- المطالبة لا تعرف الجدول، والقراءة تجدها تحت التعهّد الذي صار إليه
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(7);
  _r := public.claim_guest_support(pg_temp.tok('g1'));
  RESET ROLE;
  _p := (SELECT pledge_id FROM public.guest_supports WHERE id = _g);
  IF _p IS NULL THEN RAISE EXCEPTION 'FAIL — لم يُطالَب به: %', _r; END IF;
  SET LOCAL ROLE authenticated;
  IF public.my_gift_dedications() <> jsonb_build_object('sponsorships', '[]'::jsonb,
       'pledges', jsonb_build_array(jsonb_build_object('id', _p, 'relation', 'mother'))) THEN
    RAISE EXCEPTION 'FAIL — اختيار الضيف لم يظهر بعد المطالبة: %', public.my_gift_dedications();
  END IF;
  _r := public.set_my_gift_dedication('pledge', _p, 'dear');
  RESET ROLE;
  IF (SELECT string_agg(relation || ':' || (guest_support_id = _g)::text, ',') FROM public.gift_dedications
       WHERE guest_support_id = _g OR pledge_id = _p) IS DISTINCT FROM 'dear:true' THEN
    RAISE EXCEPTION 'FAIL — التعديل بعد المطالبة ترك صفّين أو لم يغيّر: %',
      (SELECT jsonb_agg(to_jsonb(d)) FROM public.gift_dedications d);
  END IF;
  SET LOCAL ROLE authenticated;
  PERFORM public.set_my_gift_dedication('pledge', _p, NULL);
  IF jsonb_array_length(public.my_gift_dedications()->'pledges') <> 0 THEN
    RAISE EXCEPTION 'FAIL — الإزالة بعد المطالبة';
  END IF;
  PERFORM public.set_my_gift_dedication('pledge', _p, 'father');
  IF public.my_gift_dedications()->'pledges'->0->>'relation' <> 'father' THEN
    RAISE EXCEPTION 'FAIL — الوضع بعد الإزالة';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — اختيار الضيف يصحبه إلى حسابه، والتعديل يُبقي صفّاً واحداً';
END $$;

-- 5) كفالة ضيفٍ شهرية، ودفعٌ من حساب: كلاهما بالأعمدة القائمة
DO $$
DECLARE _cur TEXT := public.unified_currency(); _g UUID; _s UUID; _p UUID; _r JSONB;
BEGIN
  _g := public.create_guest_child_support('9d300000-0000-4000-8000-000000000002', 20, 'USD', pg_temp.tok('g2'), 'ip', 'LK', 'explicit');
  SET LOCAL ROLE service_role;
  _r := public.guest_gift_dedication_set(_g, 'mother');
  RESET ROLE;
  PERFORM public.record_guest_payment(_g, 'fake', 'ch_g2', 'pay_g2', 'cus_g2', 'sub_g2', 'gd-other@example.test', 20, 'USD', now());
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(2);
  _r := public.claim_guest_support(pg_temp.tok('g2'));
  RESET ROLE;
  _s := (SELECT sponsorship_id FROM public.guest_supports WHERE id = _g);
  IF _s IS NULL THEN RAISE EXCEPTION 'FAIL — لم تصر كفالة: %', _r; END IF;
  SET LOCAL ROLE authenticated;
  IF public.my_gift_dedications()->'sponsorships' <> jsonb_build_array(jsonb_build_object('id', _s, 'relation', 'mother')) THEN
    RAISE EXCEPTION 'FAIL — كفالة الضيف بلا صلتها: %', public.my_gift_dedications();
  END IF;
  _r := public.set_my_gift_dedication('sponsorship', _s, 'father');
  RESET ROLE;
  IF (SELECT count(*) FROM public.gift_dedications WHERE guest_support_id = _g OR sponsorship_id = _s) <> 1 THEN
    RAISE EXCEPTION 'FAIL — صفّان لكفالةٍ واحدة';
  END IF;

  _g := public.create_guest_support('in_kind', 'country', 'LK', 30, _cur, 'LK', pg_temp.tok('g3'), NULL, NULL, NULL,
                                    '9d100000-0000-4000-8000-000000000002');
  SET LOCAL ROLE service_role;
  _r := public.guest_gift_dedication_set(_g, 'dear');
  RESET ROLE;
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_g3');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_g3', 'ord_g3', 'cus_g3', NULL, 'gd-other@example.test', 30, _cur, now());
  _p := (SELECT pledge_id FROM public.guest_supports WHERE id = _g);
  SET LOCAL ROLE authenticated;
  IF _p IS NULL OR public.my_gift_dedications()->'pledges' <> jsonb_build_array(jsonb_build_object('id', _p, 'relation', 'dear')) THEN
    RAISE EXCEPTION 'FAIL — دفعٌ من حساب بلا صلته: %', public.my_gift_dedications();
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS — الكفالة الشهرية والدفع من حساب يُقرآن من أعمدة الربط القائمة';
END $$;

-- 6) الاحتفاظ: ما لم يُدفع يُحذف بعد 30 يوماً، وما دُفع أو لم يبلغها يبقى
DO $$
DECLARE _cur TEXT := public.unified_currency(); _old UUID; _young UUID; _paid UUID := (SELECT v FROM ids WHERE k = 'g1'); _r JSONB;
BEGIN
  _old := public.create_guest_support('in_kind', 'country', 'LK', 10, _cur, 'LK', pg_temp.tok('old'));
  _young := public.create_guest_support('in_kind', 'country', 'LK', 10, _cur, 'LK', pg_temp.tok('young'));
  SET LOCAL ROLE service_role;
  PERFORM public.guest_gift_dedication_set(_old, 'mother');
  PERFORM public.guest_gift_dedication_set(_young, 'mother');
  RESET ROLE;
  UPDATE public.guest_supports SET created_at = now() - interval '31 days' WHERE id IN (_old, _paid);
  UPDATE public.guest_supports SET created_at = now() - interval '29 days' WHERE id = _young;
  PERFORM public.expire_guest_checkouts();
  -- بعد المطالبة يبقى صفّ الضيف نفسه، فليُعَد هنا كما لو لم يُزَل
  DELETE FROM public.gift_dedications WHERE pledge_id = (SELECT pledge_id FROM public.guest_supports WHERE id = _paid);
  INSERT INTO public.gift_dedications (guest_support_id, relation) VALUES (_paid, 'father');
  SET LOCAL ROLE service_role;
  _r := public.cc_retention_sweep(1000);
  RESET ROLE;
  IF (_r->>'gift_dedications')::int <> 1
     OR EXISTS (SELECT 1 FROM public.gift_dedications WHERE guest_support_id = _old)
     OR NOT EXISTS (SELECT 1 FROM public.gift_dedications WHERE guest_support_id = _young)
     OR NOT EXISTS (SELECT 1 FROM public.gift_dedications WHERE guest_support_id = _paid)
     OR NOT EXISTS (SELECT 1 FROM public.guest_supports WHERE id = _old) THEN
    RAISE EXCEPTION 'FAIL — كنس ما لم يُدفع: %', _r;
  END IF;
  IF (SELECT retain_months FROM public.data_retention_policy WHERE entity = 'gift_dedications.unpaid_guest') <> 1 THEN
    RAISE EXCEPTION 'FAIL — لا سطر في جدول الاحتفاظ';
  END IF;
  RAISE NOTICE 'PASS — ما لم يُدفع يُحذف بعد 30 يوماً، وما دُفع يبقى';
END $$;

-- 7) حقّ صاحب البيانات: يُصدَّر له، ويُمحى له وحده
DO $$
DECLARE _why TEXT := 'طلب محو من صاحب البيانات'; _r JSONB; _note JSONB; _plain UUID := public.cc_member_contact('9d100000-0000-4000-8000-000000000006'); _donor UUID; _guest UUID; _others INT;
BEGIN
  _donor := public.cc_member_contact('9d100000-0000-4000-8000-000000000001');
  _guest := public.cc_member_contact('9d100000-0000-4000-8000-000000000007');
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1);
  PERFORM public.set_my_gift_dedication('pledge', '9d600000-0000-4000-8000-000000000001', 'dear');
  PERFORM pg_temp.as_user(6);
  _r := public.cc_dsr_export(_donor, 'طلب صاحب البيانات بالبريد');
  -- الملفّ يفتحه المدير الذي يُعدّه: يقول أين يجد صاحبه ما اختاره، ولا يقول ما اختار، ولا أنّه اختار شيئاً.
  _note := _r->'dedications_note';
  IF _r::text ~ '"(mother|father|dear)"|"dedications"' OR _note->>'ar' NOT LIKE '%تجده في حسابك%' OR _note->>'en' IS NULL THEN
    RAISE EXCEPTION 'FAIL — ملفّ التصدير يقول للمدير عمّن أُهدي العطاء: %', _r;
  END IF;
  _r := public.cc_dsr_export(_guest, 'طلب صاحب البيانات بالبريد');
  IF _r::text ~ '"(mother|father|dear)"|"dedications"' OR _r->'dedications_note' IS DISTINCT FROM _note THEN
    RAISE EXCEPTION 'FAIL — ملفّ من طالب بدعم ضيفٍ يفترق عن غيره: %', _r;
  END IF;
  _r := public.cc_dsr_export(_plain, 'طلب صاحب البيانات بالبريد');
  IF _r->'dedications_note' IS DISTINCT FROM _note THEN RAISE EXCEPTION 'FAIL — من لم يُهدِ شيئاً يفترق ملفّه'; END IF;
  _r := public.cc_dsr_erase(_donor, _why, true);
  IF (_r->>'gift_dedications')::int <> 2 THEN RAISE EXCEPTION 'FAIL — المحو لم يعدّ: %', _r; END IF;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.gift_dedications d
              WHERE d.sponsorship_id = '9d400000-0000-4000-8000-000000000001'
                 OR d.pledge_id = '9d600000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FAIL — المحو أبقى صلة صاحبه';
  END IF;
  SELECT count(*) INTO _others FROM public.gift_dedications;
  IF _others <> 4 THEN RAISE EXCEPTION 'FAIL — المحو مسّ غير صاحبه: %', _others; END IF;
  SET LOCAL ROLE authenticated;
  _r := public.cc_dsr_erase(_guest, _why, true);
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.gift_dedications WHERE guest_support_id = (SELECT v FROM ids WHERE k = 'g1')) THEN
    RAISE EXCEPTION 'FAIL — محو من طالب بدعم ضيف أبقى صلته';
  END IF;
  RAISE NOTICE 'PASS — التصدير يذكرها لصاحبها، والمحو يزيلها عنه وحده';
END $$;

-- 8) ضيفٌ بلا حساب طلب المحو قبل المطالبة: بريده يصله بصفّه ثم يزول الاثنان
DO $$
DECLARE _cur TEXT := public.unified_currency(); _g UUID; _c UUID; _r JSONB;
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 15, _cur, 'LK', pg_temp.tok('g4'));
  SET LOCAL ROLE service_role;
  PERFORM public.guest_gift_dedication_set(_g, 'mother');
  RESET ROLE;
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_g4');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_g4', 'ord_g4', 'cus_g4', NULL, 'gd-noaccount@example.test', 15, _cur, now());
  _c := (SELECT contact_id FROM public.cc_identity_links WHERE type = 'guest_support' AND value = _g::text);
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(6);
  _r := public.cc_dsr_erase(_c, 'طلب محو من صاحب البيانات', true);
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.gift_dedications WHERE guest_support_id = _g)
     OR (SELECT paid_amount FROM public.guest_supports WHERE id = _g) <> 15 THEN
    RAISE EXCEPTION 'FAIL — محو ضيفٍ بلا حساب: %', _r;
  END IF;
  RAISE NOTICE 'PASS — محو ضيفٍ بلا حساب يزيل صلته ويبقي سجلّه المالي';
END $$;

-- 9) لا أثر لها خارج جدولها: لا سجلّ تدقيقٍ ولا إشعارٌ ولا رسالة، ولا دالّةٌ غير دوالّها
DO $$
DECLARE _now JSONB := pg_temp.traces(); _was JSONB := (SELECT j FROM before_traces); _fns TEXT[];
BEGIN
  IF _now IS DISTINCT FROM _was THEN
    RAISE EXCEPTION 'FAIL — صلةٌ كُتبت في جدولٍ آخر: % ← %', _now, _was;
  END IF;
  SELECT array_agg(p.proname::text ORDER BY p.proname) INTO _fns FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc ~ 'gift_dedications?\M';
  IF _fns IS DISTINCT FROM ARRAY['cc_dsr_erase', 'cc_retention_sweep', 'contact_gift_dedications',
       'guest_gift_dedication_set', 'my_gift_dedications', 'public_guest_receipt', 'set_my_gift_dedication'] THEN
    RAISE EXCEPTION 'FAIL — دالّةٌ أخرى تذكر الجدول: %', _fns;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_views WHERE schemaname = 'public' AND definition ~ 'gift_dedications') THEN
    RAISE EXCEPTION 'FAIL — عرضٌ يذكر الجدول';
  END IF;
  RAISE NOTICE 'PASS — لا تدقيق ولا إشعار ولا بريد ولا شاشة مكتبٍ تعرفها';
END $$;

DO $$ BEGIN RAISE NOTICE '── جميع فحوص «هذا العطاء عن» اجتازت ──'; END $$;
ROLLBACK;
