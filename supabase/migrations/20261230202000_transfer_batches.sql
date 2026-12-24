-- تحويل جهة الرعاية دفعةً دفعة — الإعداد والإثبات والكشف والاعتماد والتسجيل والحجز.
-- Settings, provider evidence, batches, two step approval, exclusions, fund lock, support gate.
--
--  * رفضٌ واحد لكلّ سبب: `{"ok":false,"code":"…"}`. و`not_authorised` و`mfa_required` وحدهما استثناء 42501.
--  * دولةٌ ليست للسائل، وتحويلٌ لا وجود له، ومحجوبٌ عنه: الجواب نفسه `not_found`.
--  * ترتيب الأقفال واحدٌ في كلّ دالّة: قفل الجهة، ثم صفّ التحويل، ثم أقفال سجلّ الدعم `fund_alloc:`
--    مرتَّبةً، ثم صفوف الدفعات مرتَّبةً. فلا تُصرف دفعةٌ مرّتين ولا يتعارض اعتمادٌ مع ردّ مال.
--  * الاعتماد خطوتان: يعتمد المسمّى فتُقفل القائمة، ثم يحوّل من البنك ويسجّل. وما يُردّ بعد
--    الاعتماد تصحيحٌ تتحمّله الندوة لا رفضٌ يخفي مالاً خرج.

-- ═══════════════════════════════════════════════════════════════
-- مساعداتٌ داخلية
-- ═══════════════════════════════════════════════════════════════
-- مديرٌ أو مشرف الدولة أو مُدخل بياناتها. المشاهد لا يرى التحويل.
CREATE FUNCTION public.transfer_country_member(_country TEXT) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND _country IS NOT NULL AND (public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM public.country_staff s WHERE s.user_id = auth.uid() AND s.country_code = _country
                AND s.role IN ('supervisor', 'data_entry')))
$$;

CREATE FUNCTION public.transfer_no(_code TEXT, _more JSONB DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT jsonb_build_object('ok', false, 'code', _code) || COALESCE(_more, '{}'::jsonb)
$$;

-- مديرٌ بجلسةٍ بعاملين، وإلا استثناء.
CREATE FUNCTION public.transfer_need_admin() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
END $$;

CREATE FUNCTION public.transfer_reason_ok(_reason TEXT, _min INTEGER DEFAULT 5) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT length(btrim(COALESCE(_reason, ''))) BETWEEN _min AND 500
$$;

CREATE FUNCTION public.transfer_owns_org(_org UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.care_organizations c WHERE c.id = _org AND c.owner_id = auth.uid())
$$;

-- جهةٌ سُحب اعتمادها لا يُرسل إليها جديد. وما وصلها قبل ذلك يُسلَّم ويُؤكَّد.
CREATE FUNCTION public.transfer_org_ok(_org UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.care_organizations c WHERE c.id = _org AND c.status = 'approved')
$$;

CREATE FUNCTION public.transfer_has_officer() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.cc_safeguarding_officers o JOIN public.user_roles r
                   ON r.user_id = o.user_id AND r.role = 'admin' WHERE o.revoked_at IS NULL)
$$;

-- لِمَ لا يحقّ لهذا الشخص هذه الخطوة: NULL = يحقّ. الاسم في الصفّ الفعّال، والدور ما زال له،
-- وليس مالك الجهة ولو كان مديراً.
CREATE FUNCTION public.transfer_step_code(_setting UUID, _step TEXT) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN t.id IS NULL OR t.status <> 'active' THEN 'settings_changed'
    WHEN public.transfer_owns_org(t.org_id) THEN 'person_is_org'
    WHEN auth.uid() = ANY (CASE _step WHEN 'prepare' THEN t.preparers WHEN 'approve' THEN t.approvers
                                      WHEN 'confirm' THEN t.confirmers ELSE '{}'::uuid[] END)
         AND (public.has_role(auth.uid(), 'admin')
              OR (_step <> 'approve' AND EXISTS (SELECT 1 FROM public.country_staff s
                    WHERE s.user_id = auth.uid() AND s.country_code = t.country_code
                      AND (s.role = 'supervisor' OR (_step = 'prepare' AND s.role = 'data_entry'))))) THEN NULL
    ELSE 'not_named' END
  FROM (SELECT 1) one LEFT JOIN public.transfer_settings t ON t.id = _setting
$$;

CREATE FUNCTION public.transfer_actor_ok(_setting UUID, _step TEXT) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.session_strong() AND public.transfer_step_code(_setting, _step) IS NULL
$$;

-- ═══════════════════════════════════════════════════════════════
-- 1) الإعداد: مديرٌ يقترح وآخر يفعّل
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.transfer_people_code(_country TEXT, _org UUID, _preparers UUID[], _approvers UUID[], _confirmers UUID[])
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _all UUID[] := COALESCE(_preparers, '{}') || COALESCE(_approvers, '{}') || COALESCE(_confirmers, '{}');
BEGIN
  IF COALESCE(cardinality(_preparers), 0) NOT BETWEEN 1 AND 5 OR COALESCE(cardinality(_approvers), 0) NOT BETWEEN 1 AND 5
     OR COALESCE(cardinality(_confirmers), 0) NOT BETWEEN 1 AND 5 OR array_position(_all, NULL) IS NOT NULL
     OR EXISTS (SELECT 1 FROM unnest(_all) p WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p)) THEN
    RETURN 'bad_people';
  END IF;
  -- الاسم مرّتين في خطوةٍ أو في خطوتين: شخصٌ واحد لا يحمل خطوتين.
  IF (SELECT count(DISTINCT p) FROM unnest(_all) p) <> cardinality(_all) THEN RETURN 'same_person'; END IF;
  IF EXISTS (SELECT 1 FROM public.care_organizations c WHERE c.id = _org AND c.owner_id = ANY (_all)) THEN
    RETURN 'person_is_org';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(_approvers) p WHERE NOT public.has_role(p, 'admin'))
     OR EXISTS (SELECT 1 FROM unnest(_preparers) p WHERE NOT public.has_role(p, 'admin')
                 AND NOT EXISTS (SELECT 1 FROM public.country_staff s WHERE s.user_id = p AND s.country_code = _country
                                  AND s.role IN ('supervisor', 'data_entry')))
     OR EXISTS (SELECT 1 FROM unnest(_confirmers) p WHERE NOT public.has_role(p, 'admin')
                 AND NOT EXISTS (SELECT 1 FROM public.country_staff s WHERE s.user_id = p AND s.country_code = _country
                                  AND s.role = 'supervisor')) THEN
    RETURN 'role_mismatch';
  END IF;
  RETURN NULL;
END $$;

CREATE FUNCTION public.transfer_setting_code(_country TEXT, _org UUID, _fee_policy TEXT, _bank_account_ref TEXT,
  _start_month DATE, _preparers UUID[], _approvers UUID[], _confirmers UUID[], _unbatched_days INTEGER)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.countries c WHERE c.code = _country AND c.live_focus) THEN RETURN 'bad_country'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.care_organizations c WHERE c.id = _org AND c.status = 'approved'
                  AND c.owner_id IS NOT NULL AND c.country_code = _country) THEN RETURN 'bad_org'; END IF;
  IF _fee_policy IS NULL OR _fee_policy NOT IN ('wamy_bears', 'deducted') THEN RETURN 'bad_policy'; END IF;
  IF length(btrim(COALESCE(_bank_account_ref, ''))) NOT BETWEEN 4 AND 80 THEN RETURN 'bad_account'; END IF;
  -- شهر البدء أوّل شهرٍ يدخل النظام: ما قبله لا يُرسل من هنا ولا يُنبَّه عليه.
  IF _start_month IS NULL OR _start_month <> date_trunc('month', _start_month)::date
     OR _start_month > (date_trunc('month', public.transfer_today()) + interval '1 month')::date THEN
    RETURN 'bad_start_month';
  END IF;
  IF _unbatched_days IS NULL OR _unbatched_days NOT BETWEEN 7 AND 90 THEN RETURN 'bad_days'; END IF;
  RETURN public.transfer_people_code(_country, _org, _preparers, _approvers, _confirmers);
END $$;

CREATE FUNCTION public.admin_transfer_setting_propose(_country TEXT, _org UUID, _fee_policy TEXT, _bank_account_ref TEXT,
  _start_month DATE, _preparers UUID[], _approvers UUID[], _confirmers UUID[], _unbatched_days INTEGER, _reason TEXT)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _code TEXT; _id UUID;
BEGIN
  PERFORM public.transfer_need_admin();
  IF public.transfer_owns_org(_org) THEN RETURN public.transfer_no('person_is_org'); END IF;
  IF NOT public.transfer_reason_ok(_reason, 10) THEN RETURN public.transfer_no('reason_required'); END IF;
  _code := public.transfer_setting_code(_country, _org, _fee_policy, _bank_account_ref, _start_month,
                                        _preparers, _approvers, _confirmers, _unbatched_days);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  INSERT INTO public.transfer_settings (country_code, org_id, fee_policy, bank_account_ref, start_month, preparers,
                                        approvers, confirmers, unbatched_days, proposed_by, reason)
  VALUES (_country, _org, _fee_policy, btrim(_bank_account_ref), _start_month, _preparers, _approvers, _confirmers,
          _unbatched_days, auth.uid(), btrim(_reason)) RETURNING id INTO _id;
  PERFORM public.transfer_log('setting_propose', 'setting', _id, _country, btrim(_reason),
    jsonb_build_object('org', _org, 'fee_policy', _fee_policy, 'start_month', _start_month));
  RETURN jsonb_build_object('ok', true, 'id', _id);
END $$;

-- النظام يقارن حساباتٍ لا أشخاصاً: من يفعّل يقول إنه يعرف الثلاثة وإنهم مختلفون، وقولُه مكتوبٌ في السجلّ.
CREATE FUNCTION public.admin_transfer_setting_decide(_setting UUID, _activate BOOLEAN, _reason TEXT, _people_known BOOLEAN DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.transfer_settings; _o public.transfer_settings; _code TEXT; _n INTEGER;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT * INTO _t FROM public.transfer_settings WHERE id = _setting;
  IF NOT FOUND THEN RETURN public.transfer_no('not_found'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('transfer_org:' || _t.org_id::text, 11));
  SELECT * INTO _t FROM public.transfer_settings WHERE id = _setting FOR UPDATE;
  IF _t.status <> 'proposed' THEN RETURN public.transfer_no('not_found'); END IF;
  IF _t.proposed_by = auth.uid() THEN RETURN public.transfer_no('same_admin'); END IF;
  IF NOT public.transfer_reason_ok(_reason, 10) THEN RETURN public.transfer_no('reason_required'); END IF;
  IF _activate IS TRUE THEN
    IF public.transfer_owns_org(_t.org_id) THEN RETURN public.transfer_no('person_is_org'); END IF;
    IF _people_known IS NOT TRUE THEN RETURN public.transfer_no('people_unknown'); END IF;
    _code := public.transfer_setting_code(_t.country_code, _t.org_id, _t.fee_policy, _t.bank_account_ref, _t.start_month,
                                          _t.preparers, _t.approvers, _t.confirmers, _t.unbatched_days);
    IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
    IF EXISTS (SELECT 1 FROM unnest(_t.preparers || _t.approvers || _t.confirmers) p
                WHERE NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = p AND f.status = 'verified')) THEN
      RETURN public.transfer_no('person_without_mfa');
    END IF;
    IF NOT public.transfer_has_officer() THEN RETURN public.transfer_no('no_safeguarding_officer'); END IF;
    -- شهرُ كفالةٍ خُصّص في سجلّ الدعم لا يُرسل هنا: يُلغى تخصيصه أوّلاً أو يتأخّر شهر البدء. والسؤال عن الدفعة التي
    -- خرج منها، لا عن يومٍ كتبه من خصّص.
    SELECT count(DISTINCT i.allocation_id) INTO _n FROM public.payment_places(_t.country_code, _t.org_id) x
      JOIN public.fund_allocation_parts i ON i.payment_id = x.source_id
      JOIN public.fund_allocations a ON a.id = i.allocation_id AND a.voided_at IS NULL
     WHERE x.state <> 'refunded' AND x.month >= _t.start_month;
    IF _n > 0 THEN RETURN public.transfer_no('fund_allocations_exist', jsonb_build_object('count', _n)); END IF;
    SELECT * INTO _o FROM public.transfer_settings
     WHERE country_code = _t.country_code AND org_id = _t.org_id AND status = 'active' FOR UPDATE;
    -- شهرٌ لم يُسوَّ في عهد الإعداد الحاليّ ولم يُرسل بعد لا يُترك وراء شهر بدءٍ متأخّر: يُرسل أوّلاً، أو يبدأ الجديد منه.
    -- وما جاء مع طفلٍ من جهةٍ أخرى أو عاد من البنك يُرسل مهما كان شهر البدء.
    SELECT count(*) INTO _n FROM public.payment_places(_t.country_code, _t.org_id, NULL, true) x
     WHERE _o.id IS NOT NULL AND x.state <> 'refunded' AND x.month < _t.start_month AND NOT x.outside AND NOT x.kept AND NOT x.undecided
       AND x.fund_state IS DISTINCT FROM 'in_fund';
    IF _n > 0 THEN RETURN public.transfer_no('unsent_before_start', jsonb_build_object('count', _n)); END IF;
    UPDATE public.transfer_settings SET status = 'retired' WHERE id = _o.id;
  END IF;
  UPDATE public.transfer_settings SET status = CASE WHEN _activate IS TRUE THEN 'active' ELSE 'refused' END,
         decided_by = auth.uid(), decided_at = now(), decide_reason = btrim(_reason) WHERE id = _setting;
  PERFORM public.transfer_log(CASE WHEN _activate IS TRUE THEN 'setting_activate' ELSE 'setting_refuse' END, 'setting',
    _setting, _t.country_code, btrim(_reason), jsonb_build_object('org', _t.org_id, 'retired', _o.id, 'people_known', _activate IS TRUE));
  RETURN jsonb_build_object('ok', true, 'status', CASE WHEN _activate IS TRUE THEN 'active' ELSE 'refused' END);
END $$;

CREATE FUNCTION public.transfer_person(_uid UUID) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('id', u.id, 'email', public.mask_email(u.email),
           'factor', EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = u.id AND f.status = 'verified'))
    FROM auth.users u WHERE u.id = _uid
$$;

-- من هو، كاملاً، لمديرٍ يراجع: اسمُه كما كتبه وبجانبه بريده المقنّع، فلا يُنتحل باسمٍ وحده.
CREATE FUNCTION public.transfer_signature(_uid UUID) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT concat_ws(' · ', NULLIF(left(btrim(p.full_name), 80), ''), public.mask_email(u.email))
    FROM auth.users u LEFT JOIN public.profiles p ON p.id = u.id WHERE u.id = _uid
$$;

-- ومديرٌ يملك جهةً لا يرى صفوفها هنا ولا في الحجوزات ولا في التحويلات: ما له منها في صفحة جهته.
CREATE FUNCTION public.admin_transfer_settings() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.transfer_need_admin();
  RETURN jsonb_build_object('ok', true, 'officer', public.transfer_has_officer(),
    'settings', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'country', t.country_code, 'org_id', t.org_id,
        'org', c.name, 'fee_policy', t.fee_policy, 'bank_account_ref', t.bank_account_ref,
        'start_month', to_char(t.start_month, 'YYYY-MM'), 'unbatched_days', t.unbatched_days, 'status', t.status,
        'preparers', (SELECT jsonb_agg(public.transfer_person(p)) FROM unnest(t.preparers) p),
        'approvers', (SELECT jsonb_agg(public.transfer_person(p)) FROM unnest(t.approvers) p),
        'confirmers', (SELECT jsonb_agg(public.transfer_person(p)) FROM unnest(t.confirmers) p),
        'proposed_by', public.transfer_person(t.proposed_by)->>'email', 'proposed_at', t.proposed_at, 'reason', t.reason,
        'decided_by', public.transfer_person(t.decided_by)->>'email', 'decided_at', t.decided_at,
        'decide_reason', t.decide_reason, 'mine', t.proposed_by = auth.uid()) ORDER BY t.proposed_at DESC)
      FROM public.transfer_settings t JOIN public.care_organizations c ON c.id = t.org_id
     WHERE NOT public.transfer_owns_org(t.org_id)), '[]'::jsonb),
    'orgs', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'country', c.country_code) ORDER BY c.name)
      FROM public.care_organizations c JOIN public.countries k ON k.code = c.country_code AND k.live_focus
     WHERE c.status = 'approved' AND c.owner_id <> auth.uid()), '[]'::jsonb),
    'people', COALESCE((SELECT jsonb_agg(public.transfer_person(x.user_id) || jsonb_build_object('role', x.role, 'country', x.country)
                                         ORDER BY x.role, x.country NULLS FIRST)
      FROM (SELECT r.user_id, 'admin'::text AS role, NULL::text AS country FROM public.user_roles r WHERE r.role = 'admin'
            UNION ALL SELECT s.user_id, s.role, s.country_code FROM public.country_staff s
             WHERE s.role IN ('supervisor', 'data_entry')) x), '[]'::jsonb));
END $$;

-- لا تُنقل ملكية جهةٍ بجلسةٍ ضعيفة، ولا إلى من يحمل خطوةً في تحويلها أو تحويل غيرها.
CREATE FUNCTION public.guard_org_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.owner_id IS NOT DISTINCT FROM OLD.owner_id THEN RETURN NEW; END IF;
  IF auth.uid() IS NOT NULL AND NOT public.session_strong() THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;
  IF NEW.owner_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.transfer_settings t WHERE t.status = 'active'
       AND NEW.owner_id = ANY (t.preparers || t.approvers || t.confirmers)) THEN
    RAISE EXCEPTION 'person_is_org' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
-- بعد حارس الأعمدة (الاسم بعده أبجدياً): من لا يحقّ له التغيير أصلاً يُرفض هناك أوّلاً.
CREATE TRIGGER trg_guard_zz_org_owner BEFORE UPDATE OF owner_id ON public.care_organizations
  FOR EACH ROW EXECUTE FUNCTION public.guard_org_owner();

-- ═══════════════════════════════════════════════════════════════
-- 2) الإثبات المالي: ما أودعه مزوّد الدفع فعلاً
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.transfer_settlement_import(_rows JSONB, _file_hash TEXT, _dry BOOLEAN DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid UUID := auth.uid(); _admin BOOLEAN; _row JSONB; _n BIGINT; _code TEXT; _ref TEXT; _hits JSONB; _src JSONB;
        _out JSONB := '[]'::jsonb; _created INT := 0; _g NUMERIC; _f NUMERIC; _net NUMERIC; _d DATE; _pay TEXT; _old public.payment_settlements;
BEGIN
  _admin := _uid IS NOT NULL AND public.has_role(_uid, 'admin');
  IF NOT _admin AND NOT EXISTS (SELECT 1 FROM public.transfer_settings t
                                 WHERE t.status = 'active' AND public.transfer_step_code(t.id, 'prepare') IS NULL) THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  IF COALESCE(_file_hash, '') !~ '^[0-9a-f]{64}$' THEN RETURN public.transfer_no('bad_file'); END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) NOT BETWEEN 1 AND 500 THEN
    RETURN public.transfer_no('bad_rows');
  END IF;
  -- عمودٌ زائد يردّ الكشف كلّه: قد يحمل اسم متبرّعٍ أو بريده.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_rows) e WHERE jsonb_typeof(e) <> 'object') OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(_rows) e, jsonb_object_keys(e) k
       WHERE k NOT IN ('payment_ref', 'currency', 'gross', 'fee', 'net', 'settled_on', 'payout_ref')) THEN
    RETURN public.transfer_no('bad_columns');
  END IF;
  -- كشفان معاً للدفعة نفسها: ينتظر الثاني ثم يقرأ ما كتبه الأوّل، فيُجاب برمزٍ لا بخطأ قاعدة.
  PERFORM pg_advisory_xact_lock(hashtextextended('transfer_settlement_import', 11));
  BEGIN
    FOR _row, _n IN SELECT e, o FROM jsonb_array_elements(_rows) WITH ORDINALITY AS t(e, o) LOOP
      _code := NULL; _src := NULL; _hits := NULL;
      _ref := btrim(COALESCE(_row->>'payment_ref', '')); _pay := btrim(COALESCE(_row->>'payout_ref', ''));
      IF length(_ref) NOT BETWEEN 3 AND 200 THEN _code := 'bad_ref'; END IF;
      IF _code IS NULL THEN
        SELECT jsonb_agg(x) INTO _hits FROM (
          SELECT jsonb_build_object('payment', p.id, 'status', p.status, 'provider', p.provider, 'amount', p.amount,
                   'currency', upper(p.currency), 'paid_on', p.paid_at::date, 'country', o.country_code,
                   'mine', public.transfer_owns_org(o.org_id)) AS x
            FROM public.sponsorship_payments p JOIN public.sponsorships s ON s.id = p.sponsorship_id
            JOIN public.orphans o ON o.id = s.orphan_id
           WHERE p.provider_payment_id = _ref OR p.invoice_no = _ref
          UNION ALL
          SELECT jsonb_build_object('guest', g.id, 'status', CASE g.status WHEN 'claimed' THEN 'paid' ELSE g.status END,
                   'provider', g.provider, 'amount', g.paid_amount, 'currency', upper(g.paid_currency),
                   'paid_on', g.paid_at::date, 'country', o.country_code, 'mine', public.transfer_owns_org(o.org_id))
            FROM public.guest_supports g JOIN public.orphans o ON o.id = g.orphan_id
           WHERE g.kind = 'child_monthly' AND (g.provider_payment_id = _ref OR g.receipt_no = _ref)) q;
        IF NOT _admin THEN
          -- دفعةُ دولةٍ أخرى كأنها لا وجود لها.
          SELECT jsonb_agg(h) INTO _hits FROM jsonb_array_elements(_hits) h WHERE EXISTS (
            SELECT 1 FROM public.transfer_settings t WHERE t.status = 'active' AND t.country_code = h->>'country'
               AND public.transfer_step_code(t.id, 'prepare') IS NULL);
        END IF;
        _code := CASE COALESCE(jsonb_array_length(_hits), 0) WHEN 0 THEN 'source_unknown' WHEN 1 THEN NULL ELSE 'source_ambiguous' END;
        _src := _hits->0;
      END IF;
      -- مالك الجهة لا يكتب إثبات المال الذي يُرسل إليها، ولو كان مديراً.
      IF _code IS NULL AND (_src->>'mine')::boolean THEN _code := 'person_is_org'; END IF;
      IF _code IS NULL AND COALESCE(_src->>'status', '') NOT IN ('paid', 'refunded', 'disputed') THEN _code := 'source_not_paid'; END IF;
      IF _code IS NULL AND _src->>'provider' = 'manual' THEN _code := 'manual_payment'; END IF;
      IF _code IS NULL AND upper(btrim(COALESCE(_row->>'currency', ''))) IS DISTINCT FROM _src->>'currency' THEN
        _code := 'currency_mismatch'; END IF;
      IF _code IS NULL AND (COALESCE(_row->>'gross', '') !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$'
           OR COALESCE(_row->>'fee', '') !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$'
           OR COALESCE(_row->>'net', '') !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$') THEN _code := 'bad_amount'; END IF;
      IF _code IS NULL THEN
        _g := (_row->>'gross')::numeric; _f := (_row->>'fee')::numeric; _net := (_row->>'net')::numeric;
        IF _g <> (_src->>'amount')::numeric THEN _code := 'gross_mismatch';
        ELSIF _g - _f <> _net OR _f >= _g THEN _code := 'bad_sum'; END IF;
      END IF;
      IF _code IS NULL THEN
        IF COALESCE(_row->>'settled_on', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN _code := 'bad_date';
        ELSE
          BEGIN _d := (_row->>'settled_on')::date; EXCEPTION WHEN others THEN _code := 'bad_date'; END;
          IF _code IS NULL AND (_d < (_src->>'paid_on')::date OR _d > public.transfer_today()) THEN _code := 'bad_date'; END IF;
        END IF;
      END IF;
      IF _code IS NULL AND length(_pay) NOT BETWEEN 3 AND 120 THEN _code := 'bad_payout_ref'; END IF;
      IF _code IS NULL THEN
        SELECT * INTO _old FROM public.payment_settlements z WHERE z.voided_at IS NULL
           AND (z.payment_id = (_src->>'payment')::uuid OR z.guest_support_id = (_src->>'guest')::uuid);
        IF FOUND THEN
          _code := CASE WHEN _old.gross = _g AND _old.fee = _f AND _old.settled_on = _d
                         AND lower(btrim(_old.payout_ref)) = lower(_pay) THEN 'duplicate' ELSE 'already_settled' END;
        ELSE
          INSERT INTO public.payment_settlements (payment_id, guest_support_id, evidence, currency, gross, fee, settled_on,
                                                  payout_ref, file_hash, recorded_by)
          VALUES ((_src->>'payment')::uuid, (_src->>'guest')::uuid, 'provider', _src->>'currency', _g, _f, _d, _pay,
                  _file_hash, _uid);
          _code := 'created'; _created := _created + 1;
        END IF;
      END IF;
      _out := _out || jsonb_build_object('row', _n, 'code', _code);
    END LOOP;
    IF _dry IS DISTINCT FROM false THEN RAISE EXCEPTION 'settlement_dry_run' USING ERRCODE = 'P0001'; END IF;
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'settlement_dry_run' THEN RAISE; END IF;
  END;
  IF _dry IS FALSE THEN
    PERFORM public.transfer_log('settlement_import', 'settlement', NULL, NULL, NULL,
      jsonb_build_object('file', _file_hash, 'rows', jsonb_array_length(_rows), 'created', _created));
  END IF;
  RETURN jsonb_build_object('ok', true, 'dry', _dry IS DISTINCT FROM false, 'created', _created, 'rows', _out);
END $$;

-- جهة الطفل الذي دُفع له هذا الشهر.
CREATE FUNCTION public.transfer_source_org(_payment UUID, _guest UUID) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT o.org_id FROM public.orphans o WHERE o.id = COALESCE(
    (SELECT s.orphan_id FROM public.sponsorship_payments p JOIN public.sponsorships s ON s.id = p.sponsorship_id WHERE p.id = _payment),
    (SELECT g.orphan_id FROM public.guest_supports g WHERE g.id = _guest))
$$;

CREATE FUNCTION public.admin_transfer_settlement_void(_settlement UUID, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s public.payment_settlements;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT * INTO _s FROM public.payment_settlements WHERE id = _settlement FOR UPDATE;
  IF NOT FOUND OR _s.voided_at IS NOT NULL THEN RETURN public.transfer_no('not_found'); END IF;
  IF public.transfer_owns_org(public.transfer_source_org(_s.payment_id, _s.guest_support_id)) THEN RETURN public.transfer_no('person_is_org'); END IF;
  -- إثبات التحويل البنكي وراءه مديران في مطابقته، ولا يُلغى من هنا.
  IF _s.evidence = 'bank' THEN RETURN public.transfer_no('bank_evidence'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_batch_lines l WHERE l.settlement_id = _settlement AND l.released_at IS NULL) THEN
    RETURN public.transfer_no('in_batch');
  END IF;
  UPDATE public.payment_settlements SET voided_at = now(), voided_by = auth.uid(), void_reason = btrim(_reason)
   WHERE id = _settlement;
  PERFORM public.transfer_log('settlement_void', 'settlement', _settlement, NULL, btrim(_reason));
  RETURN jsonb_build_object('ok', true);
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 3) المرشّحات: كلّ دفعةٍ ليست في تحويلٍ حيّ، بحكمها في `payment_places`
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.transfer_candidates(_country TEXT, _org UUID, _currency TEXT, _month DATE, _ignore_batch UUID DEFAULT NULL)
RETURNS TABLE (kind TEXT, source_id UUID, sponsorship_id UUID, orphan_id UUID, org_id UUID, month DATE, paid NUMERIC,
               refunded NUMERIC, fee NUMERIC, currency TEXT, settlement_id UUID, sent_amount NUMERIC, verdict TEXT,
               hold TEXT, hold_note TEXT, resent BOOLEAN, outside BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.kind, x.source_id, x.sponsorship_id, x.orphan_id, x.org_id, x.month, x.paid, x.refunded, x.settled_fee, x.currency,
         x.settlement_id, x.to_send, COALESCE(x.reason, 'ok'), x.hold, x.hold_note, x.came_back, x.outside
    FROM public.payment_places(_country, _org, NULL, true) x
   WHERE (_currency IS NULL OR x.currency = _currency) AND (_month IS NULL OR x.month <= _month)
     AND (x.batch_id IS NULL OR x.batch_id = _ignore_batch)
$$;

-- بصمة القائمة: إعدادها وعملتها وكلّ مصدرٍ بمبلغه. تُحسب من الأسطر ومن المرشّحات بالصيغة نفسها.
CREATE FUNCTION public.transfer_lines_hash(_batch UUID) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT encode(sha256(convert_to(b.setting_id::text || '|' || b.currency || '|' || COALESCE((
           SELECT string_agg(COALESCE('payment:' || l.payment_id, 'guest_support:' || l.guest_support_id) || ':' || l.sent_amount, ';'
                             ORDER BY COALESCE('payment:' || l.payment_id, 'guest_support:' || l.guest_support_id))
             FROM public.transfer_batch_lines l WHERE l.batch_id = b.id), ''), 'UTF8')), 'hex')
    FROM public.transfer_batches b WHERE b.id = _batch
$$;
CREATE FUNCTION public.transfer_ready_hash(_batch UUID) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT encode(sha256(convert_to(b.setting_id::text || '|' || b.currency || '|' || COALESCE((
           SELECT string_agg(c.kind || ':' || c.source_id || ':' || c.sent_amount::numeric(12,2), ';' ORDER BY c.kind || ':' || c.source_id)
             FROM public.transfer_candidates(b.country_code, b.org_id, b.currency, b.month, b.id) c
            WHERE c.verdict = 'ok'), ''), 'UTF8')), 'hex')
    FROM public.transfer_batches b WHERE b.id = _batch
$$;

-- الأقفال بترتيبٍ واحد: صفوف سجلّ الدعم مرتَّبةً، ثم الأطفال، ثم الدفعات. ما يُردّ بعدها ينتظر، فيصير تصحيحاً. والطفل
-- قبل دفعته كما يبدأ منه الخصم والردّ والخروج (`sponsorship_lock`).
CREATE FUNCTION public.transfer_lock_sources(_payments UUID[], _guests UUID[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _k TEXT;
BEGIN
  FOR _k IN SELECT q.k FROM (SELECT 'sponsorship:' || p.sponsorship_id::text AS k FROM public.sponsorship_payments p WHERE p.id = ANY (_payments)
                             UNION SELECT 'guest_support:' || g::text FROM unnest(_guests) g) q ORDER BY q.k LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('fund_alloc:' || _k, 11));
  END LOOP;
  PERFORM 1 FROM public.orphans o WHERE o.id IN (
      SELECT s.orphan_id FROM public.sponsorship_payments p JOIN public.sponsorships s ON s.id = p.sponsorship_id WHERE p.id = ANY (_payments)
      UNION SELECT COALESCE(s.orphan_id, g.orphan_id) FROM public.guest_supports g LEFT JOIN public.sponsorships s ON s.id = g.sponsorship_id WHERE g.id = ANY (_guests))
    ORDER BY o.id FOR NO KEY UPDATE;
  PERFORM 1 FROM public.sponsorship_payments p WHERE p.id = ANY (_payments) ORDER BY p.id FOR SHARE;
  PERFORM 1 FROM public.guest_supports g WHERE g.id = ANY (_guests) ORDER BY g.id FOR SHARE;
END $$;

-- مصادر تحويلٍ قائم، بالأقفال نفسها.
CREATE FUNCTION public.transfer_lock_lines(_batch UUID) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT public.transfer_lock_sources(COALESCE(array_agg(l.payment_id) FILTER (WHERE l.payment_id IS NOT NULL), '{}'),
                                      COALESCE(array_agg(l.guest_support_id) FILTER (WHERE l.guest_support_id IS NOT NULL), '{}'))
    FROM public.transfer_batch_lines l WHERE l.batch_id = _batch
$$;

-- يقفل الجهة ثم صفّ التحويل، ويعيده.
CREATE FUNCTION public.transfer_batch_lock(_batch UUID) RETURNS public.transfer_batches
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _org UUID := (SELECT org_id FROM public.transfer_batches WHERE id = _batch);
BEGIN
  IF _org IS NULL THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('transfer_org:' || _org::text, 11));
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _batch FOR UPDATE;
  RETURN _b;
END $$;

-- من لا يرى التحويل يقرأ `not_found`، ومن يراه بجلسةٍ ضعيفة يُسأل عن عامله الثاني.
CREATE FUNCTION public.transfer_batch_visible(_batch UUID) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501'; END IF;
  IF NOT public.transfer_country_member((SELECT country_code FROM public.transfer_batches WHERE id = _batch)) THEN RETURN false; END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  RETURN true;
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 4) التجهيز والإرسال للاعتماد والإعادة والإلغاء
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.transfer_batch_prepare(_country TEXT, _org UUID, _currency TEXT, _month DATE) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _t public.transfer_settings; _b public.transfer_batches; _code TEXT; _n INTEGER; _pay UUID[]; _gst UUID[]; _hash TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501'; END IF;
  IF NOT public.transfer_country_member(_country) THEN RETURN public.transfer_no('not_found'); END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _t FROM public.transfer_settings WHERE country_code = _country AND org_id = _org AND status = 'active';
  IF NOT FOUND THEN RETURN public.transfer_no('transfer_not_configured'); END IF;
  _code := public.transfer_step_code(_t.id, 'prepare');
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF NOT public.transfer_org_ok(_org) THEN RETURN public.transfer_no('org_not_approved'); END IF;
  IF COALESCE(_currency, '') !~ '^[A-Z]{3}$' THEN RETURN public.transfer_no('bad_currency'); END IF;
  IF _month IS NULL OR _month <> date_trunc('month', _month)::date OR _month > public.transfer_today() THEN
    RETURN public.transfer_no('bad_month');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('transfer_org:' || _org::text, 11));
  SELECT * INTO _b FROM public.transfer_batches WHERE org_id = _org AND currency = _currency
     AND status IN ('draft', 'submitted', 'authorised') FOR UPDATE;
  IF _b.status IN ('submitted', 'authorised') THEN RETURN public.transfer_no('batch_open', jsonb_build_object('batch', _b.id)); END IF;
  SELECT array_agg(c.source_id) FILTER (WHERE c.kind = 'payment'), array_agg(c.source_id) FILTER (WHERE c.kind = 'guest_support')
    INTO _pay, _gst FROM public.transfer_candidates(_country, _org, _currency, _month, _b.id) c WHERE c.verdict = 'ok';
  PERFORM public.transfer_lock_sources(COALESCE(_pay, '{}'), COALESCE(_gst, '{}'));
  -- يُقرأ الحكم بعد الأقفال: ما خُصّص أو رُدّ قبل لحظةٍ لا يدخل. وما جُهّز بعد القفل ينتظر التحديث القادم.
  SELECT count(*) INTO _n FROM public.transfer_candidates(_country, _org, _currency, _month, _b.id) c
   WHERE c.verdict = 'ok' AND c.source_id = ANY (COALESCE(_pay, '{}') || COALESCE(_gst, '{}'));
  IF _n = 0 THEN RETURN public.transfer_no('nothing_ready'); END IF;
  IF _n > 500 THEN RETURN public.transfer_no('too_many', jsonb_build_object('count', _n)); END IF;
  IF _b.id IS NULL THEN
    INSERT INTO public.transfer_batches (setting_id, country_code, org_id, currency, month, prepared_by, editors)
    VALUES (_t.id, _country, _org, _currency, _month, auth.uid(), ARRAY[auth.uid()]) RETURNING * INTO _b;
  ELSE
    UPDATE public.transfer_batches SET setting_id = _t.id, month = _month,
           editors = CASE WHEN auth.uid() = ANY (editors) THEN editors ELSE editors || auth.uid() END
     WHERE id = _b.id RETURNING * INTO _b;
    DELETE FROM public.transfer_batch_lines WHERE batch_id = _b.id;
  END IF;
  -- رقم السطر بترتيبٍ لا يقول شيئاً: الإيصال الورقيّ يحمله بلا اسم الطفل.
  INSERT INTO public.transfer_batch_lines (batch_id, line_no, payment_id, guest_support_id, settlement_id, sponsorship_id,
    orphan_id, month, paid, refunded, fee, sent_amount, currency, resent)
  SELECT _b.id, row_number() OVER (ORDER BY md5(_b.id::text || c.source_id::text)),
         CASE c.kind WHEN 'payment' THEN c.source_id END, CASE c.kind WHEN 'guest_support' THEN c.source_id END,
         c.settlement_id, c.sponsorship_id, c.orphan_id, c.month, c.paid, c.refunded, c.fee, c.sent_amount, c.currency, c.resent
    FROM public.transfer_candidates(_country, _org, _currency, _month, _b.id) c
   WHERE c.verdict = 'ok' AND c.source_id = ANY (COALESCE(_pay, '{}') || COALESCE(_gst, '{}'));
  _hash := public.transfer_lines_hash(_b.id);
  UPDATE public.transfer_batches b SET lines_hash = _hash, total = q.total, fee_total = q.fees
    FROM (SELECT sum(sent_amount) AS total, sum(fee) AS fees FROM public.transfer_batch_lines WHERE batch_id = _b.id) q
   WHERE b.id = _b.id RETURNING b.* INTO _b;
  PERFORM public.transfer_log('prepare', 'batch', _b.id, _country, NULL,
    jsonb_build_object('lines', _n, 'total', _b.total, 'currency', _currency, 'month', _month));
  RETURN jsonb_build_object('ok', true, 'batch', _b.id, 'batch_no', _b.batch_no, 'hash', _hash, 'lines', _n, 'total', _b.total);
END $$;

CREATE FUNCTION public.transfer_batch_submit(_batch UUID, _hash TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _code TEXT; _lines TEXT;
BEGIN
  IF NOT public.transfer_batch_visible(_batch) THEN RETURN public.transfer_no('not_found'); END IF;
  _b := public.transfer_batch_lock(_batch);
  IF _b.status <> 'draft' THEN RETURN public.transfer_no('bad_state'); END IF;
  _code := public.transfer_step_code(_b.setting_id, 'prepare');
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF NOT public.transfer_org_ok(_b.org_id) THEN RETURN public.transfer_no('org_not_approved'); END IF;
  PERFORM public.transfer_lock_lines(_batch);
  _lines := public.transfer_lines_hash(_batch);
  -- ما رآه هو ما في القائمة، وما في القائمة هو كلّ الجاهز الآن بمبالغه.
  IF _hash IS DISTINCT FROM _lines OR public.transfer_ready_hash(_batch) <> _lines THEN RETURN public.transfer_no('stale_view'); END IF;
  UPDATE public.transfer_batches SET status = 'submitted', submitted_by = auth.uid(), submitted_at = now(), lines_hash = _lines,
         editors = CASE WHEN auth.uid() = ANY (editors) THEN editors ELSE editors || auth.uid() END WHERE id = _batch;
  PERFORM public.transfer_log('submit', 'batch', _batch, _b.country_code, NULL, jsonb_build_object('hash', _lines, 'total', _b.total));
  RETURN jsonb_build_object('ok', true, 'status', 'submitted');
END $$;

-- أوّل اعتمادٍ لهذه الأسطر، لأيٍّ كان أو لشخصٍ بعينه: من السجلّ، منذ آخر إعادةٍ إلى مسوّدة. قد يكون المال خرج بعده
-- ولو قال مديرٌ إنه لم يُرسل.
CREATE FUNCTION public.transfer_first_authorised(_batch UUID, _by UUID DEFAULT NULL) RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT min(a.at) FROM public.transfer_audit a
   WHERE a.entity = 'batch' AND a.entity_id = _batch AND a.action = 'authorise' AND (_by IS NULL OR a.actor = _by)
     AND a.id > COALESCE((SELECT max(r.id) FROM public.transfer_audit r
                           WHERE r.entity = 'batch' AND r.entity_id = _batch AND r.action = 'return'), 0)
$$;
-- لِمَ لا يعيد هذا المدير تحويلاً اعتُمد يوماً ولا يلغيه: من قال وحده إنه لم يُرسل لا يمحو أثره وحده. فارغٌ = لا مانع.
CREATE FUNCTION public.transfer_undo_code(_batch UUID) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN public.transfer_first_authorised(_batch) IS NULL THEN NULL
              WHEN NOT public.has_role(auth.uid(), 'admin') THEN 'not_named'
              WHEN EXISTS (SELECT 1 FROM public.transfer_audit a WHERE a.entity = 'batch' AND a.entity_id = _batch AND a.action = 'not_sent'
                             AND a.actor = auth.uid() AND a.id > COALESCE((SELECT max(r.id) FROM public.transfer_audit r
                               WHERE r.entity = 'batch' AND r.entity_id = _batch AND r.action = 'return'), 0)) THEN 'same_person' END
$$;

CREATE FUNCTION public.transfer_batch_return(_batch UUID, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches;
BEGIN
  PERFORM public.transfer_need_admin();
  _b := public.transfer_batch_lock(_batch);
  IF _b.id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  IF public.transfer_owns_org(_b.org_id) THEN RETURN public.transfer_no('person_is_org'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  -- بعد الاعتماد قد يكون المال خرج: لا إعادة ولا إلغاء.
  IF _b.status <> 'submitted' THEN RETURN public.transfer_no('bad_state'); END IF;
  IF public.transfer_undo_code(_batch) IS NOT NULL THEN RETURN public.transfer_no(public.transfer_undo_code(_batch)); END IF;
  UPDATE public.transfer_batches SET status = 'draft', submitted_by = NULL, submitted_at = NULL WHERE id = _batch;
  PERFORM public.transfer_log('return', 'batch', _batch, _b.country_code, btrim(_reason));
  RETURN jsonb_build_object('ok', true, 'status', 'draft');
END $$;

CREATE FUNCTION public.transfer_batch_cancel(_batch UUID, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches;
BEGIN
  IF NOT public.transfer_batch_visible(_batch) THEN RETURN public.transfer_no('not_found'); END IF;
  _b := public.transfer_batch_lock(_batch);
  IF public.transfer_owns_org(_b.org_id) THEN RETURN public.transfer_no('person_is_org'); END IF;
  IF NOT public.has_role(auth.uid(), 'admin') AND NOT auth.uid() = ANY (_b.editors) THEN RETURN public.transfer_no('not_named'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  IF _b.status NOT IN ('draft', 'submitted') THEN RETURN public.transfer_no('bad_state'); END IF;
  IF public.transfer_undo_code(_batch) IS NOT NULL THEN RETURN public.transfer_no(public.transfer_undo_code(_batch)); END IF;
  UPDATE public.transfer_batches SET status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now(),
         cancel_reason = btrim(_reason) WHERE id = _batch;
  UPDATE public.transfer_batch_lines SET released_at = now(), release_reason = 'cancelled' WHERE batch_id = _batch AND released_at IS NULL;
  PERFORM public.transfer_log('cancel', 'batch', _batch, _b.country_code, btrim(_reason));
  RETURN jsonb_build_object('ok', true, 'status', 'cancelled');
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 5) الاعتماد ثم التسجيل، أو «لم يُرسل»
-- ═══════════════════════════════════════════════════════════════
CREATE FUNCTION public.transfer_batch_changed(_batch UUID) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int FROM public.transfer_batch_lines l JOIN public.transfer_batches b ON b.id = l.batch_id
    LEFT JOIN public.transfer_candidates(b.country_code, b.org_id, b.currency, b.month, b.id) c
      ON c.source_id = COALESCE(l.payment_id, l.guest_support_id)
   WHERE l.batch_id = _batch
     AND (c.verdict IS DISTINCT FROM 'ok' OR c.sent_amount <> l.sent_amount OR c.settlement_id <> l.settlement_id)
$$;

CREATE FUNCTION public.transfer_batch_authorise(_batch UUID, _hash TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _code TEXT; _n INTEGER;
BEGIN
  PERFORM public.transfer_need_admin();
  _b := public.transfer_batch_lock(_batch);
  IF _b.id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  IF _b.status <> 'submitted' THEN RETURN public.transfer_no('bad_state'); END IF;
  _code := public.transfer_step_code(_b.setting_id, 'approve');
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  IF NOT public.transfer_org_ok(_b.org_id) THEN RETURN public.transfer_no('org_not_approved'); END IF;
  IF NOT public.transfer_has_officer() THEN RETURN public.transfer_no('no_safeguarding_officer'); END IF;
  -- من جهّز، أو أدخل كشف المزوّد لأحد أسطرها، أو طلب إعادة مالٍ يُرسل الآن ثانيةً: لا يعتمد.
  IF auth.uid() = ANY (_b.editors) OR EXISTS (
       SELECT 1 FROM public.transfer_batch_lines l JOIN public.payment_settlements z ON z.id = l.settlement_id
        WHERE l.batch_id = _batch AND z.evidence = 'provider' AND z.recorded_by = auth.uid())
     OR EXISTS (
       SELECT 1 FROM public.transfer_batch_lines l JOIN public.transfer_batch_lines p
           ON p.release_reason = 'returned' AND (p.payment_id = l.payment_id OR p.guest_support_id = l.guest_support_id)
         JOIN public.transfer_returns r ON r.disbursement_id = p.disbursement_id AND r.state = 'confirmed'
        WHERE l.batch_id = _batch AND r.proposed_by = auth.uid()) THEN
    RETURN public.transfer_no('same_person');
  END IF;
  IF _hash IS DISTINCT FROM _b.lines_hash THEN RETURN public.transfer_no('stale_view'); END IF;
  PERFORM public.transfer_lock_lines(_batch);
  _n := public.transfer_batch_changed(_batch);
  IF _n > 0 THEN
    PERFORM public.transfer_log('authorise_refused', 'batch', _batch, _b.country_code, 'line_changed', jsonb_build_object('count', _n));
    RETURN public.transfer_no('line_changed', jsonb_build_object('count', _n));
  END IF;
  UPDATE public.transfer_batches SET status = 'authorised', authorised_by = auth.uid(), authorised_at = now() WHERE id = _batch;
  PERFORM public.transfer_log('authorise', 'batch', _batch, _b.country_code, NULL, jsonb_build_object('total', _b.total, 'currency', _b.currency));
  RETURN jsonb_build_object('ok', true, 'status', 'authorised', 'total', _b.total, 'currency', _b.currency);
END $$;

-- ما رُدّ أو نوزع بعد الاعتماد من مالٍ أُرسل: يُحسب ولا يُخزَّن، وتتحمّله الندوة.
CREATE FUNCTION public.transfer_corrections(_batch UUID) RETURNS TABLE (line_id UUID, line_no INTEGER, amount NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT q.id, q.line_no, q.now_gone - q.refunded FROM (
    SELECT l.id, l.line_no, l.refunded,
           LEAST(l.paid, CASE WHEN COALESCE(p.status::text, g.status) IN ('refunded', 'disputed') THEN l.paid
                              ELSE COALESCE(p.refunded_amount, g.refunded_amount, 0) END) AS now_gone
      FROM public.transfer_batch_lines l JOIN public.transfer_batches b ON b.id = l.batch_id
      LEFT JOIN public.sponsorship_payments p ON p.id = l.payment_id
      LEFT JOIN public.guest_supports g ON g.id = l.guest_support_id
     WHERE l.batch_id = _batch AND b.status IN ('authorised', 'recorded')
       AND l.release_reason IS DISTINCT FROM 'returned') q
   WHERE q.now_gone > q.refunded
$$;

-- لِمَ لا يسجّل هذا المدير التحويل. من اعتمده يسجّله، ولو قال غيره بعده إنه لم يُرسل: كشف البنك معه. وإن لم يعد
-- المعتمِد مديراً، أو صار مالك الجهة، سجّله معتمِدٌ مسمّى آخر بسبب، فلا يبقى مالٌ خرج بلا سجلّ.
CREATE FUNCTION public.transfer_recorder_code(_batch UUID) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _mine BOOLEAN := public.transfer_first_authorised(_batch, auth.uid()) IS NOT NULL;
BEGIN
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _batch;
  IF _b.status NOT IN ('submitted', 'authorised') OR (_b.status = 'submitted' AND NOT _mine) THEN RETURN 'bad_state'; END IF;
  IF NOT _mine AND public.has_role(_b.authorised_by, 'admin')
     AND NOT EXISTS (SELECT 1 FROM public.care_organizations c WHERE c.id = _b.org_id AND c.owner_id = _b.authorised_by) THEN
    RETURN 'other_approver'; END IF;
  IF public.transfer_owns_org(_b.org_id) THEN RETURN 'person_is_org'; END IF;
  IF _mine THEN RETURN NULL; END IF;
  RETURN COALESCE(public.transfer_step_code((SELECT t.id FROM public.transfer_settings t WHERE t.org_id = _b.org_id
                    AND t.country_code = _b.country_code AND t.status = 'active'), 'approve'),
                  CASE WHEN auth.uid() = ANY (_b.editors) THEN 'same_person' END);
END $$;

CREATE FUNCTION public.transfer_batch_record(_batch UUID, _bank_ref TEXT, _bank_amount NUMERIC, _transferred_on DATE,
                                             _reason TEXT DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _ref TEXT := btrim(COALESCE(_bank_ref, '')); _n INTEGER; _c INTEGER; _code TEXT; _mine TIMESTAMPTZ;
BEGIN
  PERFORM public.transfer_need_admin();
  _b := public.transfer_batch_lock(_batch);
  IF _b.id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  _code := public.transfer_recorder_code(_batch);
  IF _code IS NOT NULL THEN RETURN public.transfer_no(_code); END IF;
  _mine := public.transfer_first_authorised(_batch, auth.uid());
  IF _mine IS NULL AND NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  -- من هنا لا يُسأل إلا عن المرجع والمبلغ واليوم: المال خرج، وتغيّر دفعةٍ بعده تصحيحٌ لا رفض.
  IF length(_ref) NOT BETWEEN 3 AND 120 THEN RETURN public.transfer_no('bad_bank_ref'); END IF;
  IF EXISTS (SELECT 1 FROM public.transfer_batches x WHERE lower(btrim(x.bank_ref)) = lower(_ref))
     OR EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.state <> 'refused' AND lower(btrim(r.bank_ref)) = lower(_ref)) THEN
    RETURN public.transfer_no('bank_ref_used');
  END IF;
  -- يوم الاعتماد الأوّل: اعتمادٌ ثانٍ بعد «لم يُرسل» لا يمنع كتابة اليوم الذي خرج فيه المال فعلاً.
  IF _transferred_on IS NULL OR _transferred_on < public.cc_local_day(LEAST(public.transfer_first_authorised(_batch), _b.authorised_at))
     OR _transferred_on > public.transfer_today() THEN RETURN public.transfer_no('bad_date'); END IF;
  IF _bank_amount IS DISTINCT FROM _b.total THEN
    PERFORM public.transfer_log('record_refused', 'batch', _batch, _b.country_code, 'amount_mismatch',
      jsonb_build_object('bank_amount', _bank_amount, 'total', _b.total, 'currency', _b.currency));
    RETURN public.transfer_no('amount_mismatch',
      jsonb_build_object('bank_amount', _bank_amount, 'total', _b.total, 'currency', _b.currency));
  END IF;
  -- أطفالها كلّهم قبل أوّل صفّ: كلُّ صفٍّ يُكتب في السجلّ المتسلسل، ومن يخصم لأحدهم ينتظره وهو يمسك الطفل.
  PERFORM public.transfer_lock_lines(_batch);
  WITH made AS (
    INSERT INTO public.disbursements (batch_id, org_id, orphan_id, sponsorship_id, payment_id, guest_support_id, amount, currency,
                                      period_start, period_end, reference, created_by, status, transferred_on)
    SELECT _batch, _b.org_id, l.orphan_id, l.sponsorship_id, l.payment_id, l.guest_support_id, l.sent_amount, l.currency,
           l.month, (l.month + interval '1 month' - interval '1 day')::date, _ref, auth.uid(), 'transferred', _transferred_on
      FROM public.transfer_batch_lines l WHERE l.batch_id = _batch ORDER BY l.line_no
    RETURNING id, payment_id, guest_support_id)
  UPDATE public.transfer_batch_lines l SET disbursement_id = made.id FROM made
   WHERE l.batch_id = _batch AND (l.payment_id = made.payment_id OR l.guest_support_id = made.guest_support_id);
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _b.authorised_by IS DISTINCT FROM auth.uid() AND _mine IS NOT NULL THEN
    PERFORM public.transfer_log('disputed_not_sent', 'batch', _batch, _b.country_code, NULLIF(btrim(COALESCE(_reason, '')), ''),
      jsonb_build_object('first_authorised_at', _mine, 'authorised_by', _b.authorised_by));
  END IF;
  -- تحت اعتماد من يسجّل إن كان له اعتماد، وإلا فتحت اعتماد من أُرسل باسمه.
  UPDATE public.transfer_batches SET status = 'recorded', bank_ref = _ref, bank_amount = _bank_amount,
         authorised_by = CASE WHEN _mine IS NULL THEN authorised_by ELSE auth.uid() END, authorised_at = COALESCE(_mine, authorised_at),
         transferred_on = _transferred_on, recorded_at = now() WHERE id = _batch;
  SELECT count(*) INTO _c FROM public.transfer_corrections(_batch);
  PERFORM public.transfer_log('record', 'batch', _batch, _b.country_code, NULLIF(btrim(COALESCE(_reason, '')), ''), jsonb_build_object('bank_ref', _ref,
    'for', CASE WHEN _mine IS NULL THEN _b.authorised_by END, 'amount', _bank_amount, 'currency', _b.currency, 'transferred_on', _transferred_on, 'rows', _n, 'corrections', _c));
  RETURN jsonb_build_object('ok', true, 'status', 'recorded', 'rows', _n, 'corrections', _c);
END $$;

CREATE FUNCTION public.transfer_batch_not_sent(_batch UUID, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches;
BEGIN
  PERFORM public.transfer_need_admin();
  _b := public.transfer_batch_lock(_batch);
  IF _b.id IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  IF _b.status <> 'authorised' THEN RETURN public.transfer_no('bad_state'); END IF;
  IF public.transfer_owns_org(_b.org_id) THEN RETURN public.transfer_no('person_is_org'); END IF;
  IF _b.authorised_by = auth.uid() OR auth.uid() = ANY (_b.editors) THEN RETURN public.transfer_no('same_person'); END IF;
  IF NOT public.transfer_reason_ok(_reason, 10) THEN RETURN public.transfer_no('reason_required'); END IF;
  UPDATE public.transfer_batches SET status = 'submitted', authorised_by = NULL, authorised_at = NULL WHERE id = _batch;
  PERFORM public.transfer_log('not_sent', 'batch', _batch, _b.country_code, btrim(_reason),
    jsonb_build_object('authorised_by', _b.authorised_by, 'authorised_at', _b.authorised_at));
  RETURN jsonb_build_object('ok', true, 'status', 'submitted');
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 6) الحجز ورفعه
-- ═══════════════════════════════════════════════════════════════
-- مديرٌ عاديّ يقرأ «قيد المراجعة» للمراجعة والحماية معاً، فلا يفرّق بينهما بالنظر ولا بالمحاولة.
CREATE FUNCTION public.transfer_hold_label(_reason TEXT, _officer BOOLEAN) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN _reason = 'safeguarding' AND NOT _officer THEN 'review' ELSE _reason END
$$;

CREATE FUNCTION public.admin_transfer_exclusion_set(_scope TEXT, _id UUID, _reason TEXT, _note TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _org UUID; _cc TEXT; _ex UUID; _n INTEGER;
BEGIN
  PERFORM public.transfer_need_admin();
  IF _scope = 'org' THEN SELECT c.id, c.country_code INTO _org, _cc FROM public.care_organizations c WHERE c.id = _id;
  ELSIF _scope = 'child' THEN SELECT o.org_id, o.country_code INTO _org, _cc FROM public.orphans o WHERE o.id = _id;
  ELSIF _scope = 'payment' THEN SELECT o.org_id, o.country_code INTO _org, _cc FROM public.sponsorship_payments p
      JOIN public.sponsorships s ON s.id = p.sponsorship_id JOIN public.orphans o ON o.id = s.orphan_id WHERE p.id = _id;
  ELSIF _scope = 'guest' THEN SELECT o.org_id, o.country_code INTO _org, _cc FROM public.guest_supports g
      JOIN public.orphans o ON o.id = g.orphan_id WHERE g.id = _id AND g.kind = 'child_monthly';
  END IF;
  IF _scope IS NULL OR _scope NOT IN ('org', 'child', 'payment', 'guest') OR _id IS NULL OR _cc IS NULL AND _org IS NULL THEN
    RETURN public.transfer_no('not_found');
  END IF;
  IF public.transfer_owns_org(_org) THEN RETURN public.transfer_no('person_is_org'); END IF;
  IF _reason IS NULL OR _reason NOT IN ('review', 'amount', 'family', 'safeguarding') THEN RETURN public.transfer_no('bad_reason'); END IF;
  IF NOT public.transfer_reason_ok(_note) THEN RETURN public.transfer_no('note_required'); END IF;
  IF _reason = 'safeguarding' AND NOT public.cc_is_safeguarding_officer() THEN RETURN public.transfer_no('not_officer'); END IF;
  -- قفل الجهة نفسه الذي يأخذه الاعتماد: إمّا أن يراه الاعتماد فيرفض، أو يُحسب هنا فيما أُرسل.
  IF _org IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended('transfer_org:' || _org::text, 11)); END IF;
  BEGIN
    INSERT INTO public.transfer_exclusions (org_id, orphan_id, payment_id, guest_support_id, reason, note, created_by)
    VALUES (CASE _scope WHEN 'org' THEN _id END, CASE _scope WHEN 'child' THEN _id END, CASE _scope WHEN 'payment' THEN _id END,
            CASE _scope WHEN 'guest' THEN _id END, _reason, btrim(_note), auth.uid()) RETURNING id INTO _ex;
  EXCEPTION WHEN unique_violation THEN RETURN public.transfer_no('already_held');
  END;
  SELECT count(*) INTO _n FROM public.transfer_batch_lines l JOIN public.transfer_batches b ON b.id = l.batch_id
   WHERE l.released_at IS NULL AND b.status IN ('authorised', 'recorded') AND b.closed_at IS NULL
     AND CASE _scope WHEN 'org' THEN b.org_id = _id WHEN 'child' THEN l.orphan_id = _id
                     WHEN 'payment' THEN l.payment_id = _id ELSE l.guest_support_id = _id END;
  -- السجلّ يقرؤه مديرون: الحماية تُكتب فيه «مراجعة».
  PERFORM public.transfer_log('exclusion_set', 'exclusion', _ex, _cc, public.transfer_hold_label(_reason, false),
    jsonb_build_object('scope', _scope));
  RETURN jsonb_build_object('ok', true, 'id', _ex, 'already_sent', _n);
END $$;

-- لِمَ لا يُرفع وعدُ الردّ وحده، أو فراغ.
--   refund_recorded: سجّل مديرٌ خروج المال من البنك ولم يقل آخرُ بعدُ أخرج أم لا.
--   refund_told: قيل لصاحبه «سنرده إليك» (كلّ وعدٍ يُفتح بندُه معه). لا يُحرّره رفعٌ واحد: يُسأل قرارُ الكفالة ثانيةً
--   (`admin_refund_ask_again`)، ويجيب غيرُ من وعد، ويُقال لصاحبه إن القرار تغيّر.
--   refund_only: خصمٌ أخذناه بالخطأ (`mistake`): لا يُسأل ثانيةً ولا يُرسل، ويُنهيه ردُّه وحده.
CREATE FUNCTION public.transfer_lift_blocked(_source UUID, _reason TEXT) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN _reason <> 'refund_due' THEN NULL
              WHEN EXISTS (SELECT 1 FROM public.transfer_exclusions e WHERE e.mistake AND e.lifted_at IS NULL AND e.payment_id = _source) THEN 'refund_only'
              WHEN EXISTS (SELECT 1 FROM public.bank_refunds b WHERE b.payment_id = _source AND b.status = 'recorded') THEN 'refund_recorded'
              WHEN EXISTS (SELECT 1 FROM public.money_issues m WHERE m.kind = 'refund_due' AND m.detail->>'source_id' = _source::text) THEN 'refund_told' END
$$;

CREATE FUNCTION public.admin_transfer_exclusion_lift(_exclusion UUID, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _e public.transfer_exclusions; _no TEXT;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT * INTO _e FROM public.transfer_exclusions WHERE id = _exclusion;
  -- الدفعة قبل الحجز، كما يفعل من يسجّل ردّاً بنكيّاً: إمّا أن يرى الرفعُ الردَّ، أو يرى الردُّ الرفع.
  IF _e.reason = 'refund_due' THEN PERFORM 1 FROM public.sponsorship_payments p WHERE p.id = _e.payment_id FOR NO KEY UPDATE; END IF;
  SELECT * INTO _e FROM public.transfer_exclusions WHERE id = _exclusion FOR UPDATE;
  IF NOT FOUND OR _e.lifted_at IS NOT NULL THEN RETURN public.transfer_no('not_found'); END IF;
  IF public.transfer_owns_org(COALESCE(_e.org_id, (SELECT o.org_id FROM public.orphans o WHERE o.id = _e.orphan_id),
       public.transfer_source_org(_e.payment_id, _e.guest_support_id))) THEN RETURN public.transfer_no('person_is_org'); END IF;
  -- الجواب نفسه للمراجعة والحماية.
  IF _e.reason IN ('review', 'safeguarding') AND NOT public.cc_is_safeguarding_officer() THEN RETURN public.transfer_no('officer_only'); END IF;
  _no := public.transfer_lift_blocked(COALESCE(_e.payment_id, _e.guest_support_id), _e.reason);
  IF _no IS NOT NULL THEN RETURN public.transfer_no(_no); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  UPDATE public.transfer_exclusions SET lifted_by = auth.uid(), lifted_at = now(), lift_reason = btrim(_reason) WHERE id = _exclusion;
  PERFORM public.transfer_log('exclusion_lift', 'exclusion', _exclusion, NULL, public.transfer_hold_label(_e.reason, false));
  RETURN jsonb_build_object('ok', true);
END $$;

-- أشهرٌ دُفعت لطفلٍ عند جهةٍ بلا إعداد ثم انتقل إلى جهةٍ تُرسل: أسُوّيت باليد أم لم تُسوَّ؟ يقولها مديرٌ بسبب، ولا يقولها
-- صاحب أيٍّ من الجهتين. وما دامت جهته اليوم بلا إعدادٍ فلا يُسأل عنها: لا يُرسل من عندها شيءٌ بعد. «لم تُسوَّ» تُدخلها التحويل القادم بمن يجهّزه ومن يعتمده. وما أُنفق بعضه من سجلّ الدعم يُسأل عن
-- باقيه. وقولٌ أخطأ يُصحَّح ما لم تدخل تحويلاً أو يُنفق كلّها.
CREATE FUNCTION public.transfer_moved_open(_country TEXT, _orphan UUID DEFAULT NULL)
RETURNS TABLE (source_id UUID, kind TEXT, orphan_id UUID, org_id UUID, from_org UUID, month DATE, amount NUMERIC, currency TEXT,
               decision TEXT, decided_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT x.source_id, x.kind, x.orphan_id, x.org_id, k.from_org, x.month, x.paid - x.refunded - x.in_fund, x.currency,
         CASE WHEN x.undecided THEN NULL WHEN k.outside THEN 'outside' ELSE 'send' END, k.decided_at
    FROM public.payment_places(_country, NULL, ARRAY(SELECT v.sponsorship_id FROM public.transfer_carried c JOIN public.paid_sums v ON v.source_id = c.source_id
           WHERE (_orphan IS NULL OR c.orphan_id = _orphan) AND (c.outside IS NULL OR c.decided_at IS NOT NULL)), true) x
    JOIN public.transfer_carried k ON k.source_id = x.source_id
   WHERE ((x.undecided AND x.setting_id IS NOT NULL) OR k.decided_at IS NOT NULL)
     AND x.state = 'paid' AND x.batch_id IS NULL AND x.paid - x.refunded - x.in_fund > 0 AND x.promised = 0 AND NOT x.came_back
$$;

-- أفي المديرين من يجيب عن شهرٍ انتقل صاحبه بين جهتين؟ لا يجيب صاحبُ إحداهما، فإن ملك كلُّ مديرٍ واحدةً منهما لزم مديرٌ جديد.
CREATE FUNCTION public.transfer_moved_has_judge(_org UUID, _from UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.role = 'admin'
     AND NOT EXISTS (SELECT 1 FROM public.care_organizations c WHERE c.id IN (_org, _from) AND c.owner_id = r.user_id))
$$;

CREATE FUNCTION public.admin_transfer_moved_decide(_orphan UUID, _sources UUID[], _send BOOLEAN, _reason TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _org UUID; _cc TEXT; _want INTEGER := (SELECT count(DISTINCT s) FROM unnest(_sources) s); _n INTEGER;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT o.org_id, o.country_code INTO _org, _cc FROM public.orphans o WHERE o.id = _orphan;
  IF _cc IS NULL OR _want = 0 OR _send IS NULL THEN RETURN public.transfer_no('not_found'); END IF;
  IF public.transfer_owns_org(_org) OR EXISTS (SELECT 1 FROM public.transfer_carried k WHERE k.orphan_id = _orphan
       AND k.source_id = ANY (_sources) AND public.transfer_owns_org(k.from_org)) THEN RETURN public.transfer_no('person_is_org'); END IF;
  IF NOT public.transfer_reason_ok(_reason) THEN RETURN public.transfer_no('reason_required'); END IF;
  -- قفل الجهة الذي يأخذه التجهيز، ثم قفل سجلّ الدعم على المصادر: لا تدخل دفعةٌ تحويلاً ولا تُخصَّص وهو يقول.
  IF _org IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended('transfer_org:' || _org::text, 11)); END IF;
  PERFORM public.transfer_lock_sources(_sources, _sources);
  IF EXISTS (SELECT 1 FROM public.transfer_batch_lines l WHERE l.released_at IS NULL AND COALESCE(l.payment_id, l.guest_support_id) = ANY (_sources)) THEN
    RETURN public.transfer_no('moved_in_batch'); END IF;
  SELECT count(*) INTO _n FROM public.transfer_moved_open(NULL, _orphan) q WHERE q.source_id = ANY (_sources);
  IF _n <> _want THEN RETURN public.transfer_no('stale_view'); END IF;
  UPDATE public.transfer_carried SET outside = NOT _send, decided_by = auth.uid(), decided_at = now(), decide_reason = btrim(_reason)
   WHERE source_id = ANY (_sources);
  -- كفالةٌ لن يصل مالها من نفسه (غادر الطفل، أو انتهت، أو قُرّر ردّها): ما قيل فيه يدخل قرارها الآن، لا تحويلاً.
  PERFORM public.charge_hold_touch(ARRAY(SELECT DISTINCT v.sponsorship_id FROM public.paid_sums v WHERE v.source_id = ANY (_sources)));
  PERFORM public.transfer_log(CASE WHEN _send THEN 'moved_send' ELSE 'moved_outside' END, 'child', _orphan, _cc, btrim(_reason),
    jsonb_build_object('sources', to_jsonb(_sources), 'org', _org));
  RETURN jsonb_build_object('ok', true, 'count', _n);
END $$;

CREATE FUNCTION public.admin_transfer_exclusions(_country TEXT) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _off BOOLEAN := public.cc_is_safeguarding_officer();
BEGIN
  PERFORM public.transfer_need_admin();
  RETURN jsonb_build_object('ok', true, 'officer', _off,
    -- أشهر من انتقل: ما ينتظر قولاً أوّلاً، ثم ما قيل فيه في الأشهر الثلاثة الأخيرة ولم يخرج بعد، ليُصحَّح إن أخطأ.
    'moved', COALESCE((SELECT jsonb_agg(jsonb_build_object('child_id', g.orphan_id, 'child', o.display_name,
        'from', (SELECT c.name FROM public.care_organizations c WHERE c.id = g.from_org), 'org', (SELECT c.name FROM public.care_organizations c WHERE c.id = g.org_id),
        'decision', g.decision, 'months', g.months) ORDER BY g.decision IS NOT NULL, o.display_name, g.orphan_id)
      FROM (SELECT q.orphan_id, q.org_id, q.from_org, q.decision, jsonb_agg(jsonb_build_object('id', q.source_id, 'month', to_char(q.month, 'YYYY-MM'),
                     'amount', q.amount, 'currency', q.currency) ORDER BY q.month, q.source_id) AS months
              FROM public.transfer_moved_open(_country) q
             WHERE (q.decided_at IS NULL OR q.decided_at > now() - interval '90 days')
               AND NOT public.transfer_owns_org(q.org_id) AND NOT public.transfer_owns_org(q.from_org) GROUP BY 1, 2, 3, 4) g
      JOIN public.orphans o ON o.id = g.orphan_id), '[]'::jsonb),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', q.id, 'scope', q.scope, 'org', c.name, 'child', o.display_name, 'payment', COALESCE(p.invoice_no, g.receipt_no),
      'reason', public.transfer_hold_label(q.reason, _off),
      'note', CASE WHEN _off OR q.reason NOT IN ('review', 'safeguarding') THEN q.note END,
      'lift', (_off OR q.reason NOT IN ('review', 'safeguarding')) AND q.no IS NULL, 'since', q.created_at,
      -- طريقُ وعد الردّ (`refund_ways`): ما يُجاب به لو طُلب، فلا تعرض القائمة باباً لا يُفتح.
      'way', w.way)
      ORDER BY q.created_at DESC)
    FROM (SELECT e.*, CASE WHEN e.org_id IS NOT NULL THEN 'org' WHEN e.orphan_id IS NOT NULL THEN 'child'
                           WHEN e.payment_id IS NOT NULL THEN 'payment' ELSE 'guest' END AS scope,
                 public.transfer_lift_blocked(COALESCE(e.payment_id, e.guest_support_id), e.reason) AS no
            FROM public.transfer_exclusions e WHERE e.lifted_at IS NULL) q
    LEFT JOIN public.sponsorship_payments p ON p.id = q.payment_id
    LEFT JOIN public.guest_supports g ON g.id = q.guest_support_id
    LEFT JOIN public.sponsorships s ON s.id = COALESCE(p.sponsorship_id, g.sponsorship_id)
    LEFT JOIN public.orphans o ON o.id = COALESCE(q.orphan_id, s.orphan_id, g.orphan_id)
    LEFT JOIN public.care_organizations c ON c.id = COALESCE(q.org_id, o.org_id)
    LEFT JOIN public.refund_ways() w ON w.id = q.id
   WHERE (_country IS NULL OR COALESCE(o.country_code, c.country_code) = _country)
     AND NOT public.transfer_owns_org(COALESCE(q.org_id, o.org_id))), '[]'::jsonb));
END $$;

-- «يُردّ لصاحبه»: يرفعه ردُّ كلّ ما وُعد به، أو قرارُ الكفالة إن سُئل ثانيةً وتغيّر. وما أُنفق من الدفعة في سجلّ الدعم لم يُوعد به.
CREATE FUNCTION public.transfer_refund_settled() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _s UUID := (SELECT x.sponsorship_id FROM public.transfer_exclusions e JOIN public.paid_sums x ON x.source_id = NEW.id
                     WHERE e.reason = 'refund_due' AND e.lifted_at IS NULL AND COALESCE(e.payment_id, e.guest_support_id) = NEW.id);
BEGIN
  IF _s IS NOT NULL AND EXISTS (SELECT 1 FROM public.payment_places(NULL, NULL, ARRAY[_s]) x WHERE x.source_id = NEW.id
       AND x.state <> 'disputed' AND x.refunded + x.in_fund >= x.paid) THEN
    UPDATE public.transfer_exclusions SET lifted_at = now(), lift_reason = 'رُدّ ما وُعد بردّه من الدفعة إلى صاحبها'
     WHERE COALESCE(payment_id, guest_support_id) = NEW.id AND reason = 'refund_due' AND lifted_at IS NULL;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_transfer_refund_settled AFTER UPDATE OF status, refunded_amount ON public.sponsorship_payments
  FOR EACH ROW EXECUTE FUNCTION public.transfer_refund_settled();
CREATE TRIGGER trg_transfer_refund_settled AFTER UPDATE OF status, refunded_amount ON public.guest_supports
  FOR EACH ROW EXECUTE FUNCTION public.transfer_refund_settled();

-- ═══════════════════════════════════════════════════════════════
-- 7) القوائم التي تقرؤها الشاشة
-- ═══════════════════════════════════════════════════════════════
-- ما كان في الطريق حين سجّلت الجهة: المُرسل ناقصاً ما أعاده البنك قبل أن يصلها. منه تُحسب الأنصبة وما يُصدَّق وصوله.
CREATE FUNCTION public.transfer_effective_total(_batch UUID) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.total - COALESCE((SELECT sum(d.amount) FROM public.disbursements d WHERE d.batch_id = b.id AND EXISTS (
           SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = d.id AND r.kind = 'return' AND r.before_receipt
              AND r.state = 'confirmed')), 0)
    FROM public.transfer_batches b WHERE b.id = _batch
$$;
-- أصغر ما يُدفع في اليد حقّاً بهذه العملة. السنت في ما يتداول الناس كسوره كلّ يوم، والواحد الصحيح في ما عداه: لا أحد
-- يسلّم أسرةً 20,666.67 فرنكاً ولا 15,072.33 روبية. وعملةٌ لا نعرفها تُقرَّب إلى الواحد: يُسمّى كسرُها باقياً، ولا يعلق به تحويل.
-- والدينار التونسي والليبي والدرهم المغربي كسورُها في كلّ جيب، وأصغرُ قطعةٍ متداولة منها عشرةُ مليمات وخمسون درهماً وعشرةُ سنتيمات.
CREATE FUNCTION public.cash_unit(_currency TEXT) RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN _currency = ANY ('{USD,EUR,GBP,CHF,CAD,AUD,NZD,SGD,SAR,AED,QAR,OMR,KWD,BHD,JOD,ILS,MYR,BAM,BGN,ZAR,BRL,TND}') THEN 0.01
              WHEN _currency = 'LYD' THEN 0.05 WHEN _currency = 'MAD' THEN 0.10 ELSE 1 END
$$;
-- كم كسراً يكتبه كشفُ البنك بهذه العملة: ثلاثةٌ في ما قسّمه ISO 4217 إلى ألف، واثنان في غيره. به يُسجَّل ما وصل وما عاد
-- كما يظهر، لا كما يُسلَّم في اليد.
CREATE FUNCTION public.money_scale(_currency TEXT) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN _currency = ANY ('{BHD,IQD,JOD,KWD,LYD,OMR,TND}') THEN 3 ELSE 2 END
$$;
-- المستحقّ لكلّ صفٍّ في تحويل، صفّاً صفّاً: فارغٌ قبل أن يُسجَّل الوصول، ولصفٍّ عاد قبله.
--  * وصل بعملته كاملاً، أو ناقصاً ولم يُقبل نقصه بعد: المُرسل نفسه.
--  * وصل بعملةٍ أخرى، أو ناقصاً وقبِله مديرٌ لم يشارك: نصيبه ممّا وصل على قدر المُرسل.
--  * وكلاهما مقرَّبٌ إلى أسفل إلى ما يُدفع في اليد (`cash_unit`)، فما يُطلب من الجهة تستطيع تسليمه وكتابته صادقة. وما
--    بقي من التقريب يُسمّى في حساب التحويل (`remainder`). و`share` نصيبُه قبل التقريب: أكثرُ ما يعود به كشفُ البنك له.
--  * وصفٌّ خرج منه أكثرُ من نصيبه (سُلّم له أو عاد قبل القبول) يبقى على ما خرج إن لم يسعه باقي التقريب، ويقتسم الباقون ما
--    بقي: لا يزيد مجموعُ ما خرج وما يستحقّه الباقون على ما وصل، فلا يبقى صفٌّ لا يُسلَّم له مستحقُّه.
-- ما خرج من كلّ صفٍّ وصل: ما سُلّم لأسرته، أو ما عاد منه (`back`).
CREATE FUNCTION public.transfer_batch_out(_batch UUID) RETURNS TABLE (id UUID, sent NUMERIC, gone NUMERIC, back BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT d.id, d.amount, COALESCE(d.handed_amount, (SELECT sum(t.amount) FROM public.transfer_returns t
           WHERE t.disbursement_id = d.id AND t.kind = 'return' AND NOT t.before_receipt AND t.state = 'confirmed'), 0), d.status = 'returned'
    FROM public.disbursements d
   WHERE d.batch_id = _batch AND NOT EXISTS (SELECT 1 FROM public.transfer_returns t
           WHERE t.disbursement_id = d.id AND t.kind = 'return' AND t.before_receipt AND t.state = 'confirmed')
$$;
-- كم يطلب هؤلاء ممّا وصل: لكلّ صفٍّ أكبرُ ما خرج منه وما يحقّ له. وما أُعيد باسم التحويل كلّه باقي صفوفٍ استقرّت على أقلّ من
-- نصيبها، عادت ناقصةً أو أُكّد تسليمُها قبل أن يُصحَّح ما وصل: يُحسب عليها مرّةً واحدة. و`_open` يُدخل ما اقتُرحت إعادته ولم يُؤكَّد.
CREATE FUNCTION public.transfer_claims(_batch UUID, _ids UUID[], _dues NUMERIC[], _open BOOLEAN DEFAULT false) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH t AS MATERIALIZED (SELECT r.disbursement_id AS row, sum(r.amount) AS amount FROM public.transfer_returns r
         WHERE r.batch_id = _batch AND NOT r.before_receipt AND (r.state = 'confirmed' OR (_open AND r.state = 'proposed')) GROUP BY 1)
  SELECT COALESCE(sum(GREATEST(u.due, d.handed_amount)) FILTER (WHERE NOT q.done), 0)
         + GREATEST(COALESCE(sum(GREATEST(u.due, q.gone)) FILTER (WHERE q.done), 0),
                    COALESCE(sum(q.gone) FILTER (WHERE q.done), 0) + COALESCE((SELECT t.amount FROM t WHERE t.row IS NULL), 0))
    FROM unnest(_ids, _dues) u(id, due) JOIN public.disbursements d ON d.id = u.id LEFT JOIN t ON t.row = d.id
   CROSS JOIN LATERAL (SELECT d.status IN ('delivered', 'returned') OR t.amount IS NOT NULL AS done, COALESCE(t.amount, d.handed_amount) AS gone) q
$$;
REVOKE ALL ON FUNCTION public.transfer_batch_out(UUID), public.transfer_claims(UUID, UUID[], NUMERIC[], BOOLEAN), public.cash_unit(TEXT), public.money_scale(TEXT) FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.transfer_batch_dues(_batch UUID) RETURNS TABLE (id UUID, due NUMERIC, share NUMERIC)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE _b public.transfer_batches; _state TEXT; _unit NUMERIC; _total NUMERIC; _in NUMERIC; _left NUMERIC; _sent NUMERIC; _need NUMERIC;
        _over UUID[] := '{}'; _more UUID[];
BEGIN
  SELECT * INTO _b FROM public.transfer_batches b WHERE b.id = _batch AND b.received_on IS NOT NULL;
  IF NOT FOUND THEN RETURN; END IF;
  _state := public.transfer_received_state(_batch); _unit := public.cash_unit(_b.received_currency); _total := public.transfer_effective_total(_batch);
  -- وصل ناقصاً ولم يُقبل: تُقاس الأنصبة على المُرسل كأنه وصل كلّه.
  _in := CASE WHEN _state = 'short' THEN _total ELSE _b.received_amount END;
  _left := _in; _sent := _total;
  WHILE _state IN ('ok', 'accepted') AND _sent > 0 LOOP
    SELECT array_agg(q.id) FILTER (WHERE q.gone > q.mine), public.transfer_claims(_batch, array_agg(q.id), array_agg(q.mine)) INTO _more, _need
      FROM (SELECT r.id, r.gone, floor(_left * r.sent / (_sent * _unit)) * _unit AS mine FROM public.transfer_batch_out(_batch) r WHERE NOT r.id = ANY (_over)) q;
    EXIT WHEN _need <= _left OR _more IS NULL;
    _over := _over || _more;
    SELECT _left - sum(r.gone) FILTER (WHERE r.id = ANY (_more)), COALESCE(sum(r.sent) FILTER (WHERE NOT r.id = ANY (_over)), 0) INTO _left, _sent
      FROM public.transfer_batch_out(_batch) r;
  END LOOP;
  RETURN QUERY SELECT r.id, round(CASE WHEN r.id = ANY (_over) THEN LEAST(r.gone, CASE WHEN _b.received_currency = _b.currency THEN r.sent ELSE x.first END)
                                       ELSE GREATEST(floor(_left * r.sent / (_sent * _unit)) * _unit, 0) END, 2),
                      CASE WHEN r.id = ANY (_over) THEN LEAST(r.gone, CASE WHEN _b.received_currency = _b.currency THEN r.sent ELSE x.first END)
                           ELSE GREATEST(trunc(_left * r.sent / _sent, public.money_scale(_b.received_currency)), 0) END
                 FROM public.transfer_batch_out(_batch) r CROSS JOIN LATERAL (SELECT floor(_in * r.sent / (_total * _unit)) * _unit AS first) x;
END $$;
CREATE FUNCTION public.transfer_row_due(_disbursement UUID) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT q.due FROM public.disbursements d CROSS JOIN LATERAL public.transfer_batch_dues(d.batch_id) q
   WHERE d.id = _disbursement AND q.id = d.id
$$;

-- له يدٌ في هذا التحويل: أعدّه أو اعتمده أو سجّله، أو سجّل للجهة، أو أدخل كشف المزوّد لأحد أسطره.
CREATE FUNCTION public.transfer_had_hand(_batch UUID, _who UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.transfer_batches b WHERE b.id = _batch
                  AND (_who = ANY (b.editors) OR _who IN (b.authorised_by, b.received_by)))
      OR public.transfer_first_authorised(_batch, _who) IS NOT NULL
      OR EXISTS (SELECT 1 FROM public.disbursements d WHERE d.batch_id = _batch AND _who IN (d.handed_by, d.created_by))
      OR EXISTS (SELECT 1 FROM public.transfer_batch_lines l JOIN public.payment_settlements z ON z.id = l.settlement_id
                  WHERE l.batch_id = _batch AND z.evidence = 'provider' AND z.recorded_by = _who)
$$;

-- كم يبعد ما وصل بعملةٍ أخرى عن سعر المنصّة ويمضي بلا سؤال: 3%، ورسمُ بنكٍ مراسلٍ وفرقُ يومٍ لا يجاوزانها. قرارُ المالك،
-- يتغيّر من هنا وحده.
CREATE FUNCTION public.transfer_fx_tolerance() RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT 0.03 $$;

-- لِمَ لا يكفي سعر المنصّة وحده لتصديق ما وصل بعملةٍ أخرى. فارغٌ = يكفي.
--   no_rate: لا سعر يوم سُجّل. writer: كتبه من له يدٌ في هذا التحويل، أو من سُمّي له، أو صاحب الجهة، أو لا يُعرف كاتبه.
--   jump: قفز أكثر من 5% عن سعرٍ آخر للعملتين في الشهر الذي قبله، فلا يكفي قولُ واحد. far: ما وصل أبعدُ من الهامش.
CREATE FUNCTION public.transfer_rate_doubt(_batch UUID) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN b.received_on IS NULL OR b.received_currency = b.currency THEN NULL
    WHEN x.id IS NULL THEN 'no_rate'
    -- وما أُغلق حُكم عليه يوم أُغلق: لا يعود سؤالاً لأن صاحب السعر سُمّي بعده أو حُذف حسابه.
    WHEN b.closed_at IS NULL AND (x.created_by IS NULL OR public.transfer_had_hand(b.id, x.created_by)
      OR EXISTS (SELECT 1 FROM public.care_organizations c WHERE c.id = b.org_id AND c.owner_id = x.created_by)
      OR EXISTS (SELECT 1 FROM public.transfer_settings t WHERE (t.id = b.setting_id
                    OR (t.org_id = b.org_id AND t.country_code = b.country_code AND t.status = 'active'))
                  AND x.created_by = ANY (t.preparers || t.approvers || t.confirmers))) THEN 'writer'
    WHEN EXISTS (SELECT 1 FROM public.fx_rates p
                  WHERE p.id <> x.id AND p.created_at <= x.created_at AND p.as_of BETWEEN x.as_of - 30 AND x.as_of
                    AND NOT public.fx_source_is_seed(p.source)
                    AND (p.base, p.quote) IN ((x.base, x.quote), (x.quote, x.base))
                    AND abs(x.rate / CASE WHEN p.base = x.base THEN p.rate ELSE 1 / p.rate END - 1) > 0.05) THEN 'jump'
    WHEN abs(b.received_amount / (public.transfer_effective_total(b.id) * b.received_fx) - 1) > public.transfer_fx_tolerance() THEN 'far'
  END
    FROM public.transfer_batches b LEFT JOIN public.fx_rates x ON x.id = b.received_fx_id WHERE b.id = _batch
$$;

-- لوحة الأسعار تقول من كتب كلّ سعر: هو نفسه الذي يُقاس به ما وصل الجهات. واليوم يومُ الرياض.
CREATE OR REPLACE FUNCTION public.admin_fx_overview()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _d INTEGER := public.fx_max_age_days();
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'max_age_days', _d,
    'rates', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'base', l.base, 'quote', l.quote, 'rate', l.rate, 'as_of', l.as_of,
               'source', l.source, 'indicative', l.indicative,
               'seed', public.fx_source_is_seed(l.source),
               'updated_at', l.created_at, 'updated_by', l.created_by, 'writer', public.transfer_signature(l.created_by),
               'fresh', l.as_of >= public.transfer_today() - _d)
             ORDER BY l.base, l.quote)
        FROM (SELECT DISTINCT ON (base, quote) *
                FROM public.fx_rates ORDER BY base, quote, as_of DESC, created_at DESC) l),
      '[]'::jsonb));
END $fn$;

-- هل يُصدَّق ما قالت الجهة إنه وصلها؟ بعملةٍ أخرى: إن وافق سعرَ المنصّة يوم سُجّل في الهامش وكان السعر يصلح مقياساً
-- (`transfer_rate_doubt`)، وإلا فهو `unverified` لا يُؤكَّد عليه شيء. وبعملة التحويل: المستحقّ لكلّ طفلٍ هو المُرسل نفسه، فيُؤكَّد
-- ما سُلّم كاملاً، لكنّ ما وصل ناقصاً `short` لا يُغلق عليه التحويل. وكلاهما يقبله مديرٌ لم يشارك بسبب، فيصير لكلّ طفلٍ نصيبه ممّا
-- وصل. فارغٌ قبل التسجيل.
CREATE FUNCTION public.transfer_received_state(_batch UUID) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN b.received_on IS NULL THEN NULL WHEN b.received_ok_at IS NOT NULL THEN 'accepted'
              WHEN b.received_currency = b.currency THEN CASE WHEN b.received_amount < public.transfer_effective_total(b.id) THEN 'short' ELSE 'ok' END
              WHEN public.transfer_rate_doubt(b.id) IS NULL THEN 'ok'
              ELSE 'unverified' END
    FROM public.transfer_batches b WHERE b.id = _batch
$$;

-- حساب الجهة: ما وصلها ناقصاً ما سُلّم وما عاد مؤكَّداً. و`waiting` نصيب أسرٍ لم يُوصل إليها.
-- و`before_gap` ما أعاده البنك قبل أن يصلها ولم يظهر كلّه في حسابنا، بعملة التحويل: لا يُجمع مع ما عندها.
-- ولا يستقرّ تحويلٌ ينقصه شيء، ولا وصولٌ لم يُصدَّق، ولا صفُّ أسرةٍ سُلّم لها ولم يُؤكَّد. وما سوى ذلك يستقرّ حين لا يبقى ما يُطلب
-- (`leftover`): حسابٌ واحد يقول «أعيدوا» ويقول «اكتمل»، فلا تحويلَ لا يُطلب فيه شيءٌ ولا يُغلق.
-- الأنصبة تُقرَّب إلى أسفل، فيبقى من التقريب ما ليس نصيبَ أحد: `remainder`، يُغلق عليه التحويل ويُسمّى. وهو ما وصل ناقصاً
-- الأنصبة كلّها بالضبط، لا هامشٌ يُقدَّر. و`leftover` ما بقي عند الجهة ولا يحقّ لأسرة: هو ما يُطلب منها إعادته وما يقترحه
-- المدير، رقمٌ واحد يُحسب هنا وتقرؤه الشاشتان، وليس فيه باقي التقريب ولا نصيبُ من لم يكتمل تسليمُه.
CREATE FUNCTION public.transfer_batch_balance(_batch UUID)
RETURNS TABLE (undistributed NUMERIC, waiting NUMERIC, open_rows INTEGER, before_gap NUMERIC, settled BOOLEAN, remainder NUMERIC, leftover NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT q.received - q.handed - q.back, q.waiting, q.open_rows, q.bounced - q.back_before, v.settled,
         CASE WHEN q.open_rows = 0 AND q.received IS NOT NULL THEN GREATEST(q.received - q.handed - q.back - q.waiting, 0) - w.leftover ELSE 0 END, w.leftover
    FROM (SELECT b.received_amount AS received, COALESCE(public.transfer_claims(b.id, array_agg(d.id), array_agg(u.due)), 0) AS claims,
                 COALESCE(sum(GREATEST(u.due - COALESCE(d.handed_amount, 0), 0)) FILTER (WHERE d.status IN ('transferred', 'waiting_family')), 0) AS kept_dues, b.total - public.transfer_effective_total(b.id) AS bounced,
                 COALESCE(sum(d.handed_amount), 0) AS handed,
                 (SELECT COALESCE(sum(r.amount) FILTER (WHERE NOT r.before_receipt), 0) FROM public.transfer_returns r
                   WHERE r.batch_id = b.id AND r.state = 'confirmed') AS back,
                 (SELECT COALESCE(sum(r.amount) FILTER (WHERE r.before_receipt), 0) FROM public.transfer_returns r
                   WHERE r.batch_id = b.id AND r.state = 'confirmed') AS back_before,
                 COALESCE(sum(u.due) FILTER (WHERE d.status = 'waiting_family' AND d.handed_on IS NULL), 0) AS waiting,
                 (count(*) FILTER (WHERE d.status = 'transferred' OR (d.status = 'waiting_family' AND d.handed_on IS NOT NULL)))::int AS open_rows,
                 count(*) FILTER (WHERE d.status <> 'returned') AS kept
            FROM public.transfer_batches b JOIN public.disbursements d ON d.batch_id = b.id
            LEFT JOIN public.transfer_batch_dues(_batch) u ON u.id = d.id
           WHERE b.id = _batch GROUP BY b.id) q
   CROSS JOIN LATERAL (SELECT GREATEST(q.received - q.handed - q.back - q.kept_dues - GREATEST(q.received - q.claims, 0), 0) AS leftover) w
   CROSS JOIN LATERAL (SELECT q.open_rows = 0 AND q.bounced <= q.back_before AND CASE WHEN q.received IS NULL THEN q.kept = 0
           ELSE public.transfer_received_state(_batch) NOT IN ('unverified', 'short')
            AND w.leftover = 0 AND q.received - q.handed - q.back - q.waiting >= 0 END AS settled) v
$$;

-- ما نقص من نصيب طفلٍ عاد ناقصاً ولم تُقفل قصّته بعد. فارغٌ لغيره.
CREATE FUNCTION public.transfer_row_missing(_disbursement UUID) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(public.transfer_row_due(d.id), d.amount) - (SELECT COALESCE(sum(r.amount), 0) FROM public.transfer_returns r
           WHERE r.disbursement_id = d.id AND r.state = 'confirmed')
    FROM public.disbursements d JOIN public.transfer_batch_lines l ON l.disbursement_id = d.id AND l.released_at IS NULL
   WHERE d.id = _disbursement AND d.status = 'returned'
$$;

-- وللسائل نفسه: من له يدٌ في التحويل لا يؤكّده ولا يقبل ما وصل منه.
CREATE FUNCTION public.transfer_took_part(_batch UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.transfer_had_hand(_batch, auth.uid())
$$;

CREATE FUNCTION public.transfer_verdict_label(_verdict TEXT, _hold TEXT, _officer BOOLEAN) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _verdict WHEN 'held' THEN public.transfer_hold_label(_hold, _officer) ELSE _verdict END
$$;

CREATE FUNCTION public.transfer_batches_list(_country TEXT) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _admin BOOLEAN; _off BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501'; END IF;
  IF NOT public.transfer_country_member(_country) THEN RETURN public.transfer_no('not_found'); END IF;
  IF NOT public.session_strong() THEN RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501'; END IF;
  _admin := public.has_role(auth.uid(), 'admin'); _off := public.cc_is_safeguarding_officer();
  RETURN (WITH places AS MATERIALIZED (SELECT * FROM public.payment_places(_country, NULL, NULL, true))
  SELECT jsonb_build_object('ok', true, 'country', _country, 'admin', _admin,
    'orgs', COALESCE((SELECT jsonb_agg(jsonb_build_object('org_id', t.org_id, 'org', c.name, 'fee_policy', t.fee_policy,
        'start_month', to_char(t.start_month, 'YYYY-MM'), 'can_prepare', public.transfer_step_code(t.id, 'prepare') IS NULL,
        'can_import', _admin OR public.transfer_step_code(t.id, 'prepare') IS NULL) ORDER BY c.name)
      FROM public.transfer_settings t JOIN public.care_organizations c ON c.id = t.org_id
     WHERE t.country_code = _country AND t.status = 'active' AND NOT public.transfer_owns_org(t.org_id)), '[]'::jsonb),
    'batches', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'batch_no', b.batch_no, 'org_id', b.org_id, 'org', c.name,
        'currency', b.currency, 'month', to_char(b.month, 'YYYY-MM'), 'status', b.status, 'total', b.total,
        'lines', q.lines, 'waiting', q.waiting, 'waiting_family', q.family, 'delivered', q.delivered, 'transferred_on', b.transferred_on,
        -- ما لم يصل أسرةً من المُرسل: عاد إلى حسابنا أو ضاع، ومبلغُه بعملته؛ ومبلغٌ وصل الجهة ناقصاً. فلا يُقرأ «اكتمل» كأنه سُلّم كلّه.
        'returned', q.returned, 'arrived_short', b.received_currency = b.currency AND b.received_amount < public.transfer_effective_total(b.id),
        'back', COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', z.kind, 'currency', z.currency, 'sum', z.sum) ORDER BY z.kind, z.currency)
           FROM (SELECT r.kind, r.currency, sum(r.amount) AS sum FROM public.transfer_returns r
                  WHERE r.batch_id = b.id AND r.state = 'confirmed' GROUP BY 1, 2) z), '[]'::jsonb),
        'days', public.transfer_today() - b.transferred_on, 'received', b.received_on IS NOT NULL,
        'closed', b.closed_at IS NOT NULL) ORDER BY b.created_at DESC)
      FROM public.transfer_batches b JOIN public.care_organizations c ON c.id = b.org_id
      CROSS JOIN LATERAL (SELECT count(*) AS lines, count(*) FILTER (WHERE d.status = 'transferred') AS waiting,
             count(*) FILTER (WHERE d.status = 'waiting_family') AS family, count(*) FILTER (WHERE d.status = 'delivered') AS delivered,
             count(*) FILTER (WHERE d.status = 'returned') AS returned
             FROM public.transfer_batch_lines l LEFT JOIN public.disbursements d ON d.id = l.disbursement_id
            WHERE l.batch_id = b.id) q
     WHERE b.country_code = _country AND NOT public.transfer_owns_org(b.org_id)), '[]'::jsonb),
    -- التغطية دفعةً دفعة لكلّ جهةٍ وعملة: أُرسل، وفي تحويلٍ مفتوح، وجاهزٌ لم يدخل، وليس في تحويل. وما عاد ناقصاً
    -- لم يصل ولم يَعُد مرشّحاً بعد: خارجٌ برمزه، لا «أُرسل». و`before` ما قبل شهر البدء ولم يُنفق، و`part` باقي أشهرٍ بدأ
    -- تخصيصها في سجلّ الدعم: عددها ومجموعها بعملتها، ومكانهما سجلّ الدعم لا هذا التحويل.
    'coverage', COALESCE((SELECT jsonb_agg(jsonb_build_object('org_id', v.org_id, 'currency', v.currency, 'sent', v.sent,
        'open', v.open, 'ready', v.ready, 'out', v.out,
        'sums', jsonb_build_object('sent', v.sent_sum, 'open', v.open_sum, 'ready', v.ready_sum, 'out', v.out_sum), 'before', jsonb_build_object('count', v.before_n, 'sum', v.before_sum),
        'part', jsonb_build_object('count', v.part_n, 'sum', v.part_sum)) || CASE WHEN _admin THEN jsonb_build_object('out_by_code', v.codes) ELSE '{}'::jsonb END)
      FROM (SELECT u.org_id, u.currency, sum(u.sent)::int AS sent, sum(u.open)::int AS open, sum(u.ready)::int AS ready,
                   sum(u.out)::int AS out, sum(u.sent_sum) AS sent_sum, sum(u.open_sum) AS open_sum, sum(u.ready_sum) AS ready_sum,
                   sum(u.out_sum) AS out_sum, sum(u.before_n)::int AS before_n, sum(u.before_sum) AS before_sum,
                   sum(u.part_n)::int AS part_n, sum(u.part_sum) AS part_sum, COALESCE(jsonb_object_agg(u.code, u.out) FILTER (WHERE u.out > 0), '{}'::jsonb) AS codes
              FROM (SELECT b.org_id, l.currency, CASE WHEN d.status = 'returned' THEN 'return_short' END AS code,
                           (count(*) FILTER (WHERE b.status = 'recorded' AND d.status <> 'returned'))::int AS sent,
                           (count(*) FILTER (WHERE b.status <> 'recorded'))::int AS open, 0 AS ready,
                           (count(*) FILTER (WHERE d.status = 'returned'))::int AS out,
                           COALESCE(sum(l.sent_amount) FILTER (WHERE b.status = 'recorded' AND d.status <> 'returned'), 0) AS sent_sum,
                           COALESCE(sum(l.sent_amount) FILTER (WHERE b.status <> 'recorded'), 0) AS open_sum, 0::numeric AS ready_sum,
                           COALESCE(sum(l.sent_amount) FILTER (WHERE d.status = 'returned'), 0) AS out_sum,
                           0 AS before_n, 0::numeric AS before_sum, 0 AS part_n, 0::numeric AS part_sum
                      FROM public.transfer_batch_lines l JOIN public.transfer_batches b ON b.id = l.batch_id
                      LEFT JOIN public.disbursements d ON d.id = l.disbursement_id
                     WHERE b.country_code = _country AND l.released_at IS NULL GROUP BY 1, 2, 3
                    UNION ALL
                    SELECT c.org_id, c.currency, public.transfer_verdict_label(COALESCE(c.reason, 'ok'), c.hold, _off), 0, 0,
                           (count(*) FILTER (WHERE c.reason IS NULL))::int, (count(*) FILTER (WHERE c.reason IS NOT NULL AND NOT c.outside))::int,
                           0, 0, COALESCE(sum(c.free) FILTER (WHERE c.reason IS NULL), 0),
                           -- مجموع ما عُدّ نفسه: ما وُعد برده أو نوزع فيه في العدد، فهو في المبلغ. وإلا قال نقصُه لفريق الدولة إنّ خصماً رُدّ.
                           COALESCE(sum(c.free + c.promised + c.disputed) FILTER (WHERE c.reason IS NOT NULL AND NOT c.outside), 0),
                           (count(*) FILTER (WHERE c.reason = 'before_start' AND c.free > 0))::int,
                           COALESCE(sum(c.free) FILTER (WHERE c.reason = 'before_start'), 0),
                           (count(*) FILTER (WHERE c.reason <> 'before_start' AND c.fund_state = 'part_in_fund' AND c.free > 0))::int,
                           COALESCE(sum(c.free) FILTER (WHERE c.reason <> 'before_start' AND c.fund_state = 'part_in_fund'), 0)
                      FROM places c WHERE c.batch_id IS NULL AND c.reason IS DISTINCT FROM 'no_setting' AND (NOT c.outside OR c.free > 0) GROUP BY 1, 2, 3) u
             WHERE NOT public.transfer_owns_org(u.org_id)
             GROUP BY u.org_id, u.currency) v), '[]'::jsonb),
    'no_setting', CASE WHEN _admin THEN (SELECT count(*) FROM places c WHERE c.batch_id IS NULL AND c.reason = 'no_setting') END));
END $$;

CREATE FUNCTION public.transfer_batch_get(_batch UUID) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _b public.transfer_batches; _t public.transfer_settings; _admin BOOLEAN; _off BOOLEAN; _open BOOLEAN; _me UUID := auth.uid();
        _editor BOOLEAN; _owner BOOLEAN; _ok BOOLEAN;
BEGIN
  IF NOT public.transfer_batch_visible(_batch) THEN RETURN public.transfer_no('not_found'); END IF;
  SELECT * INTO _b FROM public.transfer_batches WHERE id = _batch;
  SELECT * INTO _t FROM public.transfer_settings WHERE id = _b.setting_id;
  _admin := public.has_role(_me, 'admin') AND NOT public.transfer_owns_org(_b.org_id); _off := public.cc_is_safeguarding_officer();
  _open := _b.status IN ('draft', 'submitted', 'authorised'); _editor := _me = ANY (_b.editors);
  _owner := public.transfer_owns_org(_b.org_id); _ok := public.transfer_org_ok(_b.org_id);
  RETURN jsonb_build_object('ok', true,
    'batch', jsonb_build_object('id', _b.id, 'batch_no', _b.batch_no, 'country', _b.country_code, 'org_id', _b.org_id,
      'org', (SELECT name FROM public.care_organizations WHERE id = _b.org_id), 'currency', _b.currency,
      'month', to_char(_b.month, 'YYYY-MM'), 'status', _b.status, 'total', _b.total, 'fee_total', _b.fee_total,
      'fee_policy', _t.fee_policy, 'hash', _b.lines_hash, 'submitted_at', _b.submitted_at, 'authorised_at', _b.authorised_at,
      'transferred_on', _b.transferred_on, 'received_on', _b.received_on, 'received_amount', _b.received_amount,
      'received_currency', _b.received_currency, 'closed_at', _b.closed_at,
      -- ما يقوله المبلغ الواصل عن السعر، وبجانبه سعر المنصّة يوم سُجّل.
      'received_state', public.transfer_received_state(_batch),
      'received_rate', CASE WHEN _b.received_currency <> _b.currency THEN round(_b.received_amount / public.transfer_effective_total(_batch), 6) END,
      'platform_rate', _b.received_fx, 'platform_rate_on', _b.received_fx_on,
      'rate_doubt', public.transfer_rate_doubt(_batch), 'rate_tolerance', public.transfer_fx_tolerance())
      || CASE WHEN _admin THEN jsonb_build_object('bank_account_ref', _t.bank_account_ref, 'bank_ref', _b.bank_ref,
        'cancel_reason', _b.cancel_reason, 'prepared_by', public.transfer_person(_b.prepared_by)->>'email',
        'submitted_by', public.transfer_person(_b.submitted_by)->>'email',
        'authorised_by', public.transfer_person(_b.authorised_by)->>'email') ELSE '{}'::jsonb END,
    'lines', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'line_no', l.line_no, 'child', o.display_name,
        'month', to_char(l.month, 'YYYY-MM'), 'paid', l.paid, 'refunded', l.refunded, 'fee', l.fee, 'sent', l.sent_amount,
        'resent', l.resent,
        -- شهرٌ دُفع والطفل عند جهةٍ أخرى، أيّاً كان: يراه من يعتمد فيسأل قبل أن يخرج المال. و`moved_said` قاله مديرٌ أم
        -- هو حكمُ إعداد الجهة الأولى: لا يُقال لمن يعتمد إنّ أحداً راجعه وهو لم يُراجَع.
        'moved', (SELECT COALESCE(c.name, '') FROM public.transfer_carried k LEFT JOIN public.care_organizations c ON c.id = k.from_org
                   WHERE k.source_id = COALESCE(l.payment_id, l.guest_support_id) AND k.from_org IS DISTINCT FROM _b.org_id),
        'moved_said', EXISTS (SELECT 1 FROM public.transfer_carried k
                   WHERE k.source_id = COALESCE(l.payment_id, l.guest_support_id) AND k.decided_at IS NOT NULL),
        'row', CASE WHEN d.id IS NOT NULL THEN jsonb_build_object('id', d.id, 'status', d.status,
          'handed_on', d.handed_on, 'handed_amount', d.handed_amount, 'handed_currency', d.handed_currency,
          'due', u.due, 'short', d.handed_amount < u.due,
          'missing', CASE WHEN d.status = 'returned' THEN public.transfer_row_missing(d.id) END,
          'problem', d.handover_problem, 'waiting_reason', CASE WHEN _admin THEN d.waiting_reason END,
          'slip', d.slip_path IS NOT NULL, 'slip_refused', d.slip_refused_reason, 'returned_on', d.returned_on,
          'return_pending', EXISTS (SELECT 1 FROM public.transfer_returns r WHERE r.disbursement_id = d.id AND r.state = 'proposed')) END)
        ORDER BY l.line_no)
      FROM public.transfer_batch_lines l JOIN public.orphans o ON o.id = l.orphan_id
      LEFT JOIN public.disbursements d ON d.id = l.disbursement_id
      LEFT JOIN public.transfer_batch_dues(_batch) u ON u.id = d.id WHERE l.batch_id = _batch), '[]'::jsonb),
    -- المستبعد: الاسم والشهر للجميع، والسبب للمدير وحده، وللحماية وصفها عند مسؤولها.
    'excluded', CASE WHEN _open THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('child', o.display_name,
        'month', to_char(c.month, 'YYYY-MM'))
        || CASE WHEN _admin THEN jsonb_build_object('paid', c.paid, 'refunded', c.refunded,
             'code', public.transfer_verdict_label(c.verdict, c.hold, _off),
             'note', CASE WHEN c.verdict = 'held' AND (_off OR c.hold NOT IN ('review', 'safeguarding')) THEN c.hold_note END)
           ELSE '{}'::jsonb END ORDER BY o.display_name, c.month)
      FROM public.transfer_candidates(_b.country_code, _b.org_id, _b.currency, _b.month) c JOIN public.orphans o ON o.id = c.orphan_id
     WHERE c.verdict <> 'ok' AND NOT c.outside), '[]'::jsonb) ELSE '[]'::jsonb END,
    'account', (SELECT jsonb_build_object('undistributed', x.undistributed, 'waiting', x.waiting, 'open_rows', x.open_rows, 'before_gap', x.before_gap,
                                              'remainder', x.remainder, 'leftover', x.leftover)
                  FROM public.transfer_batch_balance(_batch) x),
    'returns', CASE WHEN _admin OR public.transfer_step_code((SELECT id FROM public.transfer_settings WHERE org_id = _b.org_id
                       AND country_code = _b.country_code AND status = 'active'), 'confirm') IS NULL THEN COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'line_no', l.line_no, 'amount', r.amount, 'currency', r.currency,
                 'returned_on', r.returned_on, 'bank_ref', r.bank_ref, 'reason', r.reason, 'state', r.state, 'mine', r.proposed_by = _me)
               ORDER BY r.proposed_at)
          FROM public.transfer_returns r LEFT JOIN public.transfer_batch_lines l ON l.disbursement_id = r.disbursement_id
         WHERE r.batch_id = _batch), '[]'::jsonb) ELSE '[]'::jsonb END,
    'ready_left_out', CASE WHEN _open THEN (SELECT count(*) FROM public.transfer_candidates(_b.country_code, _b.org_id, _b.currency, _b.month) c
                                             WHERE c.verdict = 'ok') ELSE 0 END,
    'changed', CASE WHEN _b.status IN ('draft', 'submitted') THEN public.transfer_batch_changed(_batch) ELSE 0 END,
    'corrections', CASE WHEN _admin THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('line_no', c.line_no, 'amount', c.amount) ORDER BY c.line_no)
                                                     FROM public.transfer_corrections(_batch) c), '[]'::jsonb) ELSE '[]'::jsonb END,
    'can', jsonb_build_object(
      'prepare', _b.status = 'draft' AND _ok AND public.transfer_step_code((SELECT id FROM public.transfer_settings
                    WHERE org_id = _b.org_id AND country_code = _b.country_code AND status = 'active'), 'prepare') IS NULL,
      'submit', _b.status = 'draft' AND _ok AND public.transfer_step_code(_b.setting_id, 'prepare') IS NULL,
      'cancel', _b.status IN ('draft', 'submitted') AND (_admin OR _editor) AND NOT _owner AND public.transfer_undo_code(_batch) IS NULL,
      'return', _b.status = 'submitted' AND _admin AND public.transfer_undo_code(_batch) IS NULL,
      'authorise', _b.status = 'submitted' AND _ok AND NOT _editor AND public.transfer_step_code(_b.setting_id, 'approve') IS NULL,
      -- وعلى «مُرسلٍ للاعتماد» بعد قول غيره إنه لم يُرسل. و`record_reason`: يسجّله عن غيره، فيكتب السبب.
      'record', _admin AND public.transfer_recorder_code(_batch) IS NULL,
      'record_reason', _admin AND public.transfer_recorder_code(_batch) IS NULL AND public.transfer_first_authorised(_batch, _me) IS NULL,
      'not_sent', _b.status = 'authorised' AND _admin AND NOT _editor AND _b.authorised_by <> _me,
      -- وعلى تحويلٍ أُغلق ما دام فيه نصيبُ أسرةٍ ينتظر: قد يعود.
      'propose_return', _b.status = 'recorded' AND (_b.closed_at IS NULL OR EXISTS (SELECT 1 FROM public.disbursements d
                          WHERE d.batch_id = _batch AND d.status = 'waiting_family')) AND public.transfer_step_code(
                   (SELECT id FROM public.transfer_settings WHERE org_id = _b.org_id AND country_code = _b.country_code AND status = 'active'),
                   'approve') IS NULL,
      'accept_received', _admin AND public.transfer_received_state(_batch) IN ('unverified', 'short') AND NOT public.transfer_took_part(_batch),
      'confirm', _b.status = 'recorded' AND NOT public.transfer_took_part(_batch) AND public.transfer_step_code(
                   (SELECT id FROM public.transfer_settings WHERE org_id = _b.org_id AND country_code = _b.country_code AND status = 'active'),
                   'confirm') IS NULL));
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 8) المال الجديد لا يُقبل إلا حيث يُرسَل
-- ═══════════════════════════════════════════════════════════════
-- إعدادٌ فعّالٌ بدأ شهرُه، وجهةٌ ما زالت معتمدة: ما يُدفع اليوم يدخل تحويل هذا الشهر.
CREATE FUNCTION public.transfer_support_open(_orphan UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.golden_accepts_new_support(_orphan) AND EXISTS (
    SELECT 1 FROM public.orphans o JOIN public.transfer_settings t
        ON t.org_id = o.org_id AND t.country_code = o.country_code AND t.status = 'active'
       AND t.start_month <= public.transfer_today()
     WHERE o.id = _orphan AND public.transfer_org_ok(o.org_id))
$$;

CREATE OR REPLACE FUNCTION public.golden_accepts_new_support(_orphan uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT NOT (
    EXISTS (SELECT 1 FROM public.orphan_freezes z WHERE z.orphan_id = _orphan)
    -- تحويلٌ محجوز على الطفل أو على جهته: لا مال جديد إلى حيث لا يُرسَل. الجواب محايدٌ كغيره.
    -- إلا ربطَ ضيفٍ دفع لهذا الطفل من قبل: مالُه موجود، والربط يحفظ طفله (`claim_guest_support_core`).
    OR (current_setting('kahatayn.claim_under_hold', true) IS DISTINCT FROM _orphan::text AND (
         EXISTS (SELECT 1 FROM public.transfer_exclusions e WHERE e.orphan_id = _orphan AND e.lifted_at IS NULL)
         OR EXISTS (SELECT 1 FROM public.orphans o JOIN public.transfer_exclusions e ON e.org_id = o.org_id AND e.lifted_at IS NULL
                     WHERE o.id = _orphan)))
    OR EXISTS (SELECT 1 FROM public.data_alerts a WHERE a.orphan_id = _orphan
               AND a.severity = 'critical' AND a.status IN ('open', 'confirmed'))
    OR EXISTS (SELECT 1 FROM public.data_conflicts d WHERE d.orphan_id = _orphan AND d.status = 'open')
    OR (EXISTS (SELECT 1 FROM public.orphans o JOIN public.country_data_sources s ON s.country_code = o.country_code
                 WHERE o.id = _orphan AND s.office_mode IN ('shadow', 'active'))
        AND EXISTS (SELECT 1 FROM public.orphan_field_observations f
                     WHERE f.orphan_id = _orphan
                       AND f.observed_at >= now() - make_interval(days => COALESCE(
                             (SELECT s.stale_after_days FROM public.orphans o
                                JOIN public.country_data_sources s ON s.country_code = o.country_code
                               WHERE o.id = _orphan), 180)))
        AND NOT EXISTS (SELECT 1 FROM public.orphan_source_links l WHERE l.orphan_id = _orphan AND l.role = 'office')));
$function$
;

-- ما تقوله صفحة الطفل عن توثيقه. ملفٌّ لا يقبل كفالةً جديدة يُقرأ «قيد المراجعة» أيّاً كان السبب، وبلا شهر: لو بقي
-- «موثّقاً» مع «لا يقبل» لعرف أيُّ زائرٍ أنّ عليه حجزاً لا تجميداً.
CREATE OR REPLACE FUNCTION public.public_verification(_orphan uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'level', CASE WHEN NOT x.accepts THEN 'under_review'
                  WHEN t->>'state' = 'verified' AND t->>'basis' = 'two_sources' THEN 'two_sources'
                  WHEN t->>'state' = 'verified' THEN 'primary_source'
                  ELSE 'under_review' END,
    -- هل يقبل الملف كفالةً جديدة الآن: الشرط نفسه الذي يحرس الإدراج.
    'accepts', x.accepts,
    'verified_month', CASE WHEN x.accepts AND t->>'state' = 'verified' THEN
      (SELECT to_char(max(f.observed_at), 'YYYY-MM') FROM public.orphan_field_observations f WHERE f.orphan_id = o.id) END)
  FROM public.orphans o, LATERAL (SELECT public.golden_trust(o.id) AS t, public.golden_accepts_new_support(o.id) AS accepts) x
  WHERE o.id = _orphan AND o.status IN ('approved', 'fully_sponsored');
$function$
;

-- ربطُ كفالةٍ بدأت بلا حساب والتحويل محجوز على الطفل أو جهته: دفع أوّل شهر، فلا يضيع عليه طفله بحجزٍ لا يعرفه.
-- إن كان الحجز وحده هو المانع أُنشئت كفالته موقوفةً كالتي فات موعدها (`resume_needed`): يبقى الطفل له حتى نهاية
-- حجزه، ويُوقَف الاشتراك فلا يُخصم شهرٌ ثانٍ. وما كُتب في الدالّة الأصل باقٍ كما هو، يُنادى من هنا.
ALTER FUNCTION public.claim_guest_support_core(TEXT) RENAME TO claim_guest_support_core_open;
CREATE FUNCTION public.claim_guest_support_core(_token_hash TEXT) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _g public.guest_supports; _held BOOLEAN := false; _paused BOOLEAN := false; _j JSONB;
BEGIN
  PERFORM public.guest_support_lock((SELECT guest_support_id FROM public.guest_claim_tokens WHERE token_hash = _token_hash));
  PERFORM 1 FROM public.guest_claim_tokens t WHERE t.token_hash = _token_hash FOR UPDATE;
  SELECT g.* INTO _g FROM public.guest_supports g WHERE g.kind = 'child_monthly' AND g.status = 'paid' AND g.reserved_until > now()
     AND g.id = (SELECT t.guest_support_id FROM public.guest_claim_tokens t WHERE t.token_hash = _token_hash);
  IF FOUND AND NOT public.golden_accepts_new_support(_g.orphan_id) THEN
    PERFORM set_config('kahatayn.claim_under_hold', _g.orphan_id::text, true);
    _held := public.golden_accepts_new_support(_g.orphan_id);
    _paused := _held AND _g.subscription_status = 'active' AND _g.sub_stop_state IS NULL;
    IF _paused THEN UPDATE public.guest_supports SET sub_stop_state = 'pending' WHERE id = _g.id; END IF;
  END IF;
  _j := public.claim_guest_support_core_open(_token_hash);
  PERFORM set_config('kahatayn.claim_under_hold', '', true);
  -- لم يُربط، أو لا اشتراك عند المزوّد يُوقَف: لا يبقى أمرُ إيقاف.
  IF _paused AND (NOT COALESCE((_j->>'ok')::boolean, false) OR _g.provider_subscription_id IS NULL) THEN
    UPDATE public.guest_supports SET sub_stop_state = NULL WHERE id = _g.id;
  END IF;
  RETURN _j;
END $$;

-- ═══════════════════════════════════════════════════════════════
-- 9) سجلّ الدعم: مالٌ يملكه التحويل أو وُعد بردّه لا يُخصَّص، والقفل قبل القراءة
-- ═══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.fund_source_scope(_kind text, _id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _j JSONB;
BEGIN
  -- المتاح هنا ما يملكه سجلّ الدعم (`payment_places.road`): ما يستطيع إعداد جهة الطفل إرساله يُرسل من هناك، وما قبل شهر
  -- بدئها أو بدأ تخصيصه يبقى هنا.
  IF _kind = 'pledge' THEN
    SELECT jsonb_build_object('level', COALESCE(p.fund_level, public.fund_level_of_target(p.target_type)),
             'country', p.country_code, 'region', p.region,
             'office', p.fund_office_id, 'orphan', p.orphan_id, 'currency', p.currency,
             'available', p.amount, 'live', p.status IN ('active', 'fulfilled')
               AND NOT EXISTS (SELECT 1 FROM public.guest_supports m WHERE m.pledge_id = p.id))
      INTO _j FROM public.support_pledges p WHERE p.id = _id;
  ELSIF _kind = 'guest_support' THEN
    SELECT jsonb_build_object('level', COALESCE(p.fund_level, g.fund_level, public.fund_level_of_target(g.target_type)),
             'country', g.country_code, 'region', g.region,
             'office', g.fund_office_id, 'orphan', CASE WHEN p.id IS NULL THEN g.orphan_id END, 'currency', g.currency,
             'in_transfer', COALESCE(x.road = 'transfer', false), 'promised', COALESCE(x.promised > 0, false),
             'available', CASE WHEN x.road = 'transfer' OR x.promised > 0 THEN 0 ELSE g.amount - g.refunded_amount - COALESCE((SELECT sum(a.amount)
               FROM public.fund_allocations a WHERE a.source_kind = 'pledge' AND a.source_id = g.pledge_id
                AND a.voided_at IS NULL), 0) END,
             'live', g.status IN ('paid', 'claimed'))
      INTO _j FROM public.guest_supports g
      LEFT JOIN public.support_pledges p ON p.id = g.pledge_id AND g.kind = 'child_monthly'
      LEFT JOIN LATERAL public.payment_places(NULL, NULL, ARRAY[g.sponsorship_id]) x ON g.sponsorship_id IS NOT NULL AND x.source_id = g.id
     WHERE g.id = _id;
  ELSIF _kind = 'sponsorship' THEN
    -- المتاح ما خُصّص منها وما بقي حرّاً من دفعاتٍ يملكها سجلّ الدعم. وما يرسله إعداد جهتها أو وُعد بردّه ليس منه.
    SELECT jsonb_build_object('level', 'child', 'country', o.country_code, 'region', NULL,
             -- عملته ما خُصم من الكافل: هي ما في البنك، ولو قُيِّد لحاجة الطفل بعملةٍ أخرى.
             'office', NULL, 'orphan', s.orphan_id, 'currency', COALESCE(s.charge_currency, s.currency),
             'in_transfer', q.room = 0 AND q.moving, 'promised', q.room = 0 AND NOT q.moving AND q.promised,
             'available', q.room + u.used, 'live', q.room + u.used > 0)
      INTO _j FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
      CROSS JOIN LATERAL (SELECT COALESCE(sum(GREATEST(x.paid - x.refunded - x.in_fund - x.draft, 0)) FILTER (WHERE x.road = 'fund'), 0) AS room,
                                 COALESCE(bool_or(x.road = 'transfer'), false) AS moving, COALESCE(bool_or(x.promised > 0), false) AS promised
                            FROM public.payment_places(NULL, NULL, ARRAY[s.id]) x WHERE x.kind = 'payment' AND x.currency = COALESCE(s.charge_currency, s.currency)) q
      CROSS JOIN LATERAL (SELECT COALESCE(sum(a.amount), 0) AS used FROM public.fund_allocations a
                           WHERE a.source_kind = 'sponsorship' AND a.source_id = s.id AND a.voided_at IS NULL) u
     WHERE s.id = _id;
  END IF;
  RETURN _j;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_fund_allocation_record(_source_kind text, _source_id uuid, _country text, _region text, _office uuid, _orphan uuid, _place_label text, _method text, _description text, _amount numeric, _currency text, _spent_on date, _evidence_ref text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _s JSONB; _used NUMERIC; _id UUID; _lvl TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501'; END IF;
  IF public.has_role(auth.uid(), 'admin') THEN
    IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
      RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
    END IF;
  ELSIF _country IS NULL OR NOT public.country_can(_country, 'upload') THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  -- القفل قبل قراءة المتاح: تحويلٌ جُهّز في اللحظة نفسها يُرى هنا.
  IF _source_kind IS NOT NULL AND _source_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('fund_alloc:' || _source_kind || ':' || _source_id::text, 11));
  END IF;
  _s := public.fund_source_scope(_source_kind, _source_id);
  IF _s IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'source_unknown'); END IF;
  IF (_s->>'in_transfer')::boolean THEN RETURN jsonb_build_object('ok', false, 'code', 'source_in_transfer'); END IF;
  -- وُعد صاحبه بردّه: لا يُنفق في أيّ سجلّ، ولو خرج من البنك إليه من قبل.
  IF (_s->>'promised')::boolean THEN RETURN jsonb_build_object('ok', false, 'code', 'refund_promised'); END IF;
  IF NOT (_s->>'live')::boolean THEN RETURN jsonb_build_object('ok', false, 'code', 'source_not_live'); END IF;
  _lvl := _s->>'level';
  IF _currency IS DISTINCT FROM _s->>'currency' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'currency_mismatch');
  END IF;
  IF _amount IS NULL OR _amount <= 0 THEN RETURN jsonb_build_object('ok', false, 'code', 'bad_amount'); END IF;
  IF _spent_on IS NULL OR _spent_on > public.transfer_today() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_date');
  END IF;
  -- طفل المصدر يُؤخذ من المصدر نفسه، فلا تحتاج الواجهة معرّف طفل.
  IF _lvl = 'child' AND _orphan IS NULL THEN _orphan := (_s->>'orphan')::uuid; END IF;
  IF _lvl <> 'wamy_general' AND _country IS DISTINCT FROM _s->>'country' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'out_of_scope');
  END IF;
  IF (_lvl = 'region' AND _region IS DISTINCT FROM _s->>'region')
     OR (_lvl = 'office' AND _office IS DISTINCT FROM (_s->>'office')::uuid)
     OR (_lvl = 'child' AND _orphan IS DISTINCT FROM (_s->>'orphan')::uuid)
     OR (_lvl <> 'child' AND _orphan IS NOT NULL) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'out_of_scope');
  END IF;
  IF _office IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.offices f
                                           WHERE f.id = _office AND f.country_code = _country) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'out_of_scope');
  END IF;
  -- المسوّدات تحجز من المتاح أيضاً، فلا تتجاوز مسوّدتان معاً المبلغ.
  SELECT COALESCE(sum(amount), 0) INTO _used FROM public.fund_allocations
   WHERE source_kind = _source_kind AND source_id = _source_id AND voided_at IS NULL;
  IF _used + _amount > (_s->>'available')::numeric THEN
    RETURN jsonb_build_object('ok', false, 'code', 'over_allocated',
                              'available', (_s->>'available')::numeric - _used);
  END IF;
  INSERT INTO public.fund_allocations (source_kind, source_id, fund_level, country_code, region, office_id,
    orphan_id, place_label, method, description, amount, currency, spent_on, evidence_ref, recorded_by, status)
  VALUES (_source_kind, _source_id, _lvl, _country, NULLIF(btrim(COALESCE(_region, '')), ''), _office,
    _orphan, btrim(COALESCE(_place_label, '')), _method, btrim(COALESCE(_description, '')), _amount, _currency,
    _spent_on, NULLIF(btrim(COALESCE(_evidence_ref, '')), ''), auth.uid(), 'draft')
  RETURNING id INTO _id;
  INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, detail)
  VALUES (auth.uid(), 'record', _id, jsonb_build_object('source_kind', _source_kind, 'source_id', _source_id,
          'amount', _amount, 'currency', _currency, 'method', _method));
  RETURN jsonb_build_object('ok', true, 'id', _id, 'status', 'draft');
END $function$
;

-- أقفالُ من يعتمد تخصيصاً أو يلغيه، بترتيب كلّ من يمسّ مال كفالة: سجلّ الدعم، ثم الطفل وكفالته، ثم دفعاتها. وصفُّ التخصيص بعدها.
CREATE FUNCTION public.fund_allocation_lock(_id UUID) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a public.fund_allocations; _g UUID; _s UUID;
BEGIN
  SELECT * INTO _a FROM public.fund_allocations WHERE id = _id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT g.id, g.sponsorship_id INTO _g, _s FROM public.guest_supports g
   WHERE _a.source_kind IN ('guest_support', 'pledge') AND _a.source_id = CASE _a.source_kind WHEN 'pledge' THEN g.pledge_id ELSE g.id END;
  IF _a.source_kind = 'sponsorship' THEN _s := _a.source_id; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('fund_alloc:' || q.k, 11)) FROM (
    SELECT 'guest_support:' || _g::text AS k WHERE _g IS NOT NULL
    UNION SELECT _a.source_kind || ':' || _a.source_id::text ORDER BY 1) q;
  PERFORM public.sponsorship_lock(_s);
  PERFORM 1 FROM public.sponsorship_payments p WHERE p.id IN (SELECT i.payment_id FROM public.fund_allocation_parts i WHERE i.allocation_id = _id)
    ORDER BY p.id FOR NO KEY UPDATE;
  PERFORM 1 FROM public.guest_supports g WHERE g.id = _g FOR NO KEY UPDATE;
END $$;
REVOKE ALL ON FUNCTION public.fund_allocation_lock(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_fund_allocation_approve(_id uuid, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _a public.fund_allocations; _s JSONB; _other NUMERIC; _x RECORD;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  -- قفلُ المصدر قبل صفّه، كما يأخذهما الإلغاء.
  PERFORM public.fund_allocation_lock(_id);
  SELECT * INTO _a FROM public.fund_allocations WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR _a.voided_at IS NOT NULL OR _a.status <> 'draft' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  IF _a.recorded_by = auth.uid() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'same_person');
  END IF;
  -- المصدر قد رُدّ أو أُلغي منذ المسوّدة: يُعاد الفحص.
  -- تخصيصُ كفالةٍ يُعاد فحصه على الدفعات التي سُجّل منها، لا على غيرها.
  IF _a.source_kind = 'sponsorship' THEN
    SELECT COALESCE(sum(i.amount), 0) AS pinned, COALESCE(bool_or(x.promised > 0), false) AS promised,
           COALESCE(bool_or(x.road = 'transfer'), false) AS moving, COALESCE(bool_or(x.state <> 'paid'), false) AS gone,
           COALESCE(sum(LEAST(i.amount, GREATEST(x.paid - x.refunded - x.in_fund, 0))), 0) AS room
      INTO _x FROM public.fund_allocation_parts i JOIN public.payment_places(NULL, NULL, ARRAY[_a.source_id]) x ON x.source_id = i.payment_id
     WHERE i.allocation_id = _id;
    IF _x.promised THEN RETURN jsonb_build_object('ok', false, 'code', 'refund_promised'); END IF;
    IF _x.moving THEN RETURN jsonb_build_object('ok', false, 'code', 'source_in_transfer'); END IF;
    IF _x.gone OR _x.pinned = 0 THEN RETURN jsonb_build_object('ok', false, 'code', 'source_not_live'); END IF;
    IF _x.room < _a.amount THEN RETURN jsonb_build_object('ok', false, 'code', 'over_allocated', 'available', _x.room); END IF;
  END IF;
  _s := public.fund_source_scope(_a.source_kind, _a.source_id);
  IF _a.source_kind <> 'sponsorship' AND (_s->>'in_transfer')::boolean THEN RETURN jsonb_build_object('ok', false, 'code', 'source_in_transfer'); END IF;
  IF _a.source_kind <> 'sponsorship' AND (_s->>'promised')::boolean THEN RETURN jsonb_build_object('ok', false, 'code', 'refund_promised'); END IF;
  IF _s IS NULL OR NOT (_s->>'live')::boolean THEN
    RETURN jsonb_build_object('ok', false, 'code', CASE WHEN _a.source_kind = 'pledge' AND EXISTS (
        SELECT 1 FROM public.guest_supports m WHERE m.pledge_id = _a.source_id AND m.status IN ('paid', 'claimed'))
      THEN 'source_moved' ELSE 'source_not_live' END);
  END IF;
  SELECT COALESCE(sum(amount), 0) INTO _other FROM public.fund_allocations
   WHERE source_kind = _a.source_kind AND source_id = _a.source_id AND voided_at IS NULL
     AND status = 'approved';
  IF _other + _a.amount > (_s->>'available')::numeric THEN
    RETURN jsonb_build_object('ok', false, 'code', 'over_allocated',
                              'available', (_s->>'available')::numeric - _other);
  END IF;
  UPDATE public.fund_allocations
     SET status = 'approved', approved_by = auth.uid(), approved_at = now(), approve_reason = btrim(_reason)
   WHERE id = _id;
  INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, reason)
  VALUES (auth.uid(), 'approve', _id, btrim(_reason));
  RETURN jsonb_build_object('ok', true);
END $function$
;

-- الإلغاء يُعيد المبلغ إلى دفعته: يغيّر ما يُردّ منها وما يُرسل، فيقف في الدور نفسه مع ردّها وتجهيزها والقرار فيها.
CREATE OR REPLACE FUNCTION public.admin_fund_allocation_void(_id UUID, _reason TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
    RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(COALESCE(_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  PERFORM public.fund_allocation_lock(_id);
  UPDATE public.fund_allocations SET voided_at = now(), voided_by = auth.uid(), void_reason = btrim(_reason)
   WHERE id = _id AND voided_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, reason)
  VALUES (auth.uid(), 'void', _id, btrim(_reason));
  RETURN jsonb_build_object('ok', true);
END $fn$;

CREATE OR REPLACE FUNCTION public.admin_fund_sources(_country text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR _country IS NULL OR NOT public.country_can(_country, 'read') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true, 'items', COALESCE((WITH places AS MATERIALIZED (
      SELECT q.source_id, q.road, q.promised FROM public.payment_places(NULL, NULL, ARRAY(SELECT g.sponsorship_id FROM public.guest_supports g
         WHERE g.country_code = _country AND g.sponsorship_id IS NOT NULL)) q WHERE q.kind = 'guest_support')
    SELECT jsonb_agg(x ORDER BY x->>'ref') FROM (
    SELECT jsonb_build_object('kind', src.kind, 'id', src.id, 'ref', upper(left(src.id::text, 8)),
             'level', sc->>'level', 'region', sc->>'region',
             'office_id', sc->>'office',
             'office', (SELECT f.name FROM public.offices f WHERE f.id = (sc->>'office')::uuid),
             'currency', sc->>'currency', 'amount', (sc->>'available')::numeric,
             'remaining', (sc->>'available')::numeric - COALESCE((SELECT sum(a.amount)
                FROM public.fund_allocations a WHERE a.source_kind = src.kind AND a.source_id = src.id
                 AND a.voided_at IS NULL), 0)) AS x
      FROM (SELECT 'pledge'::text AS kind, p.id FROM public.support_pledges p
             WHERE p.country_code = _country AND p.status IN ('active', 'fulfilled')
               AND NOT EXISTS (SELECT 1 FROM public.guest_supports m WHERE m.pledge_id = p.id)
            UNION ALL
            SELECT 'guest_support', g.id FROM public.guest_supports g
              LEFT JOIN places x ON x.source_id = g.id
             WHERE g.country_code = _country AND g.status IN ('paid', 'claimed')
               AND x.road IS DISTINCT FROM 'transfer' AND COALESCE(x.promised, 0) = 0) src
      CROSS JOIN LATERAL public.fund_source_scope(src.kind, src.id) sc
     WHERE (sc->>'available')::numeric > 0
     LIMIT 200) q), '[]'::jsonb));
END $function$
;

CREATE OR REPLACE FUNCTION public.fund_allocation_report(_country text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _admin BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  _admin := public.has_role(auth.uid(), 'admin');
  IF _admin THEN
    IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
      RETURN jsonb_build_object('ok', false, 'code', 'mfa_required');
    END IF;
  ELSIF _country IS NULL OR NOT public.country_can(_country, 'manage') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true, 'items', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
        'country', k.country, 'office', (SELECT f.name FROM public.offices f WHERE f.id = k.office_id),
        'currency', k.currency,
        'received_count', public.cc_cell(k.rc), 'received', public.cc_cell_amount(k.rc, k.ra),
        'approved_count', public.cc_cell(k.ac), 'approved', public.cc_cell_amount(k.ac, k.aa),
        'draft_count', public.cc_cell(k.dc), 'draft', public.cc_cell_amount(k.dc, k.da),
        'operating_count', public.cc_cell(k.oc), 'operating', public.cc_cell_amount(k.oc, k.oa))
      ORDER BY k.country, k.office_id NULLS FIRST, k.currency)
    FROM (
      SELECT country, office_id, currency,
             sum(rc)::bigint rc, sum(ra) ra, sum(ac)::bigint ac, sum(aa) aa,
             sum(dc)::bigint dc, sum(da) da, sum(oc)::bigint oc, sum(oa) oa
        FROM (
          -- المستلَم: المدفوع أو المؤكَّد، ناقص المردود، بعملته.
          SELECT p.country_code country, p.fund_office_id office_id, p.currency,
                 1 rc, p.amount ra, 0 ac, 0::numeric aa, 0 dc, 0::numeric da, 0 oc, 0::numeric oa
            FROM public.support_pledges p WHERE p.status IN ('active', 'fulfilled')
             AND NOT EXISTS (SELECT 1 FROM public.guest_supports m WHERE m.pledge_id = p.id)
          UNION ALL
          SELECT g.country_code, g.fund_office_id, g.currency, 1, g.amount - g.refunded_amount, 0, 0, 0, 0, 0, 0
            FROM public.guest_supports g WHERE g.status IN ('paid', 'claimed')
             -- شهرُ طفلٍ في تحويلٍ حيّ ليس من مال هذا السجلّ.
             AND NOT EXISTS (SELECT 1 FROM public.transfer_batch_lines l WHERE l.guest_support_id = g.id AND l.released_at IS NULL)
          UNION ALL
          SELECT a.country_code, a.office_id, a.currency, 0, 0,
                 (a.status = 'approved')::int, CASE WHEN a.status = 'approved' THEN a.amount ELSE 0 END,
                 (a.status = 'draft')::int, CASE WHEN a.status = 'draft' THEN a.amount ELSE 0 END,
                 (a.status = 'approved' AND a.method = 'operating_costs')::int,
                 CASE WHEN a.status = 'approved' AND a.method = 'operating_costs' THEN a.amount ELSE 0 END
            FROM public.fund_allocations a WHERE a.voided_at IS NULL) u
       WHERE _country IS NULL OR u.country = _country
       GROUP BY country, office_id, currency) k), '[]'::jsonb));
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_fund_allocation_import(_country text, _rows jsonb, _dry boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _batch TEXT; _row JSONB; _n BIGINT; _hash TEXT; _src JSONB; _res JSONB; _code TEXT; _alloc UUID;
  _out JSONB := '[]'::jsonb; _created INT := 0; _amount NUMERIC; _date DATE; _s JSONB;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501'; END IF;
  IF public.has_role(auth.uid(), 'admin') THEN
    IF COALESCE(auth.jwt()->>'aal', '') <> 'aal2' THEN
      RAISE EXCEPTION 'mfa_required' USING ERRCODE = '42501';
    END IF;
  ELSIF _country IS NULL OR NOT public.country_can(_country, 'upload') THEN
    RAISE EXCEPTION 'not_authorised' USING ERRCODE = '42501';
  END IF;
  IF _country IS NULL OR NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _country) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_country');
  END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) NOT BETWEEN 1 AND 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_rows');
  END IF;
  _batch := encode(sha256(convert_to(_country || ':' || _rows::text, 'UTF8')), 'hex');
  IF NOT _dry AND EXISTS (SELECT 1 FROM public.fund_allocation_imports WHERE batch_key = _batch) THEN
    RETURN jsonb_build_object('ok', true, 'batch', _batch, 'replay', true, 'created', 0,
      'rows', COALESCE((SELECT jsonb_agg(jsonb_build_object('row', r.row_no, 'code', r.code,
                 'id', r.allocation_id) ORDER BY r.row_no)
               FROM public.fund_allocation_import_rows r WHERE r.batch_key = _batch), '[]'::jsonb));
  END IF;

  BEGIN
    INSERT INTO public.fund_allocation_imports (batch_key, country_code, uploaded_by, rows_total, rows_created)
    VALUES (_batch, _country, auth.uid(), jsonb_array_length(_rows), 0);
    -- أقفال مصادر الكشف كلّها بترتيبها أوّلاً: لا يتعانق استيرادٌ مع تجهيز تحويل.
    PERFORM pg_advisory_xact_lock(hashtextextended('fund_alloc:' || q.k, 11))
       FROM (SELECT DISTINCT (r->>'kind') || ':' || (r->>'id') AS k FROM jsonb_array_elements(_rows) e
              CROSS JOIN LATERAL public.fund_import_resolve(e->>'ref') r
             WHERE jsonb_typeof(e) = 'object' AND r ? 'id' ORDER BY 1) q;
    FOR _row, _n IN SELECT e, o FROM jsonb_array_elements(_rows) WITH ORDINALITY AS t(e, o) LOOP
      _code := NULL; _alloc := NULL; _amount := NULL; _date := NULL;
      IF jsonb_typeof(_row) <> 'object' THEN
        _code := 'bad_row';
      ELSIF COALESCE(_row->>'amount', '') !~ '^[0-9]{1,9}(\.[0-9]{1,2})?$' THEN
        _code := 'bad_amount';
      ELSIF COALESCE(_row->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN
        _code := 'bad_date';
      ELSIF COALESCE(_row->>'currency', '') !~ '^[A-Z]{3}$' THEN
        _code := 'currency_mismatch';
      ELSIF NOT (COALESCE(_row->>'method', '') = ANY (ARRAY['cash_transfer', 'in_kind', 'training',
                 'school_fees', 'health', 'service', 'other', 'operating_costs'])) THEN
        _code := 'bad_method';
      ELSIF length(btrim(COALESCE(_row->>'place', ''))) NOT BETWEEN 2 AND 200
         OR length(COALESCE(_row->>'proof', '')) > 200
         OR length(COALESCE(_row->>'description', '')) > 500 THEN
        _code := 'bad_text';
      END IF;
      IF _code IS NULL THEN
        BEGIN _date := (_row->>'date')::date;
        EXCEPTION WHEN others THEN _code := 'bad_date';
        END;
        _amount := (_row->>'amount')::numeric;
      END IF;
      _hash := encode(sha256(convert_to(concat_ws('|', _country, upper(btrim(COALESCE(_row->>'ref', ''))),
                 btrim(COALESCE(_row->>'place', '')), _row->>'method', _amount::text, _row->>'currency',
                 _date::text, btrim(COALESCE(_row->>'proof', ''))), 'UTF8')), 'hex');
      IF _code IS NULL AND EXISTS (SELECT 1 FROM public.fund_allocation_import_rows r
                                    WHERE r.row_hash = _hash AND r.allocation_id IS NOT NULL) THEN
        _code := 'duplicate';
      END IF;
      IF _code IS NULL AND EXISTS (SELECT 1 FROM public.fund_allocation_import_rows r
                                    WHERE r.batch_key = _batch AND r.row_hash = _hash) THEN
        _code := 'duplicate';
      END IF;
      IF _code IS NULL THEN
        _src := public.fund_import_resolve(_row->>'ref');
        _code := _src->>'code';
      END IF;
      IF _code IS NULL THEN
        -- المنطقة والمكتب من المصدر نفسه، فالكشف لا يحتاجهما ولا يحمل طفلاً.
        _s := public.fund_source_scope(_src->>'kind', (_src->>'id')::uuid);
        _res := public.admin_fund_allocation_record(_src->>'kind', (_src->>'id')::uuid, _country,
          CASE WHEN _s->>'level' = 'region' THEN _s->>'region' END,
          CASE WHEN _s->>'level' = 'office' THEN (_s->>'office')::uuid END, NULL,
          btrim(_row->>'place'), _row->>'method',
          COALESCE(NULLIF(btrim(COALESCE(_row->>'description', '')), ''), btrim(_row->>'place')),
          _amount, _row->>'currency', _date, NULLIF(btrim(COALESCE(_row->>'proof', '')), ''));
        IF (_res->>'ok')::boolean THEN
          _alloc := (_res->>'id')::uuid; _code := 'created'; _created := _created + 1;
          INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, detail)
          VALUES (auth.uid(), 'import', _alloc, jsonb_build_object('batch', _batch, 'row', _n));
        ELSE
          _code := COALESCE(_res->>'code', 'refused');
        END IF;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.fund_allocation_import_rows r
                      WHERE r.batch_key = _batch AND r.row_hash = _hash) THEN
        INSERT INTO public.fund_allocation_import_rows (batch_key, row_hash, row_no, allocation_id, code)
        VALUES (_batch, _hash, _n, _alloc, _code);
      END IF;
      _out := _out || jsonb_build_object('row', _n, 'code', _code, 'id', _alloc,
                                         'available', _res->'available');
      _res := NULL;
    END LOOP;
    IF _dry THEN RAISE EXCEPTION 'fund_import_dry_run' USING ERRCODE = 'P0001'; END IF;
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'fund_import_dry_run' THEN RAISE; END IF;
  END;
  IF NOT _dry THEN
    -- العدد النهائيّ: للإلحاق، فيُسجَّل في التدقيق لا بتعديل الدفعة.
    INSERT INTO public.fund_allocation_audit (actor, action, allocation_id, detail)
    VALUES (auth.uid(), 'import', NULL, jsonb_build_object('batch', _batch, 'country', _country,
            'rows', jsonb_array_length(_rows), 'created', _created));
  END IF;
  RETURN jsonb_build_object('ok', true, 'batch', _batch, 'dry', _dry, 'replay', false,
                            'created', _created, 'rows', _out);
END $function$
;

-- ضيفٌ يكفل طفلاً: الباب نفسه.
CREATE OR REPLACE FUNCTION public.create_guest_child_support(_orphan uuid, _amount numeric, _currency text, _token_hash text, _ip_hash text DEFAULT NULL::text, _payer_country text DEFAULT NULL::text, _payer_country_source text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _id UUID; _cc TEXT; _verdict TEXT;
  _cur TEXT := upper(btrim(COALESCE(_currency, '')));
BEGIN
  IF _cur !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'invalid_currency'; END IF;
  IF _amount IS NULL OR _amount < 5 OR _amount <> trunc(_amount) THEN RAISE EXCEPTION 'amount_out_of_range'; END IF;
  IF _amount > public.guest_amount_cap() THEN RAISE EXCEPTION 'guest_amount_cap'; END IF;
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'invalid_token'; END IF;

  SELECT o.country_code INTO _cc FROM public.orphans o WHERE o.id = _orphan AND o.status = 'approved';
  IF _cc IS NULL THEN RAISE EXCEPTION 'target_not_found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.countries WHERE code = _cc AND status = 'active') THEN
    RAISE EXCEPTION 'country_not_active';
  END IF;
  -- لا يُؤخذ مالٌ لطفلٍ لا إعداد تحويلٍ فعّالاً لجهته. وملفٌّ قيد التحقّق يُقال فيه ما كان يُقال.
  IF public.golden_accepts_new_support(_orphan) AND NOT public.transfer_support_open(_orphan) THEN
    RAISE EXCEPTION 'country_not_ready';
  END IF;
  _verdict := public.sponsorship_amount_check(_cc, _cur, _amount);
  IF _verdict = 'below' THEN RAISE EXCEPTION 'sponsorship_amount_below'; END IF;
  IF _verdict = 'currency' THEN RAISE EXCEPTION 'sponsorship_amount_currency'; END IF;
  IF _verdict = 'above' THEN RAISE EXCEPTION 'sponsorship_amount_fixed'; END IF;
  IF NOT public.golden_accepts_new_support(_orphan) THEN RAISE EXCEPTION 'file_under_verification'; END IF;
  IF NOT public.guest_child_free(_orphan) THEN RAISE EXCEPTION 'child_taken'; END IF;
  IF NOT public.payment_currency_ok(_cur, _payer_country, _cc, _orphan) THEN
    RAISE EXCEPTION 'currency_not_payable';
  END IF;

  INSERT INTO public.guest_supports
    (kind, support_kind, target_type, orphan_id, country_code, amount, currency, recurring,
     ip_hash, payer_country, payer_country_source)
  VALUES ('child_monthly', 'sponsorship', 'orphan', _orphan, _cc, round(_amount, 2), _cur, true,
          left(_ip_hash, 64),
          CASE WHEN upper(_payer_country) ~ '^[A-Z]{2}$' THEN upper(_payer_country) END,
          CASE WHEN _payer_country_source IN ('explicit', 'stored', 'account', 'edge', 'default')
               THEN _payer_country_source END)
  RETURNING id INTO _id;

  INSERT INTO public.guest_claim_tokens (token_hash, guest_support_id, expires_at)
  VALUES (_token_hash, _id, now() + interval '30 days');
  RETURN _id;
END $function$
;

-- ═══════════════════════════════════════════════════════════════
-- الصلاحيات: ما يناديه المسجَّل مذكورٌ بالاسم، وما عداه لا يناديه عميل
-- ═══════════════════════════════════════════════════════════════
REVOKE ALL ON FUNCTION
  public.transfer_country_member(TEXT), public.transfer_no(TEXT, JSONB), public.transfer_need_admin(),
  public.transfer_reason_ok(TEXT, INTEGER), public.transfer_owns_org(UUID), public.transfer_org_ok(UUID), public.transfer_has_officer(),
  public.transfer_step_code(UUID, TEXT), public.transfer_actor_ok(UUID, TEXT), public.transfer_source_org(UUID, UUID),
  public.transfer_first_authorised(UUID, UUID), public.transfer_undo_code(UUID), public.transfer_recorder_code(UUID),
  public.claim_guest_support_core(TEXT), public.claim_guest_support_core_open(TEXT),
  public.transfer_people_code(TEXT, UUID, UUID[], UUID[], UUID[]),
  public.transfer_setting_code(TEXT, UUID, TEXT, TEXT, DATE, UUID[], UUID[], UUID[], INTEGER),
  public.transfer_person(UUID), public.transfer_signature(UUID), public.guard_org_owner(),
  public.transfer_candidates(TEXT, UUID, TEXT, DATE, UUID), public.transfer_lines_hash(UUID), public.transfer_ready_hash(UUID),
  public.transfer_lock_sources(UUID[], UUID[]), public.transfer_lock_lines(UUID), public.transfer_batch_lock(UUID), public.transfer_batch_visible(UUID),
  public.transfer_batch_changed(UUID), public.transfer_corrections(UUID), public.transfer_hold_label(TEXT, BOOLEAN),
  public.transfer_refund_settled(), public.transfer_batch_dues(UUID), public.transfer_lift_blocked(UUID, TEXT),
  public.transfer_verdict_label(TEXT, TEXT, BOOLEAN), public.transfer_batch_balance(UUID), public.transfer_effective_total(UUID),
  public.transfer_row_due(UUID), public.transfer_received_state(UUID), public.transfer_row_missing(UUID), public.transfer_took_part(UUID),
  public.transfer_had_hand(UUID, UUID), public.transfer_fx_tolerance(), public.transfer_rate_doubt(UUID),
  public.admin_transfer_setting_propose(TEXT, UUID, TEXT, TEXT, DATE, UUID[], UUID[], UUID[], INTEGER, TEXT),
  public.admin_transfer_setting_decide(UUID, BOOLEAN, TEXT, BOOLEAN), public.admin_transfer_settings(),
  public.transfer_settlement_import(JSONB, TEXT, BOOLEAN), public.admin_transfer_settlement_void(UUID, TEXT),
  public.transfer_batch_prepare(TEXT, UUID, TEXT, DATE), public.transfer_batch_submit(UUID, TEXT),
  public.transfer_batch_return(UUID, TEXT), public.transfer_batch_cancel(UUID, TEXT),
  public.transfer_batch_authorise(UUID, TEXT), public.transfer_batch_record(UUID, TEXT, NUMERIC, DATE, TEXT),
  public.transfer_batch_not_sent(UUID, TEXT), public.admin_transfer_exclusion_set(TEXT, UUID, TEXT, TEXT),
  public.admin_transfer_exclusion_lift(UUID, TEXT), public.admin_transfer_exclusions(TEXT),
  public.transfer_moved_open(TEXT, UUID), public.transfer_moved_has_judge(UUID, UUID), public.admin_transfer_moved_decide(UUID, UUID[], BOOLEAN, TEXT),
  public.transfer_batches_list(TEXT), public.transfer_batch_get(UUID), public.transfer_support_open(UUID)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_guest_support_core(TEXT) FROM service_role;
GRANT EXECUTE ON FUNCTION
  public.admin_transfer_setting_propose(TEXT, UUID, TEXT, TEXT, DATE, UUID[], UUID[], UUID[], INTEGER, TEXT),
  public.admin_transfer_setting_decide(UUID, BOOLEAN, TEXT, BOOLEAN), public.admin_transfer_settings(),
  public.transfer_settlement_import(JSONB, TEXT, BOOLEAN), public.admin_transfer_settlement_void(UUID, TEXT),
  public.transfer_batch_prepare(TEXT, UUID, TEXT, DATE), public.transfer_batch_submit(UUID, TEXT),
  public.transfer_batch_return(UUID, TEXT), public.transfer_batch_cancel(UUID, TEXT),
  public.transfer_batch_authorise(UUID, TEXT), public.transfer_batch_record(UUID, TEXT, NUMERIC, DATE, TEXT),
  public.transfer_batch_not_sent(UUID, TEXT), public.admin_transfer_exclusion_set(TEXT, UUID, TEXT, TEXT),
  public.admin_transfer_exclusion_lift(UUID, TEXT), public.admin_transfer_exclusions(TEXT),
  public.admin_transfer_moved_decide(UUID, UUID[], BOOLEAN, TEXT),
  public.transfer_batches_list(TEXT), public.transfer_batch_get(UUID)
  TO authenticated;
-- صفحة الطفل يقرؤها الزائر: جوابها نعم أو لا، بلا سبب.
GRANT EXECUTE ON FUNCTION public.transfer_support_open(UUID) TO anon, authenticated;
