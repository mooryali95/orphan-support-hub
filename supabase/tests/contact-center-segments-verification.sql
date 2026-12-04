-- مركز التواصل، المرحلة الثالثة، المجموعة ١: كتالوج السمات ومنشئ الشرائح — إثبات
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc510000-0000-4000-8000-000000000001', 'cc51-admin@example.test', now()),
  ('cc510000-0000-4000-8000-000000000002', 'cc51-lk-super@example.test', now()),
  ('cc510000-0000-4000-8000-000000000003', 'cc51-pk-super@example.test', now()),
  ('cc510000-0000-4000-8000-000000000004', 'cc51-lk-viewer@example.test', now()),
  ('cc510000-0000-4000-8000-000000000005', 'cc51-member@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES ('cc510000-0000-4000-8000-000000000001', 'admin');
UPDATE public.countries SET status = 'active' WHERE code IN ('LK', 'PK');
INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('LK', 'cc510000-0000-4000-8000-000000000002', 'supervisor'),
  ('PK', 'cc510000-0000-4000-8000-000000000003', 'supervisor'),
  ('LK', 'cc510000-0000-4000-8000-000000000004', 'viewer');

CREATE FUNCTION pg_temp.as_user(_uid TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _uid), true)
$$;

DO $$
DECLARE _cur TEXT := public.unified_currency(); _g UUID; _guest UUID; _member UUID;
        _seg UUID; _imp UUID; _fund UUID; _r JSONB; _ok BOOLEAN; _i INTEGER; _err TEXT;
BEGIN
  -- ضيف مدفوع في LK غير مرتبط بحساب وبلا موافقة
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', repeat('e5', 32), NULL);
  PERFORM public.attach_guest_checkout(_g, 'creem', 'ch_cc51');
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_cc51', 'ord_cc51', 'cus_cc51', NULL,
                                      'Guest.Seg@example.test', 25, _cur, now());
  SELECT contact_id INTO _guest FROM public.cc_identity_links WHERE type = 'guest_support' AND value = _g::text;
  SELECT id INTO _member FROM public.cc_contacts WHERE user_id = 'cc510000-0000-4000-8000-000000000005';
  IF _guest IS NULL OR _member IS NULL THEN RAISE EXCEPTION 'FAIL — الجهات'; END IF;
  UPDATE public.cc_contacts SET country = 'LK' WHERE id = _member;

  -- 1) الكتالوج ثابت وبلا سمة طفل
  _ok := false;
  BEGIN INSERT INTO public.cc_attribute_catalog (key, value_type, ops, min_level, allowed_purposes, label_ar, label_en)
        VALUES ('orphan_id', 'text', '{eq}', 'staff', '{service}', 'طفل', 'Child');
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok OR EXISTS (SELECT 1 FROM public.cc_attribute_catalog WHERE child_sensitive OR key ~* 'orphan|child') THEN
    RAISE EXCEPTION 'FAIL — الكتالوج';
  END IF;
  RAISE NOTICE 'PASS — الكتالوج ثابت وبلا سمة طفل';

  -- 2) قاعدة بسمة خارج الكتالوج، أو سمة خارج نطاق الغرض، أو قيمة سيئة، تُرفض
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc510000-0000-4000-8000-000000000001');
  FOR _i IN 1..5 LOOP
    _err := NULL;
    BEGIN
      PERFORM public.cc_segment_save(NULL, 'شريحة', NULL,
        CASE WHEN _i = 2 THEN 'fundraising' ELSE 'service' END,
        CASE _i
          WHEN 1 THEN '{"match":"all","conditions":[{"attr":"orphan_id","op":"eq","value":"x"}]}'
          WHEN 2 THEN '{"match":"all","conditions":[{"attr":"has_refund","op":"eq","value":true}]}'
          WHEN 3 THEN '{"match":"all","conditions":[{"attr":"country","op":"eq","value":"LK; DROP TABLE x"}]}'
          WHEN 4 THEN '{"match":"all","conditions":[{"attr":"country","op":"gte","value":"LK"}]}'
          ELSE '{"match":"all","conditions":[],"sql":"true"}' END::jsonb, NULL);
    EXCEPTION WHEN SQLSTATE '22023' THEN _err := SQLERRM; END;
    IF _err IS DISTINCT FROM (ARRAY['unknown_attribute','attribute_purpose','bad_value','bad_operator','bad_rules'])[_i] THEN
      RAISE EXCEPTION 'FAIL — قاعدة سيئة % قُبلت (%)', _i, _err;
    END IF;
  END LOOP;
  RESET ROLE;
  _ok := false;
  BEGIN INSERT INTO public.cc_segments (name_ar, purpose, rules, min_level, owner)
        VALUES ('مباشر', 'service', '{"match":"all","conditions":[{"attr":"email","op":"eq","value":"x"}]}', 'anonymous', gen_random_uuid());
  EXCEPTION WHEN SQLSTATE '22023' THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — كتابة مباشرة بقاعدة سيئة'; END IF;
  RAISE NOTICE 'PASS — قاعدة بسمة خارج الكتالوج أو الغرض تُرفض، حتى بالكتابة المباشرة';

  -- 3) النطاق: المطّلع لا يحفظ، والمشرف لا ينشئ شريحة بلا نطاق، وPK لا يرى شريحة LK
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc510000-0000-4000-8000-000000000004');
  _ok := false;
  BEGIN PERFORM public.cc_segment_save(NULL, 'شريحة', NULL, 'service',
          '{"match":"all","conditions":[{"attr":"country","op":"eq","value":"LK"}]}', ARRAY['LK']);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مطّلع حفظ شريحة'; END IF;
  PERFORM pg_temp.as_user('cc510000-0000-4000-8000-000000000002');
  _ok := false;
  BEGIN PERFORM public.cc_segment_save(NULL, 'شريحة', NULL, 'service',
          '{"match":"all","conditions":[{"attr":"country","op":"eq","value":"LK"}]}', NULL);
  EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — مشرف دولة أنشأ شريحة عامة'; END IF;
  _seg := public.cc_segment_save(NULL, 'خدمة LK', 'LK service', 'service',
          '{"match":"any","conditions":[{"attr":"kind","op":"in","value":["guest","member"]}]}', ARRAY['LK']);
  PERFORM pg_temp.as_user('cc510000-0000-4000-8000-000000000003');
  FOR _i IN 1..3 LOOP
    _ok := false;
    BEGIN
      CASE _i WHEN 1 THEN PERFORM public.cc_segment_preview(_seg);
              WHEN 2 THEN PERFORM public.cc_segment_freeze(_seg);
              ELSE PERFORM public.cc_segment_preview(gen_random_uuid()); END CASE;
    EXCEPTION WHEN SQLSTATE 'P0002' THEN _ok := SQLERRM = 'not_found'; END;
    IF NOT _ok THEN RAISE EXCEPTION 'FAIL — PK وصل إلى شريحة LK (%)', _i; END IF;
  END LOOP;
  IF jsonb_array_length(public.cc_segment_list()) <> 0 THEN RAISE EXCEPTION 'FAIL — PK يرى شريحة LK في القائمة'; END IF;
  RAISE NOTICE 'PASS — النطاق عبر country_can، وشريحة دولة أخرى not_found كالمعدومة';

  -- 4) المعاينة: أعداد فقط، والخلايا تحت ٥ مخفية لفريق الدولة، ظاهرة للمدير
  PERFORM pg_temp.as_user('cc510000-0000-4000-8000-000000000004');
  _r := public.cc_segment_preview(_seg);
  IF _r->'eligible' <> 'null'::jsonb OR jsonb_array_length(_r->'sample') <> 0 OR (_r->>'small_hidden')::boolean IS NOT TRUE
     OR _r::text ILIKE '%guest.seg%' OR _r::text ILIKE '%cc51-member%' THEN
    RAISE EXCEPTION 'FAIL — معاينة الفريق: %', _r;
  END IF;
  PERFORM pg_temp.as_user('cc510000-0000-4000-8000-000000000001');
  _r := public.cc_segment_preview(_seg);
  IF (_r->>'eligible')::int <> 2 OR jsonb_array_length(_r->'sample') <> 2
     OR _r::text ILIKE '%guest.seg@%' OR _r::text ~* 'orphan|child' THEN
    RAISE EXCEPTION 'FAIL — معاينة المدير: %', _r;
  END IF;
  RAISE NOTICE 'PASS — المعاينة أعداد وعينات مقنّعة، والخلايا الصغيرة مخفية لفريق الدولة';

  -- 5) ضيف غير مرتبط بلا موافقة لا يدخل شريحة تسويق (الأثر والتبرعات)، والعضو يدخل الأثر
  _imp := public.cc_segment_save(NULL, 'أثر LK', NULL, 'impact',
          '{"match":"all","conditions":[{"attr":"country","op":"eq","value":"LK"}]}', ARRAY['LK']);
  _fund := public.cc_segment_save(NULL, 'دعوة LK', NULL, 'fundraising',
          '{"match":"all","conditions":[{"attr":"country","op":"in","value":["LK"]}]}', NULL);
  _r := public.cc_segment_preview(_imp);
  IF (_r->>'eligible')::int <> 1 OR (_r->'excluded'->>'no_consent')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL — شريحة الأثر: %', _r;
  END IF;
  _r := public.cc_segment_freeze(_imp);
  IF (_r->>'count')::int <> 1 THEN RAISE EXCEPTION 'FAIL — تجميد الأثر: %', _r; END IF;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.cc_segment_members WHERE contact_id = _guest)
     OR NOT EXISTS (SELECT 1 FROM public.cc_segment_members WHERE contact_id = _member) THEN
    RAISE EXCEPTION 'FAIL — أعضاء لقطة الأثر';
  END IF;
  SET LOCAL ROLE authenticated;
  _r := public.cc_segment_freeze(_fund);
  IF (_r->>'count')::int <> 0 THEN RAISE EXCEPTION 'FAIL — التبرعات بلا موافقة: %', _r; END IF;
  RAISE NOTICE 'PASS — الضيف غير المرتبط بلا موافقة خارج شرائح التسويق، والعضوية تمرّ بالبوابة';

  -- 6) العضو يحتاج مستوى السمة: سمة الكفالات (member) تُخرج الضيف بسبب visibility
  _seg := public.cc_segment_save(_seg, 'خدمة LK', 'LK service', 'service',
          '{"match":"all","conditions":[{"attr":"active_sponsorships","op":"gte","value":0}]}', ARRAY['LK']);
  _r := public.cc_segment_preview(_seg);
  IF _r->>'min_level' <> 'member' OR (_r->>'version')::int <> 2 OR (_r->'excluded'->>'visibility')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL — مستوى السمة: %', _r;
  END IF;
  RAISE NOTICE 'PASS — أدنى مستوى إفصاح للسمة يقيّد العضوية، والتعديل يرفع النسخة';

  -- 7) التعليق يمنع التجميد؛ اللقطة وأعضاؤها للإضافة فقط؛ كل خطوة مدقَّقة
  RESET ROLE;
  UPDATE public.platform_settings SET email_on_hold = true WHERE id;
  SET LOCAL ROLE authenticated;
  _ok := false;
  BEGIN PERFORM public.cc_segment_freeze(_seg); EXCEPTION WHEN SQLSTATE '55000' THEN _ok := SQLERRM = 'email_on_hold'; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تجميد أثناء التعليق'; END IF;
  RESET ROLE;
  _ok := false;
  BEGIN DELETE FROM public.cc_segment_members; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — حذف أعضاء لقطة'; END IF;
  _ok := false;
  BEGIN UPDATE public.cc_segment_snapshots SET member_count = 99; EXCEPTION WHEN insufficient_privilege THEN _ok := true; END;
  IF NOT _ok THEN RAISE EXCEPTION 'FAIL — تعديل لقطة'; END IF;
  IF (SELECT count(DISTINCT action) FROM public.cc_audit
       WHERE action IN ('segment_save','segment_preview','segment_freeze')) <> 3 THEN
    RAISE EXCEPTION 'FAIL — التدقيق';
  END IF;
  IF has_table_privilege('authenticated', 'public.cc_segments', 'SELECT')
     OR has_table_privilege('authenticated', 'public.cc_segment_members', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL — قراءة مباشرة للجداول';
  END IF;
  RAISE NOTICE 'PASS — التجميد لقطة للإضافة فقط، ومدقَّق، ولا قراءة مباشرة';
END $$;
ROLLBACK;
