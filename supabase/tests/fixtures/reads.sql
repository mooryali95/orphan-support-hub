-- كلّ ما يقرؤه مستدعٍ واحد: كلّ جدولٍ له فيه قراءة، وكلّ دالّةٍ تُنادى بلا مُعامل أو بمعرّفٍ ونصٍّ ممّا في
-- `reads_with`. القائمة من الفهرس لا من اليد، فجدولٌ جديد أو دالّةٌ جديدة تُكشف وحدها. يُضمَّن داخل المعاملة.
--   INSERT INTO reads_with VALUES ('uuid', '…'), ('text', 'SD'), ('call', 'public.f(1, 2)');
--   pg_temp.reads(المستدعي, 'aal2')          مفتاحٌ لكلّ جدولٍ ونداء، وقيمته النصّ كما وصل أو نصّ الرفض
--   pg_temp.reads_differ(قبل, قبل ثانيةً, بعد)  ما تغيّر، ولا يُحسب ما يتغيّر من نفسه (عشوائيّ أو ساعة)
CREATE TEMP TABLE reads_with (kind TEXT NOT NULL CHECK (kind IN ('uuid', 'text', 'text,text', 'uuid,text', 'text,uuid', 'call')),
                              arg TEXT NOT NULL);

CREATE FUNCTION pg_temp.reads(_who UUID, _aal TEXT) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE _r RECORD; _out jsonb := '{}'; _v TEXT; _a TEXT; _args TEXT[]; _calls TEXT[];
        _uuids TEXT[]; _texts TEXT[]; _tt TEXT[]; _ut TEXT[]; _tu TEXT[];
BEGIN
  SELECT array_agg(quote_literal(arg) || '::uuid') FILTER (WHERE kind = 'uuid'),
         array_agg(CASE arg WHEN 'NULL' THEN 'NULL' ELSE quote_literal(arg) END) FILTER (WHERE kind = 'text'),
         array_agg(arg) FILTER (WHERE kind = 'text,text'), array_agg(arg) FILTER (WHERE kind = 'uuid,text'),
         array_agg(arg) FILTER (WHERE kind = 'text,uuid'), COALESCE(array_agg(arg) FILTER (WHERE kind = 'call'), '{}')
    INTO _uuids, _texts, _tt, _ut, _tu, _calls FROM pg_temp.reads_with;
  PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated","aal":"%s"}', _who, _aal), true);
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
    IF _r.need <= 1 AND _r.n >= 1 AND _r.t0 = 'uuid' THEN _args := _args || _uuids;
    ELSIF _r.need <= 1 AND _r.n >= 1 AND _r.t0 = 'text' THEN _args := _args || _texts; END IF;
    IF _r.need <= 2 AND _r.n >= 2 AND _r.t0 = 'text' AND _r.t1 = 'text' THEN _args := _args || _tt;
    ELSIF _r.need <= 2 AND _r.n >= 2 AND _r.t0 = 'uuid' AND _r.t1 = 'text' THEN _args := _args || _ut;
    ELSIF _r.need = 2 AND _r.t0 = 'text' AND _r.t1 = 'uuid' THEN _args := _args || _tu; END IF;
    FOREACH _a IN ARRAY _args LOOP
      _out := _out || jsonb_build_object(_r.k || ' <- ' || _a, pg_temp.reads_one(format('public.%I(%s)', _r.proname, _a), false));
    END LOOP;
  END LOOP;
  FOREACH _a IN ARRAY _calls LOOP _out := _out || jsonb_build_object(_a, pg_temp.reads_one(_a, true)); END LOOP;
  PERFORM set_config('role', 'postgres', true);
  RETURN _out;
END $fn$;

-- كلّ نداءٍ في معاملةٍ فرعية تُرجَع، فلا يبقى لدالّةٍ تكتب أثرٌ يلوّن ما بعدها.
CREATE FUNCTION pg_temp.reads_one(_call TEXT, _expr BOOLEAN) RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE _v TEXT;
BEGIN
  EXECUTE format('SELECT string_agg(x::text, E''\n'') FROM %s', CASE WHEN _expr THEN '(SELECT ' || _call || ' AS x) q' ELSE _call || ' x' END)
    INTO _v;
  RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = COALESCE(_v, '');
EXCEPTION WHEN SQLSTATE 'ZZ001' THEN RETURN SQLERRM;
          WHEN OTHERS THEN RETURN 'refused: ' || SQLERRM;
END $fn$;

CREATE FUNCTION pg_temp.reads_differ(_one jsonb, _two jsonb, _then jsonb) RETURNS text LANGUAGE sql AS $fn$
  SELECT string_agg(k || E'\n    قبل: ' || left(COALESCE(_one->>k, 'NULL'), 300)
                      || E'\n    بعد: ' || left(COALESCE(_then->>k, 'NULL'), 300), E'\n' ORDER BY k)
    FROM (SELECT DISTINCT k FROM (SELECT jsonb_object_keys(_one) k UNION SELECT jsonb_object_keys(_then)) u) x
   WHERE _one->k IS NOT DISTINCT FROM _two->k AND _then->k IS DISTINCT FROM _one->k
$fn$;
GRANT EXECUTE ON FUNCTION pg_temp.reads_one(TEXT, BOOLEAN) TO PUBLIC;
