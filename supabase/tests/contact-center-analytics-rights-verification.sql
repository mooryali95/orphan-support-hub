-- =====================================================================
-- مركز التواصل، المرحلة الرابعة، المجموعة ٣: التحليلات وحقوق صاحب البيانات — إثبات
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/contact-center-analytics-rights-verification.sql
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;
-- دوالّ pg_temp المساعدة يستدعيها authenticated؛ الصلاحيات الافتراضية لا تمنح PUBLIC منذ 20261228102000.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
UPDATE public.platform_settings SET email_on_hold = false WHERE id;
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('cc430000-0000-4000-8000-000000000001', 'cc43-a1@example.test', now()),
  ('cc430000-0000-4000-8000-000000000002', 'cc43-a2@example.test', now()),
  ('cc430000-0000-4000-8000-000000000004', 'cc43-lk@example.test', now()),
  ('cc430000-0000-4000-8000-000000000005', 'cc43-pk@example.test', now());
INSERT INTO public.user_roles (user_id, role) VALUES
  ('cc430000-0000-4000-8000-000000000001', 'admin'),
  ('cc430000-0000-4000-8000-000000000002', 'admin');
INSERT INTO public.country_staff (country_code, user_id, role) VALUES
  ('LK', 'cc430000-0000-4000-8000-000000000004', 'viewer'),
  ('PK', 'cc430000-0000-4000-8000-000000000005', 'viewer');
UPDATE public.countries SET status = 'active' WHERE code IN ('LK', 'PK');

CREATE FUNCTION pg_temp.as_user(_uid TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', _uid), true)
$$;
CREATE TABLE pg_temp.ids (k TEXT PRIMARY KEY, v UUID);
GRANT ALL ON pg_temp.ids TO authenticated;

-- 0) دفعتا ضيف في LK بالبريد نفسه، ومهتم برسالة قديمة
DO $$
DECLARE _cur TEXT := public.unified_currency(); _g UUID; _g2 UUID; _guest UUID; _r JSONB; _lead UUID;
BEGIN
  _g := public.create_guest_support('in_kind', 'country', 'LK', 25, _cur, 'LK', repeat('d1', 32), NULL);
  PERFORM public.record_guest_payment(_g, 'creem', 'ch_cc43a', 'ord_cc43a', 'cus_cc43a', NULL,
    'Erase.Me@example.test', 25, _cur, now());
  _g2 := public.create_guest_support('in_kind', 'country', 'LK', 10, _cur, 'LK', repeat('d2', 32), NULL);
  PERFORM public.record_guest_payment(_g2, 'creem', 'ch_cc43b', 'ord_cc43b', 'cus_cc43b', NULL,
    'erase.me@example.test', 10, _cur, now());
  SELECT contact_id INTO _guest FROM public.cc_identity_links WHERE type = 'guest_support' AND value = _g::text;
  INSERT INTO pg_temp.ids VALUES ('guest', _guest), ('g1', _g), ('g2', _g2);

  _r := public.public_contact_submit('cc43-lead@example.test', 'general', 'LK', 'سؤال قديم',
    'نص قديم / old text', 'ar', repeat('e1', 32), NULL);
  SELECT contact_id INTO _lead FROM public.lead_addresses WHERE email_hash = public.cc_email_hash('cc43-lead@example.test');
  IF _lead IS NULL THEN RAISE EXCEPTION 'FAIL — تهيئة المهتم: %', _r; END IF;
  INSERT INTO pg_temp.ids VALUES ('lead', _lead);
END $$;

-- 1) التجميع اليومي من المطابقة، ومكرّر بأمان
DO $$
DECLARE _r JSONB; _n NUMERIC;
BEGIN
  SET LOCAL ROLE service_role;
  _r := public.cc_metrics_tick();
  _r := public.cc_metrics_tick();
  RESET ROLE;
  SELECT value INTO _n FROM public.cc_daily_metrics
   WHERE day = public.cc_local_day(now()) AND country = 'LK' AND metric = 'guests_paid';
  IF _n IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'FAIL — guests_paid = %', _n; END IF;
  IF (SELECT count(*) FROM public.cc_metrics_runs WHERE day > public.cc_local_day(now()) - 31) <> 31 THEN
    RAISE EXCEPTION 'FAIL — أيام الثلاثين لم تُجمع';
  END IF;
  IF has_table_privilege('authenticated', 'public.cc_daily_metrics', 'SELECT')
     OR has_function_privilege('authenticated', 'public.cc_metrics_tick()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.cc_retention_sweep(integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL — المقاييس أو الكنس مكشوفة للعميل';
  END IF;
  RAISE NOTICE 'PASS — cc_daily_metrics يُجمع بالمطابقة ويتكرر بأمان';
END $$;

-- 2) الخلايا الصغيرة مخفية عن فرق الدول، والنطاق محفوظ
DO $$
DECLARE _r JSONB; _err TEXT;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc430000-0000-4000-8000-000000000001');
  _r := public.cc_analytics('LK', 30);
  IF (_r->'totals'->>'guests_paid')::int <> 2 OR (_r->>'small_hidden')::boolean THEN
    RAISE EXCEPTION 'FAIL — المدير يرى العدد الدقيق: %', _r->'totals';
  END IF;
  IF jsonb_array_length(_r->'ltv') <> 1 OR (_r->'ltv'->0->>'donors')::int <> 1
     OR (_r->'ltv'->0->>'total')::numeric <> 35 THEN
    RAISE EXCEPTION 'FAIL — القيمة الدائمة: %', _r->'ltv';
  END IF;
  _r := public.cc_analytics(NULL, 30);

  PERFORM pg_temp.as_user('cc430000-0000-4000-8000-000000000004');
  _r := public.cc_analytics('LK', 30);
  IF _r->'totals'->'guests_paid' <> 'null'::jsonb OR NOT (_r->>'small_hidden')::boolean
     OR _r->'ltv'->0->'total' <> 'null'::jsonb OR _r->'gifts'->0->'amount' <> 'null'::jsonb THEN
    RAISE EXCEPTION 'FAIL — خلية صغيرة ظاهرة لفريق الدولة: %', _r;
  END IF;
  BEGIN _r := public.cc_analytics(NULL, 30); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'forbidden' THEN RAISE EXCEPTION 'FAIL — فريق دولة يقرأ الكل: %', _err; END IF;
  BEGIN _r := public.cc_analytics('PK', 30); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'forbidden' THEN RAISE EXCEPTION 'FAIL — فريق دولة يقرأ بلداً آخر: %', _err; END IF;
  RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.cc_audit WHERE action = 'analytics_view') THEN
    RAISE EXCEPTION 'FAIL — قراءة التحليلات بلا تدقيق';
  END IF;
  RAISE NOTICE 'PASS — الخلايا من ١ إلى ٤ مخفية عن فرق الدول، والمبلغ يتبع عدده، والنطاق محفوظ';
END $$;

-- 3) التصدير: مدير بسبب، مسجّل، بلا بيانات طفل ولا ملاحظات
DO $$
DECLARE _r JSONB; _err TEXT; _guest UUID := (SELECT v FROM pg_temp.ids WHERE k = 'guest');
BEGIN
  INSERT INTO public.cc_notes (contact_id, author, body)
  VALUES (_guest, 'cc430000-0000-4000-8000-000000000001', 'ملاحظة داخلية سرية');
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc430000-0000-4000-8000-000000000004');
  BEGIN _r := public.cc_dsr_export(_guest, 'طلب صاحب البيانات بالبريد'); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'forbidden' THEN RAISE EXCEPTION 'FAIL — فريق دولة يصدّر: %', _err; END IF;
  PERFORM pg_temp.as_user('cc430000-0000-4000-8000-000000000001');
  BEGIN _r := public.cc_dsr_export(_guest, 'قصير'); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'reason_required' THEN RAISE EXCEPTION 'FAIL — تصدير بلا سبب: %', _err; END IF;
  _r := public.cc_dsr_export(_guest, 'طلب صاحب البيانات بالبريد');
  RESET ROLE;
  IF jsonb_array_length(_r->'guest_supports') <> 2 OR _r->>'format' <> 'kahatayn.dsr.v1'
     OR _r::text LIKE '%orphan%' OR _r::text LIKE '%ملاحظة داخلية%'
     OR _r::text ILIKE '%erase.me@example.test%' THEN
    RAISE EXCEPTION 'FAIL — محتوى التصدير: %', _r;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_dsr_requests WHERE contact_id = _guest AND type = 'export')
     OR NOT EXISTS (SELECT 1 FROM public.cc_audit WHERE action = 'dsr_export' AND contact_id = _guest) THEN
    RAISE EXCEPTION 'FAIL — التصدير بلا سجل';
  END IF;
  RAISE NOTICE 'PASS — التصدير للمدير بسبب، مسجّل، بلا طفل ولا ملاحظة ولا بريد صريح';
END $$;

-- 4) المحو: السجلات المالية تبقى، والهوية تزول، ولا تواصل بعده
DO $$
DECLARE _r JSONB; _err TEXT; _guest UUID := (SELECT v FROM pg_temp.ids WHERE k = 'guest');
        _h TEXT := public.cc_email_hash('erase.me@example.test');
        _staff UUID := (SELECT id FROM public.cc_contacts WHERE user_id = 'cc430000-0000-4000-8000-000000000004');
BEGIN
  BEGIN UPDATE public.cc_notes SET body = public.cc_purged_text() WHERE contact_id = _guest; _err := 'none';
  EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — الملاحظات تتغيّر خارج المحو'; END IF;

  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc430000-0000-4000-8000-000000000001');
  BEGIN _r := public.cc_dsr_erase(_guest, 'طلب محو من صاحب البيانات', false); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'confirm_required' THEN RAISE EXCEPTION 'FAIL — محو بلا تأكيد: %', _err; END IF;
  BEGIN _r := public.cc_dsr_erase(_staff, 'طلب محو حساب فريق الدولة', true); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  IF _err <> 'staff_account' THEN RAISE EXCEPTION 'FAIL — محو حساب فريق: %', _err; END IF;
  _r := public.cc_dsr_erase(_guest, 'طلب محو من صاحب البيانات', true);
  BEGIN PERFORM public.cc_dsr_erase(_guest, 'طلب محو من صاحب البيانات', true); _err := 'none';
  EXCEPTION WHEN OTHERS THEN _err := SQLERRM; END;
  RESET ROLE;
  IF _err <> 'already_erased' THEN RAISE EXCEPTION 'FAIL — محو مكرر: %', _err; END IF;

  IF (SELECT count(*) FROM public.guest_supports
       WHERE id IN (SELECT v FROM pg_temp.ids WHERE k IN ('g1','g2'))
         AND paid_amount IS NOT NULL AND receipt_no IS NOT NULL AND payer_email IS NULL) <> 2 THEN
    RAISE EXCEPTION 'FAIL — السجل المالي لم يبقَ أو البريد لم يزل';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_suppressions
                  WHERE address_hash = _h AND reason = 'erasure' AND scope = 'all') THEN
    RAISE EXCEPTION 'FAIL — لا إيقاف محو';
  END IF;
  IF public.comm_can_send(_guest, 'email', 'transactional') <> 'erased' THEN
    RAISE EXCEPTION 'FAIL — البوابة تسمح بعد المحو: %', public.comm_can_send(_guest, 'email', 'transactional');
  END IF;
  UPDATE public.cc_contacts SET email_hash = _h, erased_at = NULL WHERE id = _guest;
  IF (SELECT email_hash IS NOT NULL OR erased_at IS NULL FROM public.cc_contacts WHERE id = _guest) THEN
    RAISE EXCEPTION 'FAIL — الهوية عادت للجهة الممحوّة';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cc_notes WHERE contact_id = _guest AND body <> public.cc_purged_text()) THEN
    RAISE EXCEPTION 'FAIL — نص ملاحظة باقٍ';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_audit WHERE action = 'dsr_erase' AND contact_id = _guest) THEN
    RAISE EXCEPTION 'FAIL — المحو بلا تدقيق';
  END IF;
  -- دفعة جديدة من البريد نفسه لا تُراسل
  IF public.cc_hard_suppressed(_h) IS NOT TRUE THEN RAISE EXCEPTION 'FAIL — الهاش غير موقوف'; END IF;
  RAISE NOTICE 'PASS — المحو يبقي السجلات المالية ويزيل الهوية ويمنع إعادة التواصل';
END $$;

-- 4ب) بعد المحو: الإشعار المعلّق للجهة الممحوّة لا يخرج عند التصريف، وبريد العضو يُبلَّغ عنه
DO $$
DECLARE _guest UUID := (SELECT v FROM pg_temp.ids WHERE k = 'guest'); _n INTEGER; _r JSONB;
        _member UUID;
BEGIN
  INSERT INTO public.notifications (contact_id, kind, title, body, purpose, channel, email_state, recipient_email)
  SELECT _guest, 'other', 'معلّق', 'معلّق', 'transactional', 'email', 'pending', NULL
  WHERE NOT EXISTS (SELECT 1 FROM public.notifications WHERE contact_id = _guest AND email_state = 'pending');
  SET LOCAL ROLE service_role;
  SELECT count(*) INTO _n FROM public.claim_email_batch(100, 300, 5) b
   WHERE b.id IN (SELECT id FROM public.notifications WHERE contact_id = _guest);
  RESET ROLE;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL — إشعار معلّق لجهة ممحوّة خرج عند التصريف'; END IF;

  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    ('cc430000-0000-4000-8000-000000000009', 'cc43-member@example.test', now());
  SELECT id INTO _member FROM public.cc_contacts WHERE user_id = 'cc430000-0000-4000-8000-000000000009';
  -- وله كفالةٌ يعرفه مزوّد الدفع فيها برقمٍ وبصمة بريد، ودعم ضيفٍ برقم عميله.
  SET LOCAL session_replication_role = replica;
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, provider_subscription_id)
  VALUES ('cc430000-0000-4000-8000-0000000000b1', 'cc430000-0000-4000-8000-000000000009', gen_random_uuid(), 50, 'USD', 'active', 'fake', 'sub-cc43');
  UPDATE public.guest_supports SET provider_customer_id = 'cus-guest' WHERE id = (SELECT v FROM pg_temp.ids WHERE k = 'g1');
  UPDATE public.cc_identity_links SET contact_id = _member WHERE type = 'guest_support' AND value = (SELECT v::text FROM pg_temp.ids WHERE k = 'g1');
  SET LOCAL session_replication_role = origin;
  PERFORM public.billing_state_apply('cc430000-0000-4000-8000-0000000000b1', 'fake', 'cus-1', 'active', now() + interval '9 days', now(), 'sub-cc43', 'cc43-card@example.test');
  IF (SELECT customer_id IS NULL OR customer_email_hash IS NULL FROM public.sponsorship_billing WHERE sponsorship_id = 'cc430000-0000-4000-8000-0000000000b1') THEN
    RAISE EXCEPTION 'العتاد: لا رقم عميل'; END IF;
  SET LOCAL ROLE authenticated;
  PERFORM pg_temp.as_user('cc430000-0000-4000-8000-000000000001');
  _r := public.cc_dsr_erase(_member, 'طلب محو من عضو مسجّل', true);
  RESET ROLE;
  IF (_r->>'account_email_retained')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL — محو العضو لا يبلّغ عن بريد الحساب الباقي: %', _r;
  END IF;
  IF (SELECT customer_id IS NOT NULL OR customer_email_hash IS NOT NULL OR next_charge_on IS NULL
        FROM public.sponsorship_billing WHERE sponsorship_id = 'cc430000-0000-4000-8000-0000000000b1') THEN
    RAISE EXCEPTION 'FAIL — رقم عميله لدى المزوّد باقٍ بعد المحو، أو مُحي موعد خصمه';
  END IF;
  IF EXISTS (SELECT 1 FROM public.guest_supports WHERE provider_customer_id = 'cus-guest') THEN
    RAISE EXCEPTION 'FAIL — رقم عميل دعمه بلا حساب باقٍ بعد المحو';
  END IF;
  -- وخبرٌ لاحق من المزوّد يحدّث الحال ولا يعيد الهوية، ولو كان البريدُ الممحوّ على كفالة غيره.
  PERFORM public.billing_state_apply('cc430000-0000-4000-8000-0000000000b1', 'fake', 'cus-1', 'past_due', NULL, now() + interval '1 minute', 'sub-cc43', 'cc43-card@example.test');
  SET LOCAL session_replication_role = replica;
  INSERT INTO public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, provider_subscription_id)
  VALUES ('cc430000-0000-4000-8000-0000000000b2', 'cc430000-0000-4000-8000-000000000001', gen_random_uuid(), 50, 'USD', 'active', 'fake', 'sub-cc43-2');
  SET LOCAL session_replication_role = origin;
  PERFORM public.billing_state_apply('cc430000-0000-4000-8000-0000000000b2', 'fake', 'cus-2', 'active', NULL, now(), 'sub-cc43-2', 'erase.me@example.test');
  IF EXISTS (SELECT 1 FROM public.sponsorship_billing WHERE sponsorship_id::text LIKE 'cc430000%'
              AND (customer_id IS NOT NULL OR customer_email_hash IS NOT NULL))
     OR (SELECT provider_status FROM public.sponsorship_billing WHERE sponsorship_id = 'cc430000-0000-4000-8000-0000000000b1') <> 'past_due' THEN
    RAISE EXCEPTION 'FAIL — عاد رقم العميل بعد المحو، أو ضاع حال الاشتراك';
  END IF;
  RAISE NOTICE 'PASS — المعلّق لا يخرج بعد المحو، وبريد حساب العضو يُبلَّغ عنه لحذف الحساب';
END $$;

-- 5) الكنس حسب جدول الاحتفاظ
DO $$
DECLARE _r JSONB; _lead UUID := (SELECT v FROM pg_temp.ids WHERE k = 'lead'); _conv UUID; _err TEXT;
        _out UUID; _in UUID;
BEGIN
  SELECT id INTO _conv FROM public.cc_conversations WHERE contact_id = _lead;
  INSERT INTO public.cc_messages (conversation_id, contact_id, direction, channel, body, at)
  VALUES (_conv, _lead, 'out', 'email', 'رد قديم', now() - INTERVAL '100 days') RETURNING id INTO _out;
  SELECT id INTO _in FROM public.cc_messages WHERE conversation_id = _conv AND direction = 'in';
  UPDATE public.cc_messages SET at = now() - INTERVAL '400 days' WHERE id = _in;
  UPDATE public.cc_conversations SET last_message_at = now() - INTERVAL '400 days' WHERE id = _conv;
  UPDATE public.lead_addresses SET created_at = now() - INTERVAL '400 days' WHERE contact_id = _lead;

  -- التذكرة مفتوحة: الصادر القديم يُحذف نصه، والوارد والعنوان يبقيان.
  SET LOCAL ROLE service_role;
  _r := public.cc_retention_sweep(1000);
  RESET ROLE;
  IF (SELECT body_purged_at IS NULL FROM public.cc_messages WHERE id = _out)
     OR (SELECT body_purged_at IS NOT NULL FROM public.cc_messages WHERE id = _in)
     OR NOT EXISTS (SELECT 1 FROM public.lead_addresses WHERE contact_id = _lead) THEN
    RAISE EXCEPTION 'FAIL — الكنس مع تذكرة مفتوحة: %', _r;
  END IF;

  UPDATE public.cc_tickets SET status = 'resolved', resolved_at = now() - INTERVAL '380 days'
   WHERE conversation_id = _conv;
  SET LOCAL ROLE service_role;
  _r := public.cc_retention_sweep(1000);
  RESET ROLE;
  IF (SELECT body_purged_at IS NULL FROM public.cc_messages WHERE id = _in)
     OR EXISTS (SELECT 1 FROM public.lead_addresses WHERE contact_id = _lead) THEN
    RAISE EXCEPTION 'FAIL — الكنس بعد الإغلاق: %', _r;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cc_audit WHERE action = 'retention_sweep') THEN
    RAISE EXCEPTION 'FAIL — الكنس بلا تدقيق';
  END IF;
  BEGIN UPDATE public.cc_retention_policy SET days = 9999; _err := 'none';
  EXCEPTION WHEN insufficient_privilege THEN _err := 'ok'; END;
  IF _err <> 'ok' THEN RAISE EXCEPTION 'FAIL — جدول الاحتفاظ يتغيّر'; END IF;
  RAISE NOTICE 'PASS — cc_retention_sweep يحذف النصوص والعناوين المنتهية فقط';
END $$;

ROLLBACK;
