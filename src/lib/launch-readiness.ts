import type { RouteRow } from "@/lib/payment-routes";

/**
 * جاهزية الإطلاق: ما بقي ناقصاً قبل فتح الدفع والبريد للعامّة. صافٍ بلا شبكة ولا
 * أسرار، يُحسب على الخادم بعد فحص `is_admin` (launch-readiness.functions.ts) ويُختبر
 * وحده. كلّ صفٍّ يشير إلى خطوته في docs/launch-runbook.ar.md. الأسرار تُذكر بأسمائها
 * ومعها «مضبوط» أو «ناقص»، ولا تُقرأ قيمتها هنا أبداً.
 */

export type LaunchStatus = "ok" | "missing" | "unknown";

export type LaunchCheckId =
  | "provider_keys"
  | "base_url"
  | "payments_env"
  | "focus_routes"
  | "focus_recurring"
  | "fx_rates"
  | "payment_hold"
  | "email_hold"
  | "email_spf"
  | "email_dkim"
  | "email_dmarc"
  | "email_webhook"
  | "comms_inbound_secret"
  | "comms_reply_address"
  | "comms_captcha_secret"
  | "comms_captcha_site_key"
  | "safeguarding_officer";

export type LaunchRow = {
  id: LaunchCheckId;
  status: LaunchStatus;
  /** رقم الخطوة في docs/launch-runbook.ar.md. */
  step: number;
  /** ما ينقص بالاسم: مزوّد ومتغيّر، أو رمز دولة، أو زوج عملات. لا قيمة سرّ أبداً. */
  items: string[];
};

export const RUNBOOK_STEP: Readonly<Record<LaunchCheckId, number>> = {
  provider_keys: 2,
  base_url: 3,
  payments_env: 4,
  focus_routes: 7,
  focus_recurring: 7,
  fx_rates: 8,
  payment_hold: 9,
  email_hold: 9,
  email_spf: 14,
  email_dkim: 14,
  email_dmarc: 14,
  email_webhook: 14,
  comms_inbound_secret: 15,
  comms_reply_address: 15,
  comms_captcha_secret: 16,
  comms_captcha_site_key: 16,
  safeguarding_officer: 17,
};

/** سجلّات توثيق نطاق البريد التي يؤكّدها مشرفٌ يدوياً بعد فحص DNS (`admin_email_auth_set`). */
export const EMAIL_AUTH_RECORDS = ["spf", "dkim", "dmarc"] as const;
export type EmailAuthRecord = (typeof EMAIL_AUTH_RECORDS)[number];

export type LaunchInput = {
  /** null: تعذّرت القراءة، فالحال «غير معروف» لا «جاهز». */
  providers:
    | {
        id: string;
        test_only: boolean;
        stopped: boolean;
        secrets: { name: string; set: boolean }[];
      }[]
    | null;
  /** طرق النسخة المنشورة؛ null إن تعذّرت القراءة. */
  routes: RouteRow[] | null;
  /** رموز دول `live_focus`. */
  focus: string[] | null;
  fx: { base: string; quote: string; fresh: boolean }[] | null;
  localCurrencyOf: (country: string) => string | null;
  paymentsOnHold: boolean | null;
  emailOnHold: boolean | null;
  /** طلبات رفعٍ تنتظر اعتماد مشرفٍ آخر؛ null إن تعذّرت القراءة. */
  pendingLift?: { payments: boolean; email: boolean } | null;
  /** قيمة `PAYMENTS_ENV` الخام: ليست سرّاً. */
  paymentsEnv: string | null;
  /** وضع التحصيل الفعلي من `paymentEnv()`. */
  effectiveEnv: "live" | "test";
  baseUrlSet: boolean;
  /** آخر تأكيدٍ يدوي لكل سجلّ؛ null إن تعذّرت القراءة. غياب السجلّ يعني «ناقص». */
  emailAuth?: { record: string; state: string; domain: string }[] | null;
  /** هل ضُبط سرّ توقيع أحداث البريد (`COMMS_EMAIL_WEBHOOK_SECRET`)، بالاسم لا بالقيمة. */
  emailWebhookSecretSet?: boolean;
  /**
   * متغيّرات مركز التواصل بأسمائها وهل ضُبطت: سرّ البريد الوارد، وعنوان الرد، وسرّ captcha
   * ومفتاح موقعه. غيابها كلّه يعني «ناقص».
   */
  commsEnv?: Partial<Record<CommsEnvName, boolean>>;
  /** مسؤولو الحماية الفعّالون ببريدٍ مقنّع؛ null إن تعذّرت القراءة. */
  safeguardingOfficers?: { active: number; named: string[] } | null;
};

/** أسماء متغيّرات مركز التواصل التي تُفحص قبل الإطلاق، بترتيب صفوفها. */
export const COMMS_ENV_ROWS = [
  ["comms_inbound_secret", "COMMS_INBOUND_WEBHOOK_SECRET"],
  ["comms_reply_address", "COMMS_REPLY_ADDRESS"],
  ["comms_captcha_secret", "COMMS_CAPTCHA_SECRET"],
  ["comms_captcha_site_key", "COMMS_CAPTCHA_SITE_KEY"],
] as const;
export type CommsEnvName = (typeof COMMS_ENV_ROWS)[number][1];

const row = (id: LaunchCheckId, status: LaunchStatus, items: string[] = []): LaunchRow => ({
  id,
  status,
  step: RUNBOOK_STEP[id],
  items,
});

const liveRoute = (r: RouteRow) =>
  r.enabled !== false && (r.env ?? "live") === "live" && !r.stopped;

/**
 * المزوّدون الذين يحصّلون فعلاً: حقيقيون، غير موقوفين، وكلّ أسماء أسرارهم مضبوطة.
 * طريقٌ منشور على مزوّدٍ غيرهم لا يُعدّ جاهزاً.
 */
export function readyProviders(providers: NonNullable<LaunchInput["providers"]>): Set<string> {
  return new Set(
    providers
      .filter((p) => !p.test_only && !p.stopped && p.secrets.every((s) => s.set))
      .map((p) => p.id),
  );
}

/** طرق دولةٍ: قاعدتها إن وُجدت، وإلا `DEFAULT`، كما يختار `resolveCheckoutOptions`. */
function routesFor(routes: RouteRow[], country: string, ready: Set<string>): RouteRow[] {
  const ok = (r: RouteRow) => liveRoute(r) && ready.has(r.provider);
  const own = routes.filter((r) => r.scope === country && liveRoute(r));
  return (
    own.length > 0 ? own : routes.filter((r) => r.scope === "DEFAULT" && liveRoute(r))
  ).filter(ok);
}

export function launchReadiness(input: LaunchInput): LaunchRow[] {
  const rows: LaunchRow[] = [];

  if (input.providers === null) rows.push(row("provider_keys", "unknown"));
  else {
    const missing = input.providers
      .filter((p) => !p.test_only && !p.stopped)
      .flatMap((p) => p.secrets.filter((s) => !s.set).map((s) => `${p.id}: ${s.name}`));
    rows.push(row("provider_keys", missing.length ? "missing" : "ok", missing));
  }

  rows.push(row("base_url", input.baseUrlSet ? "ok" : "missing", ["PUBLIC_BASE_URL"]));
  const env = input.paymentsEnv?.trim() || null;
  rows.push(
    row(
      "payments_env",
      // جاهزٌ فقط حين يعمل الخادم فعلاً live وقيمة المتغيّر غائبة أو live صراحةً؛ خطأ الكتابة يظهر.
      input.effectiveEnv === "live" && (env === null || env === "live") ? "ok" : "missing",
      [`PAYMENTS_ENV=${env ?? "(unset)"}`, `effective=${input.effectiveEnv}`],
    ),
  );

  const ready = input.providers === null ? null : readyProviders(input.providers);
  if (input.routes === null || input.focus === null || ready === null) {
    rows.push(row("focus_routes", "unknown"), row("focus_recurring", "unknown"));
  } else {
    const noRoute: string[] = [];
    const noRecurring: string[] = [];
    for (const code of input.focus) {
      const mine = routesFor(input.routes, code, ready);
      if (mine.length === 0) noRoute.push(code);
      if (!mine.some((r) => r.recurring)) noRecurring.push(code);
    }
    rows.push(
      row("focus_routes", noRoute.length ? "missing" : "ok", noRoute),
      row("focus_recurring", noRecurring.length ? "missing" : "ok", noRecurring),
    );
  }

  if (input.routes === null || input.focus === null || input.fx === null || ready === null) {
    rows.push(row("fx_rates", "unknown"));
  } else {
    const fresh = new Set(
      input.fx
        .filter((r) => r.fresh)
        .map((r) => `${r.base.toUpperCase()}→${r.quote.toUpperCase()}`),
    );
    const need = new Set<string>();
    for (const code of input.focus) {
      const local = input.localCurrencyOf(code);
      if (!local) continue;
      for (const r of routesFor(input.routes, code, ready)) {
        if (r.currency !== local) need.add(`${r.currency}→${local}`);
      }
    }
    const missing = [...need].filter((p) => !fresh.has(p)).sort();
    rows.push(row("fx_rates", missing.length ? "missing" : "ok", missing));
  }

  // القفل قائمٌ مع طلب رفعٍ معلّق يُذكر صراحةً، فيعرف المشرف الثاني أنّ عليه الاعتماد.
  const hold = (id: "payment_hold" | "email_hold", v: boolean | null, pending: boolean) =>
    row(id, v === null ? "unknown" : v ? "missing" : "ok", v && pending ? ["lift_requested"] : []);
  const p = input.pendingLift ?? null;
  rows.push(
    hold("payment_hold", input.paymentsOnHold, p?.payments ?? false),
    hold("email_hold", input.emailOnHold, p?.email ?? false),
  );

  // توثيق النطاق لا يُفحص آلياً من الخادم: تأكيدٌ يدوي من مشرف، والسحب يعيده ناقصاً.
  const auth = input.emailAuth === undefined ? null : input.emailAuth;
  for (const rec of EMAIL_AUTH_RECORDS) {
    const id = `email_${rec}` as const;
    if (auth === null) rows.push(row(id, "unknown"));
    else {
      const last = auth.find((a) => a.record === rec);
      rows.push(
        last?.state === "confirmed"
          ? row(id, "ok", [last.domain])
          : row(id, "missing", [rec.toUpperCase()]),
      );
    }
  }
  rows.push(
    row("email_webhook", input.emailWebhookSecretSet ? "ok" : "missing", [
      "COMMS_EMAIL_WEBHOOK_SECRET",
    ]),
  );
  for (const [id, name] of COMMS_ENV_ROWS) {
    rows.push(row(id, input.commsEnv?.[name] === true ? "ok" : "missing", [name]));
  }
  // مسؤول حماية فعّال مسمّى في المنصّة، يظهر ببريده المقنّع وحده.
  const sg = input.safeguardingOfficers === undefined ? null : input.safeguardingOfficers;
  rows.push(
    sg === null
      ? row("safeguarding_officer", "unknown")
      : sg.active > 0
        ? row("safeguarding_officer", "ok", sg.named)
        : row("safeguarding_officer", "missing", ["cc_safeguarding_officers"]),
  );
  return rows;
}

/** جاهزٌ حين لا يبقى صفٌّ ناقص ولا مجهول. */
export const launchReady = (rows: readonly LaunchRow[]) => rows.every((r) => r.status === "ok");
