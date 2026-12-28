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
    ('public.admin_bank_refund_context(uuid)', '9d4ce383bd484b8ed4c299c2a646f4cd'),
    ('public.admin_bank_refund_decide(uuid,boolean,text,uuid)', 'd35aa89ae67ce0dd560bd8c6c94106d0'),
    ('public.admin_bank_refund_record(uuid,date,text,text,numeric)', '0801873e81e873facf0d8a67292f5c68'),
    ('public.admin_decision_inbox()', 'bb2a8bfe10f229b6ea12040dc155430e'),
    ('public.admin_guest_review_resolve(uuid,text,text)', '927485712fb518bfc57fe10f302560b1'),
    ('public.admin_money_issue_dispute_won(uuid,text)', '7a4b8350779b86e04ab3ea249cd5a665'),
    ('public.admin_resolve_money_issue(uuid,text)', '27e655714d6c9706b946985eea5c9197'),
    ('public.bank_refund_target(uuid)', 'bb775019842873b756afddb43b9fac63'),
    ('public.charge_hold_touch(uuid[])', '40df3663d8b4dc8c40e327befad534d9'),
    ('public.charge_stop_mistake(uuid,uuid)', 'eb2cb952ae21848526f677690f73b66b'),
    ('public.charge_stop_verdict(uuid,timestamp with time zone)', 'dba565cc5aa2e9940acf6ede7fdc20d0'),
    ('public.refund_being_recorded(uuid)', '5b07011e935fa210f572a5609ee33b58'),
    ('public.refund_due_amount_follows()', '8c6d3c3d5f0859734ccca493f1e8e550'),
    ('public.refund_due_follows_dispute()', '7f9ddf71e260118fd8e295d6bc88530c'),
    ('public.refund_ways(uuid)', '03bacbf96ebfbf63063fe651d6ec83ae')) v(f, was) LOOP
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
    -- بندُ المال يحمل بصمةَ ما يُعرض منه، وتعود مع إغلاقه (`money_issue_view`).
    SELECT jsonb_agg(row_to_json(i)::jsonb || CASE i.kind WHEN 'money_issue' THEN (SELECT jsonb_strip_nulls(jsonb_build_object('view', public.money_issue_view(m), 'closed', (m.detail->'closed') - 'by')) FROM public.money_issues m WHERE m.id = i.id) ELSE '{}' END ORDER BY i.created_at)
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
         WHERE s.status = 'pending_payment' AND public.awaits_manual_transfer(s.id) OR s.id IN (SELECT r.sponsorship_id FROM public.manual_transfer_recordings r)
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
               CASE p.kind WHEN 'in_kind' THEN 'تبرع عيني' ELSE 'تبرع تأهيل' END,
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
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || CASE WHEN m.detail ? 'paid_since' THEN ' · دفع صاحبها بعدها، فلم تُنهها المنازعة؛ إن كسبناها فسجّل ذلك'
                             ELSE ' · أُنهيت الكفالة وأُوقف التحصيل؛ إن كسبناها فسجّل ذلك' END
                 WHEN 'payment_refunded' THEN 'رُدّت دفعةٌ كاملة · '
                   || COALESCE(m.amount::text || ' ' || m.currency, '') || ' · قرّر إبقاء الكفالة أو إنهاءها'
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
                 WHEN 'charge_stop_failed' THEN CASE public.charge_stop_lifted(m.sponsorship_id)
                     WHEN 'told' THEN 'لم يؤكّد مزوّد الدفع إيقاف الخصم الشهري، وقد زال سببه · تأكّد من لوحته أنه موقوف'
                     WHEN 'quiet' THEN 'لم يؤكّد مزوّد الدفع إيقاف الخصم الشهري، وقد زال سببه · تأكّد من لوحته أنه جارٍ'
                     ELSE 'لم يتوقّف الخصم الشهري عند مزوّد الدفع · أوقفه من لوحته' END
                 WHEN 'charge_resume_failed' THEN 'لم يعد الخصم الشهري عند مزوّد الدفع · أعده من لوحته'
                 ELSE 'تعذّر إلغاء الاشتراك لدى المزوّد · ألغِه من لوحته'
               END,
               m.created_at
          FROM public.money_issues m LEFT JOIN public.sponsorships ms ON ms.id = m.sponsorship_id
          LEFT JOIN public.orphans o ON o.id = COALESCE(m.orphan_id, CASE WHEN m.kind <> 'guest_extra_charge' THEN ms.orphan_id END)
          LEFT JOIN public.bank_refunds b ON m.kind = 'refund_due' AND b.status = 'recorded' AND COALESCE(b.payment_id, b.guest_support_id)::text = m.detail->>'source_id'
         -- ما سُجّل خروجه من البنك يُرى حتى يُحسم، ولو أغلق بندَه ردٌّ من المزوّد أو منازعة.
         WHERE (m.status = 'open' OR b.id IS NOT NULL)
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

-- خصمٌ لم يؤكّد المزوّد إيقافه وزال سببه: يُحسب عند السؤال، فيُعرف من لحظة رفع الحجز لا من الساعة التالية. `told` قيل لصاحبه مرّةً
-- إن خصمه توقّف ثم عاد لدى المزوّد وحده، و`quiet` لم يُقل له شيء. وNULL: ما زال مالها محتجزاً، أو لا إيقافَ يُطلب.
CREATE FUNCTION public.charge_stop_lifted(_sponsorship UUID) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT CASE WHEN t.stopped_at IS NULL THEN 'quiet' ELSE 'told' END FROM public.transfer_charge_stops t
   WHERE t.sponsorship_id = _sponsorship AND t.state = 'stopping' AND NOT public.sponsorship_money_held(_sponsorship)
$fn$;
REVOKE ALL ON FUNCTION public.charge_stop_lifted(UUID) FROM PUBLIC, anon, authenticated;

-- نوع البند كما يُعرض، بشرحه وأزراره. ما زال سببُ إيقافه يُغلقه مدير. وكسبُ المنازعة يُسجَّل من بندها هي (أو صفّ مراجعة الضيف) ما دامت
-- الدفعة منازَعة، ومن بند «خرج مرّتين» حين رُدّت كلُّها فلم يبقَ منها غيرُه (`twice_by_dispute`): موضعٌ واحد دائماً، أُغلق غيرُه أو لم يُغلق.
CREATE FUNCTION public.twice_by_dispute(_m public.money_issues) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT _m.kind = 'refund_twice' AND _m.detail->'over' ? 'dispute' AND (SELECT v.state = 'refunded' FROM public.paid_sums v WHERE v.source_id = (_m.detail->>'source_id')::uuid)
$fn$;
REVOKE ALL ON FUNCTION public.twice_by_dispute(public.money_issues) FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.money_issue_shown(_m public.money_issues) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT CASE _m.kind WHEN 'charge_stop_failed' THEN COALESCE('charge_stop_lifted_' || public.charge_stop_lifted(_m.sponsorship_id), _m.kind)
                      WHEN 'refund_twice' THEN _m.kind || CASE WHEN public.twice_by_dispute(_m) THEN '_disputed' ELSE '' END
                      ELSE _m.kind END
$fn$;
-- وبصمةُ ما يراه المدير من بند أو من صفّ الضيف: نوعُه ومبلغُه وحالُه، والخبرُ الذي فتحه. تعود مع قراره، فلا يُغلق ما تغيّر بعد أن
-- فتحه (`stale_view`): قد يكون زاد، أو صار الموضعَ الوحيد لكسب منازعته.
CREATE FUNCTION public.money_issue_view(_m public.money_issues) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT md5(jsonb_build_array(public.money_issue_shown(_m), _m.amount, _m.currency, _m.status, _m.provider_event_id, _m.detail)::text)
$fn$;
CREATE FUNCTION public.guest_review_view(_g public.guest_supports) RETURNS text
LANGUAGE sql STABLE SET search_path = public AS $fn$
  SELECT md5(jsonb_build_array(_g.status, _g.review_reason, _g.paid_amount, _g.paid_currency, _g.refunded_amount, _g.charges_count, _g.sub_stop_state, _g.reviewed_at, _g.updated_at)::text)
$fn$;
REVOKE ALL ON FUNCTION public.money_issue_shown(public.money_issues), public.money_issue_view(public.money_issues), public.guest_review_view(public.guest_supports)
  FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.admin_money_issue_kind(_issue UUID) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT public.money_issue_shown(m) FROM public.money_issues m WHERE m.id = _issue);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_money_issue_kind(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_money_issue_kind(UUID) TO authenticated, service_role;

DROP FUNCTION public.admin_resolve_money_issue(UUID, TEXT);
CREATE FUNCTION public.admin_resolve_money_issue(_issue UUID, _note TEXT, _view TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _i public.money_issues%ROWTYPE; _n TEXT := btrim(COALESCE(_note, ''));
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF length(_n) < 3 OR length(_n) > 1000 THEN
    RAISE EXCEPTION 'admin_resolve_money_issue: a note says what was done' USING ERRCODE = '22023';
  END IF;
  -- خبرُ المزوّد يمسك الطفل ثم كفالته ثم صفّ الضيف قبل البند: ننتظره عندها، ثم نقرأ البند كما صار.
  SELECT * INTO _i FROM public.money_issues WHERE id = _issue;
  PERFORM public.sponsorship_lock(_i.sponsorship_id);
  PERFORM public.guest_support_lock(CASE _i.kind WHEN 'guest_extra_charge' THEN (_i.detail->>'guest_support_id')::uuid END);
  SELECT * INTO _i FROM public.money_issues WHERE id = _issue FOR UPDATE;
  IF _i.status IS DISTINCT FROM 'open' THEN
    RAISE EXCEPTION 'admin_resolve_money_issue: no open issue' USING ERRCODE = 'P0002';
  END IF;
  -- خصمٌ لم يؤكّد المزوّد إيقافه: ما دام مالها محتجزاً يُطلب، وإن زال حجزه أغلقه من نظر في لوحة المزوّد.
  IF _i.kind = ANY (public.money_issue_closes_itself())
     AND NOT (_i.kind = 'charge_stop_failed' AND public.charge_stop_lifted(_i.sponsorship_id) IS NOT NULL) THEN
    RAISE EXCEPTION 'admin_resolve_money_issue: closed by the refund or the decision itself' USING ERRCODE = '55000';
  END IF;
  IF _view <> public.money_issue_view(_i) THEN RAISE EXCEPTION 'stale_view' USING ERRCODE = '22023'; END IF;
  UPDATE public.money_issues
     SET status = 'resolved', resolved_by = auth.uid(), resolved_at = now(), resolution_note = _n
   WHERE id = _issue;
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
REVOKE ALL ON FUNCTION public.admin_resolve_money_issue(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_money_issue(UUID, TEXT, TEXT) TO authenticated, service_role;

-- وما أغلقه مديرٌ ثم عاد يحمل إغلاقَه الأوّل (`closed`)، فلا يُسأل من بعده عمّا سُوّي كأنه لم يُنظر فيه. ومن أغلق ما خرج مرّتين ثم
-- عاد كلُّه إلينا لم يُسوِّ مبلغاً يُطرح ممّا يخرج بعدها.
CREATE FUNCTION public.money_issue_keeps_close() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  NEW.detail := COALESCE(NEW.detail, '{}') || jsonb_build_object('closed', jsonb_strip_nulls(jsonb_build_object(
    'amount', CASE WHEN OLD.detail->'over' = '{}' THEN NULL ELSE OLD.amount END, 'currency', OLD.currency, 'note', OLD.resolution_note, 'at', OLD.resolved_at, 'by', OLD.resolved_by)));
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.money_issue_keeps_close() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_money_issue_keeps_close BEFORE UPDATE OF status ON public.money_issues
  FOR EACH ROW WHEN (OLD.status = 'resolved' AND NEW.status = 'open' AND OLD.resolved_by IS NOT NULL) EXECUTE FUNCTION public.money_issue_keeps_close();

-- ٥) ما خرج إلى صاحبه مرّتين -------------------------------------------------------------------------------------
-- رددناه من بنكنا ثم ردّه المزوّد أو أخذته منازعة. بندٌ واحد للدفعة، تكتبه هذه الدالّة وحدها: لكلّ حدثٍ ما عاد به فوق ما بقي،
-- ومجموعُها لا يزيد على ما خرج من البنك. الحدث المُعاد لا يغيّر شيئاً، وكسبُ المنازعة يحذف ما أخذته. تعيد: أتغيّر شيء؟
CREATE FUNCTION public.refund_twice_note(_source UUID, _key TEXT, _amount NUMERIC, _note TEXT DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _x RECORD; _m public.money_issues; _bank NUMERIC; _over JSONB; _new JSONB; _sum NUMERIC; _was NUMERIC; _up BOOLEAN; _shut JSONB;
BEGIN
  SELECT sum(b.amount) INTO _bank FROM public.bank_refunds b WHERE b.status = 'confirmed' AND COALESCE(b.payment_id, b.guest_support_id) = _source;
  IF _bank IS NULL THEN RETURN false; END IF;
  SELECT v.kind, v.sponsorship_id, v.orphan_id, v.currency, v.month, v.state, COALESCE(p.provider, g.provider, 'manual') AS provider,
         COALESCE(p.provider_payment_id, p.provider_ref, g.provider_payment_id, _source::text) AS ref
    INTO STRICT _x FROM public.paid_sums v LEFT JOIN public.sponsorship_payments p ON p.id = v.source_id
    LEFT JOIN public.guest_supports g ON g.id = v.source_id WHERE v.source_id = _source;
  SELECT * INTO _m FROM public.money_issues WHERE kind = 'refund_twice' AND provider = _x.provider AND provider_payment_id = _x.ref FOR UPDATE;
  _over := COALESCE(_m.detail->'over', '{}');
  _new := (_over - _key) || CASE WHEN _amount > 0 THEN jsonb_build_object(_key, _amount) ELSE '{}' END;
  SELECT LEAST(COALESCE(sum(o.value::numeric), 0), _bank) INTO _sum FROM jsonb_each_text(_new) o;
  _was := CASE WHEN _over = '{}' THEN 0 ELSE _m.amount END;
  IF _new = _over AND _sum = _was THEN RETURN false; END IF;
  -- ما أغلقه مديرٌ يعود بزيادة، أو بمنازعةٍ جديدة ولو لم يزد: لها كسبٌ يُسجَّل.
  _up := _sum > _was OR (_new ? 'dispute' AND NOT _over ? 'dispute');
  -- وكسبٌ أعاده إلى ما سوّاه مديرٌ من قبل يُعيد إغلاقه كما كان.
  IF _m.status = 'open' AND _sum > 0 AND NOT _new ? 'dispute' AND _sum <= (_m.detail#>>'{closed,amount}')::numeric THEN _shut := _m.detail->'closed'; END IF;
  IF _m.id IS NULL THEN
    INSERT INTO public.money_issues (kind, sponsorship_id, orphan_id, amount, currency, provider, provider_payment_id, detail)
    VALUES ('refund_twice', _x.sponsorship_id, _x.orphan_id, _sum, _x.currency, _x.provider, _x.ref,
            jsonb_build_object('source', _x.kind, 'source_id', _source, 'month', to_char(_x.month, 'YYYY-MM'), 'over', _new));
  ELSE
    UPDATE public.money_issues
       SET detail = (detail || jsonb_build_object('over', _new)) #- CASE WHEN _sum = 0 THEN '{closed,amount}' WHEN _shut IS NOT NULL THEN '{closed}' ELSE '{}' END::text[],
           amount = CASE WHEN _sum > 0 THEN _sum ELSE amount END,
           status = CASE WHEN _sum = 0 OR _shut IS NOT NULL THEN 'resolved' WHEN _up THEN 'open' ELSE status END,
           resolved_at = CASE WHEN _sum = 0 THEN COALESCE(resolved_at, now()) WHEN _shut IS NOT NULL THEN (_shut->>'at')::timestamptz WHEN _up THEN NULL ELSE resolved_at END,
           resolved_by = CASE WHEN _sum = 0 THEN COALESCE(resolved_by, auth.uid()) WHEN _shut IS NOT NULL THEN (_shut->>'by')::uuid WHEN _up THEN NULL ELSE resolved_by END,
           resolution_note = CASE WHEN _sum = 0 THEN COALESCE(resolution_note, _note, 'كسبنا المنازعة') WHEN _shut IS NOT NULL THEN _shut->>'note' WHEN _up THEN NULL ELSE resolution_note END
     WHERE id = _m.id;
  END IF;
  RETURN true;
END $fn$;

-- أخرج إليه شيءٌ من بنكنا؟
CREATE FUNCTION public.bank_refunded(_source UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.bank_refunds b WHERE b.status = 'confirmed' AND COALESCE(b.payment_id, b.guest_support_id) = _source)
$fn$;
REVOKE ALL ON FUNCTION public.refund_twice_note(UUID, TEXT, NUMERIC, TEXT), public.bank_refunded(UUID) FROM PUBLIC, anon, authenticated;

-- ٦) الردّ بتحويلٍ بنكي ------------------------------------------------------------------------------------------
-- كلُّ وعدٍ قائم: دفعةً وصلت بتحويلٍ أو ببطاقة، أو شهرَ ضيفٍ ربطه بحسابه.
DROP FUNCTION public.bank_refund_target(UUID);
CREATE FUNCTION public.bank_refund_target(_issue UUID, OUT refusal JSONB, OUT source public.paid_sums, OUT due NUMERIC, OUT provider TEXT, OUT ref TEXT)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _id UUID;
BEGIN
  PERFORM public.transfer_need_admin();
  SELECT v.* INTO source FROM public.money_issues m JOIN public.paid_sums v ON v.source_id = (m.detail->>'source_id')::uuid
   WHERE m.id = _issue AND m.kind = 'refund_due'
     -- ما سُجّل خروجه يُحسم ولو أُغلق بندُه.
     AND (m.status = 'open' OR EXISTS (SELECT 1 FROM public.bank_refunds b WHERE b.status = 'recorded' AND COALESCE(b.payment_id, b.guest_support_id) = v.source_id));
  _id := source.source_id;
  IF _id IS NULL THEN refusal := public.transfer_no('not_found'); RETURN; END IF;
  IF public.transfer_owns_org(source.org_id) THEN refusal := public.transfer_no('person_is_org'); RETURN; END IF;
  PERFORM public.sponsorship_lock(source.sponsorship_id);
  PERFORM 1 FROM public.sponsorship_payments p WHERE p.id = _id FOR NO KEY UPDATE;
  PERFORM 1 FROM public.guest_supports g WHERE g.id = _id FOR NO KEY UPDATE;
  -- بعد القفل: رفعُ الحجز، وردٌّ أو منازعةٌ في اللحظة نفسها، يُرى هنا.
  SELECT v.* INTO source FROM public.paid_sums v WHERE v.source_id = _id;
  SELECT COALESCE(p.provider, g.provider, 'manual'), CASE WHEN p.provider = 'manual' THEN p.provider_ref ELSE COALESCE(p.provider_payment_id, p.provider_ref, g.provider_payment_id) END
    INTO provider, ref FROM (SELECT 1) q LEFT JOIN public.sponsorship_payments p ON p.id = _id LEFT JOIN public.guest_supports g ON g.id = _id;
  SELECT x.promised INTO due FROM public.payment_places(NULL, NULL, ARRAY[source.sponsorship_id]) x WHERE x.source_id = _id;
  IF COALESCE(due, 0) <= 0 AND NOT EXISTS (SELECT 1 FROM public.bank_refunds b WHERE b.status = 'recorded' AND COALESCE(b.payment_id, b.guest_support_id) = _id) THEN
    refusal := public.transfer_no('not_found');
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.bank_refund_target(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_bank_refund_context(_issue UUID)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _t RECORD; _x public.paid_sums;
BEGIN
  SELECT * INTO _t FROM public.bank_refund_target(_issue);
  IF _t.refusal IS NOT NULL THEN RETURN _t.refusal; END IF;
  _x := _t.source;
  -- `amount` ما بقي على ردّه الآن، و`recorded` ما خرج كما كُتب: يُؤكَّد بمعرّفه ومبلغه، لا بما بقي. و`by_provider` بابُه الأوّل لوحةُ
  -- المزوّد. و`total` مبلغُ التحويل كلِّه حين يردّ دفعاتٍ معاً: هو ما في كشف الحساب.
  RETURN jsonb_build_object('ok', true, 'amount', _t.due, 'currency', _x.currency, 'paid_reference', _t.ref, 'paid_on', _x.paid_on,
    'by_provider', _t.provider <> 'manual',
    'recorded', (SELECT jsonb_build_object('id', b.id, 'amount', b.amount, 'returned_on', b.returned_on, 'reference', b.bank_reference, 'note', b.note,
                        'mine', b.recorded_by = auth.uid(), 'payments', w.n, 'total', w.total)
                   FROM public.bank_refunds b
                   CROSS JOIN LATERAL (SELECT count(*) AS n, CASE WHEN count(DISTINCT o.currency) = 1 THEN sum(o.amount) END AS total FROM public.bank_refunds o
                                        WHERE o.status <> 'rejected' AND lower(o.bank_reference) = lower(b.bank_reference)) w
                  WHERE COALESCE(b.payment_id, b.guest_support_id) = _x.source_id AND b.status = 'recorded'));
END $fn$;

DROP INDEX public.ux_bank_refunds_reference;
CREATE INDEX idx_bank_refunds_reference ON public.bank_refunds (lower(bank_reference)) WHERE status <> 'rejected';

CREATE OR REPLACE FUNCTION public.admin_bank_refund_record(_issue UUID, _returned_on DATE, _reference TEXT, _note TEXT, _amount NUMERIC)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _t RECORD; _x public.paid_sums; _ref TEXT := btrim(COALESCE(_reference, '')); _id UUID;
BEGIN
  SELECT * INTO _t FROM public.bank_refund_target(_issue);
  IF _t.refusal IS NOT NULL THEN RETURN _t.refusal; END IF;
  _x := _t.source;
  IF NOT public.transfer_reason_ok(_note) THEN RETURN public.transfer_no('note_required'); END IF;
  IF length(_ref) NOT BETWEEN 3 AND 100 THEN RETURN public.transfer_no('bad_reference'); END IF;
  IF _returned_on IS NULL OR _returned_on > public.transfer_today() OR _returned_on < _x.paid_on THEN
    RETURN public.transfer_no('bad_date');
  END IF;
  IF EXISTS (SELECT 1 FROM public.bank_refunds WHERE COALESCE(payment_id, guest_support_id) = _x.source_id AND status = 'recorded') THEN
    RETURN public.transfer_no('already_recorded');
  END IF;
  -- ما يُقيَّد هو ما كتبه من سجّل، لا ما بقي: شاشةٌ فُتحت قبل أن يتغيّر لا تقيّد مبلغاً لم يره صاحبها.
  IF _amount IS NULL OR NOT public.transfer_money_ok(_amount) THEN RETURN public.transfer_no('bad_amount'); END IF;
  IF _amount > _t.due THEN RETURN public.transfer_no('over_due', jsonb_build_object('due', _t.due, 'currency', _x.currency)); END IF;
  -- مرجع ما وصل ليس مرجع ما خرج. وتحويلٌ واحد يردّ دفعات كافلٍ واحد في يومه، كلَّ دفعةٍ مرّة، ولا يردّ لغيره.
  PERFORM pg_advisory_xact_lock(hashtextextended('bank_refund_ref:' || lower(_ref), 11));
  IF lower(_ref) = lower(btrim(COALESCE(_t.ref, '')))
     OR EXISTS (SELECT 1 FROM public.bank_refunds b JOIN public.paid_sums v ON v.source_id = COALESCE(b.payment_id, b.guest_support_id)
                 WHERE lower(b.bank_reference) = lower(_ref) AND b.status <> 'rejected'
                   AND (v.sponsor_id IS DISTINCT FROM _x.sponsor_id OR v.source_id = _x.source_id OR b.returned_on <> _returned_on)) THEN
    RETURN public.transfer_no('reference_used');
  END IF;
  INSERT INTO public.bank_refunds (payment_id, guest_support_id, amount, currency, returned_on, bank_reference, note, recorded_by)
  VALUES (CASE _x.kind WHEN 'payment' THEN _x.source_id END, CASE _x.kind WHEN 'guest_support' THEN _x.source_id END,
          _amount, _x.currency, _returned_on, _ref, btrim(_note), auth.uid()) RETURNING id INTO _id;
  PERFORM public.write_audit('bank_refund.record', 'money_issue', _issue,
    jsonb_build_object('bank_refund', _id, 'payment', _x.source_id, 'amount', _amount, 'currency', _x.currency, 'reference', _ref, 'note', btrim(_note)));
  RETURN jsonb_build_object('ok', true);
END $fn$;

-- منازَعةٌ عادت كلُّها إلى صاحبها: لا كسبَ يعيدها، فيُغلق بندُها. وإن كان مفتوحاً (أو صفُّ الضيف، `_open`) وقد خرج منها شيءٌ مرّتين
-- انتقل موضعُ كسبها إلى بنده، ولو أغلقه مديرٌ من قبل: أغلقه لما خرج، لا للمنازعة.
CREATE FUNCTION public.dispute_returned(_source UUID, _open BOOLEAN DEFAULT false) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  WITH own AS (
    UPDATE public.money_issues m SET status = 'resolved', resolved_at = now(), resolution_note = 'رُدّت الدفعة كلُّها إلى صاحبها'
      FROM public.sponsorship_payments p
     WHERE p.id = _source AND p.status = 'refunded' AND m.kind = 'payment_disputed' AND m.status = 'open'
       AND m.provider = p.provider AND m.provider_payment_id IN (p.provider_payment_id, p.provider_ref) RETURNING m.id)
  UPDATE public.money_issues t SET status = 'open', resolved_at = NULL, resolved_by = NULL, resolution_note = NULL
   WHERE t.kind = 'refund_twice' AND t.status = 'resolved' AND t.detail->>'source_id' = _source::text AND public.twice_by_dispute(t)
     AND (_open OR EXISTS (SELECT 1 FROM own))
$fn$;
REVOKE ALL ON FUNCTION public.dispute_returned(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_bank_refund_decide(_issue UUID, _confirm BOOLEAN, _note TEXT, _refund UUID)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _t RECORD; _x public.paid_sums; _b public.bank_refunds; _now NUMERIC;
BEGIN
  SELECT * INTO _t FROM public.bank_refund_target(_issue);
  IF _t.refusal IS NOT NULL THEN RETURN _t.refusal; END IF;
  _x := _t.source;
  SELECT * INTO _b FROM public.bank_refunds WHERE COALESCE(payment_id, guest_support_id) = _x.source_id AND status = 'recorded' FOR UPDATE;
  IF NOT FOUND THEN RETURN public.transfer_no('not_recorded'); END IF;
  IF _b.id IS DISTINCT FROM _refund THEN RETURN public.transfer_no('stale_view'); END IF;
  IF _b.recorded_by = auth.uid() THEN RETURN public.transfer_no('same_person'); END IF;
  IF NOT public.transfer_reason_ok(_note) THEN RETURN public.transfer_no('note_required'); END IF;
  IF _confirm IS NULL THEN RETURN public.transfer_no('bad_decision'); END IF;
  UPDATE public.bank_refunds SET status = CASE WHEN _confirm THEN 'confirmed' ELSE 'rejected' END,
         decided_by = auth.uid(), decided_at = now(), decision_note = btrim(_note) WHERE id = _b.id;
  IF _confirm THEN
    -- ما سبقنا إليه المزوّد قبل أن يؤكَّد ليس ردّاً ثانياً يُقيَّد: هو ما خرج مرّتين.
    _now := LEAST(_b.amount, _x.paid - _x.refunded);
    -- خبرُه إلى صاحبه يسمّي طريقه (`refund_road`)، ومبلغَ التحويل كما يراه في كشفه ولو قُيّد منه أقلّ.
    PERFORM set_config('kahatayn.refund_by_bank', _b.amount::text, true);
    IF _now > 0 AND _x.kind = 'guest_support' THEN
      PERFORM public.mark_guest_payment(_x.source_id, 'refunded', _now, _t.ref, NULL, 'bank_refund:' || _b.id, _x.currency);
    ELSIF _now > 0 THEN
      INSERT INTO public.sponsorship_refund_events
        (kind, payment_id, sponsorship_id, sponsor_id, provider, payment_ref, provider_event_id, amount, currency, credit_note_no, recorded_by, note)
      SELECT 'refund', p.id, p.sponsorship_id, p.sponsor_id, 'manual', _b.bank_reference, 'bank_refund:' || _b.id,
             _now, _b.currency, public.sponsorship_credit_note_no(), _b.recorded_by, _b.note FROM public.sponsorship_payments p WHERE p.id = _x.source_id;
      -- ما أُنفق من الدفعة في سجلّ الدعم لم يُردّ: تبقى مدفوعةً بما رُدّ منها.
      UPDATE public.sponsorship_payments SET refunded_amount = refunded_amount + _now,
             status = CASE WHEN refunded_amount + _now >= amount THEN 'refunded' ELSE status END,
             status_before_dispute = CASE WHEN refunded_amount + _now >= amount THEN NULL ELSE status_before_dispute END WHERE id = _x.source_id;
    END IF;
    PERFORM set_config('kahatayn.refund_by_bank', '', true);
    -- ما سبقنا إليه المزوّد يُكتب ولو كانت منازَعة: كسبُها يحذف ما أخذته هي وحدها.
    PERFORM public.refund_twice_note(_x.source_id, 'bank:' || _b.id, _b.amount - _now);
    IF _x.state = 'disputed' THEN
      PERFORM public.refund_twice_note(_x.source_id, 'dispute', _x.paid);
      PERFORM public.dispute_returned(_x.source_id);
    END IF;
  END IF;
  PERFORM public.write_audit('bank_refund.' || CASE WHEN _confirm THEN 'confirm' ELSE 'reject' END, 'money_issue', _issue,
    jsonb_build_object('bank_refund', _b.id, 'payment', _x.source_id, 'amount', _b.amount, 'currency', _b.currency, 'note', btrim(_note)));
  RETURN jsonb_build_object('ok', true);
END $fn$;

CREATE OR REPLACE FUNCTION public.refund_being_recorded(_sponsorship UUID)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.bank_refunds b LEFT JOIN public.sponsorship_payments p ON p.id = b.payment_id
                   LEFT JOIN public.guest_supports g ON g.id = b.guest_support_id
                  WHERE b.status = 'recorded' AND _sponsorship IN (p.sponsorship_id, g.sponsorship_id))
$fn$;

DROP FUNCTION public.admin_money_issue_dispute_won(UUID, TEXT);
CREATE FUNCTION public.admin_money_issue_dispute_won(_issue UUID, _note TEXT, _view TEXT DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _m public.money_issues%ROWTYPE; _pay UUID; _n TEXT := btrim(COALESCE(_note, ''));
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  PERFORM public.sponsorship_lock((SELECT sponsorship_id FROM public.money_issues WHERE id = _issue));
  SELECT * INTO _m FROM public.money_issues WHERE id = _issue;
  IF _m.status = 'open' AND _view <> public.money_issue_view(_m) THEN RAISE EXCEPTION 'stale_view' USING ERRCODE = '22023'; END IF;
  IF _m.status IS DISTINCT FROM 'open' OR NOT (_m.kind = 'payment_disputed' OR public.twice_by_dispute(_m)) THEN
    RAISE EXCEPTION 'not_an_open_dispute' USING ERRCODE = '22023';
  END IF;
  _pay := NULLIF(COALESCE(_m.detail->>'payment_id', _m.detail->>'source_id'), '')::uuid;
  IF _m.kind = 'refund_twice' AND _m.detail->>'source' = 'guest_support' THEN
    IF length(_n) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'admin_money_issue_dispute_won: a note says what was done' USING ERRCODE = '22023'; END IF;
    PERFORM public.mark_guest_payment(_pay, 'dispute_won');
    -- ملاحظةُ المدير هي ما يُحفظ على «خرج مرّتين»، لا جملةٌ نكتبها باسمه.
    UPDATE public.money_issues SET resolution_note = _n
     WHERE kind = 'refund_twice' AND status = 'resolved' AND resolved_at = now() AND resolution_note = 'كسبنا المنازعة' AND detail->>'source_id' = _pay::text;
    PERFORM public.write_audit('guest_support.dispute_won', 'guest_support', _pay, jsonb_build_object('note', _n));
    RETURN jsonb_build_object('ok', true, 'status', 'refunded');
  END IF;
  IF _pay IS NULL THEN
    SELECT id INTO _pay FROM public.sponsorship_payments
     WHERE sponsorship_id = _m.sponsorship_id AND provider = _m.provider
       AND _m.provider_payment_id IN (provider_payment_id, provider_ref)
     ORDER BY created_at LIMIT 1;
  END IF;
  RETURN public.admin_sponsorship_dispute_won(_pay, _note);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_money_issue_dispute_won(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_money_issue_dispute_won(UUID, TEXT, TEXT) TO authenticated, service_role;

-- قرارُ المدير في صفّ الضيف يمسك الطفل ثم كفالته ثم الصفّ، كخبر المزوّد عنه: من بدأ بالصفّ عانقه.
DROP FUNCTION public.admin_guest_review_resolve(UUID, TEXT, TEXT);
CREATE FUNCTION public.admin_guest_review_resolve(_guest UUID, _action TEXT, _note TEXT, _view TEXT DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _n TEXT := btrim(COALESCE(_note, '')); _status TEXT; _now TEXT; _seen TIMESTAMPTZ;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'admin_only' USING ERRCODE = '42501'; END IF;
  IF _action NOT IN ('acknowledge', 'dispute_won') THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE = '22023'; END IF;
  IF length(_n) < 3 OR length(_n) > 1000 THEN
    RAISE EXCEPTION 'admin_guest_review_resolve: a note says what was done' USING ERRCODE = '22023';
  END IF;
  PERFORM public.guest_support_lock(_guest);
  SELECT g.status, public.guest_review_view(g), g.reviewed_at INTO _status, _now, _seen FROM public.guest_supports g WHERE g.id = _guest;
  IF NOT FOUND THEN RAISE EXCEPTION 'guest_not_found' USING ERRCODE = 'P0002'; END IF;
  -- وكسبُ منازعةٍ أقرّ مديرٌ آخر خسارتها قبله يُسجَّل: سقط الصفُّ من القائمة، ولا موضع بعده يُقال فيه.
  IF _view <> _now AND NOT (_action = 'dispute_won' AND _status = 'disputed' AND _seen IS NOT NULL) THEN RAISE EXCEPTION 'stale_view' USING ERRCODE = '22023'; END IF;
  IF _action = 'dispute_won' THEN
    IF _status <> 'disputed' THEN RAISE EXCEPTION 'not_disputed' USING ERRCODE = '22023'; END IF;
    PERFORM public.mark_guest_payment(_guest, 'dispute_won');
    -- ملاحظةُ المدير هي ما يُحفظ على «خرج مرّتين»، لا جملةٌ نكتبها باسمه.
    UPDATE public.money_issues SET resolution_note = _n
     WHERE kind = 'refund_twice' AND status = 'resolved' AND resolved_at = now() AND resolution_note = 'كسبنا المنازعة' AND detail->>'source_id' = _guest::text;
  END IF;
  UPDATE public.guest_supports
     SET reviewed_at = now(), reviewed_by = auth.uid(), review_note = _n
   WHERE id = _guest
  RETURNING status INTO _status;
  PERFORM public.write_audit('guest_support.reviewed', 'guest_support', _guest,
    jsonb_build_object('action', _action, 'status', _status, 'note', _n));
  RETURN jsonb_build_object('ok', true, 'status', _status);
END $fn$;
REVOKE ALL ON FUNCTION public.admin_guest_review_resolve(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_guest_review_resolve(UUID, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- مقاطعُ في دوالَّ طويلة: كلُّ مقطعٍ يُوجد مرّةً واحدة في تعريفها الحاليّ، وإلا تسقط الهجرة.
DO $patch$
DECLARE _r RECORD; _def TEXT;
BEGIN
  FOR _r IN SELECT * FROM (VALUES
    ('public.payment_places(text, uuid, uuid[], boolean, date)', 'LEFT JOIN public.bank_refunds br ON br.payment_id = x.source_id AND',
     'LEFT JOIN public.bank_refunds br ON COALESCE(br.payment_id, br.guest_support_id) = x.source_id AND'),
    ('public.admin_guest_review_queue()', $o$             'email_hint', CASE$o$, $n$             'view', public.guest_review_view(g),
             'email_hint', CASE$n$),
    ('public.transfer_lift_blocked(uuid, text)', 'WHERE b.payment_id = _source AND', 'WHERE COALESCE(b.payment_id, b.guest_support_id) = _source AND'),
    -- كسبُ منازعةٍ على دفعةٍ صارت مردودة: لا تعود الدفعة، وينقص ما خرج مرّتين.
    ('public.admin_sponsorship_dispute_won(uuid, text)',
     $o$  IF _p.status <> 'disputed' THEN RAISE EXCEPTION 'not_disputed' USING ERRCODE = '22023'; END IF;
  UPDATE public.sponsorship_payments
     SET status = COALESCE(status_before_dispute, 'paid'), status_before_dispute = NULL
   WHERE id = _payment;$o$,
     $n$  IF _p.status = 'disputed' THEN
    UPDATE public.sponsorship_payments
       SET status = COALESCE(status_before_dispute, 'paid'), status_before_dispute = NULL
     WHERE id = _payment;
    PERFORM public.refund_twice_note(_payment, 'dispute', NULL, _n);
  ELSIF _p.status <> 'refunded' OR NOT public.refund_twice_note(_payment, 'dispute', NULL, _n) THEN
    RAISE EXCEPTION 'not_disputed' USING ERRCODE = '22023';
  END IF;$n$),
    ('public.mark_provider_payment(uuid, text, text, text, text, numeric, text, text, text, timestamptz)',
     $o$    IF _p.status <> 'disputed' THEN
      RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'ignored');
    END IF;
    UPDATE public.sponsorship_payments
       SET status = COALESCE(status_before_dispute, 'paid'), status_before_dispute = NULL
     WHERE id = _p.id;$o$,
     $n$    IF _p.status <> 'disputed' AND NOT (_p.status = 'refunded' AND public.refund_twice_note(_p.id, 'dispute', NULL)) THEN
      RETURN jsonb_build_object('payments', 0, 'issues_resolved', 0, 'outcome', 'ignored');
    END IF;
    UPDATE public.sponsorship_payments
       SET status = COALESCE(status_before_dispute, 'paid'), status_before_dispute = NULL
     WHERE id = _p.id AND status = 'disputed';
    PERFORM public.refund_twice_note(_p.id, 'dispute', NULL);$n$),
    ('public.mark_provider_payment(uuid, text, text, text, text, numeric, text, text, text, timestamptz)',
     $o$    IF _p.status IN ('disputed', 'refunded') THEN
      RETURN$o$,
     $n$    IF _p.status IN ('disputed', 'refunded') THEN
      -- نازع ما رددناه إليه من بنكنا: خرج مرّتين. وخبرُه يُحفظ، فلا يعود به بعد كسبها.
      IF _p.status = 'refunded' AND public.refund_twice_note(_p.id, 'dispute', _p.amount) THEN
        INSERT INTO public.provider_refund_keys (provider, kind, refund_key, sponsorship_id)
        SELECT _provider, _status, _rid, _p.sponsorship_id WHERE _rid IS NOT NULL;
        INSERT INTO public.sponsorship_refund_events
          (kind, payment_id, sponsorship_id, sponsor_id, provider, payment_ref, provider_event_id, amount, currency)
        VALUES ('dispute', _p.id, _p.sponsorship_id, _p.sponsor_id, _provider, _ref, _ev, _p.amount, _p.currency);
      END IF;
      RETURN$n$),
    ('public.mark_provider_payment(uuid, text, text, text, text, numeric, text, text, text, timestamptz)',
     $o$'paid_since', CASE WHEN _since THEN true END)))
    ON CONFLICT (provider, provider_payment_id, kind) WHERE provider_payment_id IS NOT NULL DO NOTHING;
$o$,
     $n$'paid_since', CASE WHEN _since THEN true END)))
    -- ومنازعةٌ ثانية بعد أن كسبنا الأولى تعود ببندها.
    ON CONFLICT (provider, provider_payment_id, kind) WHERE provider_payment_id IS NOT NULL
      DO UPDATE SET status = 'open', resolved_at = NULL, resolved_by = NULL, resolution_note = NULL,
                    provider_event_id = EXCLUDED.provider_event_id, detail = EXCLUDED.detail;
    PERFORM public.refund_twice_note(_p.id, 'dispute', _p.amount);
$n$),
    ('public.mark_provider_payment(uuid, text, text, text, text, numeric, text, text, text, timestamptz)',
     $o$  IF _p.status = 'refunded' THEN
    RETURN$o$,
     $n$  IF _p.status = 'refunded' AND (_cur IS NULL OR _cur = upper(_p.currency) OR NOT public.bank_refunded(_p.id)) THEN
    PERFORM public.refund_twice_note(_p.id, COALESCE(_rid, 'evt:' || _ev, 'refund'), COALESCE(_amount, _p.amount));
    RETURN$n$),
    ('public.mark_provider_payment(uuid, text, text, text, text, numeric, text, text, text, timestamptz)',
     $o$  RETURN jsonb_build_object('payments', 1, 'issues_resolved', _issues,
    'outcome', CASE WHEN _full$o$,
     $n$  PERFORM public.refund_twice_note(_p.id, COALESCE(_rid, 'evt:' || _ev, 'refund'), COALESCE(_amount, _p.amount) - GREATEST(_back, 0)),
          public.dispute_returned(_p.id);
  RETURN jsonb_build_object('payments', 1, 'issues_resolved', _issues,
    'outcome', CASE WHEN _full$n$),
    ('public.mark_guest_payment(uuid, text, numeric, text, text, text, text, timestamptz)',
     $o$  _quiet BOOLEAN := false; _by UUID;
BEGIN
$o$,
     $n$  _quiet BOOLEAN := false; _by UUID; _paid NUMERIC;
BEGIN
  -- كسبُ منازعةٍ على شهرٍ رددناه كلَّه من بنكنا: لا يعود ولا يُراجَع، وينقص ما خرج مرّتين.
  IF _status = 'dispute_won' THEN
    PERFORM public.guest_support_lock(_guest);
    IF (SELECT status FROM public.guest_supports WHERE id = _guest) IN ('refunded', 'disputed') AND public.refund_twice_note(_guest, 'dispute', NULL)
       AND (SELECT status FROM public.guest_supports WHERE id = _guest) = 'refunded' THEN
      RETURN jsonb_build_object('outcome', 'applied', 'status', 'refunded', 'from', 'refunded');
    END IF;
  END IF;
$n$),
    ('public.mark_guest_payment(uuid, text, numeric, text, text, text, text, timestamptz)',
     $o$    IF _g.id IS NOT NULL AND _g.status <> 'refunded' THEN$o$, $n$    IF _g.id IS NOT NULL AND (_g.status <> 'refunded' OR public.bank_refunded(_guest)) THEN$n$),
    ('public.mark_guest_payment(uuid, text, numeric, text, text, text, text, timestamptz)',
     $o$  _r := public.mark_guest_payment_base(_guest, _status, _amount);
$o$,
     $n$  _r := public.mark_guest_payment_base(_guest, _status, _amount);
  IF _status IN ('refunded', 'disputed') AND public.bank_refunded(_guest) THEN
    _paid := COALESCE(_g.paid_amount, _g.amount);
    PERFORM public.refund_twice_note(_guest, CASE _status WHEN 'disputed' THEN 'dispute' ELSE COALESCE(_key, 'refund') END,
      CASE WHEN _status = 'disputed' THEN _paid
           ELSE COALESCE(_amount, _paid) - CASE _g.status WHEN 'refunded' THEN 0 ELSE GREATEST(_paid - _g.refunded_amount, 0) END END);
    PERFORM public.dispute_returned(_guest, _g.status = 'disputed' AND _g.reviewed_at IS NULL);
  END IF;
$n$)
  ) v(f, was, new) LOOP
    _def := pg_get_functiondef(_r.f::regprocedure);
    IF (length(_def) - length(replace(_def, _r.was, ''))) <> length(_r.was) THEN RAISE EXCEPTION 'refund_roads: fragment not found once in %: %', _r.f, left(_r.was, 60); END IF;
    EXECUTE replace(_def, _r.was, _r.new);
  END LOOP;
END $patch$;

-- ٧) بأيّ وقتٍ يُحكم على خصم -------------------------------------------------------------------------------------
-- ما أُرّخ من دقيقتين قبل ضغطة صاحبه «تابع» فصاعداً خُصم بموافقته: ساعة المزوّد لا تطابق ساعتنا. وما سبقها وقد طلبنا الإيقاف
-- خطأ، وصل خبرُه قبل الضغطة أو بعدها، أو بعد أن عاد خصمها، أو بعد نهايتها. وما سبق طلبَنا شهرٌ عاديّ. فراغ: لا إيقاف.
-- والضغطةُ أوّلُ ما لم يُرفض طلبُه رفضاً صريحاً (`pressed_at`): من ضاع جوابُها قد تكون وصلت، فلا تؤخّرها ضغطةٌ بعدها
-- (`resume_asked_at` آخرُها). و`wrong_before` ما بين طلبٍ سابق وضغطته حين يعود الحجز فيُطلب الإيقاف من جديد في الصفّ نفسه.
ALTER TABLE public.transfer_charge_stops ADD COLUMN pressed_at TIMESTAMPTZ, ADD COLUMN wrong_before TSTZMULTIRANGE NOT NULL DEFAULT '{}';
CREATE OR REPLACE FUNCTION public.charge_stop_verdict(_sponsorship UUID, _at TIMESTAMPTZ) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH t AS (SELECT r.*, LEAST(r.pressed_at, r.resume_asked_at) - interval '2 minutes' AS agreed FROM public.transfer_charge_stops r WHERE r.sponsorship_id = _sponsorship)
  -- إيقافٌ انقضى بعودة خصمها، أو بعودة حجزها، لا يقول إلا هذا: أوقع الخصم بين طلبه والضغطة؟
  SELECT CASE WHEN EXISTS (SELECT 1 FROM t WHERE _at <@ t.wrong_before OR (t.state = 'restarted' AND _at >= t.wrong_from AND _at < t.agreed)) THEN 'mistake'
    ELSE (SELECT CASE WHEN t.state IN ('released', 'ended') AND _at >= t.agreed THEN 'consented'
                      WHEN _at >= t.wrong_from THEN 'mistake'
                      WHEN t.state <> 'ended' THEN 'before' END
            FROM t JOIN public.sponsorships s ON s.id = t.sponsorship_id
           WHERE t.state <> 'restarted' AND (t.state <> 'ended' OR t.updated_at >= COALESCE(s.cancel_requested_at, s.ended_at))
           ORDER BY t.state = 'ended', t.created_at DESC, t.wrong_from DESC NULLS LAST LIMIT 1) END
$$;
DO $patch$
DECLARE _r RECORD; _def TEXT;
BEGIN
  FOR _r IN SELECT * FROM (VALUES
    ('public.charge_resume_begin(uuid, uuid)', 'SET resume_asked_at = now(),', 'SET resume_asked_at = now(), pressed_at = COALESCE(pressed_at, now()),'),
    ('public.mark_charge_pause_result(uuid, text, text, text)', 'SET unanswered = NULL, updated_at = now() WHERE id = _stop AND unanswered = _action;',
     'SET unanswered = NULL, updated_at = now(), pressed_at = CASE _action WHEN ''pause'' THEN pressed_at END WHERE id = _stop AND unanswered = _action;'),
    ('public.mark_charge_pause_result(uuid, text, text, text)', 'error = left(COALESCE(_error, _result), 500), updated_at = now(),',
     'error = left(COALESCE(_error, _result), 500), updated_at = now(), pressed_at = CASE WHEN _result = ''unsupported'' THEN NULLIF(pressed_at, resume_asked_at) ELSE pressed_at END,'),
    ('public.transfer_charge_stop_tick(integer)', 'resume_asked_at = NULL, unanswered = NULL,',
     $n$resume_asked_at = NULL, pressed_at = NULL, unanswered = NULL,
           wrong_before = CASE WHEN wrong_from < LEAST(pressed_at, resume_asked_at) - interval '2 minutes' THEN wrong_before + tstzmultirange(tstzrange(wrong_from, LEAST(pressed_at, resume_asked_at) - interval '2 minutes')) ELSE wrong_before END,$n$)
  ) v(f, was, new) LOOP
    _def := pg_get_functiondef(_r.f::regprocedure);
    IF (length(_def) - length(replace(_def, _r.was, ''))) <> length(_r.was) THEN RAISE EXCEPTION 'refund_roads: fragment not found once in %: %', _r.f, left(_r.was, 60); END IF;
    EXECUTE replace(_def, _r.was, _r.new);
  END LOOP;
END $patch$;
-- خصمٌ بالخطأ سبق ضغطته ووصل خبرُه بعدها يُردّ، ولا يقول شيئاً عن طلب العودة الذي ينتظر جوابه، ولا عن إيقافٍ جديد جاء بعده.
CREATE OR REPLACE FUNCTION public.charge_stop_mistake(_sponsorship UUID, _payment UUID) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _p public.sponsorship_payments;
BEGIN
  SELECT * INTO STRICT _p FROM public.sponsorship_payments WHERE id = _payment;
  PERFORM public.refund_due_open(_sponsorship, 'payment', _payment, true);
  IF EXISTS (SELECT 1 FROM public.transfer_charge_stops t WHERE t.sponsorship_id = _sponsorship AND t.state NOT IN ('restarted', 'ended')
              AND NOT (t.state = 'released' AND t.resume_asked_at IS NOT NULL) AND _p.paid_at >= t.wrong_from) THEN PERFORM public.charge_stop_resumed(_sponsorship); END IF;
  PERFORM public.charge_mistake_notice(_sponsorship, _p.amount, _p.currency, _p.paid_at, _p.period_start);
END $$;

-- ٨) ما بقي من دفعةٍ رُدّ بعضُها ----------------------------------------------------------------------------------
-- «دعمٌ قائم» ما لم نَعِد بردّه. والموعودُ بردّه قيد الردّ، بلا موعد. ولا يُقال شيءٌ عن باقي دفعةٍ منازَعة أو تنتظر المراجعة.
CREATE FUNCTION public.guest_returning(_guest UUID, _sponsorship UUID) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT CASE WHEN _sponsorship IS NULL THEN 0 ELSE
    COALESCE((SELECT x.promised FROM public.payment_places(NULL, NULL, ARRAY[_sponsorship]) x WHERE x.source_id = _guest), 0) END
$fn$;
CREATE FUNCTION public.guest_refund_rest(_g public.guest_supports, _lang TEXT) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT CASE WHEN _g.status NOT IN ('paid', 'claimed') OR _g.refunded_amount >= COALESCE(_g.paid_amount, _g.amount) THEN ''
              WHEN _lang = 'en' THEN
                CASE WHEN q.owed > 0 THEN ' ' || to_char(q.owed, 'FM999999990.00') || q.cur || ' is still being returned to you.' ELSE '' END
                || CASE WHEN q.kept > 0 THEN ' ' || to_char(q.kept, 'FM999999990.00') || q.cur || ' stays as active support.' ELSE '' END
              ELSE
                CASE WHEN q.owed > 0 THEN ' وما زال ' || to_char(q.owed, 'FM999999990.00') || q.cur || ' قيد الردّ إليك.' ELSE '' END
                || CASE WHEN q.kept > 0 THEN ' يبقى ' || to_char(q.kept, 'FM999999990.00') || q.cur || ' دعماً قائماً.' ELSE '' END END
    FROM (SELECT o.owed, COALESCE(_g.paid_amount, _g.amount) - _g.refunded_amount - o.owed AS kept, ' ' || COALESCE(_g.paid_currency, _g.currency) AS cur
            FROM (SELECT public.guest_returning(_g.id, _g.sponsorship_id) AS owed) o) q
$fn$;
-- بأيّ طريقٍ خرج ما يُخبَر به: من بنكنا، أو من المزوّد إلى الوسيلة التي دفع بها، أو بعضُه من هنا وبعضُه من هناك فيُسمّى ما خرج من
-- بنكنا. خبرُ الردّ الكامل يسمّي مجموعه (`_total`)، وخبرُ بعضه يسمّي ما رُدّ الآن وحده. ومكانُها بعد المبلغ الذي تصفه، قبل ما بقي.
CREATE FUNCTION public.refund_road(_source UUID, _total NUMERIC, _lang TEXT) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT CASE q.road
    WHEN 'bank' THEN CASE _lang WHEN 'en' THEN 'We sent it to you by bank transfer.' ELSE 'أرسلناه إليك بتحويلٍ بنكي.' END
    WHEN 'both' THEN replace(CASE _lang WHEN 'en' THEN 'We sent you {amount} by bank transfer. What the payment provider returned goes back to the way you paid, and when it arrives depends on the provider and the bank.'
                       ELSE 'أرسلنا إليك {amount} بتحويلٍ بنكي، وما ردّه مزوّد الدفع يعود إلى الوسيلة التي دُفع بها، بحسب المزوّد والمصرف.' END, '{amount}', q.sent)
    ELSE CASE _lang WHEN 'en' THEN 'When the money arrives depends on the payment provider and the bank.'
           ELSE 'يعود المبلغ إلى الوسيلة التي دُفع بها، بحسب مزوّد الدفع والمصرف.' END END
    FROM (SELECT CASE WHEN _total IS NULL THEN CASE WHEN current_setting('kahatayn.refund_by_bank', true) <> '' THEN 'bank' END
                      WHEN sum(b.amount) >= _total THEN 'bank' WHEN sum(b.amount) > 0 THEN 'both' END AS road,
                 to_char(sum(b.amount), 'FM999999990.00') || ' ' || min(b.currency) AS sent
            FROM public.bank_refunds b WHERE b.status = 'confirmed' AND COALESCE(b.payment_id, b.guest_support_id) = _source) q
$fn$;
REVOKE ALL ON FUNCTION public.guest_refund_rest(public.guest_supports, TEXT), public.guest_returning(UUID, UUID), public.refund_road(UUID, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;

DO $patch$
DECLARE _r RECORD; _def TEXT;
BEGIN
  FOR _r IN SELECT * FROM (VALUES
    ('public.account_refund_notice(public.guest_supports, numeric)', $o$ || COALESCE(_g.receipt_no, '') || '. '
$o$, $n$ || COALESCE(_g.receipt_no, '') || '. ' || public.refund_road(_g.id, CASE WHEN _full THEN _g.refunded_amount END, 'ar')
$n$),
    ('public.account_refund_notice(public.guest_supports, numeric)', $o$THEN 'رُدّ هذا الشهر وحده، وكفالتك باقية كما هي. '$o$, $n$THEN ' رُدّ هذا الشهر وحده، وكفالتك باقية كما هي.'$n$),
    ('public.account_refund_notice(public.guest_supports, numeric)', $o$THEN 'انتهى هذا الدعم' || public.no_more_charges(_g.sponsorship_id, ' ولن نحصّل عنه شيئاً') || '. '$o$,
     $n$THEN ' انتهى هذا الدعم' || public.no_more_charges(_g.sponsorship_id, ' ولن نحصّل عنه شيئاً') || '.'$n$),
    ('public.account_refund_notice(public.guest_supports, numeric)',
     $o$              WHEN _g.status IN ('claimed', 'paid') THEN
                'يبقى ' || to_char(COALESCE(_g.paid_amount, _g.amount) - _g.refunded_amount, 'FM999999990.00')
                   || ' ' || _cur || ' دعماً قائماً. '
              ELSE '' END
      || 'يعود المبلغ إلى الوسيلة التي دُفع بها، بحسب مزوّد الدفع والمصرف.'$o$,
     $n$              ELSE public.guest_refund_rest(_g, 'ar') END$n$),
    ('public.guest_refund_notice()', $o$'). يبقى ' || _left || ' دعماً قائماً. يصل المبلغ حسابك بحسب مزوّد الدفع ومصرفك.'$o$,
     $n$'). ' || public.refund_road(NEW.id, NULL, 'ar') || public.guest_refund_rest(NEW, 'ar')$n$),
    ('public.guest_refund_notice()', $o$'). ' || _left || ' stays as active support. The money reaches your account on your payment provider''s and bank''s timing.'$o$,
     $n$'). ' || public.refund_road(NEW.id, NULL, 'en') || public.guest_refund_rest(NEW, 'en')$n$),
    ('public.guest_refund_notice()', $o$'). ' || CASE WHEN public.guest_sponsorship_continues(NEW.sponsorship_id) THEN 'رُدّ$o$,
     $n$'). ' || public.refund_road(NEW.id, NEW.refunded_amount, 'ar') || ' ' || CASE WHEN public.guest_sponsorship_continues(NEW.sponsorship_id) THEN 'رُدّ$n$),
    ('public.guest_refund_notice()', $o$'). ' || CASE WHEN public.guest_sponsorship_continues(NEW.sponsorship_id) THEN 'Only$o$,
     $n$'). ' || public.refund_road(NEW.id, NEW.refunded_amount, 'en') || ' ' || CASE WHEN public.guest_sponsorship_continues(NEW.sponsorship_id) THEN 'Only$n$),
    ('public.guest_refund_notice()', $o$'.' END || ' يصل المبلغ حسابك بحسب مزوّد الدفع ومصرفك.'$o$, $n$'.' END$n$),
    ('public.guest_refund_notice()', $o$'.' END || ' The money reaches your account on your payment provider''s and bank''s timing.'$o$, $n$'.' END$n$),
    ('public.sponsorship_refund_notice()', $o$  IF _back <= 0 AND NOT _full THEN RETURN NEW; END IF;
$o$, $n$  IF _back <= 0 AND NOT _full THEN RETURN NEW; END IF;
  _back := GREATEST(_back, NULLIF(current_setting('kahatayn.refund_by_bank', true), '')::numeric);
$n$),
    ('public.sponsorship_refund_notice()', $o$      || CASE WHEN _cn IS NOT NULL THEN '. رقم$o$,
     $n$      || CASE WHEN current_setting('kahatayn.refund_by_bank', true) <> '' THEN '. ' || rtrim(public.refund_road(NEW.id, NULL, 'ar'), '.') ELSE '' END
      || CASE WHEN _cn IS NOT NULL THEN '. رقم$n$),
    ('public.guest_refund_notice()', $o$    _left := to_char(COALESCE(NEW.paid_amount, NEW.amount) - NEW.refunded_amount, 'FM999999990.00')
             || ' ' || _cur;
$o$, ''),
    ('public.guest_refund_notice()', $o$_back TEXT; _left TEXT; _ar TEXT;$o$, $n$_back TEXT; _ar TEXT;$n$),
    -- صفحة الإيصال تقول الجملة نفسها.
    ('public.public_guest_receipt(uuid, text)', $o$    'refunded_amount', _g.refunded_amount,$o$,
     $n$    'refunded_amount', _g.refunded_amount, 'returning_amount', public.guest_returning(_g.id, _g.sponsorship_id),$n$)
  ) v(f, was, new) LOOP
    _def := pg_get_functiondef(_r.f::regprocedure);
    IF (length(_def) - length(replace(_def, _r.was, ''))) <> length(_r.was) THEN RAISE EXCEPTION 'refund_roads: fragment not found once in %: %', _r.f, left(_r.was, 60); END IF;
    EXECUTE replace(_def, _r.was, _r.new);
  END LOOP;
END $patch$;

-- ٩) سببُ المراجعة رمزٌ مكتوبٌ بحروفه ----------------------------------------------------------------------------
-- لا يُركَّب من الحال: كان كسبُ منازعةٍ يكتب رمزاً لا كلام له، فتعرضه الشاشة كما هو. وكلُّ رمزٍ يُعدّه فحصُه
-- (guest-checkout-verification) وله كلامُه في `GuestReviewPanel`.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.mark_guest_payment(uuid, text, numeric, text, text, text, text, timestamptz)'::regprocedure);
        _was TEXT := $o$'first_payment_' || _status || '_after_claim'$o$;
BEGIN
  IF (length(_def) - length(replace(_def, _was, ''))) <> length(_was) THEN RAISE EXCEPTION 'refund_roads: fragment not found once in mark_guest_payment: review reason'; END IF;
  EXECUTE replace(_def, _was, $n$CASE _status WHEN 'refunded' THEN 'first_payment_refunded_after_claim' WHEN 'disputed' THEN 'first_payment_disputed_after_claim' END$n$);
END $patch$;

-- ١٠) المبلغُ على بطاقة وعد الردّ -------------------------------------------------------------------------------
-- «المحجوز» يقول كم وُعد بردّه الآن، من المكان نفسه الذي يقول ما يُفعل به.
DROP FUNCTION public.refund_ways(UUID);
CREATE FUNCTION public.refund_ways(_exclusion UUID DEFAULT NULL)
RETURNS TABLE (id UUID, way TEXT, amount NUMERIC, currency TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH e AS MATERIALIZED (
    SELECT e.id, e.mistake, v.source_id, v.sponsorship_id FROM public.transfer_exclusions e
      JOIN public.paid_sums v ON v.source_id = COALESCE(e.payment_id, e.guest_support_id)
     WHERE e.reason = 'refund_due' AND e.lifted_at IS NULL AND (_exclusion IS NULL OR e.id = _exclusion))
  SELECT e.id, CASE WHEN x.state = 'disputed' THEN 'refund_disputed' WHEN e.mistake THEN 'refund_only'
                    WHEN public.refund_being_recorded(e.sponsorship_id) THEN 'refund_recorded'
                    WHEN e.sponsorship_id IN (SELECT a.sponsorship_id FROM public.refund_asked_again a) THEN 'already_asked'
                    WHEN x.promised > 0 AND NOT x.outside THEN 'ask' ELSE 'refund_only' END,
         NULLIF(x.promised, 0), x.currency
    FROM e JOIN public.payment_places(NULL, NULL, ARRAY(SELECT e.sponsorship_id FROM e)) x ON x.source_id = e.source_id
$fn$;
REVOKE ALL ON FUNCTION public.refund_ways(UUID) FROM PUBLIC, anon, authenticated;

DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.admin_transfer_exclusions(text)'::regprocedure); _was TEXT := $o$      'way', w.way)$o$;
BEGIN
  IF (length(_def) - length(replace(_def, _was, ''))) <> length(_was) THEN RAISE EXCEPTION 'refund_roads: fragment not found once in admin_transfer_exclusions'; END IF;
  EXECUTE replace(_def, _was, $n$      'way', w.way, 'amount', w.amount, 'currency', w.currency)$n$);
END $patch$;

-- ١١) سؤالُ الشهر المحتجز وما خرج في تحويل ----------------------------------------------------------------------
-- كان البند يبقى بمبلغه بعد أن يخرج المال في تحويل، ولا يجد من يفتحه شيئاً ينتظر قراراً: يُسأل عنه لحظة خروجه، مرّةً لأطفاله كلّهم.
DO $patch$
DECLARE _def TEXT := pg_get_functiondef('public.transfer_batch_record(uuid,text,numeric,date,text)'::regprocedure);
        _was TEXT := $o$  SELECT count(*) INTO _c FROM public.transfer_corrections(_batch);$o$;
BEGIN
  IF (length(_def) - length(replace(_def, _was, ''))) <> length(_was) THEN RAISE EXCEPTION 'refund_roads: fragment not found once in transfer_batch_record'; END IF;
  EXECUTE replace(_def, _was, $n$  PERFORM public.charge_hold_touch(ARRAY(SELECT DISTINCT l.sponsorship_id FROM public.transfer_batch_lines l WHERE l.batch_id = _batch));
$n$ || _was);
END $patch$;
