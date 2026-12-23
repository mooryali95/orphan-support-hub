-- التنبيه والاحتفاظ والجاهزية (20261230204000) — إثبات: شهرٌ مدفوع لم يُرسل يُنبَّه عليه مرّة ولو لم يكن لدولته إعداد،
-- ومسوّدةٌ منسيّة لا تُخفيه، والإيصال والملاحظة يُمحيان في موعدهما ويبقى أثرهما.
\set ON_ERROR_STOP on
BEGIN;
\ir fixtures/transfer-fixture.sql
\ir fixtures/transfer-world.sql
CREATE TEMP TABLE tb (k TEXT PRIMARY KEY, id UUID);
CREATE FUNCTION pg_temp.v(_k TEXT) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM pg_temp.tb WHERE k = _k $$;

-- TA-01 الدفعات المنتظرة.
DO $$
DECLARE _j JSONB; _t DATE := public.transfer_today(); _admins INT := (SELECT count(DISTINCT user_id) FROM public.user_roles WHERE role = 'admin'); _n INT; _b TEXT; _p UUID;
BEGIN
  INSERT INTO tb VALUES ('late', pg_temp.tf_paid(pg_temp.child(1), 40, 'USD', _t - 36, NULL, 'fake')),
    ('edge', pg_temp.tf_paid(pg_temp.child(2), 40, 'USD', _t - 35, NULL, 'fake')),
    ('back', pg_temp.tf_paid(pg_temp.child(3), 40, 'USD', _t - 60, NULL, 'fake')),
    ('g', pg_temp.tf_claimed_guest(pg_temp.child(4), 25, 'USD', _t - 40, pg_temp.who('sponsor'))),
    ('fund', pg_temp.tf_claimed_guest(pg_temp.child(5), 25, 'USD', _t - 40, pg_temp.who('sponsor'))),
    ('pk', pg_temp.tf_paid(pg_temp.child(9), 40, 'USD', _t - 50, NULL, 'fake'));
  PERFORM pg_temp.payment_now(pg_temp.v('back'), 'refunded', 40);
  -- أُنفق كلّه من سجلّ الدعم باعتماد مديرين قبل أن يكون للجهة إعداد: ليس منتظراً. وبعد الإعداد لا يُخصَّص منه جديد.
  _j := pg_temp.as_user('finance', format('admin_fund_allocation_record(%L, %L, %L, NULL, NULL, NULL, %L, %L, %L, 25, %L, %L)',
    'guest_support', pg_temp.v('fund'), 'LK', 'كولومبو', 'other', 'وصفٌ للاختبار', 'USD', _t));
  PERFORM pg_temp.want('اعتماد تخصيص شهر ضيف', 'plain', format('admin_fund_allocation_approve(%L, %L)', _j->>'id', 'صُرف في كولومبو'), 'ok');
  PERFORM pg_temp.open_a();
  -- محجوزةٌ بقرارٍ وفي مسوّدة: تُعدّ منتظرة، بلا سبب.
  PERFORM pg_temp.as_user('officer', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'payment', pg_temp.v('late'), 'safeguarding', 'ملاحظةٌ للمسؤول'));
  PERFORM pg_temp.settle(pg_temp.v('g'), 1);
  PERFORM pg_temp.want('مسوّدة', 'preparer', format('transfer_batch_prepare(%L, %L, %L, %L)', 'LK', pg_temp.org_a(), 'USD', date_trunc('month', _t)::date), 'ok');

  PERFORM pg_temp.want('زائر', 'anon', 'transfer_unbatched_alerts_tick(10)', 'no_grant');
  PERFORM pg_temp.want('مدير', 'plain', 'transfer_unbatched_alerts_tick(10)', 'no_grant');
  IF public.transfer_unbatched_alerts_tick(200) <> 2 THEN RAISE EXCEPTION 'FAIL — دولتان تنتظران'; END IF;
  SELECT count(*), min(body) INTO _n, _b FROM public.notifications WHERE entity = 'transfer_unbatched' AND body LIKE '%سريلانكا%';
  IF _n <> _admins OR _b <> 'عدد الدفعات المنتظرة في سريلانكا: 2. مضى على دفعها أكثر من 35 يوماً ولم تُرسل إلى الجهة الميدانية.' THEN RAISE EXCEPTION 'FAIL — التنبيه (% من %): %', _n, _admins, _b; END IF;
  IF (SELECT count(*) FROM public.notifications WHERE entity = 'transfer_unbatched' AND body LIKE '%باكستان: 1.%') <> _admins THEN RAISE EXCEPTION 'FAIL — دولةٌ بلا إعداد لم يُنبَّه عليها'; END IF;
  -- لا يتكرّر على ما نُبّه عليه، ويعود حين تتأخّر دفعةٌ جديدة.
  IF public.transfer_unbatched_alerts_tick(200) <> 0 THEN RAISE EXCEPTION 'FAIL — التنبيه تكرّر'; END IF;
  _p := pg_temp.tf_paid(pg_temp.child(6), 40, 'USD', _t - 41, NULL, 'fake');
  IF public.transfer_unbatched_alerts_tick(200) <> 1 THEN RAISE EXCEPTION 'FAIL — المتأخّرة الجديدة صمتت'; END IF;
  RAISE NOTICE 'PASS — TA-01: شهرٌ لم يُرسل يُنبَّه عليه مرّة، ولا تُخفيه مسوّدة ولا حجزٌ ولا دولةٌ بلا إعداد';
END $$;

-- TA-02 الإيصال دليلُ مال: ما استُعمل لا يُحذف حتى تُعتمد مدّة، ومنه ما استُبدل، وما لم يُستعمل قطّ 30 يوماً، ولا يُختم إلا ما اختفى.
DO $$
DECLARE _b UUID; _d UUID; _used TEXT; _spare TEXT; _old TEXT; _j JSONB; _n INT;
BEGIN
  PERFORM pg_temp.settle(pg_temp.tf_paid(pg_temp.child(7), 40, 'EUR', pg_temp.last_month() + 4, NULL, 'fake'));
  _b := pg_temp.send('REF-SLIP', 'EUR'); _d := pg_temp.row_for(_b, 7);
  PERFORM pg_temp.want('وصل', 'owner', format('org_batch_received(%L, %L, 40, %L)', _b, public.transfer_today(), 'EUR'), 'ok');
  _spare := pg_temp.upload(_d); _used := pg_temp.upload(_d);
  _old := pg_temp.upload(_d); PERFORM pg_temp.want('سُلّم أوّلاً أقلّ', 'owner', pg_temp.hand(_d, 30, _old, 'EUR'), 'ok');
  PERFORM pg_temp.want('سُلّم', 'owner', pg_temp.hand(_d, 40, _used, 'EUR'), 'ok');
  PERFORM pg_temp.seen(_d); PERFORM pg_temp.want('أُكّد', 'confirmer', format('transfer_confirm_delivery(%L)', _d), 'ok');
  IF (SELECT closed_at FROM public.transfer_batches WHERE id = _b) IS NULL THEN RAISE EXCEPTION 'FAIL — لم يُغلق'; END IF;
  IF jsonb_array_length(public.transfer_slips_due()->'paths') <> 0 THEN RAISE EXCEPTION 'FAIL — إيصالٌ قبل موعده'; END IF;
  UPDATE public.transfer_slips SET issued_at = now() - interval '31 days' WHERE path IN (_spare, _used, _old);
  IF public.transfer_slips_due()->'paths' <> jsonb_build_array(_spare) THEN RAISE EXCEPTION 'FAIL — غير المستعمل بعد 30 يوماً: %', public.transfer_slips_due(); END IF;
  -- لم تُعتمد مدّة: لا يُحذف دليلُ مالٍ ولو بعد خمس سنين.
  UPDATE public.transfer_batches SET closed_at = now() - interval '60 months' WHERE id = _b;
  IF public.transfer_slips_due()->'paths' <> jsonb_build_array(_spare) THEN RAISE EXCEPTION 'FAIL — حُذف دليلٌ ولم تُعتمد مدّته: %', public.transfer_slips_due(); END IF;
  UPDATE public.data_retention_policy SET retain_months = 24 WHERE entity = 'transfer_slips';
  UPDATE public.transfer_batches SET closed_at = now() - interval '23 months' WHERE id = _b;
  IF public.transfer_slips_due()->'paths' ? _used THEN RAISE EXCEPTION 'FAIL — حُذف قبل 24 شهراً'; END IF;
  UPDATE public.transfer_batches SET closed_at = now() - interval '25 months' WHERE id = _b;
  IF NOT public.transfer_slips_due()->'paths' ?& ARRAY[_used, _old] THEN RAISE EXCEPTION 'FAIL — بقي بعد 24 شهراً'; END IF;
  UPDATE public.data_retention_policy SET retain_months = NULL WHERE entity = 'transfer_slips';
  IF public.transfer_slips_done(ARRAY[_used, _spare]) <> 0 THEN RAISE EXCEPTION 'FAIL — خُتم «حُذف» والملفّ باقٍ'; END IF;
  DELETE FROM storage.objects WHERE name = _used;
  IF public.transfer_slips_done(ARRAY[_used, _spare]) <> 1 THEN RAISE EXCEPTION 'FAIL — لم يُختم ما حُذف'; END IF;
  PERFORM pg_temp.want('فتح إيصالٍ حُذف', 'confirmer', format('transfer_slip_open(%L)', _d), 'slip_deleted');
  IF (SELECT num_nonnulls(slip_object, slip_etag, handed_on) FROM public.disbursements WHERE id = _d) <> 3 THEN RAISE EXCEPTION 'FAIL — ضاع الدليل مع الملفّ'; END IF;
  FOREACH _used IN ARRAY ARRAY['transfer_slips_due(10)', 'transfer_slips_done(''{}'')', 'transfer_notes_sweep()'] LOOP
    PERFORM pg_temp.want('كنسٌ من مدير', 'plain', _used, 'no_grant'); END LOOP;
  RAISE NOTICE 'PASS — TA-02: الإيصال يُحذف في موعده ويبقى معرّفه وبصمته ويومه';
END $$;

-- TA-03 نصّا الحجز 12 شهراً بعد رفعه.
DO $$
DECLARE _e UUID; _live UUID; _x public.transfer_exclusions;
BEGIN
  _e := (pg_temp.as_user('officer', format('admin_transfer_exclusion_set(%L, %L, %L, %L)', 'child', pg_temp.child(8), 'safeguarding', 'نصٌّ حسّاس'))->>'id')::uuid;
  _live := (SELECT id FROM public.transfer_exclusions WHERE payment_id = pg_temp.v('late'));
  PERFORM pg_temp.as_user('officer', format('admin_transfer_exclusion_lift(%L, %L)', _e, 'سببٌ حسّاس'));
  IF public.transfer_notes_sweep() <> 0 THEN RAISE EXCEPTION 'FAIL — مُحي قبل موعده'; END IF;
  SET LOCAL session_replication_role = replica;
  UPDATE public.transfer_exclusions SET lifted_at = now() - interval '13 months' WHERE id = _e;
  UPDATE public.transfer_exclusions SET created_at = now() - interval '30 months' WHERE id = _live;
  SET LOCAL session_replication_role = origin;
  IF public.transfer_notes_sweep() <> 1 THEN RAISE EXCEPTION 'FAIL — لم يُمحَ بعد سنة'; END IF;
  SELECT * INTO _x FROM public.transfer_exclusions WHERE id = _e;
  IF _x.note IS NOT NULL OR _x.lift_reason IS NOT NULL OR _x.reason <> 'safeguarding' OR _x.lifted_at IS NULL
     OR (SELECT note FROM public.transfer_exclusions WHERE id = _live) IS NULL THEN RAISE EXCEPTION 'FAIL — المحو أخذ غير النصّين أو مسّ حجزاً قائماً'; END IF;
  IF (SELECT count(*) FROM public.data_retention_policy WHERE (entity, COALESCE(retain_months, 0)) IN (('transfer_slips', 0), ('transfer_exclusions.notes', 12)) AND note LIKE '%قيد الاعتماد القانوني%') <> 2 THEN
    RAISE EXCEPTION 'FAIL — صفّا مدّة الاحتفاظ'; END IF;
  RAISE NOTICE 'PASS — TA-03: نصّا الحجز يُمحيان ويبقى رمزه';
END $$;

-- TA-04 الجاهزية: تسمّي الخطوة الناقصة لا الشخص.
DO $$
DECLARE _j JSONB; _r TEXT;
BEGIN
  FOREACH _r IN ARRAY ARRAY['sponsor', 'owner', 'supervisor'] LOOP PERFORM pg_temp.want('جاهزيةٌ لغير مدير', _r, 'admin_transfer_readiness()', 'forbidden'); END LOOP;
  PERFORM pg_temp.want('زائر', 'anon', 'admin_transfer_readiness()', 'no_grant');
  _j := pg_temp.as_user('plain', 'admin_transfer_readiness()');
  IF _j <> '{"settings":[{"country":"LK","fee_policy":"wamy_bears","missing":[]}]}'::jsonb THEN RAISE EXCEPTION 'FAIL — مكتمل: %', _j; END IF;
  -- مؤكِّدٌ سُحب دوره، ومعتمِدان بلا عاملٍ ثانٍ.
  DELETE FROM public.country_staff WHERE user_id = pg_temp.who('confirmer');
  DELETE FROM auth.mfa_factors WHERE user_id IN (pg_temp.who('approver'), pg_temp.who('approver2'));
  _j := pg_temp.as_user('plain', 'admin_transfer_readiness()');
  IF _j->'settings'->0->'missing' <> '["approver", "confirmer"]'::jsonb OR _j::text ~ '@|tw-' THEN RAISE EXCEPTION 'FAIL — الناقص: %', _j; END IF;
  RAISE NOTICE 'PASS — TA-04: الجاهزية تسمّي ما ينقص بلا أشخاص';
END $$;
ROLLBACK;
