-- =====================================================================
-- رفع قفل الدفع وقفل البريد وإعادتهما، بعينين ومع تدقيق
-- =====================================================================
-- `payments_on_hold` و`email_on_hold` كانا يُرفعان بتعديلٍ مباشر في القاعدة.
-- الآن:
--  * الرفع طلبٌ من مشرف (`admin_hold_request_lift`) ثم اعتمادٌ من مشرفٍ آخر
--    (`admin_hold_approve_lift`)، كنشر طرق الدفع. سببٌ مطلوب في الحالين.
--  * إعادة القفل (أمان) فورية من مشرفٍ واحد (`admin_hold_reapply`)، وتسحب أيّ
--    طلب رفعٍ معلّق لذلك القفل.
--  * يسحب صاحب الطلب أو أيّ مشرفٍ طلباً معلّقاً (`admin_hold_withdraw`).
--  * كلّ حركةٍ في `platform_hold_audit`، وهو للإضافة وحدها.
-- كلّ دالّةٍ تفحص `is_admin()` في SQL، ولا يصل العميل إلى الجدولين مباشرة.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.platform_hold_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hold TEXT NOT NULL CHECK (hold IN ('payments', 'email')),
  reason TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 500),
  requested_by UUID NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'withdrawn')),
  decided_by UUID,
  decided_at TIMESTAMPTZ,
  decision_reason TEXT
);
-- طلبٌ معلّقٌ واحد لكلّ قفل.
CREATE UNIQUE INDEX IF NOT EXISTS platform_hold_requests_one_pending
  ON public.platform_hold_requests (hold) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS public.platform_hold_audit (
  id BIGSERIAL PRIMARY KEY,
  hold TEXT NOT NULL CHECK (hold IN ('payments', 'email')),
  action TEXT NOT NULL CHECK (action IN ('request_lift', 'approve_lift', 'reapply', 'withdraw')),
  actor UUID NOT NULL,
  reason TEXT NOT NULL,
  request_id UUID REFERENCES public.platform_hold_requests (id),
  on_hold_after BOOLEAN NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.platform_hold_audit_append_only()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'append_only';
END $$;
DROP TRIGGER IF EXISTS platform_hold_audit_no_change ON public.platform_hold_audit;
CREATE TRIGGER platform_hold_audit_no_change
  BEFORE UPDATE OR DELETE ON public.platform_hold_audit
  FOR EACH ROW EXECUTE FUNCTION public.platform_hold_audit_append_only();

ALTER TABLE public.platform_hold_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_hold_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_hold_requests, public.platform_hold_audit FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.platform_hold_requests, public.platform_hold_audit TO service_role;
GRANT USAGE ON SEQUENCE public.platform_hold_audit_id_seq TO service_role;

-- قيمة القفل الآن.
CREATE OR REPLACE FUNCTION public.platform_hold_value(_hold TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE _hold WHEN 'payments' THEN payments_on_hold WHEN 'email' THEN email_on_hold END
  FROM public.platform_settings WHERE id;
$$;
REVOKE ALL ON FUNCTION public.platform_hold_value(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.platform_hold_set(_hold TEXT, _on BOOLEAN, _reason TEXT)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _hold = 'payments' THEN
    UPDATE public.platform_settings
       SET payments_on_hold = _on,
           payments_hold_reason = CASE WHEN _on THEN _reason ELSE NULL END,
           payments_hold_since = CASE WHEN _on THEN now() ELSE NULL END
     WHERE id;
  ELSE
    UPDATE public.platform_settings SET email_on_hold = _on WHERE id;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.platform_hold_set(TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_hold_request_lift(_hold TEXT, _reason TEXT)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id UUID;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _hold NOT IN ('payments', 'email') THEN RETURN jsonb_build_object('ok', false, 'code', 'bad_hold'); END IF;
  IF length(btrim(coalesce(_reason, ''))) < 5 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  IF public.platform_hold_value(_hold) IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_lifted');
  END IF;
  IF EXISTS (SELECT 1 FROM public.platform_hold_requests WHERE hold = _hold AND status = 'pending') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_pending');
  END IF;
  INSERT INTO public.platform_hold_requests (hold, reason, requested_by)
  VALUES (_hold, btrim(_reason), auth.uid()) RETURNING id INTO _id;
  INSERT INTO public.platform_hold_audit (hold, action, actor, reason, request_id, on_hold_after)
  VALUES (_hold, 'request_lift', auth.uid(), btrim(_reason), _id, true);
  RETURN jsonb_build_object('ok', true, 'request_id', _id);
END $$;

CREATE OR REPLACE FUNCTION public.admin_hold_approve_lift(_request UUID, _reason TEXT)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r public.platform_hold_requests;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF length(btrim(coalesce(_reason, ''))) < 5 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  SELECT * INTO _r FROM public.platform_hold_requests WHERE id = _request FOR UPDATE;
  IF NOT FOUND OR _r.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_pending');
  END IF;
  IF _r.requested_by = auth.uid() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'same_admin');
  END IF;
  UPDATE public.platform_hold_requests
     SET status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_reason = btrim(_reason)
   WHERE id = _r.id;
  PERFORM public.platform_hold_set(_r.hold, false, NULL);
  INSERT INTO public.platform_hold_audit (hold, action, actor, reason, request_id, on_hold_after)
  VALUES (_r.hold, 'approve_lift', auth.uid(), btrim(_reason), _r.id, false);
  RETURN jsonb_build_object('ok', true, 'hold', _r.hold);
END $$;

CREATE OR REPLACE FUNCTION public.admin_hold_reapply(_hold TEXT, _reason TEXT)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _req UUID;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _hold NOT IN ('payments', 'email') THEN RETURN jsonb_build_object('ok', false, 'code', 'bad_hold'); END IF;
  IF length(btrim(coalesce(_reason, ''))) < 5 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  -- إعادة القفل تسحب أيّ طلب رفعٍ معلّق، فلا يُعتمد بعدها طلبٌ قديم.
  UPDATE public.platform_hold_requests
     SET status = 'withdrawn', decided_by = auth.uid(), decided_at = now(), decision_reason = btrim(_reason)
   WHERE hold = _hold AND status = 'pending'
   RETURNING id INTO _req;
  PERFORM public.platform_hold_set(_hold, true, btrim(_reason));
  INSERT INTO public.platform_hold_audit (hold, action, actor, reason, request_id, on_hold_after)
  VALUES (_hold, 'reapply', auth.uid(), btrim(_reason), _req, true);
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE OR REPLACE FUNCTION public.admin_hold_withdraw(_request UUID, _reason TEXT)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _r public.platform_hold_requests;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF length(btrim(coalesce(_reason, ''))) < 5 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'reason_required');
  END IF;
  SELECT * INTO _r FROM public.platform_hold_requests WHERE id = _request FOR UPDATE;
  IF NOT FOUND OR _r.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_pending');
  END IF;
  UPDATE public.platform_hold_requests
     SET status = 'withdrawn', decided_by = auth.uid(), decided_at = now(), decision_reason = btrim(_reason)
   WHERE id = _r.id;
  INSERT INTO public.platform_hold_audit (hold, action, actor, reason, request_id, on_hold_after)
  VALUES (_r.hold, 'withdraw', auth.uid(), btrim(_reason), _r.id, public.platform_hold_value(_r.hold));
  RETURN jsonb_build_object('ok', true);
END $$;

-- حال القفلين والطلبات المعلّقة وآخر الحركات، للإدارة وحدها.
CREATE OR REPLACE FUNCTION public.admin_hold_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'payments_on_hold', public.platform_hold_value('payments'),
    'email_on_hold', public.platform_hold_value('email'),
    'me', auth.uid(),
    'pending', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'hold', hold, 'reason', reason,
               'requested_by', requested_by, 'requested_at', requested_at) ORDER BY requested_at)
      FROM public.platform_hold_requests WHERE status = 'pending'), '[]'::jsonb),
    'recent', COALESCE((
      SELECT jsonb_agg(a ORDER BY a.at DESC) FROM (
        SELECT hold, action, actor, reason, on_hold_after, at
        FROM public.platform_hold_audit ORDER BY at DESC, id DESC LIMIT 10) a), '[]'::jsonb)
  );
END $$;

REVOKE ALL ON FUNCTION public.admin_hold_request_lift(TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_hold_approve_lift(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_hold_reapply(TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_hold_withdraw(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_hold_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_hold_request_lift(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_hold_approve_lift(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_hold_reapply(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_hold_withdraw(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_hold_overview() TO authenticated;
