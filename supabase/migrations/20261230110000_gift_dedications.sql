-- =====================================================================
-- «هذا العطاء عن والدتي»: صلةٌ يختارها المتبرّع لعطائه، يراها هو وحده
-- ---------------------------------------------------------------------
-- ثلاث صلاتٍ لا غير (والدتي، والدي، شخصٌ عزيز) بلا اسمٍ مكتوب: لا يُطلب اسم أحدٍ ولا يُخزَّن.
-- الصفّ في جدولٍ مستقلّ لا عمودٌ على الكفالة: مالك الجهة ووليّ الأمر يقرآن صفّ الكفالة،
-- ولا يحقّ لهما أن يعرفا عمّن أُعطي. لا يُكتب في إشعارٍ ولا بريدٍ ولا سجلّ تدقيق، ولا تقرؤه
-- شاشة إدارةٍ ولا مكتب. وعطاء الضيف يبقى على صفّه بعد المطالبة، ويُقرأ تحت الكفالة أو
-- التعهّد الذي صار إليه عبر أعمدة الربط القائمة، فلا تتغيّر دالّة مطالبة.
-- =====================================================================

CREATE TABLE public.gift_dedications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sponsorship_id UUID NULL REFERENCES public.sponsorships(id) ON DELETE CASCADE,
  pledge_id UUID NULL REFERENCES public.support_pledges(id) ON DELETE CASCADE,
  guest_support_id UUID NULL REFERENCES public.guest_supports(id) ON DELETE CASCADE,
  relation TEXT NOT NULL CHECK (relation IN ('mother', 'father', 'dear')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT gift_dedications_one_gift
    CHECK (num_nonnulls(sponsorship_id, pledge_id, guest_support_id) = 1)
);
COMMENT ON TABLE public.gift_dedications IS
  'عمّن هذا العطاء؟ صلةٌ بلا اسم، يقرؤها المتبرّع وحده عبر دوالّه؛ لا سياسة ولا منح لأحد.';
CREATE UNIQUE INDEX uq_gift_dedications_sponsorship
  ON public.gift_dedications (sponsorship_id) WHERE sponsorship_id IS NOT NULL;
CREATE UNIQUE INDEX uq_gift_dedications_pledge
  ON public.gift_dedications (pledge_id) WHERE pledge_id IS NOT NULL;
CREATE UNIQUE INDEX uq_gift_dedications_guest
  ON public.gift_dedications (guest_support_id) WHERE guest_support_id IS NOT NULL;
-- قراءة ما صارت إليه دفعة الضيف: التعهّد مفهرسٌ منذ 20261229100000، وهذه الكفالة.
CREATE INDEX IF NOT EXISTS idx_guest_supports_sponsorship
  ON public.guest_supports (sponsorship_id) WHERE sponsorship_id IS NOT NULL;

ALTER TABLE public.gift_dedications ENABLE ROW LEVEL SECURITY;
-- ولا مفتاح الخدمة: كلّ قراءةٍ وكتابة عبر الدوالّ أدناه وحدها.
REVOKE ALL ON TABLE public.gift_dedications FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 1) المتبرّع: يضع الصلة ويعدّلها ويزيلها (NULL) على كفالته أو تعهّده
-- ---------------------------------------------------------------------
CREATE FUNCTION public.set_my_gift_dedication(_source TEXT, _id UUID, _relation TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _uid UUID := auth.uid(); _own BOOLEAN; _guest UUID;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'auth_required' USING ERRCODE = '42501'; END IF;
  IF _source = 'sponsorship' THEN
    SELECT EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.id = _id AND s.sponsor_id = _uid) INTO _own;
  ELSIF _source = 'pledge' THEN
    SELECT EXISTS (SELECT 1 FROM public.support_pledges p WHERE p.id = _id AND p.supporter_id = _uid) INTO _own;
  ELSE
    RETURN jsonb_build_object('ok', false, 'code', 'bad_input');
  END IF;
  IF NOT _own THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  IF _relation IS NOT NULL AND _relation NOT IN ('mother', 'father', 'dear') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_relation');
  END IF;

  -- عطاءٌ بدأ دعمَ ضيف واختير له حينها: صفّه نفسه يُعدَّل أو يُحذف، فلا يصير له صفّان.
  SELECT d.guest_support_id INTO _guest
    FROM public.guest_supports g JOIN public.gift_dedications d ON d.guest_support_id = g.id
   WHERE (_source = 'sponsorship' AND g.sponsorship_id = _id)
      OR (_source = 'pledge' AND g.pledge_id = _id)
   ORDER BY g.created_at LIMIT 1;

  IF _relation IS NULL THEN
    DELETE FROM public.gift_dedications d
     WHERE d.guest_support_id = _guest
        OR (_source = 'sponsorship' AND d.sponsorship_id = _id)
        OR (_source = 'pledge' AND d.pledge_id = _id);
  ELSIF _guest IS NOT NULL THEN
    UPDATE public.gift_dedications SET relation = _relation, updated_at = now()
     WHERE guest_support_id = _guest;
  ELSIF _source = 'sponsorship' THEN
    INSERT INTO public.gift_dedications (sponsorship_id, relation) VALUES (_id, _relation)
    ON CONFLICT (sponsorship_id) WHERE sponsorship_id IS NOT NULL
    DO UPDATE SET relation = EXCLUDED.relation, updated_at = now();
  ELSE
    INSERT INTO public.gift_dedications (pledge_id, relation) VALUES (_id, _relation)
    ON CONFLICT (pledge_id) WHERE pledge_id IS NOT NULL
    DO UPDATE SET relation = EXCLUDED.relation, updated_at = now();
  END IF;
  RETURN jsonb_build_object('ok', true, 'relation', _relation);
END $fn$;
REVOKE ALL ON FUNCTION public.set_my_gift_dedication(TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_gift_dedication(TEXT, UUID, TEXT) TO authenticated;

-- 2) ما اختاره المتّصل لكفالاته وتعهّداته هو، ومعه ما اختاره ضيفاً قبل أن يطالب
CREATE FUNCTION public.my_gift_dedications()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH mine AS (
    SELECT 'sponsorship' AS source, s.id, s.created_at,
           COALESCE((SELECT d.relation FROM public.gift_dedications d WHERE d.sponsorship_id = s.id),
                    (SELECT d.relation FROM public.guest_supports g
                       JOIN public.gift_dedications d ON d.guest_support_id = g.id
                      WHERE g.sponsorship_id = s.id ORDER BY g.created_at LIMIT 1)) AS relation
      FROM public.sponsorships s WHERE s.sponsor_id = auth.uid()
    UNION ALL
    SELECT 'pledge', p.id, p.created_at,
           COALESCE((SELECT d.relation FROM public.gift_dedications d WHERE d.pledge_id = p.id),
                    (SELECT d.relation FROM public.guest_supports g
                       JOIN public.gift_dedications d ON d.guest_support_id = g.id
                      WHERE g.pledge_id = p.id ORDER BY g.created_at LIMIT 1))
      FROM public.support_pledges p WHERE p.supporter_id = auth.uid())
  SELECT jsonb_build_object(
    'sponsorships', COALESCE(jsonb_agg(jsonb_build_object('id', m.id, 'relation', m.relation)
        ORDER BY m.created_at DESC, m.id) FILTER (WHERE m.source = 'sponsorship'), '[]'::jsonb),
    'pledges', COALESCE(jsonb_agg(jsonb_build_object('id', m.id, 'relation', m.relation)
        ORDER BY m.created_at DESC, m.id) FILTER (WHERE m.source = 'pledge'), '[]'::jsonb))
    FROM mine m WHERE m.relation IS NOT NULL;
$fn$;
REVOKE ALL ON FUNCTION public.my_gift_dedications() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_gift_dedications() TO authenticated;

-- ---------------------------------------------------------------------
-- 3) الضيف: الخادم وحده يكتبها، وما دام الدعم لم يُدفع
-- ---------------------------------------------------------------------
CREATE FUNCTION public.guest_gift_dedication_set(_guest UUID, _relation TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF _relation IS NULL OR _relation NOT IN ('mother', 'father', 'dear') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'bad_relation');
  END IF;
  PERFORM 1 FROM public.guest_supports
    WHERE id = _guest AND status = 'pending_payment' AND paid_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  INSERT INTO public.gift_dedications (guest_support_id, relation) VALUES (_guest, _relation)
  ON CONFLICT (guest_support_id) WHERE guest_support_id IS NOT NULL
  DO UPDATE SET relation = EXCLUDED.relation, updated_at = now();
  RETURN jsonb_build_object('ok', true, 'relation', _relation);
END $fn$;
REVOKE ALL ON FUNCTION public.guest_gift_dedication_set(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guest_gift_dedication_set(UUID, TEXT) TO service_role;

-- 4) إيصال الضيف: مفتاحٌ واحد يُضاف، ولا يعود إلا لمن يحمل الرمز (public_guest_receipt_monthly)
CREATE OR REPLACE FUNCTION public.public_guest_receipt(_guest uuid, _token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _r JSONB; _g public.guest_supports; _held BOOLEAN; _mine BOOLEAN; _stopped BOOLEAN;
BEGIN
  _r := public.public_guest_receipt_monthly(_guest, _token_hash);
  IF _r IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO _g FROM public.guest_supports WHERE id = _guest;
  SELECT email_on_hold INTO _held FROM public.platform_settings WHERE id;
  _mine := COALESCE(_g.claim_channel = 'account', false);
  -- عنوانٌ لا نراسله (محوٌ أو ارتدادٌ أو شكوى): لا إيصال إليه ولا رمز. وبريدٌ مُحي لا يُربط به دعمٌ ولا يُحفظ به طفل.
  _stopped := _g.paid_at IS NOT NULL AND _g.claimed_by IS NULL
              AND (_g.payer_email IS NULL OR public.cc_hard_suppressed(public.cc_email_hash(_g.payer_email)));
  IF _g.paid_at IS NOT NULL AND _g.payer_email IS NULL THEN
    _r := _r || '{"claimable": false}'::jsonb || CASE WHEN _r ? 'reserved' THEN '{"reserved": false}'::jsonb ELSE '{}'::jsonb END;
  END IF;
  RETURN _r || jsonb_build_object(
    'by_account', _mine,
    'mail_stopped', _stopped,
    -- «عن والدتي»: صلةٌ وحدها، لمن يحمل رمز الإيصال وحده.
    'dedication', (SELECT d.relation FROM public.gift_dedications d WHERE d.guest_support_id = _guest),
    'email_hint', CASE WHEN _mine THEN 'null'::jsonb ELSE _r->'email_hint' END,
    'refunded_amount', _g.refunded_amount,
    'refund_state', CASE
      WHEN _g.status = 'refunded' THEN 'full'
      WHEN _g.refunded_amount > 0 THEN 'partial'
      ELSE 'none' END,
    'receipt_emailed', NOT COALESCE(_held, true) AND NOT _stopped AND EXISTS (
      SELECT 1 FROM public.notifications n
       WHERE n.entity = 'guest_support' AND n.entity_id = _guest
         AND CASE WHEN _mine THEN n.user_id = _g.claimed_by AND n.kind = 'payment_succeeded'
                  ELSE n.user_id IS NULL AND n.guest_mail IS DISTINCT FROM 'refund' END
         AND n.email_state IN ('pending', 'sent')));
END $function$;

-- ---------------------------------------------------------------------
-- 5) حقّ صاحب البيانات: ما يخصّ جهةً واحدة، في التصدير والمحو معاً
-- ---------------------------------------------------------------------
-- دعم ضيفٍ طالب به حسابٌ آخر صار عطاء ذلك الحساب، فلا يمحوه محوُ صاحب البطاقة.
CREATE FUNCTION public.contact_gift_dedications(_contact UUID)
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT d.id
    FROM public.gift_dedications d
    LEFT JOIN public.sponsorships s ON s.id = d.sponsorship_id
    LEFT JOIN public.support_pledges p ON p.id = d.pledge_id
    LEFT JOIN public.guest_supports g ON g.id = d.guest_support_id
    JOIN public.cc_contacts c ON c.id = _contact
   WHERE c.user_id IN (s.sponsor_id, p.supporter_id, COALESCE(g.claimed_by, g.started_by))
      OR EXISTS (SELECT 1 FROM public.cc_identity_links l
                  WHERE l.contact_id = _contact
                    AND ((l.type = 'guest_support' AND l.value = d.guest_support_id::text)
                      OR (l.type = 'support_pledge' AND l.value = d.pledge_id::text)))
      OR (g.claimed_by IS NULL
          AND public.cc_email_hash(g.payer_email) = ANY (public.cc_contact_hashes(_contact)));
$fn$;
REVOKE ALL ON FUNCTION public.contact_gift_dedications(UUID) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.cc_dsr_export(_id uuid, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _c public.cc_contacts; _req UUID := gen_random_uuid(); _out JSONB; _hashes TEXT[];
        _email TEXT;
BEGIN
  _c := public.cc_dsr_check(_id, _reason);
  _hashes := public.cc_contact_hashes(_id);
  IF _c.user_id IS NOT NULL THEN SELECT u.email INTO _email FROM auth.users u WHERE u.id = _c.user_id; END IF;
  IF _email IS NULL THEN SELECT a.email INTO _email FROM public.lead_addresses a WHERE a.contact_id = _id; END IF;

  _out := jsonb_build_object(
    'export_id', _req, 'generated_at', now(), 'format', 'kahatayn.dsr.v1',
    'contact', jsonb_build_object('kind', _c.kind, 'locale', _c.locale, 'country', _c.country,
       'payer_country', _c.payer_country, 'lifecycle', _c.lifecycle, 'created_at', _c.created_at,
       'erased_at', _c.erased_at, 'email_masked', public.mask_email(_email)),
    'consents', (SELECT COALESCE(jsonb_agg(jsonb_build_object('channel', e.channel, 'purpose', e.purpose,
        'action', e.action, 'basis', e.basis, 'text_version', e.text_version, 'source', e.source,
        'at', e.at) ORDER BY e.id), '[]'::jsonb)
        FROM public.cc_consent_events e WHERE e.contact_id = _id),
    'suppressions', (SELECT COALESCE(jsonb_agg(jsonb_build_object('channel', s.channel, 'scope', s.scope,
        'reason', s.reason, 'at', s.at) ORDER BY s.at), '[]'::jsonb)
        FROM public.cc_suppressions s WHERE s.address_hash = ANY (_hashes)),
    'messages', (SELECT COALESCE(jsonb_agg(jsonb_build_object('direction', m.direction,
        'channel', m.channel, 'purpose', m.purpose, 'at', m.at,
        'body', CASE WHEN m.body_purged_at IS NULL THEN m.body END,
        'attachment_names', m.attachment_names) ORDER BY m.at), '[]'::jsonb)
        FROM public.cc_messages m JOIN public.cc_conversations v ON v.id = m.conversation_id
       WHERE m.contact_id = _id AND m.direction IN ('in','out') AND NOT v.restricted),
    'tickets', (SELECT COALESCE(jsonb_agg(jsonb_build_object('status', t.status, 'category', t.category,
        'created_at', t.created_at, 'resolved_at', t.resolved_at) ORDER BY t.created_at), '[]'::jsonb)
        FROM public.cc_tickets t JOIN public.cc_conversations v ON v.id = t.conversation_id
       WHERE v.contact_id = _id AND NOT v.restricted),
    'notifications', (SELECT COALESCE(jsonb_agg(jsonb_build_object('purpose', n.purpose,
        'channel', n.channel, 'created_at', n.created_at) ORDER BY n.created_at), '[]'::jsonb)
        FROM public.notifications n
       WHERE (n.contact_id = _id OR (_c.user_id IS NOT NULL AND n.user_id = _c.user_id))
         AND NOT public.notification_protected(n.entity)),
    'guest_supports', (SELECT COALESCE(jsonb_agg(jsonb_build_object('receipt_no', g.receipt_no,
        'kind', g.kind, 'country', g.country_code, 'status', g.status, 'amount', g.paid_amount,
        'currency', g.paid_currency, 'refunded_amount', g.refunded_amount, 'paid_at', g.paid_at,
        'claimed_at', g.claimed_at) ORDER BY g.created_at), '[]'::jsonb)
        FROM public.guest_supports g
        JOIN public.cc_identity_links l ON l.type = 'guest_support' AND l.value = g.id::text
       WHERE l.contact_id = _id),
    'sponsorships', (SELECT COALESCE(jsonb_agg(jsonb_build_object('country', o.country,
        'type', s.type, 'amount', COALESCE(s.charge_amount, s.amount), 'currency', COALESCE(s.charge_currency, s.currency), 'status', s.status,
        'started_at', s.started_at, 'ended_at', s.ended_at,
        'payments', (SELECT COALESCE(jsonb_agg(jsonb_build_object('amount', p.amount,
            'currency', p.currency, 'status', p.status, 'paid_at', p.paid_at,
            'period_start', p.period_start, 'period_end', p.period_end) ORDER BY p.created_at), '[]'::jsonb)
            FROM public.sponsorship_payments p WHERE p.sponsorship_id = s.id))
        ORDER BY s.created_at), '[]'::jsonb)
        FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
       WHERE _c.user_id IS NOT NULL AND s.sponsor_id = _c.user_id),
    'pledges', (SELECT COALESCE(jsonb_agg(jsonb_build_object('status', p.status,
        'created_at', p.created_at) ORDER BY p.created_at), '[]'::jsonb)
        FROM public.support_pledges p
        JOIN public.cc_identity_links l ON l.type = 'support_pledge' AND l.value = p.id::text
       WHERE l.contact_id = _id),
    -- «هذا العطاء عن…» وُعد صاحبه أنّه يظهر له وحده، وهذا الملفّ يفتحه المدير الذي يُعدّه. فيقول أين يجده، لا ما هو،
    -- ويقوله في كلّ ملفّ: ذكرُه حين يوجد يقول للمدير إنّه موجود.
    'dedications_note', jsonb_build_object(
        'ar', 'إن اخترت «هذا العطاء عن…» فتجده في حسابك، ولا يُكتب هنا لأنّه لا يظهر لأحدٍ غيرك.',
        'en', 'If you chose who a gift is given for, you find it in your account. It is not written here because nobody else sees it.'));

  INSERT INTO public.cc_dsr_requests (id, contact_id, type, reason, requested_by, result)
  VALUES (_req, _id, 'export', btrim(_reason), auth.uid(),
          jsonb_build_object('bytes', length(_out::text)));
  PERFORM public.cc_log('dsr_export', _id, jsonb_build_object('request', _req, 'reason', left(btrim(_reason), 500)));
  RETURN _out;
END $function$;

-- صاحبُ حسابٍ عاد بعد المحو قد يطلبه ثانيةً: وقتُ المحو يتقدّم ولا يتأخّر ولا يُرفع.
CREATE OR REPLACE FUNCTION public.cc_contacts_erased_guard()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.erased_at IS NOT NULL THEN
    NEW.erased_at := GREATEST(OLD.erased_at, NEW.erased_at);
    NEW.email_hash := NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.cc_dsr_erase(_id uuid, _reason text, _confirm boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _c public.cc_contacts; _req UUID := gen_random_uuid(); _hashes TEXT[];
        _h TEXT; _msgs INTEGER; _notes INTEGER; _guests INTEGER; _leads INTEGER; _pending INTEGER;
        _gifts INTEGER; _events INTEGER;
BEGIN
  _c := public.cc_dsr_check(_id, _reason);
  IF NOT COALESCE(_confirm, false) THEN RAISE EXCEPTION 'confirm_required' USING ERRCODE = '22023'; END IF;
  -- يُقفل الصف أولاً ثم يُعاد قراءته، فلا يتسابق محوان على القراءة القديمة.
  SELECT * INTO _c FROM public.cc_contacts WHERE id = _id FOR UPDATE;
  -- ما يدفعه من عاد بلا حساب يذهب إلى جهةٍ جديدة؛ وصاحبُ الحساب جهتُه واحدة، فيُمحى ما عاد به.
  IF _c.erased_at IS NOT NULL AND _c.user_id IS NULL THEN RAISE EXCEPTION 'already_erased' USING ERRCODE = '22023'; END IF;
  -- حساب فريق أو إدارة لا يُمحى من هنا، ولا يمحو المدير نفسه.
  IF _c.user_id IS NOT NULL AND (_c.user_id = auth.uid()
       OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _c.user_id AND r.role::text <> 'sponsor')
       OR EXISTS (SELECT 1 FROM public.country_staff s WHERE s.user_id = _c.user_id)) THEN
    RAISE EXCEPTION 'staff_account' USING ERRCODE = '42501';
  END IF;
  _hashes := public.cc_contact_hashes(_id);

  -- إيقاف شامل دائم على كل هاش معروف: لا رسالة بعدها لأي غرض.
  FOREACH _h IN ARRAY _hashes LOOP
    INSERT INTO public.cc_suppressions (address_hash, channel, scope, reason, source)
    VALUES (_h, 'email', 'all', 'erasure', 'admin')
    ON CONFLICT (address_hash, channel, scope, reason) DO UPDATE SET at = now();
  END LOOP;

  -- بلاغ الحماية لا يمحوه إلا مسؤوله (20261230120000): يبقى نصّه ويُخبَر أنّ طلباً ينتظره،
  -- ولا يُذكر هنا بعددٍ ولا كلمة، فالجواب هو جواب جهةٍ لا بلاغ لها.
  PERFORM public.cc_safeguarding_erasure_wait(_id);
  UPDATE public.cc_messages m SET body = public.cc_purged_text(), body_purged_at = now(),
         attachment_names = '{}'
    FROM public.cc_conversations v
   WHERE v.id = m.conversation_id AND NOT v.restricted AND m.contact_id = _id AND m.body_purged_at IS NULL;
  GET DIAGNOSTICS _msgs = ROW_COUNT;
  UPDATE public.cc_conversations SET subject = NULL WHERE contact_id = _id AND NOT restricted;

  PERFORM set_config('cc.erasure', 'on', true);
  UPDATE public.cc_notes SET body = public.cc_purged_text()
   WHERE contact_id = _id AND body <> public.cc_purged_text();
  GET DIAGNOSTICS _notes = ROW_COUNT;
  PERFORM set_config('cc.erasure', 'off', true);

  DELETE FROM public.lead_addresses WHERE contact_id = _id;
  GET DIAGNOSTICS _leads = ROW_COUNT;

  -- «هذا العطاء عن…» يزول كلّه: صلةٌ شخصية لا يحتاجها السجلّ المالي.
  DELETE FROM public.gift_dedications d WHERE d.id IN (SELECT public.contact_gift_dedications(_id));
  GET DIAGNOSTICS _gifts = ROW_COUNT;

  -- بريد الدافع يزول، والمبلغ والعملة والتاريخ ورقم الإيصال تبقى للسجل المالي.
  -- ومعه رقم عميله لدى المزوّد؛ ولا يعيدهما خبرٌ لاحق (`billing_state_apply`).
  UPDATE public.sponsorship_billing b SET customer_id = NULL, customer_email_hash = NULL, updated_at = now()
   WHERE (b.customer_id IS NOT NULL OR b.customer_email_hash IS NOT NULL)
     AND (b.customer_email_hash = ANY (_hashes)
          OR EXISTS (SELECT 1 FROM public.sponsorships s WHERE s.id = b.sponsorship_id AND s.sponsor_id = _c.user_id));
  UPDATE public.guest_supports g SET payer_email = NULL, payer_phone_e164 = NULL, provider_customer_id = NULL, updated_at = now()
   WHERE (g.payer_email IS NOT NULL OR g.payer_phone_e164 IS NOT NULL OR g.provider_customer_id IS NOT NULL)
     AND (public.cc_email_hash(g.payer_email) = ANY (_hashes)
          OR EXISTS (SELECT 1 FROM public.cc_identity_links l
                      WHERE l.type = 'guest_support' AND l.value = g.id::text AND l.contact_id = _id));
  GET DIAGNOSTICS _guests = ROW_COUNT;

  -- ما لم يُرسل بعد تتخطاه بوابة الإرسال (الجهة ممحوّة)، وما مضى يفقد عنوانه النصي.
  SELECT count(*) INTO _pending FROM public.notifications n
   WHERE (n.contact_id = _id OR (_c.user_id IS NOT NULL AND n.user_id = _c.user_id))
     AND n.email_state = 'pending' AND NOT public.notification_protected(n.entity);
  UPDATE public.notifications n SET recipient_email = NULL
   WHERE (n.contact_id = _id OR (_c.user_id IS NOT NULL AND n.user_id = _c.user_id))
     AND n.recipient_email IS NOT NULL AND n.email_state IS DISTINCT FROM 'pending';
  DELETE FROM public.guest_claim_sends cs
   USING public.guest_claim_tokens t, public.cc_identity_links l
   WHERE cs.token_hash = t.token_hash AND l.type = 'guest_support'
     AND l.value = t.guest_support_id::text AND l.contact_id = _id;

  UPDATE public.cc_contacts SET email_hash = NULL, erased_at = now(), updated_at = now()
   WHERE id = _id;
  -- وحمولاتُ أحداث الدفع: بعد أن عُرف المحو ووقتُه.
  _events := public.payment_events_forget();

  INSERT INTO public.cc_dsr_requests (id, contact_id, type, reason, requested_by, result)
  VALUES (_req, _id, 'erasure', btrim(_reason), auth.uid(), jsonb_build_object(
    'suppressed', cardinality(_hashes), 'message_bodies', _msgs, 'notes', _notes,
    'lead_address', _leads, 'guest_supports', _guests, 'gift_dedications', _gifts, 'payment_events', _events));
  PERFORM public.cc_log('dsr_erase', _id, jsonb_build_object('request', _req,
    'reason', left(btrim(_reason), 500), 'suppressed', cardinality(_hashes)));
  RETURN jsonb_build_object('ok', true, 'request', _req, 'suppressed', cardinality(_hashes),
    'message_bodies', _msgs, 'notes', _notes, 'lead_address', _leads, 'guest_supports', _guests,
    'gift_dedications', _gifts, 'payment_events', _events, 'pending_notifications', _pending,
    -- بريد حساب العضو في auth.users لا يُمسّ هنا: يُمحى بحذف الحساب نفسه (دليل التشغيل).
    'account_email_retained', _c.user_id IS NOT NULL);
END $function$;

-- ---------------------------------------------------------------------
-- 6) الاحتفاظ: ما اختير لدعم ضيفٍ لم يُدفع قطّ يُحذف بعد 30 يوماً (كنس المطابقة الدورية)
-- ---------------------------------------------------------------------
INSERT INTO public.data_retention_policy (entity, basis, retain_months, note) VALUES
  ('gift_dedications.unpaid_guest', 'legitimate_interest', 1,
   '«هذا العطاء عن…» على دعم ضيفٍ لم يُدفع قطّ: صلةٌ بلا اسم، تُحذف بعد 30 يوماً من بدء الدفع. وما دُفع تبقى صلته مع عطائه حتى يزيلها صاحبها أو يطلب المحو.')
ON CONFLICT (entity) DO UPDATE SET basis = EXCLUDED.basis, retain_months = EXCLUDED.retain_months,
  note = EXCLUDED.note, updated_at = now();

CREATE OR REPLACE FUNCTION public.cc_retention_sweep(_limit integer DEFAULT 5000)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _bodies INTEGER; _leads INTEGER; _attempts INTEGER; _tokens INTEGER; _gifts INTEGER;
        _lim INTEGER := least(greatest(COALESCE(_limit, 5000), 1), 50000);
BEGIN
  UPDATE public.cc_messages SET body = public.cc_purged_text(), body_purged_at = now()
   WHERE id IN (SELECT m.id FROM public.cc_messages m
                 WHERE m.body_purged_at IS NULL AND public.cc_body_due(m.id) LIMIT _lim);
  GET DIAGNOSTICS _bodies = ROW_COUNT;

  DELETE FROM public.lead_addresses a
   USING public.cc_contacts c
   WHERE c.id = a.contact_id AND c.kind = 'lead'
     AND a.created_at < now() - make_interval(days => public.cc_retention_days('lead_address_idle'))
     AND NOT EXISTS (SELECT 1 FROM public.cc_conversations v WHERE v.contact_id = c.id
                      AND v.last_message_at >= now() - make_interval(days => public.cc_retention_days('lead_address_idle')))
     AND NOT EXISTS (SELECT 1 FROM public.cc_tickets t JOIN public.cc_conversations v ON v.id = t.conversation_id
                      WHERE v.contact_id = c.id AND t.status NOT IN ('resolved','spam'))
     -- عنوان صاحب بلاغ الحماية جزءٌ من بلاغه: لا يُحذف آلياً.
     AND NOT EXISTS (SELECT 1 FROM public.cc_conversations v WHERE v.contact_id = c.id AND v.restricted);
  GET DIAGNOSTICS _leads = ROW_COUNT;

  -- محاولات صفحة الحماية تُحذف بمدّتها ولا تُعدّ: الناتج في سجلٍّ تقرؤه الإدارة، وعددها يقول إنّ بلاغاً وصل قبل شهر.
  DELETE FROM public.cc_intake_attempts
   WHERE kind = 'report_ip' AND at < now() - make_interval(days => public.cc_retention_days('intake_attempts'));
  DELETE FROM public.cc_intake_attempts
   WHERE at < now() - make_interval(days => public.cc_retention_days('intake_attempts'));
  GET DIAGNOSTICS _attempts = ROW_COUNT;

  DELETE FROM public.cc_reply_tokens
   WHERE expires_at < now() - make_interval(days => public.cc_retention_days('reply_tokens_expired'));
  GET DIAGNOSTICS _tokens = ROW_COUNT;

  -- «هذا العطاء عن…» على دعم ضيفٍ لم يُدفع قطّ: لا عطاء تصفه، فلا تبقى بعد 30 يوماً.
  DELETE FROM public.gift_dedications d
   WHERE d.id IN (SELECT x.id FROM public.gift_dedications x
                    JOIN public.guest_supports g ON g.id = x.guest_support_id
                   WHERE g.status IN ('pending_payment', 'cancelled') AND g.paid_at IS NULL
                     AND g.created_at < now() - INTERVAL '30 days' LIMIT _lim);
  GET DIAGNOSTICS _gifts = ROW_COUNT;

  IF _bodies + _leads + _attempts + _tokens + _gifts > 0 THEN
    PERFORM public.cc_log('retention_sweep', NULL, jsonb_build_object('bodies', _bodies,
      'lead_addresses', _leads, 'intake_attempts', _attempts, 'reply_tokens', _tokens,
      'gift_dedications', _gifts));
  END IF;
  RETURN jsonb_build_object('bodies', _bodies, 'lead_addresses', _leads,
    'intake_attempts', _attempts, 'reply_tokens', _tokens, 'gift_dedications', _gifts);
END $function$;
