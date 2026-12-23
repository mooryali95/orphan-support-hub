-- عملة العرض تتبع بلد الكافل: أسعارٌ تكتبها الإدارة وحدها مع التدقيق، والقراءة العامة
-- أحدث سعرٍ فقط، والسعر الأقدم من العمر الأقصى أو الغائب لا يُعرض به مقابلٌ محلي.
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
INSERT INTO auth.users (id, email) VALUES
  ('d4c00000-0000-4000-8000-000000000001', 'fxd-admin@example.test'),
  ('d4c00000-0000-4000-8000-000000000002', 'fxd-user@example.test');
INSERT INTO public.user_roles (user_id, role) VALUES
  ('d4c00000-0000-4000-8000-000000000001', 'admin');

CREATE OR REPLACE FUNCTION pg_temp.as_user(_n INTEGER) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"d4c00000-0000-4000-8000-00000000000%s","role":"authenticated"}', _n), true);
$$;

DO $$
DECLARE _q JSONB; _o JSONB; _ok BOOLEAN; _old UUID; _id UUID; _day DATE;
BEGIN
  IF public.fx_max_age_days() <> 7 THEN RAISE EXCEPTION 'FAIL: default max age is not 7'; END IF;
  RAISE NOTICE 'PASS: العمر الأقصى الافتراضي سبعة أيام';

  -- غير المشرف لا يكتب سعراً ولا عمراً ولا يقرأ اللوحة
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(2);
  _ok := false;
  BEGIN PERFORM public.admin_set_fx_rate('USD', 'EGP', 50, CURRENT_DATE, 'forged');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL: non admin wrote a rate'; END IF;
  _ok := false;
  BEGIN PERFORM public.admin_set_fx_max_age(30);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL: non admin set max age'; END IF;
  _ok := false;
  BEGIN PERFORM public.admin_fx_overview();
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL: non admin read fx overview'; END IF;
  _ok := false;
  BEGIN PERFORM 1 FROM public.fx_rates;
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL: client reads fx_rates directly'; END IF;
  RAISE NOTICE 'PASS: الكتابة واللوحة للمشرف وحده، والجدول محجوب';

  -- لا سعر: لا مقابل
  _q := public.public_fx_quote('USD', 'EGP');
  IF (_q->>'fresh')::boolean OR _q->'rate' <> 'null'::jsonb THEN RAISE EXCEPTION 'FAIL: missing rate shown %', _q; END IF;
  RAISE NOTICE 'PASS: سعرٌ غائب لا يُعرض';

  -- المشرف يكتب سعراً قديماً ثم حديثاً
  PERFORM pg_temp.as_user(1);
  PERFORM public.admin_set_fx_rate('USD', 'EGP', 48, CURRENT_DATE - 10, 'desk old');
  PERFORM pg_temp.as_user(2);
  _q := public.public_fx_quote('USD', 'EGP');
  IF (_q->>'fresh')::boolean OR _q->'rate' <> 'null'::jsonb THEN RAISE EXCEPTION 'FAIL: stale rate shown %', _q; END IF;
  RAISE NOTICE 'PASS: سعرٌ أقدم من العمر الأقصى لا يُعرض';

  PERFORM pg_temp.as_user(1);
  PERFORM public.admin_set_fx_rate('USD', 'EGP', 50, CURRENT_DATE - 1, 'desk');
  PERFORM pg_temp.as_user(2);
  _q := public.public_fx_quote('usd', 'egp');
  IF NOT (_q->>'fresh')::boolean OR (_q->>'rate')::numeric <> 50 OR (_q->>'as_of')::date <> CURRENT_DATE - 1
     OR _q ? 'source' THEN
    RAISE EXCEPTION 'FAIL: latest rate %', _q;
  END IF;
  _q := public.public_fx_quote('EGP', 'USD');
  IF (_q->>'rate')::numeric <> 0.02 THEN RAISE EXCEPTION 'FAIL: inverse rate %', _q; END IF;
  RAISE NOTICE 'PASS: القراءة العامة أحدث سعرٍ فقط، مباشراً ومعكوساً، بلا مصدر';

  -- المعروض بمعرّفه: الصفّ الحالي، وصفٌّ أسبق ما زال ضمن العمر، يُقرآن للخادم؛ والقديم لا
  _id := (public.public_fx_quote('USD', 'EGP')->>'id')::uuid;
  IF _id IS NULL THEN RAISE EXCEPTION 'FAIL: quote without row id'; END IF;
  PERFORM pg_temp.as_user(1);
  PERFORM public.admin_set_fx_rate('USD', 'EGP', 51, CURRENT_DATE, 'desk new');
  RESET ROLE;
  _q := public.fx_quote_check(_id, 'USD', 'EGP');
  IF NOT (_q->>'fresh')::boolean OR (_q->>'rate')::numeric <> 50 OR (_q->>'id')::uuid <> _id THEN
    RAISE EXCEPTION 'FAIL: shown row within max age %', _q;
  END IF;
  IF (public.fx_quote_check(_id, 'USD', 'GBP')->>'fresh')::boolean THEN RAISE EXCEPTION 'FAIL: other pair accepted'; END IF;
  SELECT id INTO _old FROM public.fx_rates WHERE source = 'desk old';
  IF (public.fx_quote_check(_old, 'USD', 'EGP')->>'fresh')::boolean THEN RAISE EXCEPTION 'FAIL: stale shown row accepted'; END IF;
  _ok := false;
  BEGIN SET LOCAL ROLE anon; PERFORM public.fx_quote_check(_id, 'USD', 'EGP');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  RESET ROLE;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL: anon read fx_quote_check'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(2);
  RAISE NOTICE 'PASS: المعروض يُتحقَّق بمعرّف صفّه، حالياً أو ضمن العمر الأقصى';

  -- العمر الأقصى يضيق فيُخفي السعر
  PERFORM pg_temp.as_user(1);
  PERFORM public.admin_set_fx_max_age(1);
  _o := public.admin_fx_overview();
  IF (_o->>'max_age_days')::int <> 1 OR jsonb_array_length(_o->'rates') < 1 THEN
    RAISE EXCEPTION 'FAIL: overview %', _o;
  END IF;
  _ok := false;
  BEGIN PERFORM public.admin_set_fx_max_age(0);
  EXCEPTION WHEN invalid_parameter_value THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL: max age 0 accepted'; END IF;
  PERFORM public.admin_set_fx_max_age(0 + 1);
  RESET ROLE;
  -- سعر الأمس ضمن يومٍ واحد ما زال صالحاً؛ نجعله أقدم
  UPDATE public.fx_rates SET as_of = CURRENT_DATE - 2 WHERE base = 'USD' AND quote = 'EGP' AND source = 'desk';
  UPDATE public.fx_rates SET as_of = CURRENT_DATE - 3 WHERE base = 'USD' AND quote = 'EGP' AND source = 'desk new';
  IF (public.public_fx_quote('USD', 'EGP')->>'fresh')::boolean THEN RAISE EXCEPTION 'FAIL: max age ignored'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.audit_log WHERE action = 'fx_rate.max_age') THEN
    RAISE EXCEPTION 'FAIL: max age not audited';
  END IF;
  RAISE NOTICE 'PASS: العمر الأقصى يضبطه المشرف ويُدوَّن، وما تجاوزه يُخفى';

  -- يوم السعر يوم الرياض مهما كان يوم الخادم: الجلسة هنا تتأخّر عنه يوماً كاملاً في أيّ ساعة
  SET LOCAL timezone TO '<far>+27';
  _day := public.transfer_today();
  IF CURRENT_DATE >= _day THEN RAISE EXCEPTION 'FAIL: the session day is not behind Riyadh'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user(1);
  PERFORM public.admin_set_fx_rate('USD', 'EGP', 52, _day, 'desk today');
  _ok := false;
  BEGIN PERFORM public.admin_set_fx_rate('USD', 'EGP', 52, _day + 1, 'desk tomorrow');
  EXCEPTION WHEN invalid_parameter_value THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL: a rate of tomorrow accepted'; END IF;
  RESET ROLE;
  IF (SELECT source FROM public.admin_fx_firm('USD', 'EGP')) IS DISTINCT FROM 'desk today' THEN
    RAISE EXCEPTION 'FAIL: the rate of today is not counted yet';
  END IF;
  SET LOCAL timezone TO 'UTC';
  RAISE NOTICE 'PASS: سعر يوم الرياض يُقبل ويُحسب به في الحال، وسعر غدٍ يُردّ، في أيّ ساعة';
END $$;
ROLLBACK;
