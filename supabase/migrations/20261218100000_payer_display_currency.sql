-- =====================================================================
-- عملة العرض تتبع بلد الكافل (docs/design/payment-routing.ar.md)
-- ---------------------------------------------------------------------
-- قرار المالك: يرى الكافل المبالغ بعملة بلده هو، لا بعملة بلد الطفل ولا بعملةٍ
-- موحّدة. عملة الطفل للتسوية وحدها. وإن حصّلت الطريقة بعملةٍ أخرى عُرض المقابل
-- المحلي تقريبياً بعلامة «≈» مع عملة الخصم وتاريخ السعر، والمبلغ الملزم هو ما
-- يُخصم بعملة التحصيل.
--
--   • `fx_rates` يبقى سجلّ إضافةٍ تكتبه الإدارة (`admin_set_fx_rate` مع التدقيق):
--     `created_at`/`created_by` هما وقت التحديث ومن حدّثه.
--   • `platform_settings.fx_max_age_days` (افتراضاً ٧): سعرٌ أقدم منها أو غائب لا
--     يُعرض به مقابلٌ محلي؛ يُعرض الخصم بعملة التحصيل وحده مع ملاحظة.
--   • `public_fx_quote`: القراءة العامة الوحيدة، أحدث سعرٍ للزوج فقط وبلا مصدر أو كاتب.
--   • `admin_fx_overview` و`admin_set_fx_max_age`: لوحة الأسعار داخل تبويب توجيه الدفع.
--   • `display_*` على الدفعة والدعم الضيف: لقطة المقابل المحلي كما عُرض قبل الدفع،
--     للإيصال وصفحة الشكر. للعلم فقط: لا تغيّر مبلغاً ولا تُعيد تحويل كفالةٍ شهرية.
-- =====================================================================

ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS fx_max_age_days INTEGER NOT NULL DEFAULT 7
    CHECK (fx_max_age_days BETWEEN 1 AND 90);

ALTER TABLE public.sponsorship_payments
  ADD COLUMN IF NOT EXISTS display_currency TEXT CHECK (display_currency IS NULL OR display_currency ~ '^[A-Z]{3}$'),
  ADD COLUMN IF NOT EXISTS display_amount NUMERIC(14,2) CHECK (display_amount IS NULL OR display_amount > 0),
  ADD COLUMN IF NOT EXISTS display_rate NUMERIC(20,10) CHECK (display_rate IS NULL OR display_rate > 0),
  ADD COLUMN IF NOT EXISTS display_as_of DATE;
ALTER TABLE public.guest_supports
  ADD COLUMN IF NOT EXISTS display_currency TEXT CHECK (display_currency IS NULL OR display_currency ~ '^[A-Z]{3}$'),
  ADD COLUMN IF NOT EXISTS display_amount NUMERIC(14,2) CHECK (display_amount IS NULL OR display_amount > 0),
  ADD COLUMN IF NOT EXISTS display_rate NUMERIC(20,10) CHECK (display_rate IS NULL OR display_rate > 0),
  ADD COLUMN IF NOT EXISTS display_as_of DATE;

CREATE OR REPLACE FUNCTION public.fx_max_age_days()
RETURNS INTEGER LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  SELECT COALESCE((SELECT s.fx_max_age_days FROM public.platform_settings s WHERE s.id), 7);
$fn$;
REVOKE ALL ON FUNCTION public.fx_max_age_days() FROM PUBLIC, anon, authenticated;

/* أحدث سعرٍ لتحويل وحدةٍ من `_from` إلى `_to` (مباشراً أو معكوساً). القديم أو الغائب
   يُعاد بلا سعر (`fresh = false`)، فلا يُعرض مقابلٌ محلي بسعرٍ متقادم. */
CREATE OR REPLACE FUNCTION public.public_fx_quote(_from TEXT, _to TEXT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH a AS (SELECT upper(btrim(COALESCE(_from, ''))) AS f, upper(btrim(COALESCE(_to, ''))) AS t,
                    public.fx_max_age_days() AS d),
  r AS (
    SELECT x.id, CASE WHEN x.base = a.f THEN x.rate ELSE round(1 / x.rate, 10) END AS rate, x.as_of
      FROM public.fx_rates x, a
     WHERE (x.base = a.f AND x.quote = a.t) OR (x.base = a.t AND x.quote = a.f)
     ORDER BY x.as_of DESC, x.created_at DESC
     LIMIT 1)
  SELECT jsonb_build_object(
    'from', a.f, 'to', a.t, 'max_age_days', a.d,
    'id', CASE WHEN r.as_of >= CURRENT_DATE - a.d THEN r.id END,
    'fresh', COALESCE(r.as_of >= CURRENT_DATE - a.d, false),
    'rate', CASE WHEN r.as_of >= CURRENT_DATE - a.d THEN r.rate END,
    'as_of', CASE WHEN r.as_of >= CURRENT_DATE - a.d THEN r.as_of END)
  FROM a LEFT JOIN r ON true;
$fn$;
REVOKE ALL ON FUNCTION public.public_fx_quote(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_fx_quote(TEXT, TEXT) TO anon, authenticated, service_role;

/* صفّ سعرٍ بعينه كما عُرض للكافل: يُعاد بشكل `public_fx_quote` إن كان للزوج نفسه
   (مباشراً أو معكوساً) وما زال ضمن العمر الأقصى، وإلا بلا سعر. للخادم وحده: يحفظ
   بدء الدفع ما رآه الكافل نفسه، لا سعراً تغيّر بعد العرض. */
CREATE OR REPLACE FUNCTION public.fx_quote_check(_id UUID, _from TEXT, _to TEXT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $fn$
  WITH a AS (SELECT upper(btrim(COALESCE(_from, ''))) AS f, upper(btrim(COALESCE(_to, ''))) AS t,
                    public.fx_max_age_days() AS d),
  r AS (
    SELECT x.id, CASE WHEN x.base = a.f THEN x.rate ELSE round(1 / x.rate, 10) END AS rate, x.as_of
      FROM public.fx_rates x, a
     WHERE x.id = _id AND ((x.base = a.f AND x.quote = a.t) OR (x.base = a.t AND x.quote = a.f))
       AND x.as_of >= CURRENT_DATE - a.d)
  SELECT jsonb_build_object(
    'from', a.f, 'to', a.t, 'max_age_days', a.d, 'id', r.id,
    'fresh', r.id IS NOT NULL, 'rate', r.rate, 'as_of', r.as_of)
  FROM a LEFT JOIN r ON true;
$fn$;
REVOKE ALL ON FUNCTION public.fx_quote_check(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fx_quote_check(UUID, TEXT, TEXT) TO service_role;

/* لوحة الأسعار: أحدث سعرٍ لكل زوج بمصدره ووقت تحديثه وكاتبه، والعمر الأقصى. */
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
               'updated_at', l.created_at, 'updated_by', l.created_by,
               'fresh', l.as_of >= CURRENT_DATE - _d)
             ORDER BY l.base, l.quote)
        FROM (SELECT DISTINCT ON (base, quote) *
                FROM public.fx_rates ORDER BY base, quote, as_of DESC, created_at DESC) l),
      '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.admin_fx_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fx_overview() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_fx_max_age(_days INTEGER)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF _days IS NULL OR _days < 1 OR _days > 90 THEN
    RAISE EXCEPTION 'admin_set_fx_max_age: days must be 1..90' USING ERRCODE = '22023';
  END IF;
  UPDATE public.platform_settings SET fx_max_age_days = _days WHERE id;
  PERFORM public.write_audit('fx_rate.max_age', 'platform_settings', NULL,
    jsonb_build_object('days', _days));
  RETURN _days;
END $fn$;
REVOKE ALL ON FUNCTION public.admin_set_fx_max_age(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_fx_max_age(INTEGER) TO authenticated;
