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
  | "sponsorship_amount"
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
  | "safeguarding_officer"
  | "migrations_applied"
  | "cron_secret"
  | "heartbeats"
  | "error_reporter"
  | "job_ops"
  | "job_dispatch"
  | "job_reconcile"
  | "job_retention"
  | "staff_mfa"
  | "privacy_contact"
  | "transfer_people"
  | "transfer_fee_policy"
  | AttestItem;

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
  sponsorship_amount: 25,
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
  migrations_applied: 1,
  otp_template: 5,
  smtp: 6,
  child_protection: 10,
  retention_policy: 11,
  legal_approval: 11,
  wamy_vector_logo: 12,
  official_sources: 13,
  cron_secret: 18,
  heartbeats: 18,
  error_reporter: 18,
  job_ops: 18,
  job_dispatch: 18,
  job_reconcile: 18,
  job_retention: 18,
  scheduler: 18,
  backup_pitr: 19,
  photo_consent: 20,
  privacy_contact: 11,
  staff_mfa: 24,
  transfer_people: 26,
  transfer_fee_policy: 27,
};

/**
 * أحدث هجرةٍ يعرفها هذا البناء (اسم آخر ملفٍّ في supabase/migrations، يثبّته
 * launch-readiness.test.ts). صفّ الخطوة 1 يقارنها بأحدث نسخةٍ مسجّلة على القاعدة.
 */
export const LATEST_MIGRATION = "20261230301000";

/**
 * بنودٌ خارج الكود يُقرّ بها مشرفٌ بسببٍ مكتوب (`admin_launch_attest`، تدقيقٌ للإضافة
 * وحدها). النسخ الاحتياطي يحمل تاريخ آخر تمرين استعادة، ولا يُعدّ مكتملاً إن مضى عليه
 * أكثر من `DRILL_MAX_AGE_DAYS`.
 */
export const ATTEST_ITEMS = [
  "otp_template",
  "smtp",
  "child_protection",
  "retention_policy",
  "legal_approval",
  "wamy_vector_logo",
  "official_sources",
  "scheduler",
  "backup_pitr",
  "photo_consent",
] as const;
export type AttestItem = (typeof ATTEST_ITEMS)[number];
export const DRILL_MAX_AGE_DAYS = 92;
/** أقلّ من يقرأ بلاغات الحماية قبل الإطلاق: مسؤولٌ ومن يغطّي غيابه. */
export const OFFICERS_NEEDED = 2;

export type Attestation = {
  item: string;
  state: string;
  drill_on?: string | null;
  by?: string | null;
  at?: string | null;
};

/** متغيّرات التشغيل المجدول ومبلّغ الأخطاء، بأسمائها وحدها. */
export const HEARTBEAT_NAMES = [
  "HEARTBEAT_URL_OPS",
  "HEARTBEAT_URL_DISPATCH",
  "HEARTBEAT_URL_RECONCILE",
  "HEARTBEAT_URL_RETENTION",
  "HEARTBEAT_URL_SECURITY",
] as const;
export const ERROR_REPORTER_NAMES = ["SENTRY_DSN", "ERROR_REPORT_WEBHOOK_URL"] as const;
export const CRON_SECRET_NAME = "LOVABLE_CRON_SECRET";
export type OpsEnvName =
  | (typeof HEARTBEAT_NAMES)[number]
  | (typeof ERROR_REPORTER_NAMES)[number]
  | typeof CRON_SECRET_NAME;

/** أقصى عمرٍ لآخر تشغيلٍ ناجح بالدقائق، من مواعيد الجدولة في docs/runbook.ar.md. */
export const JOB_STALE_MINUTES = {
  ops: 180,
  dispatch: 30,
  reconcile: 180,
  retention: 36 * 60,
} as const;
export type OpsJob = keyof typeof JOB_STALE_MINUTES;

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
  /**
   * مبالغ الكفالة الشهرية السارية لكلّ نطاق (`admin_sponsorship_amount_overview().live`)؛
   * null إن تعذّرت القراءة، وغيابها = «غير معروف».
   */
  sponsorshipAmounts?: Record<string, { currency: string; amount: number }[]> | null;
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
  /** أحدث هجرةٍ على القاعدة؛ null إن تعذّرت القراءة أو لا سجلّ هجرات. */
  schemaVersion?: string | null;
  /** آخر إقرارٍ لكلّ بند؛ null إن تعذّرت القراءة. */
  attestations?: Attestation[] | null;
  /** متغيّرات التشغيل وهل ضُبطت، بالاسم لا بالقيمة. */
  opsEnv?: Partial<Record<OpsEnvName, boolean>>;
  /** عمر آخر نجاحٍ لكلّ مهمّة؛ null إن تعذّرت القراءة. */
  jobAges?: { job: string; age_minutes: number | null }[] | null;
  /**
   * فريق الدولة بلا عاملٍ ثانٍ موثَّق قبل `staff_mfa_grace_end` (عددٌ ودول، بلا بريد)؛
   * null إن تعذّرت القراءة.
   */
  staffMfa?: { without_mfa: number; grace_end: string; countries: string[] } | null;
  /**
   * إعداد التحويل الفعّال لكلّ دولة: سياسة الرسوم، والخطوات التي لا صاحب لها يصلح اليوم (دوره
   * قائم وعامله الثاني موثَّق). رموزٌ ودول، بلا بريدٍ ولا اسم؛ null إن تعذّرت القراءة.
   */
  transfer?: { country: string; fee_policy: string; missing: string[] }[] | null;
  /** هل ضُبط عنوان طلبات الخصوصية والعنوان البريدي للمتحكّم في brand.json. */
  privacyContact?: { contact: boolean; postal: boolean };
  /** اليوم بصيغة YYYY-MM-DD، لحساب عمر تمرين الاستعادة. */
  today?: string;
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

  // مبلغ الكفالة الشهرية منشورٌ لكلّ دولةٍ أساسية (أو DEFAULT يغطّيها)؛ الصفّ يسمّي الناقص.
  if (input.focus === null || !input.sponsorshipAmounts) {
    rows.push(row("sponsorship_amount", "unknown"));
  } else {
    const live = input.sponsorshipAmounts;
    const fallback = (live["DEFAULT"] ?? []).length > 0;
    const missing = input.focus.filter((c) => (live[c] ?? []).length === 0 && !fallback);
    rows.push(row("sponsorship_amount", missing.length ? "missing" : "ok", missing));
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
  // مسؤولا حمايةٍ فعّالان: واحدٌ وحده إن غاب بقي البلاغ بلا قارئ. يظهران ببريدٍ مقنّع.
  const sg = input.safeguardingOfficers === undefined ? null : input.safeguardingOfficers;
  rows.push(
    sg === null
      ? row("safeguarding_officer", "unknown")
      : sg.active >= OFFICERS_NEEDED
        ? row("safeguarding_officer", "ok", sg.named)
        : row("safeguarding_officer", "missing", [`${sg.active}/${OFFICERS_NEEDED}`, ...sg.named]),
  );

  // بعد نهاية المهلة يفقد من لم يوثّق عاملاً ثانياً الوصول: يُنبَّه قبلها.
  const mfa = input.staffMfa === undefined ? null : input.staffMfa;
  rows.push(
    mfa === null
      ? row("staff_mfa", "unknown")
      : mfa.without_mfa > 0
        ? row("staff_mfa", "missing", [
            `without_mfa=${mfa.without_mfa}`,
            `grace_end=${mfa.grace_end}`,
            ...mfa.countries,
          ])
        : row("staff_mfa", "ok", [`grace_end=${mfa.grace_end}`]),
  );
  // تحويل المال إلى جهة الرعاية: ثلاثة أشخاصٍ مختلفون وسياسة رسوم، لدولةٍ واحدة على الأقلّ.
  const tr = input.transfer === undefined ? null : input.transfer;
  if (tr === null) {
    rows.push(row("transfer_people", "unknown"), row("transfer_fee_policy", "unknown"));
  } else {
    const gaps = tr.flatMap((t) => t.missing.map((step) => `${t.country}: ${step}`));
    const none = tr.length === 0;
    rows.push(
      row(
        "transfer_people",
        none || gaps.length ? "missing" : "ok",
        none ? ["no_transfer_setting"] : gaps.length ? gaps : tr.map((t) => t.country),
      ),
      row(
        "transfer_fee_policy",
        none ? "missing" : "ok",
        none ? ["no_transfer_setting"] : tr.map((t) => `${t.country}: ${t.fee_policy}`),
      ),
    );
  }

  const pc = input.privacyContact ?? { contact: false, postal: false };
  const pcMissing = [
    ...(pc.contact ? [] : ["owner.privacyContact"]),
    ...(pc.postal ? [] : ["owner.postalAddress"]),
  ];
  rows.push(row("privacy_contact", pcMissing.length ? "missing" : "ok", pcMissing));

  rows.push(...opsRows(input));
  return rows;
}

const dayDiff = (from: string, to: string) =>
  Math.floor((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** صفوف الخطوة 1 والإقرارات اليدوية والتشغيل المجدول (الخطوات 5 و6 و10 إلى 13 و18 إلى 20). */
function opsRows(input: LaunchInput): LaunchRow[] {
  const rows: LaunchRow[] = [];
  const v = input.schemaVersion ?? null;
  rows.push(
    v === null
      ? row("migrations_applied", "unknown", [LATEST_MIGRATION])
      : row("migrations_applied", v >= LATEST_MIGRATION ? "ok" : "missing", [
          `db=${v}`,
          `build=${LATEST_MIGRATION}`,
        ]),
  );

  const att = input.attestations ?? null;
  for (const item of ATTEST_ITEMS) {
    if (att === null) {
      rows.push(row(item, "unknown"));
      continue;
    }
    const last = att.find((a) => a.item === item);
    const who = [last?.by ?? "", (last?.at ?? "").slice(0, 10)].filter(Boolean);
    if (last?.state !== "attested") {
      rows.push(row(item, "missing", [item]));
      continue;
    }
    if (item === "backup_pitr") {
      const drill = last.drill_on ?? null;
      const today = input.today ?? new Date().toISOString().slice(0, 10);
      const fresh = drill !== null && dayDiff(drill, today) <= DRILL_MAX_AGE_DAYS;
      rows.push(row(item, fresh ? "ok" : "missing", [`drill=${drill ?? "none"}`, ...who]));
      continue;
    }
    rows.push(row(item, "ok", who));
  }

  const env = input.opsEnv ?? {};
  rows.push(
    row("cron_secret", env[CRON_SECRET_NAME] === true ? "ok" : "missing", [CRON_SECRET_NAME]),
  );
  const noBeat = HEARTBEAT_NAMES.filter((n) => env[n] !== true);
  rows.push(row("heartbeats", noBeat.length ? "missing" : "ok", noBeat));
  rows.push(
    row("error_reporter", ERROR_REPORTER_NAMES.some((n) => env[n] === true) ? "ok" : "missing", [
      ...ERROR_REPORTER_NAMES,
    ]),
  );

  const ages = input.jobAges ?? null;
  for (const job of Object.keys(JOB_STALE_MINUTES) as OpsJob[]) {
    const id = `job_${job}` as const;
    if (ages === null) {
      rows.push(row(id, "unknown"));
      continue;
    }
    const age = ages.find((a) => a.job === job)?.age_minutes ?? null;
    rows.push(
      age === null
        ? row(id, "missing", ["never"])
        : row(id, age <= JOB_STALE_MINUTES[job] ? "ok" : "missing", [`${age}m`]),
    );
  }
  return rows;
}

/** جاهزٌ حين لا يبقى صفٌّ ناقص ولا مجهول. */
export const launchReady = (rows: readonly LaunchRow[]) => rows.every((r) => r.status === "ok");
