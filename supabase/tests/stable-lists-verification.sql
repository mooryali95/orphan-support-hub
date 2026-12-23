-- قائمةٌ واحدة بترتيبٍ واحد (20261230301000) — إثبات: ثلاثون طفلاً كُتبوا بالوقت نفسه، كدفعة استيراد.
-- بين كلّ قراءتين تُنقل الصفوف من مواضعها كما تنقلها أيّ كتابةٍ عليها، فما بقي ترتيبه صدفةً تبدّل.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data)
SELECT ('d5a00000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'sl-' || n || '@example.test', now(),
       CASE n WHEN 2 THEN '{"role":"care_org"}' ELSE '{}' END::jsonb FROM generate_series(1, 30) n;
INSERT INTO public.user_roles (user_id, role) VALUES ('d5a00000-0000-4000-8000-000000000001', 'admin');
INSERT INTO public.country_staff (user_id, country_code, role) VALUES ('d5a00000-0000-4000-8000-000000000004', 'SD', 'supervisor');
INSERT INTO public.care_organizations (id, owner_id, name, status, country_code)
VALUES ('d5a10000-0000-4000-8000-000000000001', 'd5a00000-0000-4000-8000-000000000002', 'دار الترتيب', 'approved', 'SD');
INSERT INTO public.orphans (id, code, display_name, monthly_need, currency, org_id, guardian_id, created_by, country, country_code, status, approved_at)
SELECT gen_random_uuid(), 'SLX-' || n, 'طفل ' || n, 200, 'EUR', 'd5a10000-0000-4000-8000-000000000001',
       'd5a00000-0000-4000-8000-000000000003', 'd5a00000-0000-4000-8000-000000000002', 'السودان', 'SD', 'approved', now()
  FROM generate_series(1, 30) n;
INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, started_at)
SELECT 'd5a00000-0000-4000-8000-000000000005', o.id, 20, 'EUR', 'active', now() FROM public.orphans o WHERE o.code LIKE 'SLX-%';

-- كلّ صفٍّ يُكتب من جديد بترتيبٍ عشوائيّ وقيمته هي هي.
CREATE FUNCTION pg_temp.shake() RETURNS void LANGUAGE plpgsql AS $$
DECLARE _t TEXT; _id UUID;
BEGIN
  SET LOCAL session_replication_role = replica;
  FOREACH _t IN ARRAY ARRAY['orphans', 'sponsorships', 'cc_contacts'] LOOP
    FOR _id IN EXECUTE format('SELECT id FROM public.%I ORDER BY random()', _t) LOOP
      EXECUTE format('UPDATE public.%I SET id = id WHERE id = $1', _t) USING _id;
    END LOOP;
  END LOOP;
  SET LOCAL session_replication_role = origin;
END $$;
CREATE FUNCTION pg_temp.ask(_n INT, _call TEXT) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _j JSONB;
BEGIN
  PERFORM set_config('request.jwt.claims', format('{"sub":"d5a00000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"aal2"}', _n), true);
  SET LOCAL ROLE authenticated;
  EXECUTE 'SELECT to_jsonb(public.' || _call || ')' INTO _j;
  RESET ROLE;
  RETURN _j;
END $$;

-- SL-01 الصفحات الثلاث تحمل الثلاثين، كلّ واحدٍ مرّةً واحدة.
DO $$
DECLARE _q RECORD; _page INT; _round INT; _ids TEXT[]; _got TEXT[];
BEGIN
  FOR _q IN SELECT * FROM (VALUES
      ('بحث الأطفال للإدارة', 1, $q$admin_children_search('SLX-', NULL, NULL, NULL, 10, %s)$q$),
      ('بحث الأطفال لفريق الدولة', 4, $q$admin_children_search('SLX-', 'SD', NULL, NULL, 10, %s)$q$),
      ('سجلّ الأطفال', 1, $q$admin_records('orphans', 'SLX-', NULL, 10, %s)$q$),
      ('سجلّ الكفالات', 1, $q$admin_records('sponsorships', 'SLX-', NULL, 10, %s)$q$)) v(label, who, call)
  LOOP
    FOR _round IN 1..3 LOOP
      _got := '{}';
      FOR _page IN 0..2 LOOP
        PERFORM pg_temp.shake();
        SELECT array_agg(r->>'id') INTO _ids FROM jsonb_array_elements(pg_temp.ask(_q.who, format(_q.call, _page * 10))->'rows') r;
        IF cardinality(_ids) IS DISTINCT FROM 10 THEN RAISE EXCEPTION 'FAIL — %: صفحةٌ فيها %', _q.label, cardinality(_ids); END IF;
        _got := _got || _ids;
      END LOOP;
      IF (SELECT count(DISTINCT x) FROM unnest(_got) x) <> 30 THEN
        RAISE EXCEPTION 'FAIL — %: ثلاث صفحاتٍ من عشرة حملت % من 30', _q.label, (SELECT count(DISTINCT x) FROM unnest(_got) x);
      END IF;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'PASS — SL-01: لا يسقط طفلٌ بين صفحتين ولا يتكرّر، ولو كُتبت الدفعة كلّها بوقتٍ واحد';
END $$;

-- SL-02 القائمة التي لا صفحات لها تصل بالحروف نفسها.
DO $$
DECLARE _q RECORD; _was JSONB; _round INT;
BEGIN
  FOR _q IN SELECT * FROM (VALUES ('قائمة الجهة', 2, 'org_orphans()'), ('قائمة الوليّ', 3, 'guardian_orphans()'),
      ('أطفال الوليّ', 3, 'guardian_children_overview()'), ('بحث الأشخاص', 1, $q$admin_find_persons('SLX-', NULL, 50)$q$),
      ('جهات التواصل', 1, 'cc_contact_search(NULL, NULL, NULL, 200)')) v(label, who, call)
  LOOP
    _was := pg_temp.ask(_q.who, _q.call);
    IF jsonb_array_length(_was) < 25 THEN RAISE EXCEPTION 'FAIL — %: لا قائمة تُقاس (%)', _q.label, jsonb_array_length(_was); END IF;
    FOR _round IN 1..3 LOOP
      PERFORM pg_temp.shake();
      IF pg_temp.ask(_q.who, _q.call) <> _was THEN RAISE EXCEPTION 'FAIL — %: تبدّل ترتيبها ولم يتغيّر فيها شيء', _q.label; END IF;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'PASS — SL-02: لا يتبدّل ترتيب قائمةٍ لم يتغيّر فيها شيء';
END $$;

-- SL-03 وما يُقسَّم صفحاتٍ لاحقاً يُرتَّب بما لا يتساوى، فلا يعود الخلل من دالّةٍ جديدة.
DO $$
DECLARE _bad TEXT;
BEGIN
  SELECT string_agg(DISTINCT p.proname || ': ' || m[1], ' · ') INTO _bad
    FROM pg_proc p, regexp_matches(pg_get_functiondef(p.oid), 'ORDER BY ((?:(?!ORDER BY|LIMIT).)*?)\s+LIMIT\s+\S+\s+OFFSET', 'gi') m
   WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND m[1] !~* '(\mid|\mcode|\memail)(\s+DESC)?$';
  IF _bad IS NOT NULL THEN RAISE EXCEPTION 'FAIL — صفحاتٌ يتساوى ترتيبها: %', _bad; END IF;
  RAISE NOTICE 'PASS — SL-03: كلّ قائمةٍ تُقسَّم صفحاتٍ ينتهي ترتيبها بمعرّف';
END $$;
SELECT '── جميع فحوص ترتيب القوائم اجتازت ──' AS done;
ROLLBACK;
