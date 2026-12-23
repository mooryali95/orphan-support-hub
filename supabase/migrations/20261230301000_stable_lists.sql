-- =====================================================================
-- قائمةٌ واحدة بترتيبٍ واحد: ما تساوى وقتُه يُرتَّب بمعرّفه
-- =====================================================================
-- دفعةُ استيرادٍ واحدة تكتب أطفالها كلّهم بالوقت نفسه. والترتيب بالوقت وحده يترك ما تساوى للصدفة: لخطّة
-- الاستعلام ولموضع الصفّ في الجدول. فيقع خللان:
--   ١) قائمةٌ تُقلَّب صفحاتها تُسقط طفلاً أو تعرضه مرّتين، لأنّ كلّ صفحةٍ استعلامٌ وحده.
--   ٢) قائمةٌ لا يُقال لقارئها إنّ شيئاً تغيّر يتبدّل ترتيبها بعد كتابةٍ لا يراها.
-- يُعدَّل سطر الترتيب وحده، ويسقط الإصدار إن لم يجد النصّ الذي يعرفه.
DO $do$
DECLARE _f RECORD; _def TEXT; _n INT;
BEGIN
  FOR _f IN SELECT * FROM (VALUES
      ('public.admin_children_search(text,text,text,text,integer,integer)', 'ORDER BY b.created_at DESC', 'ORDER BY b.created_at DESC, b.id', 1),
      ('public.admin_children_search(text,text,text,text,integer,integer)', 'ORDER BY created_at DESC LIMIT', 'ORDER BY created_at DESC, id LIMIT', 1),
      ('public.admin_records(text,text,text,integer,integer)', 'ORDER BY b.created_at DESC', 'ORDER BY b.created_at DESC, b.id', 9),
      ('public.admin_records(text,text,text,integer,integer)', 'ORDER BY created_at DESC LIMIT', 'ORDER BY created_at DESC, id LIMIT', 9),
      ('public.admin_find_persons(text,text,integer)', 'ORDER BY s.created_at DESC', 'ORDER BY s.created_at DESC, s.id', 1),
      ('public.admin_find_persons(text,text,integer)', 'ORDER BY o.created_at DESC', 'ORDER BY o.created_at DESC, o.id', 1),
      ('public.org_orphans()', 'ORDER BY o.created_at DESC', 'ORDER BY o.created_at DESC, o.id', 1),
      ('public.guardian_orphans()', 'ORDER BY o.created_at DESC', 'ORDER BY o.created_at DESC, o.id', 1),
      ('public.guardian_children_overview()', 'ORDER BY o.created_at DESC', 'ORDER BY o.created_at DESC, o.id', 1),
      ('public.cc_contact_search(text,text,text,integer)', 'ORDER BY c.created_at DESC', 'ORDER BY c.created_at DESC, c.id', 2),
      ('public.admin_transfer_settings()', 'ORDER BY t.proposed_at DESC', 'ORDER BY t.proposed_at DESC, t.id', 1),
      ('public.admin_transfer_settings()', 'ORDER BY c.name)', 'ORDER BY c.name, c.id)', 1),
      ('public.admin_transfer_settings()', 'ORDER BY x.role, x.country NULLS FIRST', 'ORDER BY x.role, x.country NULLS FIRST, x.user_id', 1)
    ) v(fn, was, now_is, times)
  LOOP
    _def := pg_get_functiondef(_f.fn::regprocedure);
    _n := (length(_def) - length(replace(_def, _f.was, ''))) / length(_f.was);
    IF _n <> _f.times OR position(_f.now_is IN _def) > 0 THEN
      RAISE EXCEPTION '% changed: order «%» by hand (found % times, expected %)', _f.fn, _f.was, _n, _f.times;
    END IF;
    EXECUTE replace(_def, _f.was, _f.now_is);
  END LOOP;
END $do$;
