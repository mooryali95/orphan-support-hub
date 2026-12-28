-- =====================================================================
-- «من له مكانٌ على الطفل» عند عشرة آلاف طفل — إثبات (20261230400000)
-- =====================================================================
-- القوائم العامّة وصفحة الطفل وباب الدفع تقرأ من له مكانٌ على الطفل في كلّ نداء. هنا عشرة آلاف طفلٍ منشور،
-- وأربعة آلاف كفالةٍ جارية، وألفُ صفحة بطاقةٍ مفتوحة وألفُ تحويلٍ أُخذت بياناته، ومئتا ضيفٍ على صفحاتهم أو بعد شهرهم
-- الأوّل: لا نداء يتجاوز ثانية، وما تعدّه الخارطة هو ما تفتحه القائمة.
BEGIN;
INSERT INTO auth.users (id, email, raw_user_meta_data)
SELECT ('c9100000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'cp-' || g || '@example.test', '{}'::jsonb FROM generate_series(1, 500) g;
INSERT INTO public.care_organizations (id, owner_id, name, status, country_code)
VALUES ('c9200000-0000-4000-8000-000000000001', 'c9100000-0000-4000-8000-000000000001', 'دار السعة', 'approved', 'SD');
SET LOCAL session_replication_role = replica;
-- الأربعة آلاف الأولى مكفولة: ثلاثةُ أرباعها كاملاً وربعُها إلى النصف.
INSERT INTO public.orphans (id, code, display_name, gender, birth_date, country, country_code, region, org_id, created_by, monthly_need, funded_monthly,
                            currency, status, approved_at)
SELECT ('c9300000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'CPP-' || g, 'طفل ' || g, CASE g % 2 WHEN 0 THEN 'male' ELSE 'female' END,
       current_date - 3000 - (g % 1500), (ARRAY['بلد أ', 'بلد ب', 'بلد ج', 'بلد د'])[1 + g % 4], (ARRAY['LK', 'PK', 'SD', 'SN'])[1 + g % 4], 'م' || g % 20,
       'c9200000-0000-4000-8000-000000000001', 'c9100000-0000-4000-8000-000000000001', 100,
       CASE WHEN g > 4000 THEN 0 WHEN g % 4 = 0 THEN 50 ELSE 100 END, 'USD',
       CASE WHEN g <= 4000 AND g % 4 <> 0 THEN 'fully_sponsored' ELSE 'approved' END::public.orphan_status, now() - (g % 200) * interval '1 day'
  FROM generate_series(1, 10000) g;
INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, started_at)
SELECT ('c9400000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, ('c9100000-0000-4000-8000-' || lpad((1 + g % 500)::text, 12, '0'))::uuid,
       ('c9300000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, CASE WHEN g > 4000 THEN 100 WHEN g % 4 = 0 THEN 50 ELSE 100 END, 'USD',
       CASE WHEN g <= 4000 THEN 'active' ELSE 'pending_payment' END::public.sponsorship_status, CASE WHEN g <= 4000 THEN now() END
  FROM generate_series(1, 6000) g;
INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id, paid_at, held_until)
SELECT s.id, s.sponsor_id, s.amount, 'USD', CASE WHEN s.status = 'active' THEN 'paid' ELSE 'pending' END::public.payment_status,
       CASE WHEN g > 5000 THEN 'manual' ELSE 'creem' END, 'cpp-' || g, CASE WHEN s.status = 'active' THEN now() END,
       CASE WHEN s.status = 'pending_payment' THEN now() + interval '20 hours' END
  FROM generate_series(1, 6000) g JOIN public.sponsorships s ON s.id = ('c9400000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid;
INSERT INTO public.guest_supports (orphan_id, country_code, kind, support_kind, target_type, amount, currency, recurring, provider, status, held_until, reserved_until, ip_hash)
SELECT ('c9300000-0000-4000-8000-' || lpad((6000 + g)::text, 12, '0'))::uuid, 'SD', 'child_monthly', 'sponsorship', 'orphan', 100, 'USD', true, 'creem',
       CASE WHEN g <= 100 THEN 'pending_payment' ELSE 'paid' END, CASE WHEN g <= 100 THEN now() + interval '20 hours' END,
       CASE WHEN g > 100 THEN now() + interval '30 days' END, md5(g::text)
  FROM generate_series(1, 200) g;
SET LOCAL session_replication_role = origin;
ANALYZE public.orphans; ANALYZE public.sponsorships; ANALYZE public.sponsorship_payments; ANALYZE public.guest_supports;

SET LOCAL statement_timeout = '3s';
DO $$
DECLARE _t TIMESTAMPTZ; _ms NUMERIC; _worst NUMERIC := 0; _slow TEXT; _what TEXT; _j JSONB; _open INT; _map INT;
        _me CONSTANT TEXT := '{"sub":"c9100000-0000-4000-8000-000000000003","role":"authenticated"}';
BEGIN
  FOREACH _what IN ARRAY ARRAY['list', 'open list', 'closest', 'map', 'suggest', 'page', 'my requests', 'door'] LOOP
    PERFORM set_config('request.jwt.claims', CASE WHEN _what IN ('suggest', 'my requests', 'door') THEN _me ELSE '{"role":"anon"}' END, true);
    PERFORM set_config('role', CASE WHEN _what = 'door' THEN 'postgres' WHEN _what IN ('suggest', 'my requests') THEN 'authenticated' ELSE 'anon' END, true);
    _t := clock_timestamp();
    BEGIN
      CASE _what
        WHEN 'list' THEN _j := public.list_orphan_cards();
        WHEN 'open list' THEN _open := (public.list_orphan_cards(_funding => 'open')->>'total')::int;
        WHEN 'closest' THEN _j := public.list_orphan_cards(_sort => 'closest', _offset => 240);
        WHEN 'map' THEN _j := public.geo_stats(); SELECT sum((c->>'waiting')::int) INTO _map FROM jsonb_array_elements(_j->'countries') c;
        WHEN 'suggest' THEN PERFORM count(*) FROM public.suggest_orphans_for_sponsor(NULL, NULL, 48);
        WHEN 'page' THEN
          FOR _i IN 1..50 LOOP _j := public.child_offer(('c9300000-0000-4000-8000-' || lpad((_i * 199)::text, 12, '0'))::uuid); END LOOP;
        WHEN 'my requests' THEN _j := public.my_requests();
        WHEN 'door' THEN
          FOR _i IN 1..20 LOOP
            INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency) VALUES ('c9100000-0000-4000-8000-000000000003',
              ('c9300000-0000-4000-8000-' || lpad((9000 + _i)::text, 12, '0'))::uuid, 100, 'USD');
          END LOOP;
      END CASE;
    EXCEPTION WHEN query_canceled THEN RAISE EXCEPTION 'FAIL — % تجاوز مهلة الزائر (٣ ثوانٍ) عند عشرة آلاف طفل', _what; END;
    PERFORM set_config('role', 'postgres', true);
    _ms := extract(epoch FROM clock_timestamp() - _t) * 1000;
    IF _ms > 1000 THEN RAISE EXCEPTION 'FAIL — % استغرق % ms عند عشرة آلاف طفل (الميزانية ١٠٠٠)', _what, round(_ms); END IF;
    IF _ms > _worst THEN _worst := _ms; _slow := _what; END IF;
  END LOOP;
  PERFORM set_config('request.jwt.claims', '', true);
  -- نصفُ مكفولين وثلاثة آلافٍ وثمانمئةٍ بلا أحد: من يحجزه أحدٌ الآن ليس ممّا تفتحه القائمة ولا ممّا تعدّه الخارطة.
  IF _open IS DISTINCT FROM _map OR _open <> 1000 + 3800 THEN RAISE EXCEPTION 'FAIL — القائمة تفتح % والخارطة تعدّ %', _open, _map; END IF;
  RAISE NOTICE 'PASS — عند عشرة آلاف طفل: القوائم والخارطة والصفحة والباب تحت ثانية (أبطؤها % بـ% ms)، والخارطة تعدّ ما تفتحه القائمة (%)', _slow, round(_worst), _open;
END $$;
SET LOCAL statement_timeout = 0;
ROLLBACK;
