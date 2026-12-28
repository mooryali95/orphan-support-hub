-- =====================================================================
-- طرق الردّ والمنازعة وبنود المال
-- =====================================================================
-- الهجرات حتى 20261230301000 مطبَّقة على القاعدة الحيّة ولا تُعدَّل: ما يُصلَح منها يُكتب هنا. وما لا تملكه هذه الهجرة يُبدَّل فيه مقطعٌ
-- واحد من تعريفه الحاليّ، وتسقط إن لم تجده مرّةً واحدة.

-- ما تستبدله هذه الهجرة كاملاً تعرف نصَّه قبلها: إن غيّرته هجرةٌ سبقتها سقطت ولم تمحُ تغييرها صامتة.
-- guard:start
DO $guard$
DECLARE _r RECORD;
BEGIN
  FOR _r IN SELECT * FROM (VALUES
    ('public.admin_decision_inbox()', 'ababf73f7da68a430bf008b0b211b1cc'),
    ('public.admin_resolve_money_issue(uuid,text)', '27e655714d6c9706b946985eea5c9197'),
    ('public.charge_hold_touch(uuid[])', '40df3663d8b4dc8c40e327befad534d9'),
    ('public.refund_due_amount_follows()', '8c6d3c3d5f0859734ccca493f1e8e550'),
    ('public.refund_due_follows_dispute()', '7f9ddf71e260118fd8e295d6bc88530c')) v(f, was) LOOP
    IF md5((SELECT p.prosrc FROM pg_proc p WHERE p.oid = _r.f::regprocedure)) <> _r.was THEN
      RAISE EXCEPTION 'refund_roads: % is not the definition this migration was written over', _r.f;
    END IF;
  END LOOP;
END $guard$;
-- guard:end

-- ١) سطر «اليوم» وورقته رقمٌ واحد في المعاملة نفسها ----------------------------------------------------------------
-- الردّ (كلُّه أو بعضُه) والمنازعة وكسبها، بالبطاقة وفي شهر الضيف، تغيّر ما يُسأل عنه: يُكتب في السؤال من لحظته لا بعد دور الساعة.
CREATE OR REPLACE FUNCTION public.refund_due_amount_follows()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF TG_TABLE_NAME <> 'fund_allocations' THEN
    PERFORM public.refund_due_sync(NEW.id);
    PERFORM public.charge_hold_touch(ARRAY[NEW.sponsorship_id]);
  -- وما عاد من سجلّ الدعم إلى كفالةٍ لن يصل مالها يُسأل عنه الآن، أو يُردّ إن قُرّر الردّ.
  ELSIF NEW.source_kind = 'sponsorship' THEN
    PERFORM public.refund_due_sync(i.payment_id) FROM public.fund_allocation_parts i WHERE i.allocation_id = NEW.id;
    PERFORM public.charge_hold_touch(ARRAY[NEW.source_id]);
  ELSE
    PERFORM public.refund_due_sync(g.id), public.charge_hold_touch(ARRAY[g.sponsorship_id]) FROM public.guest_supports g
      WHERE g.sponsorship_id IS NOT NULL AND NEW.source_id = CASE NEW.source_kind WHEN 'pledge' THEN g.pledge_id ELSE g.id END;
  END IF;
  RETURN NULL;
END $fn$;

CREATE OR REPLACE FUNCTION public.refund_due_follows_dispute()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NEW.status::text = 'disputed' THEN
    UPDATE public.money_issues SET status = 'resolved', resolved_at = now(), resolved_by = NULL,
           resolution_note = 'نازع صاحبها الدفعة لدى بنكه: لا تُرد مرّةً ثانية. يعود البند إن كسبنا المنازعة'
     WHERE kind = 'refund_due' AND status = 'open' AND detail->>'source_id' = NEW.id::text;
  ELSIF EXISTS (SELECT 1 FROM public.transfer_exclusions e WHERE e.reason = 'refund_due' AND e.lifted_at IS NULL
                 AND NEW.id IN (e.payment_id, e.guest_support_id)) THEN
    UPDATE public.money_issues SET status = 'open', resolved_at = NULL, resolution_note = NULL
     WHERE kind = 'refund_due' AND detail->>'source_id' = NEW.id::text;
    PERFORM public.refund_due_sync(NEW.id);
  END IF;
  PERFORM public.charge_hold_touch(ARRAY[NEW.sponsorship_id]);
  RETURN NULL;
END $fn$;

-- وما لم يبقَ فيه شيءٌ لا يبقى سطرُه يطلب قراراً في مالٍ خرج.
CREATE OR REPLACE FUNCTION public.charge_hold_touch(_ids UUID[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  PERFORM public.refund_due_follow(COALESCE(_ids, '{}'));
  PERFORM public.charge_hold_raise(ARRAY(
    SELECT v.sponsorship_id FROM public.sponsorship_over v WHERE v.sponsorship_id = ANY (_ids)
    UNION SELECT m.sponsorship_id FROM public.money_issues m WHERE m.sponsorship_id = ANY (_ids) AND m.kind = 'charge_held_month' AND m.status = 'open'));
  UPDATE public.money_issues m SET status = 'resolved', resolved_at = now(), resolution_note = 'لم يبقَ فيها مالٌ ينتظر قراراً'
   WHERE m.sponsorship_id = ANY (_ids) AND m.kind = 'charge_held_month' AND m.status = 'open'
     AND NOT EXISTS (SELECT 1 FROM public.sponsorship_unsent(m.sponsorship_id));
END $fn$;

-- ٢) ردٌّ بتحويلٍ بنكي لكلّ وعدٍ قائم -------------------------------------------------------------------------
-- كان للدفعات التي وصلت بتحويلٍ وحدها. ووعدٌ على بطاقة، أو على شهر الضيف الأوّل، قد لا يردّه المزوّد: لا طريق إلى الوفاء به إلا البنك.
ALTER TABLE public.bank_refunds ALTER COLUMN payment_id DROP NOT NULL;
ALTER TABLE public.bank_refunds ADD COLUMN guest_support_id UUID REFERENCES public.guest_supports(id) ON DELETE RESTRICT;
ALTER TABLE public.bank_refunds ADD CONSTRAINT ck_bank_refunds_source CHECK (num_nonnulls(payment_id, guest_support_id) = 1);
DROP INDEX public.ux_bank_refunds_payment;
CREATE UNIQUE INDEX ux_bank_refunds_source ON public.bank_refunds (COALESCE(payment_id, guest_support_id)) WHERE status = 'recorded';

-- ٣) صندوق القرارات ------------------------------------------------------------------------------------------
-- وعدٌ أُعيد السؤال عنه لا يُطلب ردُّه بجانب سؤاله، والصفّ يخاطب قارئاً واحداً كما يخاطبه لوحُه. ونوعٌ جديد: ما خرج مرّتين.
ALTER TABLE public.money_issues DROP CONSTRAINT money_issues_kind_check;
ALTER TABLE public.money_issues ADD CONSTRAINT money_issues_kind_check CHECK (kind IN (
  'charge_after_end', 'currency_mismatch', 'amount_mismatch', 'provider_cancel_failed', 'child_exit',
  'refund_unmatched', 'dispute_unmatched', 'payment_disputed', 'payment_refunded',
  'refund_due', 'refund_twice', 'charge_held_month', 'charge_stop_failed', 'charge_resume_failed', 'guest_extra_charge',
  'event_unapplied', 'second_subscription'));

CREATE OR REPLACE FUNCTION public.admin_decision_inbox()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(i)::jsonb ORDER BY i.created_at)
      FROM (
        SELECT 'orphan' AS kind, o.id, o.display_name AS title,
               'ملف ' || o.code || COALESCE(' · ' || o.region, '') AS subtitle, o.created_at
          FROM public.orphans o WHERE o.status IN ('submitted', 'under_review')
        UNION ALL
        SELECT 'orphan_edit', o.id, o.display_name,
               'تعديلٌ على ملفٍّ منشور · ' || o.code,
               COALESCE(pe.updated_at,
                        (SELECT min(n.created_at) FROM public.orphan_needs n
                          WHERE n.orphan_id = o.id AND NOT n.text_reviewed))
          FROM public.orphans o
          LEFT JOIN public.orphan_pending_edits pe ON pe.orphan_id = o.id
         WHERE o.status IN ('approved', 'fully_sponsored')
           AND (pe.orphan_id IS NOT NULL
                OR EXISTS (SELECT 1 FROM public.orphan_needs n
                            WHERE n.orphan_id = o.id AND NOT n.text_reviewed))
        UNION ALL
        SELECT 'org', c.id, c.name, COALESCE(c.city, '') || COALESCE(' · ' || c.region, ''), c.created_at
          FROM public.care_organizations c WHERE c.status = 'pending'
        UNION ALL
        SELECT 'transfer', s.id, o.display_name,
               'تحويل بنكي · ' || COALESCE(s.charge_amount, s.amount)::text || ' ' || COALESCE(s.charge_currency, s.currency)
                 || ' · مرجع ' || upper(left(s.id::text, 8)),
               s.created_at
          FROM public.sponsorships s JOIN public.orphans o ON o.id = s.orphan_id
         WHERE s.status = 'pending_payment' AND public.awaits_manual_transfer(s.id)
        UNION ALL
        SELECT 'access', a.id, o.display_name, 'طلب اطّلاع · ' || left(a.reason, 80), a.created_at
          FROM public.orphan_access_requests a JOIN public.orphans o ON o.id = a.orphan_id
         WHERE a.status = 'pending'
        UNION ALL
        SELECT 'circle_role', r.id, o.display_name,
               'دورٌ في دائرة الطفل · ' || r.role::text || COALESCE(' · ' || r.person_name, ''),
               r.assigned_at
          FROM public.enrollment_roles r
          JOIN public.program_enrollments e ON e.id = r.enrollment_id
          JOIN public.orphans o ON o.id = e.orphan_id
         WHERE r.approval = 'pending' AND r.ended_at IS NULL
        UNION ALL
        SELECT 'circle_role_renewal', r.id, o.display_name,
               'تجديد دورٍ في دائرة الطفل · ' || r.role::text || COALESCE(' · ' || r.person_name, '')
                 || CASE WHEN r.expires_at <= now() THEN ' · انقضى' ELSE ' · ينقضي قريباً' END,
               r.expires_at
          FROM public.enrollment_roles r
          JOIN public.program_enrollments e ON e.id = r.enrollment_id
          JOIN public.orphans o ON o.id = e.orphan_id
         WHERE r.approval = 'approved' AND r.ended_at IS NULL AND r.person_id IS NOT NULL
           AND r.expires_at < now() + public.circle_role_renewal_window()
        UNION ALL
        SELECT 'donor', e.id, e.name, 'جهة مانحة · ' || e.entity_type, e.created_at
          FROM public.donor_entities e WHERE e.status = 'pending'
        UNION ALL
        SELECT 'progress_report', r.id, o.display_name, 'تقرير جهة · ' || r.period, r.created_at
          FROM public.progress_reports r JOIN public.orphans o ON o.id = r.orphan_id
         WHERE r.status = 'submitted'
        UNION ALL
        SELECT 'office_report', r.id, r.title, 'تقرير ' || f.name, r.created_at
          FROM public.office_reports r JOIN public.offices f ON f.id = r.office_id
         WHERE r.status = 'submitted'
        UNION ALL
        SELECT 'pledge', p.id,
               CASE p.kind WHEN 'in_kind' THEN 'دعم عيني' ELSE 'بناء أهلية' END,
               p.amount::text || ' ' || p.currency || ' · ' || p.target_type, p.created_at
          FROM public.support_pledges p WHERE p.status = 'pending'
        UNION ALL
        SELECT 'unlock', r.id, o.display_name,
               'طلب فكّ · ' || r.op || ' · ' || cardinality(r.approvals) || '/' || public.unlock_quorum(),
               r.created_at
          FROM public.unlock_requests r JOIN public.orphans o ON o.id = r.orphan_id
         WHERE r.status = 'pending' AND r.requested_by <> auth.uid() AND auth.uid() <> ALL (r.approvals)
        UNION ALL
        SELECT 'discrepancy', d.id, o.display_name, 'اختلافٌ من ' || COALESCE(d.source, 'المصدر'), d.created_at
          FROM public.integrity_discrepancies d JOIN public.orphans o ON o.id = d.orphan_id
         WHERE d.status = 'open'
        UNION ALL
        -- بنود المال: ما لم يُقيَّد صامتاً، وخروج طفلٍ وما أنهاه من كفالات.
        SELECT 'money_issue', m.id, COALESCE(o.display_name, 'دفعة'),
               CASE m.kind
                 WHEN 'child_exit' THEN 'خروج طفل · ' || public.child_exit_label(m.detail->>'reason')
                   || ' · أُنهيت ' || COALESCE(m.detail->>'ended', '0') || ' كفالة · تحقّق من إيقاف التحصيل' || COALESCE((SELECT public.child_exits_money()) ->> m.orphan_id::text, '')
                 WHEN 'charge_after_end' THEN 'تحصيلٌ بعد انتهاء الكفالة · '
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || ' · يُردّ للكافل'
                 WHEN 'currency_mismatch' THEN 'تحصيلٌ بعملةٍ مخالفة · '
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || ' بدل ' || COALESCE(m.detail->>'expected_currency', '')
                 WHEN 'amount_mismatch' THEN 'مبلغٌ غير المتّفق عليه · '
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || ' بدل ' || COALESCE(m.detail->>'expected_amount', '')
                 WHEN 'refund_unmatched' THEN 'ردٌّ لا يطابق دفعة · '
                   || COALESCE(m.amount::text, 'كامل') || ' · ' || COALESCE(m.provider_payment_id, '')
                 WHEN 'dispute_unmatched' THEN 'منازعةٌ لا تطابق دفعة · ' || COALESCE(m.provider_payment_id, '')
                 WHEN 'payment_disputed' THEN 'منازعةٌ على دفعة · '
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || CASE WHEN m.detail ? 'paid_since' THEN ' · دفع صاحبها بعدها، فالكفالة باقية والخصم مستمر؛ إن كسبناها فسجّل ذلك'
                             ELSE ' · أُنهيت الكفالة وأُوقف التحصيل؛ إن كسبناها فسجّل ذلك' END
                 WHEN 'payment_refunded' THEN 'رُدّت دفعةٌ كاملة · '
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || ' · الكفالة باقية: قرّر إبقاءها أو إنهاءها'
                 WHEN 'second_subscription' THEN 'اشتراكٌ ثانٍ يخصم للكفالة نفسها · ' || COALESCE(m.amount::text || ' ' || m.currency, '')
                   || ' · ألغِه وحده من لوحة المزوّد · ' || m.provider_payment_id
                 WHEN 'refund_due' THEN CASE WHEN b.id IS NOT NULL THEN 'رد بتحويل بنكي ينتظر تأكيد مديرٍ آخر · '
                     WHEN m.provider = 'manual' THEN 'مبلغ يجب رده بتحويل بنكي · ' ELSE 'مبلغ يجب رده عند مزوّد الدفع · ' END
                   || COALESCE(b.amount::text || ' ' || b.currency, m.amount::text || ' ' || m.currency, '') || COALESCE(' · شهر ' || (m.detail->>'month'), '')
                   || COALESCE(' · ' || m.provider_payment_id, '')
                 WHEN 'refund_twice' THEN CASE WHEN m.detail->'over' ? 'dispute' THEN 'خرج المبلغ مرّتين: بمنازعةٍ وبتحويل بنكي · '
                     ELSE 'خرج المبلغ مرّتين: من مزوّد الدفع وبتحويل بنكي · ' END
                   || m.amount::text || ' ' || m.currency || COALESCE(' · شهر ' || (m.detail->>'month'), '') || COALESCE(' · ' || m.provider_payment_id, '')
                 WHEN 'charge_held_month' THEN CASE WHEN m.detail ? 'again' THEN 'وُعد بردّه وأُعيد السؤال · يُجيب غيرُ من وعد' ELSE CASE m.detail->>'cause'
                     WHEN 'left' THEN 'غادر الطفل ولم يُرسل ما دُفع له · رُدّه إلى صاحبه، أو انتظر بسبب'
                     WHEN 'ended' THEN 'انتهت الكفالة ولم يُرسل ما دُفع فيها · رُدّه إلى صاحبه، أو انتظر بسبب'
                     ELSE 'كفالة محتجزة منذ أكثر من شهر · انتظر، أو رُدّ ما لم يُرسل وأنهِها' END END
                   || COALESCE(' · ' || public.unsent_text(m.detail->'months'), '')
                   || COALESCE(' · قل أوّلاً أسُوّي ما دُفع قبل انتقال الطفل: ' || public.unsent_text(m.detail->'undecided'), '')
                 WHEN 'guest_extra_charge' THEN 'خصمٌ زائد على بطاقة من دفع بلا حساب · ' || COALESCE(m.amount::text || ' ' || m.currency, '')
                   || COALESCE(' · ' || m.provider_payment_id, '') || COALESCE(' · إيصاله ' || (m.detail->>'receipt_no'), '')
                   || ' · رُدّ هذه الدفعة وحدها من لوحة المزوّد'
                 WHEN 'event_unapplied' THEN 'خبرٌ من مزوّد الدفع لم يُقيَّد عندنا'
                   || CASE split_part(m.detail->>'event_type', '.', 2) WHEN 'succeeded' THEN ' · دفعة' WHEN 'charged' THEN ' · خصم شهري' WHEN 'refunded' THEN ' · ردّ'
                        WHEN 'disputed' THEN ' · منازعة' WHEN 'failed' THEN ' · خصمٌ تعثّر' ELSE ' · حال اشتراك' END
                   || COALESCE(' ' || m.amount::text || ' ' || m.currency, '') || ' · ' || COALESCE(m.detail->>'payment_ref', m.provider_event_id)
                 WHEN 'charge_stop_failed' THEN CASE WHEN m.detail ? 'lifted' THEN 'لم يؤكّد مزوّد الدفع إيقاف الخصم الشهري، وقد زال سببه · تأكّد من لوحته أنه '
                   || CASE m.detail->>'lifted' WHEN 'told' THEN 'موقوف' ELSE 'جارٍ' END
                   ELSE 'لم يتوقّف الخصم الشهري عند مزوّد الدفع · أوقفه من لوحته' END
                 WHEN 'charge_resume_failed' THEN 'لم يعد الخصم الشهري عند مزوّد الدفع · أعده من لوحته'
                 ELSE 'تعذّر إلغاء الاشتراك لدى المزوّد · ألغِه من لوحته'
               END,
               m.created_at
          FROM public.money_issues m LEFT JOIN public.sponsorships ms ON ms.id = m.sponsorship_id
          LEFT JOIN public.orphans o ON o.id = COALESCE(m.orphan_id, CASE WHEN m.kind <> 'guest_extra_charge' THEN ms.orphan_id END)
          LEFT JOIN public.bank_refunds b ON m.kind = 'refund_due' AND b.status = 'recorded' AND COALESCE(b.payment_id, b.guest_support_id)::text = m.detail->>'source_id'
         WHERE m.status = 'open'
           -- وعدٌ أُعيد السؤال عنه لا يُطلب ردُّه بجانب سؤاله. ويبقى ما لا يُسأل عنه: خصمٌ أخذناه بالخطأ، وما خرج من البنك وينتظر من يؤكّده.
           AND NOT (m.kind = 'refund_due' AND b.id IS NULL AND m.sponsorship_id IN (SELECT a.sponsorship_id FROM public.refund_asked_again a)
                    AND NOT EXISTS (SELECT 1 FROM public.transfer_exclusions e WHERE e.payment_id = (m.detail->>'source_id')::uuid AND e.mistake AND e.lifted_at IS NULL))
      ) i), '[]'::jsonb);
END $function$;

-- ٤) ما يُغلق وحده، وما يُغلقه مدير ------------------------------------------------------------------------------
-- قائمةٌ واحدة يقرؤها الرفض، ويقارَن بها ما تقوله الشاشة: «يُغلق البند وحده» لا تُقال إلا لما لا يُغلق باليد.
CREATE FUNCTION public.money_issue_closes_itself() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = public AS $fn$
  SELECT ARRAY['refund_due', 'charge_held_month', 'second_subscription', 'charge_stop_failed']
$fn$;
REVOKE ALL ON FUNCTION public.money_issue_closes_itself() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_resolve_money_issue(_issue UUID, _note TEXT)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _i public.money_issues%ROWTYPE; _n TEXT := btrim(COALESCE(_note, ''));
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF length(_n) < 3 OR length(_n) > 1000 THEN
    RAISE EXCEPTION 'admin_resolve_money_issue: a note says what was done' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _i FROM public.money_issues WHERE id = _issue;
  IF _i.kind IN ('charge_stop_failed', 'charge_resume_failed') THEN PERFORM public.sponsorship_lock(_i.sponsorship_id); END IF;
  -- خصمٌ لم يؤكّد المزوّد إيقافه: ما دام مالها محتجزاً يُطلب، وإن زال حجزه أغلقه من نظر في لوحة المزوّد.
  IF _i.status = 'open' AND _i.kind = ANY (public.money_issue_closes_itself())
     AND NOT (_i.kind = 'charge_stop_failed' AND _i.detail ? 'lifted' AND NOT public.sponsorship_money_held(_i.sponsorship_id)) THEN
    RAISE EXCEPTION 'admin_resolve_money_issue: closed by the refund or the decision itself' USING ERRCODE = '55000';
  END IF;
  PERFORM public.guest_support_lock((SELECT (detail->>'guest_support_id')::uuid FROM public.money_issues WHERE id = _issue AND kind = 'guest_extra_charge'));
  UPDATE public.money_issues
     SET status = 'resolved', resolved_by = auth.uid(), resolved_at = now(), resolution_note = _n
   WHERE id = _issue AND status = 'open'
  RETURNING * INTO _i;
  IF _i.id IS NULL THEN
    RAISE EXCEPTION 'admin_resolve_money_issue: no open issue' USING ERRCODE = 'P0002';
  END IF;
  -- ومن أغلقه قال ما وجد: لا يُسأل المزوّد عنه بعدها فيعود البند في الساعة التالية. ومن قيل له إن خصمه توقّف لا يعود إلا بضغطته.
  IF _i.kind = 'charge_stop_failed' THEN
    UPDATE public.transfer_charge_stops SET state = CASE WHEN stopped_at IS NULL THEN 'ended' ELSE 'released' END,
           released_at = CASE WHEN stopped_at IS NOT NULL THEN now() END, unanswered = NULL, attempts = 0, error = NULL, updated_at = now()
     WHERE sponsorship_id = _i.sponsorship_id AND state = 'stopping';
  ELSIF _i.kind = 'charge_resume_failed' THEN
    UPDATE public.transfer_charge_stops SET unanswered = NULL, attempts = 0, error = NULL, updated_at = now()
     WHERE sponsorship_id = _i.sponsorship_id AND state = 'released';
  END IF;
  PERFORM public.write_audit('money_issue.resolved', 'money_issue', _issue,
    jsonb_build_object('kind', _i.kind, 'sponsorship', _i.sponsorship_id, 'note', _n));
END $fn$;

DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.transfer_charge_stop_tick(integer)'::regprocedure);
        _old TEXT := $a$  -- ثم الجديد، الأقرب خصماً أوّلاً.$a$;
BEGIN
  IF (length(_def) - length(replace(_def, _old, ''))) / length(_old) <> 1 THEN RAISE EXCEPTION 'transfer_charge_stop_tick: fragment not found once'; END IF;
  EXECUTE replace(_def, _old, $b$  -- وبندٌ لم يؤكَّد إيقافه وزال سببه يُعلَّم، فيُغلقه من نظر في لوحة المزوّد. وإن عاد الحجز زالت علامته. و`told` قيل لصاحبها
  -- مرّةً إن خصمه توقّف، ثم عاد لدى المزوّد وحده.
  FOR _r IN SELECT m.id, CASE WHEN EXISTS (SELECT 1 FROM public.sponsorship_holds h WHERE h.sponsorship_id = t.sponsorship_id) THEN NULL
                          WHEN t.stopped_at IS NULL THEN 'quiet' ELSE 'told' END AS lifted
              FROM public.money_issues m JOIN public.transfer_charge_stops t ON t.sponsorship_id = m.sponsorship_id AND t.state = 'stopping'
             WHERE m.kind = 'charge_stop_failed' AND m.status = 'open' LOOP
    PERFORM 1 FROM public.money_issues m WHERE m.id = _r.id AND m.status = 'open' AND m.detail->>'lifted' IS DISTINCT FROM _r.lifted FOR UPDATE SKIP LOCKED;
    IF FOUND THEN
      UPDATE public.money_issues SET detail = (detail - 'lifted') || jsonb_strip_nulls(jsonb_build_object('lifted', _r.lifted)) WHERE id = _r.id;
    END IF;
  END LOOP;

$b$ || _old);
END $patch$;
