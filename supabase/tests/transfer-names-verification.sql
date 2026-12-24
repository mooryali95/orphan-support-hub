-- أسماء من يُسمّى ورموز المحجوزين ومن يُكلَّف بالحماية (20261230220000)، وسجلّ الأفعال بلا بريدٍ كامل
-- (20261230221000) — إثبات: كلٌّ لمديرٍ بعاملين وحده، ولا يرى منها أكثر ممّا تسمح به القراءة الأصل.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
SELECT pg_temp.open_a();
INSERT INTO public.profiles (id, full_name) SELECT id, 'اسم ' || name FROM tw_people WHERE name NOT IN ('approver2', 'guardian')
  ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name;
UPDATE public.profiles SET full_name = '  ' WHERE id = pg_temp.who('approver2');

-- TN-01 الأبواب الثلاثة لمديرٍ بعاملين.
DO $$
DECLARE _r TEXT; _f TEXT;
BEGIN
  FOREACH _f IN ARRAY ARRAY['admin_transfer_settings_screen()', 'admin_transfer_holds_screen(''LK'')', 'admin_safeguarding_candidates()'] LOOP
    PERFORM pg_temp.want('زائر', 'anon', _f, 'no_grant');
    FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'guardian', 'viewer', 'entry', 'supervisor', 'preparer', 'confirmer'] LOOP
      PERFORM pg_temp.want('من ليس مديراً: ' || _r, _r, _f, 'not_authorised'); END LOOP;
    PERFORM pg_temp.want('جلسةٌ ضعيفة', 'plain', _f, 'mfa_required', 'aal1');
  END LOOP;
  RAISE NOTICE 'PASS — TN-01: الأسماء والرموز لمديرٍ بعاملين وحده';
END $$;

-- TN-02 الإعداد: اسم كلّ من يُسمّى ومن سُمّي ومن اقترح، ولا بريد كاملاً، ولا اسم لمن لا يظهر في القراءة الأصل.
DO $$
DECLARE _j JSONB := pg_temp.as_user('plain', 'admin_transfer_settings_screen()'); _base JSONB := pg_temp.as_user('plain', 'admin_transfer_settings()');
        _s JSONB := _j->'settings'->0; _extra INTEGER;
BEGIN
  IF (_j - 'names' - 'proposers' - 'deciders') IS DISTINCT FROM _base THEN RAISE EXCEPTION 'FAIL — الغلاف غيّر القراءة الأصل'; END IF;
  IF _j->'names'->>(_s->'preparers'->0->>'id') IS NULL OR _j->'names'->>(pg_temp.who('supervisor')::text) IS DISTINCT FROM 'اسم supervisor' THEN
    RAISE EXCEPTION 'FAIL — مسمًّى بلا اسم: %', _j->'names'; END IF;
  IF _j->'names' ? pg_temp.who('approver2')::text THEN RAISE EXCEPTION 'FAIL — اسمٌ فارغ عُرض اسماً'; END IF;
  IF _j->'names' ? pg_temp.who('sponsor')::text OR _j->'names' ? pg_temp.who('viewer')::text OR _j->'names' ? pg_temp.who('owner')::text THEN
    RAISE EXCEPTION 'FAIL — اسم من لا يُسمّى خرج: %', _j->'names'; END IF;
  IF _j::text LIKE '%@example.test%' AND _j::text ~ '[a-z0-9-]{4,}@example' THEN RAISE EXCEPTION 'FAIL — بريدٌ كامل: %', _j; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(_j->'names') k WHERE NOT (_base::text LIKE '%' || k || '%')) THEN
    RAISE EXCEPTION 'FAIL — اسمٌ لا صاحب له في الشاشة'; END IF;
  RAISE NOTICE 'PASS — TN-02: من يُسمّى ومن اقترح باسمه، ولا أحد غيرهم';
END $$;

-- TN-03 المحجوز برمز ملفّه، وللمسؤول وغيره الرمز نفسه، ومن يملك الجهة لا يصله رمز.
DO $$
DECLARE _j JSONB; _o JSONB; _e JSONB; _k INTEGER; _p UUID;
BEGIN
  _p := pg_temp.tf_paid(pg_temp.child(2), 40, 'USD', pg_temp.last_month() + 6, NULL, 'fake');
  _e := pg_temp.as_user('plain', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(1), 'review', 'ملاحظةٌ للمراجعة'));
  PERFORM pg_temp.as_user('officer', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(3), 'safeguarding', 'ملاحظةٌ للمسؤول'));
  PERFORM pg_temp.as_user('plain', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'payment', _p, 'amount', 'راجعوا الحساب'));
  PERFORM pg_temp.as_user('plain', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'org', pg_temp.org_a(), 'amount', 'راجعوا الجهة'));
  _j := pg_temp.as_user('plain', 'admin_transfer_holds_screen(''LK'')'); _o := pg_temp.as_user('officer', 'admin_transfer_holds_screen(''LK'')');
  IF (_j - 'codes') IS DISTINCT FROM pg_temp.as_user('plain', 'admin_transfer_exclusions(''LK'')') THEN RAISE EXCEPTION 'FAIL — الغلاف غيّر القراءة الأصل'; END IF;
  IF _j->'codes'->>(_e->>'id') IS DISTINCT FROM 'TW-1' THEN RAISE EXCEPTION 'FAIL — رمز الطفل المحجوز: %', _j->'codes'; END IF;
  SELECT count(*) INTO _k FROM jsonb_object_keys(_j->'codes');
  IF _k <> 3 OR _j->'codes' IS DISTINCT FROM _o->'codes' THEN RAISE EXCEPTION 'FAIL — الرموز %، وعند المسؤول %', _j->'codes', _o->'codes'; END IF;
  IF NOT (pg_temp.as_user('plain', 'admin_transfer_holds_screen(''PK'')')->'codes' = '{}'::jsonb) THEN RAISE EXCEPTION 'FAIL — رمزٌ من دولةٍ أخرى'; END IF;
  INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.who('owner'), 'admin') ON CONFLICT DO NOTHING;
  _j := pg_temp.as_user('owner', 'admin_transfer_holds_screen(''LK'')');
  IF jsonb_array_length(_j->'items') <> 0 OR _j->'codes' <> '{}'::jsonb THEN RAISE EXCEPTION 'FAIL — مديرٌ يملك الجهة قرأ رموزها: %', _j; END IF;
  _j := pg_temp.as_user('owner', 'admin_transfer_settings_screen()');
  IF jsonb_array_length(_j->'settings') <> 0 OR _j->'proposers' <> '{}'::jsonb THEN RAISE EXCEPTION 'FAIL — مديرٌ يملك الجهة قرأ من اقترح إعدادها: %', _j; END IF;
  DELETE FROM public.user_roles WHERE user_id = pg_temp.who('owner') AND role = 'admin';
  RAISE NOTICE 'PASS — TN-03: كلّ محجوزٍ برمزه، والرمز لا يقول أكثر ممّا يقوله السطر';
END $$;

-- TN-04 من يُكلَّف بالحماية: مديرٌ غيري بعاملٍ ثانٍ وليس مكلَّفاً، ومن بلا عاملٍ يُعدّ ولا يُسمّى.
DO $$
DECLARE _j JSONB; _bare UUID := pg_temp.tf_user('tn-bare@example.test', true, false); _ids TEXT[];
BEGIN
  _j := pg_temp.as_user('plain', 'admin_safeguarding_candidates()');
  SELECT array_agg(x->>'user_id') INTO _ids FROM jsonb_array_elements(_j->'people') x;
  IF pg_temp.who('plain')::text = ANY (_ids) THEN RAISE EXCEPTION 'FAIL — عُرض عليه أن يكلّف نفسه'; END IF;
  IF _j->'requests' <> '[]'::jsonb OR (_j->>'active')::int <> 1 THEN RAISE EXCEPTION 'FAIL — طلبٌ ولم يُطلب، أو عدد المسؤولين: %', _j; END IF;
  IF pg_temp.who('sponsor')::text = ANY (_ids) OR pg_temp.who('supervisor')::text = ANY (_ids) THEN RAISE EXCEPTION 'FAIL — عُرض من ليس مديراً'; END IF;
  IF _bare::text = ANY (_ids) OR (_j->>'no_factor')::int < 1 THEN RAISE EXCEPTION 'FAIL — مديرٌ بلا عاملٍ ثانٍ: %', _j; END IF;
  IF NOT pg_temp.who('decider')::text = ANY (_ids) OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'people') x
       WHERE x->>'user_id' = pg_temp.who('decider')::text AND x->>'name' = 'اسم decider' AND x->>'email_masked' LIKE '%•%') THEN
    RAISE EXCEPTION 'FAIL — الاسم والبريد المقنّع: %', _j; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('plain'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  PERFORM public.admin_safeguarding_officer_set(pg_temp.who('decider'), true, 'تكليفٌ من القائمة');
  -- طلبٌ ينتظر مديراً آخر: يخرج من القائمة، ويقرؤه من يعتمده باسمي الطالب والمعنيّ، ويُعرف طلبُ من هو.
  _j := pg_temp.as_user('plain', 'admin_safeguarding_candidates()');
  IF _j->'people' @> jsonb_build_array(jsonb_build_object('user_id', pg_temp.who('decider'))) THEN RAISE EXCEPTION 'FAIL — من طُلب له ما زال في القائمة'; END IF;
  _j := pg_temp.as_user('owner', 'admin_safeguarding_candidates()');
  IF _j->>'code' IS DISTINCT FROM 'not_admin' AND _j->'requests' IS NOT NULL THEN RAISE EXCEPTION 'FAIL — من ليس مديراً يقرأ الطلب: %', _j; END IF;
  _j := pg_temp.as_user('decider', 'admin_safeguarding_candidates()');
  IF NOT (_j->'requests'->0->>'about_me')::boolean OR (_j->'requests'->0->>'mine')::boolean
     OR _j->'requests'->0->>'subject' NOT LIKE 'اسم decider · %•%' OR _j->'requests'->0->>'by' NOT LIKE 'اسم plain · %•%'
     OR _j->'requests'->0->>'reason' <> 'تكليفٌ من القائمة' THEN RAISE EXCEPTION 'FAIL — الطلب لا يقول من ولِمَ: %', _j->'requests'; END IF;
  INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.who('decider'), pg_temp.who('plain'));
  UPDATE public.cc_safeguarding_officer_requests SET decision = 'approved', decided_by = pg_temp.who('officer'), decided_at = now();
  _j := pg_temp.as_user('plain', 'admin_safeguarding_candidates()');
  IF _j->'people' @> jsonb_build_array(jsonb_build_object('user_id', pg_temp.who('decider'))) THEN RAISE EXCEPTION 'FAIL — المكلَّف ما زال في القائمة'; END IF;
  IF _j->'names'->>(pg_temp.who('decider')::text) IS DISTINCT FROM 'اسم decider' THEN RAISE EXCEPTION 'FAIL — المكلَّف بلا اسم: %', _j->'names'; END IF;
  IF (SELECT string_agg(k, ',') FROM jsonb_array_elements(_j->'people') x, jsonb_object_keys(x) k WHERE k NOT IN ('user_id', 'name', 'email_masked')) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL — حقلٌ زائد في القائمة'; END IF;
  RAISE NOTICE 'PASS — TN-04: من يُكلَّف يُختار باسمه، ولا يُعرض من لا يصلح';
END $$;

-- TN-05 سجلّ القرارات وسجلّ التدقيق: كافلٌ بلا اسم يُعرض بريده مقنّعاً، والفعل ذو النقطة يُرشَّح.
DO $$
DECLARE _j JSONB; _who UUID := pg_temp.who('guardian');
BEGIN
  UPDATE auth.users SET email = 'noname.donor@example.test' WHERE id = _who;
  UPDATE public.profiles SET full_name = NULL WHERE id = _who;
  INSERT INTO public.audit_log (actor_id, action, entity) VALUES (_who, 'billing.portal_opened', 'sponsorship');
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.who('plain'), 'role', 'authenticated', 'aal', 'aal2')::text, true);
  FOR _j IN SELECT public.admin_decision_log() UNION ALL SELECT public.admin_audit_log(_action => 'billing.portal_opened') LOOP
    IF _j::text LIKE '%noname.donor@example.test%' THEN RAISE EXCEPTION 'FAIL — بريدٌ كامل في السجلّ'; END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_j->'rows') x WHERE x->>'action' = 'billing.portal_opened' AND x->>'actor' = public.mask_email('noname.donor@example.test')) THEN
      RAISE EXCEPTION 'FAIL — السطر غاب أو بلا بريدٍ مقنّع: %', _j; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.admin_audit_log(_action => 'billing.portal_opened')->'rows') x WHERE x->>'action' <> 'billing.portal_opened') THEN
    RAISE EXCEPTION 'FAIL — المرشّح لم يُرشِّح'; END IF;
  INSERT INTO public.audit_log (actor_id, action, entity, entity_id) VALUES (_who, 'orphan.profile_saved', 'orphan', pg_temp.child(1));
  SELECT x INTO _j FROM jsonb_array_elements(public.admin_audit_log(_action => 'orphan.profile_saved')->'rows') x LIMIT 1;
  IF _j->>'code' IS DISTINCT FROM 'TW-1' OR _j->>'entity_id' IS NOT NULL THEN RAISE EXCEPTION 'FAIL — ملفّ الطفل بمعرّفه لا برمزه: %', _j; END IF;
  RAISE NOTICE 'PASS — TN-05: السجلّ بلا بريدٍ كامل، وأفعاله تُرشَّح';
END $$;
ROLLBACK;
