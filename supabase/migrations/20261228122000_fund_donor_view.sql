-- =====================================================================
-- ما يراه المتبرّع من التخصيص (قرار المالك، 8 ديسمبر 2026، docs/design/fund-levels.ar.md):
--   لا يُعرض للمتبرّع الوصف الحرّ للتخصيص ولا المكان الحرّ من الكشف، بل المكان من السجلّ:
--   اسم المكتب من صفّ المكتب، وإلّا المنطقة المسجّلة من مصدر الدعم، وإلّا اسم الدولة برمزها.
--   يشمل ذلك `my_fund_allocations` وإشعار أوّل صرف (`fund_first:<kind>:<id>`).
--   واجهات الإدارة تبقى بالوصف والمكان كما سُجّلا. الضيف قبل الربط لا يُراسَل،
--   والاستيراد يبقى لفريق الدولة الرافع لأنّ الاعتماد لمشرفٍ آخر (بلا تغيير هنا).
-- =====================================================================

CREATE OR REPLACE FUNCTION public.fund_allocation_donor_place(_office UUID, _region TEXT, _country TEXT)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE(
    (SELECT f.name FROM public.offices f WHERE f.id = _office),
    NULLIF(btrim(COALESCE(_region, '')), ''),
    (SELECT c.name_ar FROM public.countries c WHERE c.code = _country),
    _country);
$fn$;
REVOKE ALL ON FUNCTION public.fund_allocation_donor_place(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.my_fund_allocations()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _uid UUID := auth.uid();
BEGIN
  IF _uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'not_found'); END IF;
  RETURN jsonb_build_object('ok', true, 'items', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', a.id, 'source_kind', a.source_kind, 'source_id', a.source_id,
      'support_kind', src.support_kind, 'level', a.fund_level,
      'country', a.country_code, 'region', a.region,
      'office', (SELECT f.name FROM public.offices f WHERE f.id = a.office_id),
      'place', public.fund_allocation_donor_place(a.office_id, a.region, a.country_code),
      'method', a.method,
      'amount', a.amount, 'currency', a.currency, 'spent_on', a.spent_on)
      ORDER BY a.spent_on DESC, a.recorded_at DESC)
    FROM public.fund_allocations a
    JOIN (SELECT 'pledge'::text AS k, p.id, p.kind AS support_kind FROM public.support_pledges p
           WHERE p.supporter_id = _uid
          UNION ALL
          SELECT 'guest_support', g.id, g.support_kind FROM public.guest_supports g WHERE g.claimed_by = _uid
          UNION ALL
          SELECT 'sponsorship', s.id, 'sponsorship' FROM public.sponsorships s WHERE s.sponsor_id = _uid) src
      ON src.k = a.source_kind AND src.id = a.source_id
   WHERE a.voided_at IS NULL AND a.status = 'approved'), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.my_fund_allocations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_fund_allocations() TO authenticated;

-- ── إشعار أوّل تخصيصٍ معتمدٍ من كلّ دعم ─────────────────────────────
CREATE OR REPLACE FUNCTION public.fund_allocation_notify_first()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE _uid UUID; _contact UUID; _method TEXT;
BEGIN
  IF NEW.source_kind = 'pledge' THEN
    SELECT supporter_id INTO _uid FROM public.support_pledges WHERE id = NEW.source_id;
  ELSIF NEW.source_kind = 'sponsorship' THEN
    SELECT sponsor_id INTO _uid FROM public.sponsorships WHERE id = NEW.source_id;
  ELSE
    -- الضيف قبل الربط: لا مسار ضيفٍ مسمّى لهذا، فلا رسالة. بعد الربط يُراسَل حسابه.
    SELECT claimed_by INTO _uid FROM public.guest_supports WHERE id = NEW.source_id;
  END IF;
  IF _uid IS NULL THEN RETURN NEW; END IF;
  _contact := public.cc_member_contact(_uid);
  IF _contact IS NULL THEN RETURN NEW; END IF;
  _method := CASE NEW.method WHEN 'cash_transfer' THEN 'تحويل نقديّ' WHEN 'in_kind' THEN 'عينيّ'
    WHEN 'training' THEN 'تدريب' WHEN 'school_fees' THEN 'رسوم مدرسية' WHEN 'health' THEN 'صحّة'
    WHEN 'service' THEN 'خدمة' WHEN 'operating_costs' THEN 'تكاليف التشغيل' ELSE 'أخرى' END;
  BEGIN
    PERFORM public.cc_enqueue(_contact, 'impact', 'other'::public.notification_kind,
      'صُرف من دعمك',
      format('صُرف %s %s في %s (%s). التفصيل في «أثري».',
             trim_scale(NEW.amount)::text, NEW.currency,
             public.fund_allocation_donor_place(NEW.office_id, NEW.region, NEW.country_code), _method),
      '/dashboard', 'fund_allocation_first', NEW.id, 'email', 'anonymous', NULL,
      'fund_first:' || NEW.source_kind || ':' || NEW.source_id);
  EXCEPTION WHEN SQLSTATE 'P0002' OR SQLSTATE '22023' OR SQLSTATE '42501' THEN NULL;
  END;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.fund_allocation_notify_first() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_fund_allocation_notify_first ON public.fund_allocations;
CREATE TRIGGER trg_fund_allocation_notify_first AFTER UPDATE OF status ON public.fund_allocations
  FOR EACH ROW WHEN (OLD.status = 'draft' AND NEW.status = 'approved' AND NEW.voided_at IS NULL)
  EXECUTE FUNCTION public.fund_allocation_notify_first();
