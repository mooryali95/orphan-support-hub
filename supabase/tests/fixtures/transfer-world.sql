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

-- إثبات المزوّد لدفعةٍ أو دعم ضيف، يسجّله `finance` ما لم يُسمَّ غيره.
CREATE FUNCTION pg_temp.settle(_source UUID, _fee NUMERIC DEFAULT 0, _by TEXT DEFAULT 'finance') RETURNS uuid LANGUAGE sql AS $$
  INSERT INTO public.payment_settlements (payment_id, guest_support_id, evidence, currency, gross, fee, settled_on, payout_ref, file_hash, recorded_by)
  SELECT p.id, NULL, 'provider', p.currency, p.amount, _fee, p.paid_at::date, 'PO-1', repeat('b', 64), pg_temp.who(_by)
    FROM public.sponsorship_payments p WHERE p.id = _source
  UNION ALL
  SELECT NULL, g.id, 'provider', g.paid_currency, g.paid_amount, _fee, g.paid_at::date, 'PO-1', repeat('b', 64), pg_temp.who(_by)
    FROM public.guest_supports g WHERE g.id = _source
  RETURNING id $$;
-- ما يصل من مزوّد الدفع بعد السداد: ردٌّ كلّيّ أو جزئيّ أو نزاع.
CREATE FUNCTION pg_temp.payment_now(_payment UUID, _status TEXT, _refunded NUMERIC DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  UPDATE public.sponsorship_payments SET status = _status::public.payment_status,
         refunded_amount = COALESCE(_refunded, refunded_amount) WHERE id = _payment $$;
-- إعداد الجهة الأولى بأشخاص هذا العالَم ومسؤول حمايته.
CREATE FUNCTION pg_temp.open_a(_policy TEXT DEFAULT 'wamy_bears', _start DATE DEFAULT '2020-01-01') RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _id UUID;
BEGIN
  INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (pg_temp.who('officer'), pg_temp.who('decider')) ON CONFLICT DO NOTHING;
  UPDATE public.transfer_settings SET status = 'retired' WHERE org_id = pg_temp.org_a() AND status = 'active';
  INSERT INTO public.transfer_settings (country_code, org_id, fee_policy, bank_account_ref, start_month, preparers, approvers, confirmers,
    unbatched_days, status, proposed_by, reason, decided_by, decided_at, decide_reason)
  VALUES ('LK', pg_temp.org_a(), _policy, 'مستفيد 7781', _start, ARRAY[pg_temp.who('preparer'), pg_temp.who('preparer2')],
    ARRAY[pg_temp.who('approver'), pg_temp.who('approver2')], ARRAY[pg_temp.who('confirmer')], 35, 'active',
    pg_temp.who('proposer'), 'إعدادٌ لعتاد الاختبار', pg_temp.who('decider'), now(), 'اعتمادٌ لعتاد الاختبار') RETURNING id INTO _id;
  RETURN _id;
END $$;
-- من التجهيز إلى التسجيل بالدوالّ نفسها، بأشخاصها. يعيد معرّف التحويل.
CREATE FUNCTION pg_temp.send(_ref TEXT, _cur TEXT DEFAULT 'USD') RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _j JSONB; _b UUID; _t NUMERIC;
BEGIN
  _j := pg_temp.as_user('preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), _cur, pg_temp.last_month()));
  _b := (_j->>'batch')::uuid; _t := (_j->>'total')::numeric;
  IF _b IS NULL THEN RAISE EXCEPTION 'لم يُجهَّز: %', _j; END IF;
  PERFORM pg_temp.want('إرسال', 'preparer', format('transfer_batch_submit(%L, %L)', _b, _j->>'hash'), 'ok');
  PERFORM pg_temp.want('اعتماد', 'approver', format('transfer_batch_authorise(%L, %L)', _b, _j->>'hash'), 'ok');
  PERFORM pg_temp.want('تسجيل', 'approver', format('transfer_batch_record(%L, %L, %L, %L)', _b, _ref, _t, public.transfer_today()), 'ok');
  RETURN _b;
END $$;
-- صفّ طفلٍ في تحويل.
CREATE FUNCTION pg_temp.row_for(_batch UUID, _child INTEGER) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT id FROM public.disbursements WHERE batch_id = _batch AND orphan_id = pg_temp.child(_child) $$;
-- المؤكِّد يفتح الإيصال قبل أن يؤكّد: بلا ذلك يُرفض تأكيده.
CREATE FUNCTION pg_temp.seen(_row UUID) RETURNS void LANGUAGE plpgsql AS $$
DECLARE _j JSONB := pg_temp.as_user('confirmer', format('transfer_slip_open(%L)', _row));
BEGIN IF _j->>'path' IS NULL THEN RAISE EXCEPTION 'لم يُفتح الإيصال: %', _j; END IF; END $$;
-- الجهة تطلب مساراً ثم ترفع ملفّها إليه. البصمة تأتي من المخزن.
CREATE FUNCTION pg_temp.upload(_row UUID, _etag TEXT DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
DECLARE _p TEXT := pg_temp.as_user('owner', format('org_slip_upload_path(%L, %L)', _row, 'IMG_1.JPEG'))->>'path';
BEGIN
  IF _p IS NULL THEN RAISE EXCEPTION 'لم يصدر مسار'; END IF;
  INSERT INTO storage.objects (bucket_id, name, metadata)
  VALUES ('transfer-slips', _p, jsonb_build_object('eTag', '"' || COALESCE(_etag, md5(_p)) || '"', 'mimetype', 'image/jpeg'));
  RETURN _p;
END $$;
CREATE FUNCTION pg_temp.hand(_row UUID, _amount NUMERIC, _path TEXT, _cur TEXT DEFAULT 'USD', _on DATE DEFAULT NULL) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT format('org_mark_handover(%L, %L, %L, %L, %L)', _row, COALESCE(_on, public.transfer_today()), _amount, _cur, _path) $$;
