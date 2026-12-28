-- مسحٌ عامّ: كلّ دالّةٍ في pg_proc يستطيع الدور نداءها، وكلّ جدولٍ يقرؤه أو يكتبه، بلا قائمةٍ تُكتب باليد.
-- مُعاملاتها من أسمائها وأنواعها: المعرّف من الجدول الذي تبحث فيه الدالّة به (يُستخرج من نصّها)، والنصّ من أوّل
-- قيمةٍ تقارنه بها، والبلد والعملة والسبب بقيمٍ حقيقية. يُضمَّن داخل المعاملة بعد أن يكتمل العالم.
--   SELECT pg_temp.sweep_plan();                       يبني النداءات مرّةً واحدة
--   pg_temp.sweep('sponsor', 'aal1')                   جوابُ كلّ نداءٍ لهذا الشخص (`anon` زائر، `key` مفتاحٌ خارجي)
--   pg_temp.sweep_in('بلاغ', 'sponsor', 'aal1')         الأجوبة نفسها والحال من `sweep_states` قائمة، ثم يُتراجع عنها
--   pg_temp.sweep_differ(...)                          ما اختلف بين حالين. يُعاد ما اختلف مراراً، فما يتبدّل من نفسه يُطرح
CREATE TEMP TABLE sweep_calls (n INTEGER GENERATED ALWAYS AS IDENTITY, role TEXT NOT NULL, key TEXT NOT NULL, call TEXT NOT NULL, real_ids INTEGER NOT NULL DEFAULT 0);
CREATE TEMP TABLE sweep_states (name TEXT PRIMARY KEY, put TEXT NOT NULL);
-- الاسمُ وحده لا يقول الجدول في هذه: يُقال هنا.
CREATE TEMP TABLE sweep_ids (arg TEXT PRIMARY KEY, id TEXT);

CREATE FUNCTION pg_temp.sweep_value(_type TEXT, _arg TEXT, _src TEXT, _fn TEXT) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE _t TEXT; _v TEXT; _m TEXT[];
BEGIN
  -- ما قيل عن هذه الدالّة بعينها أوّلاً.
  SELECT id INTO _v FROM pg_temp.sweep_ids WHERE arg = _fn || ' ' || _arg;
  IF _v IS NOT NULL THEN RETURN quote_literal(_v) || '::' || _type; END IF;
  IF _type = 'uuid' THEN
    -- الجدول الذي يُبحث فيه بهذا المُعامل، بأوّل صفٍّ فيه.
    FOR _m IN SELECT regexp_matches(_src, 'public\.([a-z_0-9]+)(?:(?!public\.).)*?\mid\s*=\s*' || _arg || '\M', 'g') LOOP
      _t := _m[1];
      IF to_regclass('public.' || _t) IS NOT NULL AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.' || _t) AND attname = 'id' AND atttypid = 'uuid'::regtype) THEN
        SELECT id INTO _v FROM pg_temp.sweep_ids WHERE arg = 'table ' || _t;
        IF NOT FOUND THEN EXECUTE format('SELECT id::text FROM public.%I ORDER BY id LIMIT 1', _t) INTO _v; END IF;
        IF _v IS NOT NULL THEN RETURN quote_literal(_v) || '::uuid'; END IF;
      END IF;
    END LOOP;
    SELECT id INTO _v FROM pg_temp.sweep_ids WHERE arg = _arg;
    RETURN quote_literal(COALESCE(_v, '00000000-0000-4000-8000-0000000000ff')) || '::uuid';
  END IF;
  SELECT id INTO _v FROM pg_temp.sweep_ids WHERE arg = _arg AND _type NOT IN ('jsonb', 'text[]', 'uuid[]');
  IF _v IS NOT NULL THEN RETURN quote_literal(_v) || '::' || _type; END IF;
  RETURN CASE _type
    WHEN 'text' THEN COALESCE((SELECT quote_literal(m[1]) FROM regexp_matches(_src, '\m' || _arg || '\s+(?:NOT\s+)?(?:IN\s*\(|IS\s+DISTINCT\s+FROM|<>|=)\s*''([^'']+)''') m LIMIT 1), '''سببٌ مكتوبٌ للاختبار''')
    WHEN 'boolean' THEN 'true' WHEN 'integer' THEN '3' WHEN 'numeric' THEN '50'
    WHEN 'date' THEN 'public.transfer_today()' WHEN 'timestamp with time zone' THEN 'now()'
    WHEN 'jsonb' THEN CASE WHEN _src ~ ('jsonb_array_(elements|length)\((COALESCE\()?' || _arg || '\M') THEN '''[{}]''::jsonb' ELSE '''{}''::jsonb' END
    WHEN 'uuid[]' THEN format('ARRAY[%L]::uuid[]', (SELECT id FROM pg_temp.sweep_ids WHERE arg = '_user')) WHEN 'text[]' THEN 'ARRAY[''x'']'
    ELSE 'NULL::' || _type END;
END $fn$;

CREATE FUNCTION pg_temp.sweep_plan() RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE _p RECORD; _role TEXT; _args TEXT; _all TEXT; _i INTEGER; _v TEXT; _type TEXT; _r RECORD; _cols TEXT; _real INTEGER;
BEGIN
  FOR _p IN SELECT p.oid, p.oid::regprocedure::text AS sig, p.proname, p.prosrc, p.proargtypes, p.proargnames, p.pronargs, p.pronargdefaults,
                   -- الأدوار التي تصل الدالّة. مفتاحُ المنصّة الخارجية لا يصل إلا دوالّ الخادم التي أوّل مُعاملها `_client`.
                   array_remove(ARRAY[CASE WHEN has_function_privilege('anon', p.oid, 'execute') THEN 'anon' END,
                     CASE WHEN has_function_privilege('authenticated', p.oid, 'execute') THEN 'authenticated' END,
                     CASE WHEN p.proargnames[1] = '_client' AND has_function_privilege('service_role', p.oid, 'execute') THEN 'service_role' END], NULL) AS roles
              FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.prorettype <> 'trigger'::regtype ORDER BY 2 LOOP
    CONTINUE WHEN cardinality(_p.roles) = 0;
    _args := ''; _all := ''; _real := 0;
    FOR _i IN 1.._p.pronargs LOOP
      _type := _p.proargtypes[_i - 1]::regtype::text;
      _v := pg_temp.sweep_value(_type, COALESCE(_p.proargnames[_i], ''), _p.prosrc, _p.proname);
      IF _type = 'uuid' AND _v NOT LIKE '%0000000000ff%' THEN _real := _real + 1; END IF;
      _v := CASE WHEN COALESCE(_p.proargnames[_i], '') = '' THEN _v ELSE quote_ident(_p.proargnames[_i]) || ' => ' || _v END;
      IF _i <= _p.pronargs - _p.pronargdefaults THEN _args := concat_ws(', ', NULLIF(_args, ''), _v); _all := _args;
      -- المُعامل الاختياري يُملأ في نداءٍ ثانٍ حين يكون معرّفاً أو بلداً: يضيّق الجواب على طفلٍ أو دولة.
      ELSIF _type = 'uuid' OR _p.proargnames[_i] IN ('_country', '_q', '_search', '_email') THEN _all := concat_ws(', ', NULLIF(_all, ''), _v); END IF;
    END LOOP;
    FOREACH _role IN ARRAY _p.roles LOOP
      INSERT INTO pg_temp.sweep_calls (role, key, call, real_ids) VALUES (_role, _p.sig, format('SELECT string_agg(x::text, E''\n'') FROM public.%I(%s) x', _p.proname, _args), _real);
      IF _all <> _args THEN INSERT INTO pg_temp.sweep_calls (role, key, call, real_ids) VALUES (_role, _p.sig || ' كاملةً', format('SELECT string_agg(x::text, E''\n'') FROM public.%I(%s) x', _p.proname, _all), _real); END IF;
    END LOOP;
  END LOOP;
  -- الجداول: قراءةُ ما يُقرأ، وتعديلٌ لا يغيّر شيئاً وحذفٌ وإدراجُ نسخة: العددُ أو نصّ الرفض هو الجواب.
  FOR _r IN SELECT c.oid, c.relname, r.role FROM pg_class c, unnest(ARRAY['anon', 'authenticated']) r(role)
             WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'v', 'm', 'p') ORDER BY 2, 3 LOOP
    SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO _cols FROM pg_attribute WHERE attrelid = _r.oid AND attnum > 0 AND NOT attisdropped AND has_column_privilege(_r.role, _r.oid, attnum, 'SELECT');
    IF _cols IS NOT NULL THEN INSERT INTO pg_temp.sweep_calls (role, key, call) VALUES (_r.role, 'قراءة ' || _r.relname, format('SELECT string_agg(x::text, E''\n'' ORDER BY x::text) FROM (SELECT %s FROM public.%I) x', _cols, _r.relname)); END IF;
    SELECT string_agg(format('%1$I = %1$I', attname), ', ' ORDER BY attnum) INTO _cols FROM pg_attribute
     WHERE attrelid = _r.oid AND attnum > 0 AND NOT attisdropped AND attgenerated = '' AND attidentity = '' AND has_column_privilege(_r.role, _r.oid, attnum, 'UPDATE') AND has_column_privilege(_r.role, _r.oid, attnum, 'SELECT');
    IF _cols IS NOT NULL THEN INSERT INTO pg_temp.sweep_calls (role, key, call) VALUES (_r.role, 'تعديل ' || _r.relname, format('WITH w AS (UPDATE public.%I SET %s RETURNING 1) SELECT count(*)::text FROM w', _r.relname, _cols)); END IF;
    IF has_table_privilege(_r.role, _r.oid, 'DELETE') THEN INSERT INTO pg_temp.sweep_calls (role, key, call) VALUES (_r.role, 'حذف ' || _r.relname, format('WITH w AS (DELETE FROM public.%I RETURNING 1) SELECT count(*)::text FROM w', _r.relname)); END IF;
    SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO _cols FROM pg_attribute WHERE attrelid = _r.oid AND attnum > 0 AND NOT attisdropped AND attgenerated = '' AND attidentity = '' AND has_column_privilege(_r.role, _r.oid, attnum, 'INSERT') AND attname <> 'id';
    IF _cols IS NOT NULL THEN
      EXECUTE format('SELECT to_jsonb(t)::text FROM public.%I t ORDER BY t::text LIMIT 1', _r.relname) INTO _v;
      IF _v IS NOT NULL THEN INSERT INTO pg_temp.sweep_calls (role, key, call) VALUES (_r.role, 'إدراج ' || _r.relname,
        format('WITH w AS (INSERT INTO public.%1$I (%2$s) SELECT %2$s FROM jsonb_populate_record(NULL::public.%1$I, %3$L) RETURNING 1) SELECT count(*)::text FROM w', _r.relname, _cols, _v)); END IF;
    END IF;
  END LOOP;
END $fn$;

-- نداءٌ واحد في معاملةٍ فرعية تُرجَع، فلا يبقى لدالّةٍ تكتب أثر.
CREATE FUNCTION pg_temp.sweep_one(_call TEXT) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE _v TEXT;
BEGIN
  EXECUTE _call INTO _v;
  RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = COALESCE(_v, '');
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RETURN SQLERRM; WHEN OTHERS THEN RETURN 'رفض: ' || SQLERRM;
END $fn$;
GRANT EXECUTE ON FUNCTION pg_temp.sweep_one(TEXT) TO PUBLIC;

-- جوابُ كلّ نداء، أو نداءاتٍ بعينها. المصفوفة بترتيب `sweep_calls.n`.
CREATE FUNCTION pg_temp.sweep(_who TEXT, _aal TEXT, _only INTEGER[] DEFAULT NULL) RETURNS TABLE (n INTEGER, said TEXT) LANGUAGE plpgsql AS $fn$
DECLARE _c RECORD; _calls INTEGER[]; _texts TEXT[]; _i INTEGER; _role TEXT := CASE _who WHEN 'anon' THEN 'anon' WHEN 'key' THEN 'service_role' ELSE 'authenticated' END;
BEGIN
  SELECT array_agg(c.n ORDER BY c.n), array_agg(c.call ORDER BY c.n) INTO _calls, _texts FROM pg_temp.sweep_calls c WHERE c.role = _role AND (_only IS NULL OR c.n = ANY (_only));
  PERFORM set_config('request.jwt.claims', CASE _role WHEN 'authenticated' THEN json_build_object('sub', pg_temp.who(_who), 'role', _role, 'aal', _aal)::text ELSE json_build_object('role', _role)::text END, true);
  PERFORM set_config('role', _role, true);
  FOR _i IN 1..COALESCE(cardinality(_calls), 0) LOOP
    n := _calls[_i]; said := pg_temp.sweep_one(_texts[_i]);
    RETURN NEXT;
  END LOOP;
  PERFORM set_config('role', 'postgres', true); PERFORM set_config('request.jwt.claims', '', true);
END $fn$;

-- الأجوبة في حال: تُوضع الحال ثم يُسأل ثم يُتراجع عنها، فلا يبقى منها إلا ما قيل.
CREATE FUNCTION pg_temp.sweep_in(_state TEXT, _who TEXT, _aal TEXT, _only INTEGER[] DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE _out JSONB; _put TEXT := (SELECT put FROM pg_temp.sweep_states WHERE name = _state);
BEGIN
  IF _put IS NULL THEN RAISE EXCEPTION 'حالٌ بلا تعريف: %', _state; END IF;
  -- أرقام السجلّ لا تُرجَع مع المعاملة: تُعاد إلى موضعها فلا يختلف الجواب برقمٍ لا يقول شيئاً.
  PERFORM setval('public.integrity_log_id_seq', (SELECT COALESCE(max(id), 1) FROM public.integrity_log));
  EXECUTE _put;
  SELECT jsonb_object_agg(s.n, s.said) INTO _out FROM pg_temp.sweep(_who, _aal, _only) s;
  RAISE EXCEPTION USING ERRCODE = 'ZZ002', MESSAGE = COALESCE(_out::text, '{}');
EXCEPTION WHEN SQLSTATE 'ZZ002' THEN RETURN SQLERRM::jsonb;
END $fn$;

-- ما يُقال بلا ما لا يقول شيئاً: معرّفٌ وُلد مع الحال يصير علامة، والوقت بلا ثوانيه.
CREATE TEMP TABLE sweep_known (id TEXT PRIMARY KEY);
CREATE FUNCTION pg_temp.sweep_know() RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE _t RECORD;
BEGIN
  INSERT INTO pg_temp.sweep_known SELECT id::text FROM auth.users ON CONFLICT DO NOTHING;
  FOR _t IN SELECT c.relname, a.attname FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
             WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND a.attname = 'id' AND a.atttypid = 'uuid'::regtype LOOP
    EXECUTE format('INSERT INTO pg_temp.sweep_known SELECT id::text FROM public.%I ON CONFLICT DO NOTHING', _t.relname);
  END LOOP;
END $fn$;
CREATE FUNCTION pg_temp.sweep_plain(_said TEXT) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE _id TEXT;
BEGIN
  FOR _id IN SELECT DISTINCT m[1] FROM regexp_matches(_said, '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', 'g') m
              WHERE NOT EXISTS (SELECT 1 FROM pg_temp.sweep_known k WHERE k.id = m[1]) LOOP
    _said := replace(_said, _id, '<م>');
  END LOOP;
  RETURN regexp_replace(_said, '(\d{4}-\d\d-\d\d[T ]\d\d:\d\d):\d\d(\.\d+)?', '\1', 'g');
END $fn$;
-- `_a` و`_b` جوابا الحالين لكلّ النداءات. يُعيد ما ثبت على جوابٍ في كلٍّ منهما واختلفا.
CREATE FUNCTION pg_temp.sweep_differ(_who TEXT, _aal TEXT, _sa TEXT, _a JSONB, _sb TEXT, _b JSONB, _but TEXT DEFAULT '^$') RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE _left INTEGER[]; _a2 JSONB; _b2 JSONB; _i INTEGER;
BEGIN
  SELECT array_agg(c.n) INTO _left FROM pg_temp.sweep_calls c WHERE (_a->>c.n::text) IS DISTINCT FROM (_b->>c.n::text) AND c.key !~ _but
     AND pg_temp.sweep_plain(_a->>c.n::text) IS DISTINCT FROM pg_temp.sweep_plain(_b->>c.n::text);
  FOR _i IN 1..6 LOOP
    EXIT WHEN _left IS NULL;
    _a2 := pg_temp.sweep_in(_sa, _who, _aal, _left); _b2 := pg_temp.sweep_in(_sb, _who, _aal, _left);
    SELECT array_agg(n) INTO _left FROM unnest(_left) n WHERE pg_temp.sweep_plain(_a->>n::text) IS NOT DISTINCT FROM pg_temp.sweep_plain(_a2->>n::text)
       AND pg_temp.sweep_plain(_b->>n::text) IS NOT DISTINCT FROM pg_temp.sweep_plain(_b2->>n::text);
  END LOOP;
  RETURN (SELECT string_agg(format(E'%s\n    %s: %s\n    %s: %s', c.key, _sa, left(pg_temp.sweep_plain(_a->>c.n::text), 700), _sb, left(pg_temp.sweep_plain(_b->>c.n::text), 700)), E'\n' ORDER BY c.n)
            FROM pg_temp.sweep_calls c WHERE c.n = ANY (_left));
END $fn$;
