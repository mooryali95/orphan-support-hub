-- =====================================================================
-- طرق الردّ والمنازعة وبنود المال
-- =====================================================================
-- الهجرات حتى 20261230301000 مطبَّقة على القاعدة الحيّة ولا تُعدَّل: ما يُصلَح منها يُكتب هنا. وما لا تملكه هذه الهجرة يُبدَّل فيه مقطعٌ
-- واحد من تعريفه الحاليّ، وتسقط إن لم تجده مرّةً واحدة.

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
