-- عتادٌ مشترك لاختبارات تحويل جهة الرعاية. يُضمَّن داخل معاملة الاختبار:
--   \ir fixtures/transfer-fixture.sql
-- دوالّه في pg_temp، تزول بالجلسة. تكتب بصفة المالك ما تكتبه دوال التحويل، ولا تتجاوز
-- قيداً ولا مشغّلاً.

-- مستخدمٌ بدور مدير (أو بلا دور) وعاملٍ ثانٍ موثَّق.
CREATE FUNCTION pg_temp.tf_user(_email TEXT, _admin BOOLEAN DEFAULT true, _mfa BOOLEAN DEFAULT true)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _id UUID := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES (_id, _email, now(), '{}'::jsonb);
  IF _admin THEN INSERT INTO public.user_roles (user_id, role) VALUES (_id, 'admin') ON CONFLICT DO NOTHING; END IF;
  IF _mfa THEN INSERT INTO auth.mfa_factors (user_id, status) VALUES (_id, 'verified'); END IF;
  RETURN _id;
END $$;

-- إعدادٌ معتمد لجهة: اقترحه مدير واعتمده آخر، وثلاثةٌ مسمَّون.
CREATE FUNCTION pg_temp.tf_setting(_org UUID, _country TEXT DEFAULT NULL, _policy TEXT DEFAULT 'wamy_bears',
  _start DATE DEFAULT '2020-01-01', _days INTEGER DEFAULT 35,
  _preparer UUID DEFAULT NULL, _approver UUID DEFAULT NULL, _confirmer UUID DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _id UUID; _x TEXT := left(_org::text, 8) || '-' || left(gen_random_uuid()::text, 6); _officer UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.cc_safeguarding_officers WHERE revoked_at IS NULL) THEN
    _officer := pg_temp.tf_user('tf-officer-' || _x || '@example.test');
    INSERT INTO public.cc_safeguarding_officers (user_id, granted_by) VALUES (_officer, _officer);
  END IF;
  INSERT INTO public.transfer_settings
    (country_code, org_id, fee_policy, bank_account_ref, start_month, preparers, approvers, confirmers,
     unbatched_days, status, proposed_by, reason, decided_by, decided_at, decide_reason)
  VALUES (COALESCE(_country, (SELECT country_code FROM public.care_organizations WHERE id = _org)), _org, _policy,
     'مستفيد-TEST', _start,
     ARRAY[COALESCE(_preparer, pg_temp.tf_user('tf-prep-' || _x || '@example.test'))],
     ARRAY[COALESCE(_approver, pg_temp.tf_user('tf-appr-' || _x || '@example.test'))],
     ARRAY[COALESCE(_confirmer, pg_temp.tf_user('tf-conf-' || _x || '@example.test'))],
     _days, 'active', pg_temp.tf_user('tf-prop-' || _x || '@example.test'), 'إعدادٌ لعتاد الاختبار',
     pg_temp.tf_user('tf-dec-' || _x || '@example.test'), now(), 'اعتمادٌ لعتاد الاختبار')
  RETURNING id INTO _id;
  RETURN _id;
END $$;

-- كفالةٌ ودفعتها المدفوعة لطفل، بلا إخطارٍ ولا أثرٍ على المجاميع المحسوبة بالمشغّلات.
CREATE FUNCTION pg_temp.tf_paid(_orphan UUID, _amount NUMERIC, _currency TEXT, _paid_on DATE, _sponsor UUID DEFAULT NULL,
                                _provider TEXT DEFAULT 'manual')
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _u UUID := COALESCE(_sponsor, pg_temp.tf_user('tf-sp-' || gen_random_uuid() || '@example.test', false, false));
        _s UUID; _p UUID; _old TEXT := current_setting('session_replication_role');
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, started_at)
  VALUES (_u, _orphan, _amount, _currency, 'completed', _paid_on) RETURNING id INTO _s;
  INSERT INTO public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_payment_id,
                                           paid_at, period_start, invoice_no)
  VALUES (_s, _u, _amount, _currency, 'paid', _provider, CASE WHEN _provider <> 'manual' THEN 'pp-' || _s END, _paid_on, date_trunc('month', _paid_on)::date,
          'TF-' || gen_random_uuid()) RETURNING id INTO _p;
  PERFORM set_config('session_replication_role', _old, true);
  RETURN _p;
END $$;

-- صفُّ دفعةٍ أُرسلت، ومعه إثباتها وتحويلها المسجَّل. `_status`: transferred أو delivered أو returned.
CREATE FUNCTION pg_temp.tf_sent(_payment UUID, _status TEXT DEFAULT 'transferred', _on DATE DEFAULT current_date,
                                _id UUID DEFAULT gen_random_uuid(), _created TIMESTAMPTZ DEFAULT now())
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _p public.sponsorship_payments; _s public.sponsorships; _o public.orphans; _t public.transfer_settings;
        _b UUID; _st UUID; _m DATE; _slip UUID := gen_random_uuid();
BEGIN
  SELECT * INTO STRICT _p FROM public.sponsorship_payments WHERE id = _payment;
  SELECT * INTO STRICT _s FROM public.sponsorships WHERE id = _p.sponsorship_id;
  SELECT * INTO STRICT _o FROM public.orphans WHERE id = _s.orphan_id;
  SELECT * INTO _t FROM public.transfer_settings WHERE org_id = _o.org_id AND status = 'active';
  IF NOT FOUND THEN
    PERFORM pg_temp.tf_setting(_o.org_id, COALESCE((SELECT country_code FROM public.care_organizations WHERE id = _o.org_id),
                                                   _o.country_code));
    SELECT * INTO STRICT _t FROM public.transfer_settings WHERE org_id = _o.org_id AND status = 'active';
  END IF;
  _m := date_trunc('month', COALESCE(_p.period_start, _p.paid_at::date))::date;
  INSERT INTO public.payment_settlements (payment_id, evidence, currency, gross, fee, settled_on, payout_ref)
  VALUES (_p.id, 'bank', _p.currency, _p.amount, 0, _on, 'TF-' || _p.id) ON CONFLICT DO NOTHING;
  SELECT id INTO STRICT _st FROM public.payment_settlements WHERE payment_id = _p.id AND voided_at IS NULL;
  INSERT INTO public.transfer_batches (setting_id, country_code, org_id, currency, month, prepared_by, editors, created_at)
  VALUES (_t.id, _t.country_code, _o.org_id, _p.currency, _m, _t.preparers[1], _t.preparers, _created) RETURNING id INTO _b;
  INSERT INTO public.transfer_batch_lines (batch_id, line_no, payment_id, settlement_id, sponsorship_id, orphan_id, month,
                                           paid, refunded, fee, sent_amount, currency)
  VALUES (_b, 1, _p.id, _st, _s.id, _o.id, _m, _p.amount, 0, 0, _p.amount, _p.currency);
  UPDATE public.transfer_batches SET status = 'recorded', submitted_by = _t.preparers[1], submitted_at = _created,
         lines_hash = repeat('0', 64), total = _p.amount, fee_total = 0, authorised_by = _t.approvers[1],
         authorised_at = _created, bank_ref = 'TF-' || _b, bank_amount = _p.amount, transferred_on = _on, recorded_at = _created
   WHERE id = _b;
  INSERT INTO public.disbursements (id, batch_id, org_id, orphan_id, sponsorship_id, payment_id, amount, currency,
                                    period_start, period_end, reference, created_by, created_at, transferred_on, status,
                                    returned_on, returned_ref)
  VALUES (_id, _b, _o.org_id, _o.id, _s.id, _p.id, _p.amount, _p.currency, _m, _m, 'TF-' || _b, _t.approvers[1], _created,
          _on, CASE _status WHEN 'delivered' THEN 'transferred' ELSE _status END,
          CASE _status WHEN 'returned' THEN _on END, CASE _status WHEN 'returned' THEN 'TF-BACK-' || _b END);
  UPDATE public.transfer_batch_lines SET disbursement_id = _id,
         released_at = CASE _status WHEN 'returned' THEN now() END,
         release_reason = CASE _status WHEN 'returned' THEN 'returned' END WHERE batch_id = _b;
  IF _status = 'delivered' THEN
    UPDATE public.disbursements SET status = 'delivered', delivered_at = _on::timestamptz, handed_on = _on,
           handed_amount = _p.amount, handed_currency = _p.currency, handed_at = _on::timestamptz,
           handed_by = pg_temp.tf_user('tf-org-' || _id || '@example.test', false, false), confirmed_by = _t.confirmers[1],
           slip_path = _id || '/' || _slip || '-slip.jpg', slip_object = _slip, slip_etag = _slip::text,
           delivery_proof_path = _id || '/' || _slip || '-slip.jpg'
     WHERE id = _id;
  END IF;
  RETURN _id;
END $$;

-- أوّل شهرٍ دفعه ضيفٌ ثم ربطه بكفالته: دعم ضيفٍ «claimed» وكفالةٌ بلا صفّ دفعة.
CREATE FUNCTION pg_temp.tf_claimed_guest(_orphan UUID, _amount NUMERIC, _currency TEXT, _paid_on DATE, _sponsor UUID)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _s UUID; _g UUID; _old TEXT := current_setting('session_replication_role');
        _cc TEXT := (SELECT country_code FROM public.orphans WHERE id = _orphan);
BEGIN
  PERFORM set_config('session_replication_role', 'replica', true);
  INSERT INTO public.sponsorships (sponsor_id, orphan_id, amount, currency, status, started_at)
  VALUES (_sponsor, _orphan, _amount, _currency, 'completed', _paid_on) RETURNING id INTO _s;
  INSERT INTO public.guest_supports (kind, support_kind, target_type, orphan_id, country_code, amount, currency, recurring,
         status, provider, provider_payment_id, paid_amount, paid_currency, paid_at, receipt_no, sponsorship_id, claimed_by, claimed_at)
  VALUES ('child_monthly', 'sponsorship', 'orphan', _orphan, _cc, _amount, _currency, true, 'claimed', 'fake',
          'tf-' || _s, _amount, _currency, _paid_on, 'G-TF-' || left(_s::text, 8), _s, _sponsor, now())
  RETURNING id INTO _g;
  PERFORM set_config('session_replication_role', _old, true);
  RETURN _g;
END $$;

-- دولةٌ تقبل كفالةً جديدة: جهةٌ معتمدة لها إعداد تحويلٍ فعّال، وإليها أطفال الدولة الذين بلا جهة.
CREATE FUNCTION pg_temp.tf_open(_country TEXT) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE _org UUID := gen_random_uuid();
BEGIN
  INSERT INTO public.care_organizations (id, owner_id, name, status, country_code)
  VALUES (_org, pg_temp.tf_user('tf-owner-' || _org || '@example.test', false, false), 'جهةٌ ذات إعداد', 'approved', _country);
  PERFORM pg_temp.tf_setting(_org, _country);
  UPDATE public.orphans SET org_id = _org WHERE country_code = _country AND org_id IS NULL;
  RETURN _org;
END $$;

-- ردٌّ من البنك: ما يقوله بندُه، ومعرّفُ ما سُجّل خروجه منه كما تقرؤه شاشةُ من يؤكّد.
CREATE FUNCTION pg_temp.tf_due(_issue UUID) RETURNS numeric LANGUAGE sql STABLE AS $$ SELECT amount FROM public.money_issues WHERE id = _issue $$;
CREATE FUNCTION pg_temp.tf_out(_issue UUID) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT b.id FROM public.bank_refunds b JOIN public.money_issues m ON m.detail->>'source_id' = COALESCE(b.payment_id, b.guest_support_id)::text WHERE m.id = _issue AND b.status = 'recorded' $$;
-- قرارُ «ننتظر أم نردّ» كما يضغطه من قرأ البند الآن: ببصمة ما رآه (`charge_hold_shown`).
CREATE FUNCTION pg_temp.tf_view(_issue UUID) RETURNS text LANGUAGE sql STABLE AS $$ SELECT public.charge_hold_shown(sponsorship_id)->>'view' FROM public.money_issues WHERE id = _issue $$;
CREATE FUNCTION pg_temp.tf_decide(_issue UUID, _decision TEXT, _note TEXT) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT format('admin_charge_hold_decide(%L, %L, %L, %L)', _issue, _decision, _note, pg_temp.tf_view(_issue)) $$;
