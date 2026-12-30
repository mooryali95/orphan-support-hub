-- =====================================================================
-- حجزُ الحماية بلا تجميدٍ لا يردّ ماله إلا مسؤول الحماية، ودليلُ الأطفال لا يرسل جهة الطفل
-- =====================================================================
-- ١) كان `charge_hold_needs_officer` يسأل عن تجميد الملفّ وحده. وحجزُ المراجعة أو الحماية (`transfer_exclusions`) على الطفل أو
--    جهته أو دفعته أو شهر ضيفه يحجز المال كالتجميد، ولا يرفعه إلا المسؤول، لكنّ مديراً عادياً كان يردّ ماله بعد شهرٍ وينهي
--    الكفالة. صار `sponsorship_holds` نفسه يقول أيُّ حجزٍ للمسؤول، فلا يُحسب نطاقُ الحجز في موضعين. والمراجعة والحماية سواءٌ في
--    الجواب. ومن غادر طفلها أو انتهت كفالتها يبقى حكمها كما كان: لا شيء يُنهى، والمال يعود إلى صاحبه.
-- ٢) `list_orphan_cards` كانت ترسل `org_id` للزائر عن كلّ طفلٍ حشدُه واسع، ولا تعرضه شاشة.
-- لا يتغيّر صفٌّ ولا مبلغ. الرجوع: هجرةٌ تعيد `charge_hold_needs_officer` من 20261230300000 و`list_orphan_cards` من
-- 20261230301000، والعمودُ الزائد في `sponsorship_holds` لا يقرؤه غيرها فيبقى.

CREATE OR REPLACE VIEW public.sponsorship_holds WITH (security_invoker = true) AS
  SELECT s.id AS sponsorship_id, f.frozen_at AS at, f.reason_code <> 'documents' AS officer
    FROM public.orphan_freezes f JOIN public.sponsorships s ON s.orphan_id = f.orphan_id
  UNION ALL
  SELECT s.id, e.created_at, e.reason IN ('review', 'safeguarding') FROM public.transfer_exclusions e JOIN public.sponsorships s ON s.orphan_id = e.orphan_id
   WHERE e.lifted_at IS NULL AND e.reason <> 'refund_due'
  UNION ALL
  SELECT s.id, e.created_at, e.reason IN ('review', 'safeguarding') FROM public.transfer_exclusions e JOIN public.orphans o ON o.org_id = e.org_id
    JOIN public.sponsorships s ON s.orphan_id = o.id
   WHERE e.lifted_at IS NULL AND e.reason <> 'refund_due'
  UNION ALL
  SELECT p.sponsorship_id, e.created_at, e.reason IN ('review', 'safeguarding') FROM public.transfer_exclusions e JOIN public.sponsorship_payments p ON p.id = e.payment_id
   WHERE e.lifted_at IS NULL AND e.reason <> 'refund_due' AND p.status = 'paid'
  UNION ALL
  SELECT g.sponsorship_id, e.created_at, e.reason IN ('review', 'safeguarding') FROM public.transfer_exclusions e JOIN public.guest_supports g ON g.id = e.guest_support_id
   WHERE e.lifted_at IS NULL AND e.reason <> 'refund_due' AND g.status = 'claimed' AND g.sponsorship_id IS NOT NULL;
REVOKE ALL ON public.sponsorship_holds FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.charge_hold_needs_officer(_sponsorship UUID) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT public.cc_is_safeguarding_officer()
     AND NOT EXISTS (SELECT 1 FROM public.sponsorship_over v WHERE v.sponsorship_id = _sponsorship)
     AND EXISTS (SELECT 1 FROM public.sponsorship_holds h WHERE h.sponsorship_id = _sponsorship AND h.officer)
$$;

-- يُعدَّل هذا السطر وحده، ويسقط الإصدار إن لم يجد النصّ الذي يعرفه.
DO $do$
DECLARE _fn REGPROCEDURE := 'public.list_orphan_cards(text,text,text,text,text,text,boolean,text,text,integer,integer,uuid)'::regprocedure;
        _was TEXT := $q$           /* والجهة كالمنطقة: في حشدٍ صغير تدلّ مدينتها المعلنة على الطفل. */
           o.status, CASE WHEN cs.safe THEN o.org_id END AS org_id,$q$;
        _now TEXT := $q$           /* والجهة لا تُرسل في الدليل، ولو كان الحشد واسعاً. */
           o.status,$q$;
        _def TEXT := pg_get_functiondef(_fn); _n INT;
BEGIN
  _n := (length(_def) - length(replace(_def, _was, ''))) / length(_was);
  IF _n <> 1 THEN RAISE EXCEPTION '% changed: edit org_id by hand (found % times, expected 1)', _fn, _n; END IF;
  EXECUTE replace(_def, _was, _now);
END $do$;
