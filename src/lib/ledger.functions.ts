import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { formatMoneyPaid } from "@/lib/format";
import type { MyRequest } from "@/lib/sponsorships.functions";

/**
 * سجلّ الكفالة، ومراجعة رسائل الكفلاء.
 *
 * كل دالّة تنادي بابها في القاعدة، والقاعدة تفحص الصلة: الكافل يقرأ
 * سجلّ كفالته وحده، ودائرة الطفل وحدها تراجع الرسائل.
 */

type RpcClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};
const rpc = (client: unknown) => client as RpcClient;

export type LedgerMonth = {
  month: string;
  upcoming: boolean;
  /** بعملة ما يُخصم من الكافل (`sponsorship.currency`)، لا بعملة حاجة الطفل. */
  due: number;
  /** ما دُفع في الشهر كاملاً: منه بصمة الإيصال، فلا يُنقصه ردٌّ جزئيّ. */
  paid: number;
  /** ما رُدّ من دفعات الشهر، وما بقي منها. يغيبان في بيانات التجربة: لا ردّ. */
  refunded_amount?: number;
  net?: number;
  payment_status: "pending" | "paid" | "failed" | "refunded" | "disputed" | null;
  delivery_status: "scheduled" | "transferred" | "delivered" | null;
  delivered_at: string | null;
  /** مالٌ وصل فيه ولم يُقيَّد له: قدرُه وأين صار. فلا يُقال «تعذّر الدفع» وهو عندنا. */
  arrived?: Arrived[] | null | undefined;
  /** إيصال الشهر: بصمةٌ قصيرة لحقائقه (null للقادم أو ما لم يحدث فيه شيء). */
  receipt?: string | null;
  /** فواتير الشهر، كلٌّ مربوطةٌ بمعاملتها لدى المزوّد. */
  payments?: LedgerPayment[];
};

export type Arrived = {
  state: Extract<MyRequest["state"], "checking" | "returning" | "returned">;
  amount: number;
  currency: string;
};

export type LedgerPayment = {
  invoice_no: string;
  provider: string | null;
  provider_payment_id: string | null;
  amount: number;
  /** ما رُدّ من هذه الدفعة بعملتها. */
  refunded_amount?: number;
  currency: string;
  status: "paid" | "refunded" | "disputed" | "pending" | "failed";
  paid_at: string | null;
  receipt_url: string | null;
  /** يومُ ردّ ما رُدّ منها ورقمُ إشعاره: سطر المردود في كشف السنة بيومه، لا بيوم الدفع. */
  refunded_on?: string | null;
  credit_note_no?: string | null;
  /** إرسال هذه الدفعة نفسها؛ `none` ما دامت دولة الطفل لم تُفتح. الغائب في بيانات التجربة. */
  transfer?: "none" | "sent" | "delivered";
  sent_on?: string | null;
  delivered_on?: string | null;
  /** ما سُلّم للأسرة فعلاً، بعملته: قد يصل أقلّ ممّا أُرسل. يُعرض هو لا المبلغ المدفوع. */
  handed_amount?: number | null;
  handed_currency?: string | null;
};

export type PaymentLookup =
  | { found: false }
  | {
      found: true;
      invoice_no: string;
      provider: string | null;
      provider_payment_id: string | null;
      amount: number;
      /** ما رُدّ من هذه الدفعة بعملتها. */
      refunded_amount?: number;
      currency: string;
      status: LedgerPayment["status"];
      paid_at: string | null;
      sponsorship_id: string;
      month: string;
      orphan: string;
      orphan_code: string;
      month_receipt: string | null;
      delivery_status: LedgerMonth["delivery_status"];
      /** كما في السجلّ: ما لم تُفتح دولة الطفل لا يُذكر التحويل */
      country_open?: boolean;
      anchor: string | null;
    };

export type SponsorshipLedger = {
  sponsorship: {
    id: string;
    /** ما يُخصم من الكافل وعملته؛ وما يُقيَّد منه لحاجة الطفل حين تختلف العملتان. */
    amount: number;
    currency: string;
    credited_amount?: number | null;
    credited_currency?: string | null;
    status: string;
    type: string;
    started_at: string | null;
    next_charge_at: string | null;
    /** إلى متى دُفع: منه تاريخ الإنهاء والإيقاف كما سيكتبهما الخادم. يغيب في بيانات التجربة. */
    paid_through?: string | null;
    is_anonymous: boolean;
    message: string | null;
    message_status: "none" | "pending" | "approved" | "rejected";
    created_at: string;
  };
  orphan: {
    id: string;
    code: string;
    display_name: string;
    country: string | null;
    /** the child's ISO country code, from the record (20261228116000) */
    country_code?: string | null;
    region?: string | null;
    age_band: string;
    /** ملفٌّ مثبّت: لا يُحذف ولا تتغيّر هويته إلا بطلبٍ رسمي بموافقتين. */
    locked?: boolean;
  };
  /** طلبٌ لم تبدأ به كفالة: حالُه نفسُها في القائمة (`my_requests`). ولا شهور له: `monthsOf`. */
  request?: MyRequest | null;
  months: LedgerMonth[];
  /** `paid` صافي ما رُدّ. */
  totals: {
    paid: number;
    refunded_amount?: number;
    months_paid: number;
    months_delivered: number;
    /** ما قُبض قديماً بعملةٍ غير عملة الكفالة: يُعرض بعملته ولا يُجمع. */
    other?: { currency: string; paid: number; refunded_amount: number }[];
  };
  /** هل يُقال للكافلين شيءٌ عن التحويل في دولة الطفل (`transfer_country_open`). */
  country_open?: boolean;
};

/**
 * هل يُذكر التحويل والوصول في شاشات هذه الكفالة. ما لم تُفتح دولتها فالقاعدة تسكت عنهما، وقول
 * «لم يُسجَّل تحويله» أو «0 وصلت» خبرٌ لا نعرفه: قد يكون سُجّل. يُقال «دُفع» وحده. والغائب (بيانات
 * التجربة) يعرض السلسلة كلّها.
 */
export const tellsTransfer = (l: Pick<SponsorshipLedger, "country_open">): boolean =>
  l.country_open !== false;

/**
 * شهور كفالةٍ بدأت. طلبٌ لم يبدأ له جملةٌ واحدة تقول حاله (`RequestLine`)، وصفُّ دفعته «متعثّر» أو
 * «معلّق» بجانبها خبرٌ ثانٍ يخالفها. وما دُفع منه ورُدّ يبقى في كشف السنة بفواتيره.
 */
export const monthsOf = (l: Pick<SponsorshipLedger, "months" | "request">): LedgerMonth[] =>
  l.request ? [] : l.months;

export type PendingMessage = {
  sponsorship_id: string;
  orphan_id: string;
  orphan: string;
  message: string;
  created_at: string;
};

export const getSponsorshipLedger = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ sponsorshipId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: l, error } = await rpc(context.supabase).rpc("sponsorship_ledger", {
      _sponsorship: data.sponsorshipId,
    });
    if (error) return { ok: false as const, ledger: null };
    return { ok: true as const, ledger: l as SponsorshipLedger };
  });

export const getOrgInbox = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await rpc(context.supabase).rpc("sponsor_messages_for_review");
    return { ok: !error, messages: (data ?? []) as PendingMessage[] };
  });

export const moderateMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ sponsorshipId: z.string().uuid(), approve: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { error } = await rpc(context.supabase).rpc("moderate_sponsor_message", {
      _sponsorship: data.sponsorshipId,
      _approve: data.approve,
    });
    return error ? { ok: false as const } : { ok: true as const };
  });

export const MESSAGE_STATUS_LABELS: Record<
  SponsorshipLedger["sponsorship"]["message_status"],
  string
> = {
  none: "",
  pending: "رسالتك قيد مراجعة الجهة الميدانية قبل وصولها",
  approved: "وصلت رسالتك",
  rejected: "لم تُعتمد رسالتك — راجعتها الجهة الميدانية حمايةً للطفل",
};

const ARRIVED = {
  ar: {
    checking: (a: string) => `وصل ${a} بغير عملة كفالتك ونراجعه.`,
    returning: (a: string) => `وصل ${a} ولم يُحسب لهذا الشهر. سنرده إليك.`,
    returned: (a: string) => `وصل ${a} ولم يُحسب لهذا الشهر، ورُدّ إليك.`,
  },
  en: {
    checking: (a: string) =>
      `${a} arrived in a different currency from your sponsorship and we are reviewing it.`,
    returning: (a: string) =>
      `${a} arrived and was not counted for this month. We will return it to you.`,
    returned: (a: string) =>
      `${a} arrived, was not counted for this month, and was returned to you.`,
  },
} as const;

const MONTH_STATE = {
  ar: {
    upcoming: "مستحَقّ قادم",
    delivered: "وصل الطفل · موثّق",
    transferred: "حُوِّل للجهة · بانتظار تأكيد الوصول",
    paid: "دُفع · لم يُسجَّل تحويله بعد",
    paidOnly: "دُفع",
    failed: "تعذّر الدفع",
    refunded: "رُدّ المبلغ إليك",
    waiting: "بانتظار الدفع",
  },
  en: {
    upcoming: "Upcoming",
    delivered: "Reached the child · documented",
    transferred: "Sent to the field organization · awaiting delivery",
    paid: "Paid · no transfer recorded yet",
    paidOnly: "Paid",
    failed: "Payment failed",
    refunded: "Refunded to you",
    waiting: "Awaiting payment",
  },
} as const;

/**
 * ما دُفع وما رُدّ منه، حين رُدّ شيء؛ وإلا null. للشهر: ما دُفع فيه كلّه، ومنه ما رُدّ كاملاً
 * (ليس في `paid`). وللدفعة: مبلغها. بالعملة نفسها، ولا حساب هنا غير ما أعادته القاعدة.
 */
export function refundOf(
  x:
    | Pick<LedgerMonth, "paid" | "net" | "refunded_amount">
    | Pick<LedgerPayment, "amount" | "refunded_amount">,
): { paid: number; back: number } | null {
  const back = Number(x.refunded_amount ?? 0);
  if (!(back > 0)) return null;
  return { paid: "amount" in x ? Number(x.amount) : Number(x.net ?? x.paid) + back, back };
}

/**
 * ما سُلّم للأسرة حقّاً في شهرٍ وصل، بعملته ولا تُجمع عملتان: يُقال هو بجوار «وصل» لا المدفوع، فقد
 * يصل أقلّ منه. وقبل الوصول كلّه، أو حيث لا تقوله القاعدة (دولةٌ لم تُفتح، أو نموذج التجربة)، null.
 */
export function handedOf(
  m: Pick<LedgerMonth, "delivery_status" | "payments">,
): { amount: number; currency: string }[] | null {
  if (m.delivery_status !== "delivered") return null;
  const cents = new Map<string, number>();
  for (const p of m.payments ?? [])
    if (p.handed_amount != null && p.handed_currency)
      cents.set(
        p.handed_currency,
        (cents.get(p.handed_currency) ?? 0) + Math.round(Number(p.handed_amount) * 100),
      );
  return cents.size ? [...cents].map(([currency, n]) => ({ amount: n / 100, currency })) : null;
}

/** ما وصل في الشهر ولم يُقيَّد له، بجملةٍ واحدة على كلّ شاشة؛ ولا شيء حين لا شيء. */
export function arrivedLine(m: Pick<LedgerMonth, "arrived">, locale: string): string | null {
  const t = locale === "en" ? ARRIVED.en : ARRIVED.ar;
  if (!m.arrived?.length) return null;
  return m.arrived.map((a) => t[a.state](formatMoneyPaid(a.amount, a.currency, locale))).join(" ");
}

/** حالة الشهر بجملةٍ واحدة يفهمها الكافل، بلغة الواجهة. */
export function monthState(
  m: LedgerMonth,
  locale: string = "ar",
  told = true,
): {
  label: string;
  tone: "done" | "progress" | "wait" | "issue";
} {
  const t = locale === "en" ? MONTH_STATE.en : MONTH_STATE.ar;
  if (m.upcoming) return { label: t.upcoming, tone: "wait" };
  if (m.delivery_status === "delivered") return { label: t.delivered, tone: "done" };
  if (m.delivery_status === "transferred") return { label: t.transferred, tone: "progress" };
  if (m.paid > 0) return { label: told ? t.paid : t.paidOnly, tone: "progress" };
  const arrived = arrivedLine(m, locale);
  if (arrived) return { label: arrived, tone: "wait" };
  if (m.payment_status === "failed") return { label: t.failed, tone: "issue" };
  if (m.payment_status === "refunded") return { label: t.refunded, tone: "wait" };
  return { label: t.waiting, tone: "wait" };
}

/** يتحقّق الكافل أن إيصالاً حفظه ما زال يطابق حقائق شهره اليوم. */
export const verifyLedgerReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        sponsorshipId: z.string().uuid(),
        month: z.string().regex(/^\d{4}-\d{2}$/),
        receipt: z
          .string()
          .trim()
          .regex(/^[0-9A-Fa-f]{4}-?[0-9A-Fa-f]{4}-?[0-9A-Fa-f]{4}$/),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const code = data.receipt
      .replace(/-/g, "")
      .toUpperCase()
      .replace(/(.{4})(.{4})(.{4})/, "$1-$2-$3");
    const { data: r, error } = await rpc(context.supabase).rpc("verify_ledger_receipt", {
      _sponsorship: data.sponsorshipId,
      _month: data.month,
      _receipt: code,
    });
    if (error) return { ok: false as const };
    return { ok: true as const, ...(r as { match: boolean; current: string | null }) };
  });

/** البحث برقم الفاتورة أو برقم المعاملة لدى المزوّد — الكافل في دفعاته، والإدارة في الكل. */
export const lookupPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ ref: z.string().trim().min(6).max(120) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: r, error } = await rpc(context.supabase).rpc("lookup_payment", {
      _ref: data.ref,
    });
    return error ? ({ found: false } as PaymentLookup) : (r as PaymentLookup);
  });
