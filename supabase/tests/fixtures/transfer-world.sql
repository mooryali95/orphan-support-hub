-- عالَمٌ صغير لاختبارات التحويل: جهتان في دولتين، وكلّ دورٍ باسمه. يُضمَّن بعد transfer-fixture.sql.
-- `as_user('approver', $q$ transfer_batch_prepare(...) $q$)` ينادي بصفة الشخص وجلسته، ويعيد رفض 42501
-- رمزاً كغيره ومعه raised=true، فيُقارَن كلّ جوابٍ برمزه.
CREATE TEMP TABLE tw_people (name TEXT PRIMARY KEY, id UUID NOT NULL);
GRANT SELECT ON tw_people TO PUBLIC;
INSERT INTO tw_people
SELECT n, pg_temp.tf_user('tw-' || n || '@example.test', n IN ('proposer', 'decider', 'approver', 'approver2', 'officer', 'finance', 'plain'))
  FROM unnest(ARRAY['proposer', 'decider', 'approver', 'approver2', 'officer', 'finance', 'plain', 'preparer', 'preparer2',
    'confirmer', 'viewer', 'entry', 'supervisor', 'pk_entry', 'owner', 'owner_pk', 'guardian', 'sponsor', 'sponsor2', 'stranger']) n;
CREATE FUNCTION pg_temp.who(_name TEXT) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM pg_temp.tw_people WHERE name = _name $$;

INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('LK', pg_temp.who('preparer'), 'data_entry'), ('LK', pg_temp.who('preparer2'), 'supervisor'),
  ('LK', pg_temp.who('confirmer'), 'supervisor'), ('LK', pg_temp.who('viewer'), 'viewer'),
  ('LK', pg_temp.who('entry'), 'data_entry'), ('LK', pg_temp.who('supervisor'), 'supervisor'),
  ('PK', pg_temp.who('pk_entry'), 'data_entry');
INSERT INTO public.care_organizations (id, owner_id, name, status, country_code) VALUES
  ('aa000000-0000-4000-8000-00000000000a', pg_temp.who('owner'), 'دار الرحمة', 'approved', 'LK'),
  ('aa000000-0000-4000-8000-00000000000b', pg_temp.who('owner_pk'), 'دار باكستان', 'approved', 'PK');
INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('guardian'), 'guardian') ON CONFLICT DO NOTHING;
INSERT INTO public.orphans (id, code, display_name, org_id, country, country_code, monthly_need, currency, status, approved_at)
SELECT ('ac000000-0000-4000-8000-00000000000' || n)::uuid, 'TW-' || n, 'طفل ' || n,
       CASE WHEN n < 9 THEN 'aa000000-0000-4000-8000-00000000000a'::uuid ELSE 'aa000000-0000-4000-8000-00000000000b'::uuid END,
       CASE WHEN n < 9 THEN 'سريلانكا' ELSE 'باكستان' END, CASE WHEN n < 9 THEN 'LK' ELSE 'PK' END, 200, 'USD', 'approved', now()
  FROM generate_series(1, 9) n;
UPDATE public.orphans SET guardian_id = pg_temp.who('guardian') WHERE id = 'ac000000-0000-4000-8000-000000000001';

CREATE FUNCTION pg_temp.child(_n INTEGER) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('ac000000-0000-4000-8000-00000000000' || _n)::uuid $$;
CREATE FUNCTION pg_temp.org_a() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT 'aa000000-0000-4000-8000-00000000000a'::uuid $$;
CREATE FUNCTION pg_temp.last_month() RETURNS date LANGUAGE sql STABLE AS $$ SELECT (date_trunc('month', public.transfer_today()) - interval '1 month')::date $$;

-- نداءٌ بصفة شخصٍ وجلسته. `anon` زائر.
CREATE FUNCTION pg_temp.as_user(_name TEXT, _call TEXT, _aal TEXT DEFAULT 'aal2') RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE _j JSONB; _uid UUID := pg_temp.who(_name);
BEGIN
  IF _name <> 'anon' AND _uid IS NULL THEN RAISE EXCEPTION 'لا شخص باسم %', _name; END IF;
  PERFORM set_config('request.jwt.claims', CASE WHEN _name = 'anon' THEN '{"role":"anon"}'
    ELSE json_build_object('sub', _uid, 'role', 'authenticated', 'aal', _aal)::text END, true);
  EXECUTE CASE WHEN _name = 'anon' THEN 'SET LOCAL ROLE anon' ELSE 'SET LOCAL ROLE authenticated' END;
  BEGIN
    EXECUTE 'SELECT to_jsonb(public.' || _call || ')' INTO _j;
  EXCEPTION WHEN insufficient_privilege THEN
    _j := jsonb_build_object('ok', false, 'raised', true, 'code', CASE WHEN SQLERRM LIKE 'permission denied%' THEN 'no_grant' ELSE SQLERRM END);
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN _j;
END $$;
-- الجواب رفضٌ بهذا الرمز، وإلا يسقط الاختبار باسمه.
CREATE FUNCTION pg_temp.want(_label TEXT, _name TEXT, _call TEXT, _code TEXT, _aal TEXT DEFAULT 'aal2') RETURNS void LANGUAGE plpgsql AS $$
DECLARE _j JSONB := pg_temp.as_user(_name, _call, _aal);
BEGIN
  IF COALESCE(_j->>'code', 'ok') IS DISTINCT FROM _code OR (_j->>'ok')::boolean IS DISTINCT FROM (_code = 'ok') THEN
    RAISE EXCEPTION 'FAIL — % (%): أُريد % وجاء %', _label, _name, _code, _j;
  END IF;
END $$;
