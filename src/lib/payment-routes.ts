/**
 * توجيه الدفع حسب دولة الكافل — حسابٌ خالص بلا شبكة ولا قاعدة (docs/design/payment-routing.ar.md).
 *
 * يأخذ طرق النسخة المنشورة ويعيد ما يُعرض للكافل بترتيب المشرف: أوّل ثلاث تحت «الأنسب
 * لبلدك»، والباقي تحت «طرق أخرى». النظام لا يعيد الترتيب ولا يغيّر المبلغ ولا العملة:
 * طريقةٌ تحصّل بعملةٍ غير عملة التعهّد تُستبعد ولا تُحوَّل إليها صامتاً. وفي وضع التشخيص
 * (المعاينة في لوحة الإدارة) يعود سبب استبعاد كل طريقة.
 */

export type RouteEnv = "test" | "live";

export type RouteRow = {
  scope: string;
  priority: number;
  provider: string;
  method: string;
  label_ar: string;
  label_en: string;
  /** عملة التحصيل الصريحة. */
  currency: string;
  min: number | null;
  max: number | null;
  recurring: boolean;
  /** في المنشور العام تُحذف الثلاثة الآتية لأنّ القاعدة تصفّيها قبل الإرسال. */
  enabled?: boolean | undefined;
  env?: RouteEnv | undefined;
  stopped?: boolean | undefined;
};

export type ExclusionReason =
  | "disabled"
  | "provider_stopped"
  | "provider_not_ready"
  | "wrong_env"
  | "currency"
  | "below_min"
  | "above_max"
  | "not_recurring";

export type CheckoutOption = {
  provider: string;
  method: string;
  label_ar: string;
  label_en: string;
  currency: string;
  recurring: boolean;
};

export type CheckoutOptions = {
  /** النطاق الذي طُبّق: رمز الدولة أو DEFAULT. */
  scope: string;
  featured: CheckoutOption[];
  others: CheckoutOption[];
  excluded: { route: RouteRow; reason: ExclusionReason }[];
};

export type RoutingInput = {
  routes: readonly RouteRow[];
  country: string | null;
  amount: number;
  /** عملة التعهّد كما اختارها الكافل: لا تتغيّر هنا أبداً. */
  currency: string;
  recurring: boolean;
  env?: RouteEnv;
  /** هل المحوّل مهيّأٌ في هذه البيئة؟ (الخادم يعرف أسراره، والمعاينة تأخذها من اللوحة). */
  ready: (provider: string) => boolean;
};

export const FEATURED_COUNT = 3;

const COUNTRY = /^[A-Z]{2}$/;

export function normalizeCountry(code: string | null | undefined): string | null {
  const c = (code ?? "").trim().toUpperCase();
  return COUNTRY.test(c) && c !== "XX" && c !== "T1" ? c : null;
}

function exclusion(r: RouteRow, input: RoutingInput): ExclusionReason | null {
  const env = input.env ?? "live";
  if (r.enabled === false) return "disabled";
  if (r.stopped) return "provider_stopped";
  if ((r.env ?? "live") !== env) return "wrong_env";
  if (!input.ready(r.provider)) return "provider_not_ready";
  if (r.currency !== input.currency.toUpperCase()) return "currency";
  if (input.recurring && !r.recurring) return "not_recurring";
  if (r.min != null && input.amount < r.min) return "below_min";
  if (r.max != null && input.amount > r.max) return "above_max";
  return null;
}

function pick(rows: readonly RouteRow[], input: RoutingInput) {
  const sorted = [...rows].sort((a, b) => a.priority - b.priority);
  const kept: CheckoutOption[] = [];
  const excluded: CheckoutOptions["excluded"] = [];
  for (const r of sorted) {
    const why = exclusion(r, input);
    if (why) excluded.push({ route: r, reason: why });
    else
      kept.push({
        provider: r.provider,
        method: r.method,
        label_ar: r.label_ar,
        label_en: r.label_en,
        currency: r.currency,
        recurring: r.recurring,
      });
  }
  return { kept, excluded };
}

/**
 * قاعدة الدولة أوّلاً، فإن لم يبقَ منها شيءٌ صالح فـDEFAULT. لا زرّ معطّل: ما لا يصلح
 * يُستبعد بسببه ولا يُعرض.
 */
export function resolveCheckoutOptions(input: RoutingInput): CheckoutOptions {
  const country = normalizeCountry(input.country);
  const own = country ? input.routes.filter((r) => r.scope === country) : [];
  const fallback = input.routes.filter((r) => r.scope === "DEFAULT");
  const first = pick(own, input);
  if (first.kept.length > 0 && country) {
    return {
      scope: country,
      featured: first.kept.slice(0, FEATURED_COUNT),
      others: first.kept.slice(FEATURED_COUNT),
      excluded: first.excluded,
    };
  }
  const second = pick(fallback, input);
  return {
    scope: "DEFAULT",
    featured: second.kept.slice(0, FEATURED_COUNT),
    others: second.kept.slice(FEATURED_COUNT),
    excluded: [...first.excluded, ...second.excluded],
  };
}

/** تحذيرات المحرّر قبل الإرسال للاعتماد. */
export type RouteWarning =
  | { kind: "no_recurring"; scope: string }
  | { kind: "not_ready_live"; scope: string; provider: string }
  | { kind: "no_default" };

export function routeWarnings(
  routes: readonly RouteRow[],
  ready: (provider: string) => boolean,
): RouteWarning[] {
  const out: RouteWarning[] = [];
  const scopes = [...new Set(routes.map((r) => r.scope))].sort();
  if (!routes.some((r) => r.scope === "DEFAULT" && r.enabled !== false)) {
    out.push({ kind: "no_default" });
  }
  for (const scope of scopes) {
    const live = routes.filter(
      (r) => r.scope === scope && r.enabled !== false && (r.env ?? "live") === "live",
    );
    if (live.length > 0 && !live.some((r) => r.recurring))
      out.push({ kind: "no_recurring", scope });
    for (const r of live) {
      if (!ready(r.provider)) out.push({ kind: "not_ready_live", scope, provider: r.provider });
    }
  }
  return out;
}
