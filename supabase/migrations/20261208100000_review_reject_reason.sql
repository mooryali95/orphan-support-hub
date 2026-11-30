-- =====================================================================
-- طابور المراجعة: رفضٌ بسببٍ إلزامي
-- ---------------------------------------------------------------------
-- الرفض إبقاءٌ للقيمة الحالية عبر admin_conflict_resolve نفسها (choice = keep)،
-- فلا بابٌ ثانٍ يكتب الحقول. يزيد هذا الباب أمرين: سببٌ مكتوب يُحفظ في السجلّ،
-- وقاعدة العينين على الرفض أيضاً: من رفع قيمةً مطروحة في البند لا يرفضها بنفسه،
-- ولا استثناء للإدارة. النطاق قبل الحالة كما في الباب الأصلي.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.admin_conflict_reject(_id uuid, _reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _d public.data_conflicts; _r TEXT := NULLIF(btrim(COALESCE(_reason, '')), ''); _res JSONB;
BEGIN
  SELECT * INTO _d FROM public.data_conflicts WHERE id = _id FOR UPDATE;
  IF NOT public.country_can((SELECT country_code FROM public.orphans WHERE id = _d.orphan_id), 'approve') THEN
    RAISE EXCEPTION 'country_forbidden' USING ERRCODE = '42501';
  END IF;
  IF _d.id IS NULL OR _d.status <> 'open' THEN RETURN jsonb_build_object('ok', false, 'code', 'conflict_closed'); END IF;
  IF _r IS NULL OR char_length(_r) < 5 OR char_length(_r) > 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  IF EXISTS (SELECT 1 FROM public.orphan_field_history h
              WHERE h.orphan_id = _d.orphan_id AND h.field = _d.field AND h.received_by = auth.uid()
                AND h.value IN (_d.proposed_value, _d.wamy_value, _d.office_value)) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'four_eyes_required');
  END IF;
  _res := public.admin_conflict_resolve(_id, 'keep', NULL);
  IF COALESCE((_res->>'ok')::boolean, false) THEN
    INSERT INTO public.audit_log (actor_id, action, entity, entity_id, meta)
    VALUES (auth.uid(), 'golden_conflict_reject', 'orphans', _d.orphan_id,
            jsonb_build_object('conflict', _id, 'field', _d.field, 'risk', _d.risk, 'reason', _r));
  END IF;
  RETURN _res;
END $function$;

REVOKE ALL ON FUNCTION public.admin_conflict_reject(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_conflict_reject(uuid, text) TO authenticated;
