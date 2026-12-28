/**
 * مركز الكافل — المنطق الصافي لشاشات الكافل: خطّ الطرد لكلّ شهر، وما يحتاج إجراءه،
 * والمحطّات المستحقّة، وسجلّ التبرّعات السنوي، وأثر تغيير المبلغ. لا نداء خادمٍ هنا ولا
 * نصّ واجهة: كلّه من حقول `sponsorship_ledger` و`listMySponsorships` كما تعيدها القاعدة،
 * فيعمل في المنصّة وفي التجربة بالقواعد نفسها.
 *
 * لا جمع بين عملتين أبداً: كلّ مجموعٍ هنا بعملته.
 */
import { moneyMonth } from "@/lib/format";
import {
  monthsOf,
  refundOf,
  type LedgerMonth,
  type LedgerPayment,
  type SponsorshipLedger,
} from "@/lib/ledger.functions";
import type { MyRequest, MySponsorship } from "@/lib/sponsorships.functions";

/* ——— خطّ الطرد: مُجدول ← حُوِّل ← وصل ——— */

export type PackageStep = "scheduled" | "transferred" | "delivered";
export const PACKAGE_STEPS: readonly PackageStep[] = ["scheduled", "transferred", "delivered"];

export type PackageLine = {
  month: string;
  /** آخر محطّةٍ بلغها الشهر، أو null إن لم يُدفع ولم يُجدول بعد */
  reached: PackageStep | null;
  /** الدفع تعذّر أو نوزع فيه: يحتاج إجراء الكافل. وما وصل مالُه ولم يُقيَّد ليس متعثّراً (`arrived`). */
  issue: "failed" | "disputed" | null;
  refunded: boolean;
};

/** خطّ الطرد لشهرٍ واحد، بما سجّلته القاعدة فقط. */
export function packageLine(m: LedgerMonth): PackageLine {
  const reached: PackageStep | null =
    m.delivery_status === "delivered"
      ? "delivered"
      : m.delivery_status === "transferred"
        ? "transferred"
        : m.delivery_status === "scheduled" || Number(m.paid) > 0
          ? "scheduled"
          : null;
  const issue =
    m.payment_status === "failed" && !m.arrived?.length
      ? "failed"
      : m.payment_status === "disputed"
        ? "disputed"
        : null;
  return { month: m.month, reached, issue, refunded: m.payment_status === "refunded" };
}

/** هل بلغ الخطّ هذه المحطّة؟ */
export function stepReached(line: Pick<PackageLine, "reached">, step: PackageStep): boolean {
  return (
    line.reached !== null && PACKAGE_STEPS.indexOf(line.reached) >= PACKAGE_STEPS.indexOf(step)
  );
}

/* ——— ما يحتاج إجراء الكافل ——— */

export type ActionItem =
  | { kind: "pending"; sponsorshipId: string }
  | { kind: "failed" | "disputed"; sponsorshipId: string; month: string }
  | { kind: "resumes"; sponsorshipId: string; on: string }
  | { kind: "released"; sponsorshipId: string };

/** وصل مالُه أو أُغلق طلبه، أو الملفّ أو البلد غير مفتوح الآن: لا إجراء بيد الكافل. */
export const REQUEST_WITH_US: ReadonlySet<string | undefined> = new Set([
  "review",
  "not_open",
  "recorded",
  "checking",
  "returning",
  "returned",
  "ended",
]);

type Request = { status: string; request?: MyRequest | null | undefined };
/** يُدفع له الآن؟ وما لم تُعرف حاله يبقى زرّه، والخادم يرفض عند البدء. */
export const mayPay = (s: Request) =>
  s.status === "pending_payment" && (s.request?.state ?? "may_pay") === "may_pay";

/** الإيقاف الذي يُستأنف خلال هذه المدّة يظهر في الشريط. */
export const RESUME_SOON_DAYS = 14;

/**
 * سطرٌ لكلّ ما ينتظر الكافل، ولا شيء إن لم ينتظر شيء. الشهر المتعثّر من `my_giving_state`
 * (`pastDue`: الكفالة ← الشهر): شهرٌ فشل ثم مضى لا يُطلب من أحدٍ شيءٌ فيه، ولو بقي في السجلّ
 * متعثّراً. والمنازعة من السجلّ، والمنتهية لا تطلب شيئاً. وكفالةٌ أوقفنا خصمها لا تطلب شيئاً حتى
 * تصير متابعتها بيده (`charge`: ‏released، أو late لمن ربطها بعد مهلتها).
 */
export function actionItems(
  list: readonly MySponsorship[],
  ledgers: Readonly<Record<string, SponsorshipLedger | undefined>>,
  pastDue: Readonly<Record<string, string | null | undefined>>,
  now: Date = new Date(),
  charge: Readonly<Record<string, string | undefined>> = {},
): ActionItem[] {
  const out: ActionItem[] = [];
  for (const s of list) {
    if (s.status === "pending_payment") {
      // ما ينتظرنا لا يُطلب منه فيه شيء: يُقال وحده (`QuietRequests`).
      if (!REQUEST_WITH_US.has(s.request?.state))
        out.push({ kind: "pending", sponsorshipId: s.id });
      continue;
    }
    if (s.status === "cancelled" || s.status === "completed") continue;
    const owed = pastDue[s.id];
    if (owed) out.push({ kind: "failed", sponsorshipId: s.id, month: owed });
    for (const m of ledgers[s.id]?.months ?? []) {
      if (!m.upcoming && packageLine(m).issue === "disputed")
        out.push({ kind: "disputed", sponsorshipId: s.id, month: m.month });
    }
    if (s.status === "paused" && ["released", "late"].includes(charge[s.id] ?? ""))
      out.push({ kind: "released", sponsorshipId: s.id });
    // ما طُلب إنهاؤه لا يُستأنف: لا موعدَ يُقال، ولا زرَّ له في إدارتها.
    if (s.status === "paused" && s.paused_until && !s.cancel_effective_at) {
      const days = (new Date(s.paused_until).getTime() - now.getTime()) / 86_400_000;
      if (days >= 0 && days <= RESUME_SOON_DAYS)
        out.push({ kind: "resumes", sponsorshipId: s.id, on: s.paused_until });
    }
  }
  return out;
}

/** الأحدث أولاً: بتاريخ البدء، وإلا بتاريخ الطلب. */
export function newestFirst<T extends Pick<MySponsorship, "started_at" | "created_at">>(
  list: readonly T[],
): T[] {
  return [...list].sort((a, b) =>
    (b.started_at ?? b.created_at).localeCompare(a.started_at ?? a.created_at),
  );
}

/* ——— محطّات الرحلة (لحظات الأثر) ——— */

export type Milestone =
  { kind: "first_delivered"; month: string } | { kind: "anniversary"; years: number; on: string };

/** أوّل شهرٍ وصل الطفلَ بمستند، والذكرى السنوية الأولى والثانية إن حلّتا. */
export function childMilestones(
  ledger: Pick<SponsorshipLedger, "months" | "sponsorship">,
  now: Date = new Date(),
): Milestone[] {
  const out: Milestone[] = [];
  const first = [...ledger.months]
    .filter((m) => !m.upcoming && m.delivery_status === "delivered")
    .sort((a, b) => a.month.localeCompare(b.month))[0];
  if (first) out.push({ kind: "first_delivered", month: first.month });
  const started = ledger.sponsorship.started_at;
  if (started) {
    for (const years of [1, 2]) {
      const d = new Date(started);
      d.setUTCFullYear(d.getUTCFullYear() + years);
      if (d <= now) out.push({ kind: "anniversary", years, on: d.toISOString() });
    }
  }
  return out;
}

/* ——— خطّ الرحلة الموحّد في صفحة الطفل ——— */

export type JourneyReport = { id: string; period: string; published_at: string | null };
export type JourneyEvent =
  | { kind: "month"; month: string; m: LedgerMonth }
  | { kind: "report"; month: string; report: JourneyReport }
  | { kind: "learned"; month: string; titles: string[] }
  | { kind: "milestone"; month: string; milestone: Milestone };

/**
 * ما حدث في الكفالة مجموعاً بالشهر، الأحدث أولاً: الأشهر بمحطّاتها، والتقارير المعتمدة
 * (تصل الكافلَ معتمدةً وحدها)، وما اجتازه الطفل، والمحطّات.
 */
export function journeyByMonth(
  ledger: Pick<SponsorshipLedger, "months" | "sponsorship" | "request">,
  reports: readonly JourneyReport[] = [],
  learned: Readonly<Record<string, string[]>> = {},
  now: Date = new Date(),
): Array<{ month: string; events: JourneyEvent[] }> {
  const groups = new Map<string, JourneyEvent[]>();
  const add = (e: JourneyEvent) => groups.set(e.month, [...(groups.get(e.month) ?? []), e]);
  for (const ms of childMilestones(ledger, now))
    add({
      kind: "milestone",
      month: ms.kind === "first_delivered" ? ms.month : moneyMonth(ms.on),
      milestone: ms,
    });
  for (const r of reports) {
    if (r.published_at) add({ kind: "report", month: moneyMonth(r.published_at), report: r });
  }
  for (const [month, titles] of Object.entries(learned)) {
    if (titles.length) add({ kind: "learned", month, titles });
  }
  for (const m of monthsOf(ledger)) if (!m.upcoming) add({ kind: "month", month: m.month, m });
  return [...groups.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, events]) => ({ month, events }));
}

/* ——— الأدلّة بعدد الأشهر لا بنسبةٍ مفترضة ——— */

/** «8 من 9 أشهرٍ مدفوعة وصلت بمستند»: كلّه، أو بعضه، أو لا شيء بعد. */
export function deliveredShare(totals: SponsorshipLedger["totals"]): {
  delivered: number;
  paid: number;
  all: boolean;
} {
  const paid = Number(totals.months_paid);
  const delivered = Math.min(Number(totals.months_delivered), paid);
  return { delivered, paid, all: paid > 0 && delivered === paid };
}

/* ——— الإدارة: الإيقاف والمبلغ والإنهاء ——— */

const addMonths = (d: Date, n: number) => {
  const x = new Date(d);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x;
};

/**
 * موعد الاستئناف كما تحسبه القاعدة: الإيقاف يبدأ بعد آخر ما دُفع (أو من اليوم إن لم
 * يُعرف) ويطول شهراً إلى ثلاثة.
 */
export function resumesOn(paidThrough: string | null, months: number, now = new Date()): string {
  const from = new Date(Math.max(now.getTime(), paidThrough ? new Date(paidThrough).getTime() : 0));
  return addMonths(from, months).toISOString();
}

/**
 * إلى متى دُفع، كما سيحسبه الخادم عند الإنهاء والإيقاف: لا يُقال للكافل تاريخٌ ثم يُكتب غيره.
 * بيانات التجربة لا تحمله فيُقرأ موعد دفعتها القادمة.
 */
export const paidThrough = (l: SponsorshipLedger | null | undefined): string | null =>
  (l?.sponsorship.paid_through === undefined
    ? l?.sponsorship.next_charge_at
    : l.sponsorship.paid_through) ?? null;

/** موعد نفاذ الإنهاء: المعلّق فوراً، والجارية بعد آخر ما دُفع. */
export function endsOn(
  s: Pick<MySponsorship, "status">,
  paidThrough: string | null,
  now = new Date(),
): { at: string; immediate: boolean } {
  if (s.status === "pending_payment" || !paidThrough || new Date(paidThrough) <= now)
    return { at: now.toISOString(), immediate: true };
  return { at: new Date(paidThrough).toISOString(), immediate: false };
}

/**
 * تغطية حاجة الطفل الشهرية بعد المبلغ الجديد، 0..100. ما سُجّل للكفالة الجارية داخلٌ
 * في `funded_monthly` فيُستبدل، والمعلّقة لم تدخل بعد فيُضاف.
 */
export function coverageWith(
  s: Pick<MySponsorship, "amount" | "status" | "type" | "orphan">,
  amount: number,
): number | null {
  const o = s.orphan;
  const need = Number(o?.monthly_need ?? 0);
  if (!o || need <= 0) return null;
  const counted = s.type === "monthly" && (s.status === "active" || s.status === "paused");
  const others = Number(o.funded_monthly) - (counted ? Number(s.amount) : 0);
  const next = Math.max(0, others) + (s.type === "monthly" ? Math.max(0, amount) : 0);
  return Math.min(100, Math.round((next / need) * 100));
}

/* ——— سجلّ التبرّعات السنوي ——— */

export type StatementLine = {
  invoice_no: string;
  month: string;
  amount: number;
  currency: string;
  paid_at: string | null;
  receipt_url: string | null;
  /** سطرُ مردودٍ وحده: يوم ردّه ورقم إشعاره */
  refundedOn?: string | null;
  creditNote?: string | null;
};
export type StatementChild = {
  sponsorshipId: string;
  name: string;
  code: string;
  paid: StatementLine[];
  refunded: StatementLine[];
};
export type CurrencyLine = { currency: string; received: number; refunded: number; net: number };
export type Statement = { year: number; children: StatementChild[]; totals: CurrencyLine[] };

/** السنة التي تُنسب إليها الفاتورة: يوم الدفع، وإلا شهرها في السجلّ. */
const yearOf = (p: LedgerPayment, month: string) =>
  Number((p.paid_at ? moneyMonth(p.paid_at) : month).slice(0, 4));

const lineOf = (p: LedgerPayment, month: string): StatementLine => ({
  invoice_no: p.invoice_no,
  month,
  amount: Number(p.amount),
  currency: p.currency,
  paid_at: p.paid_at,
  receipt_url: p.receipt_url,
});

/**
 * سجلّ سنةٍ ميلادية من سجلّات الكفالات: ما دُفع (`paid`) يُعدّ ولو رُدّ بعدُ كلّه، وما رُدّ (`refunded`،
 * كلّ الدفعة أو بعضها) يُسرد وحده ويُطرح؛ وما سوى ذلك (معلّق، متعثّر، منازع) لا يدخل. المجاميع
 * بكلّ عملةٍ وحدها، وهي مجموعُ الأسطر المسرودة نفسها. وما وصل ولم تبدأ به كفالةٌ ويعود ليس عطاءً (`monthsOf`).
 */
export function statementFor(year: number, ledgers: readonly SponsorshipLedger[]): Statement {
  const totals = new Map<string, CurrencyLine>();
  const bump = (cur: string, k: "received" | "refunded", v: number) => {
    const t = totals.get(cur) ?? { currency: cur, received: 0, refunded: 0, net: 0 };
    t[k] += v;
    t.net = t.received - t.refunded;
    totals.set(cur, t);
  };
  const children: StatementChild[] = [];
  for (const l of ledgers) {
    const paid: StatementLine[] = [];
    const refunded: StatementLine[] = [];
    for (const m of monthsOf(l)) {
      for (const p of m.payments ?? []) {
        if (yearOf(p, m.month) !== year) continue;
        if (p.status !== "paid" && p.status !== "refunded") continue;
        paid.push(lineOf(p, m.month));
        const back = p.status === "refunded" ? Number(p.amount) : refundOf(p)?.back;
        if (back)
          refunded.push({
            ...lineOf(p, m.month),
            amount: back,
            refundedOn: p.refunded_on ?? null,
            creditNote: p.credit_note_no ?? null,
          });
      }
    }
    for (const p of paid) bump(p.currency, "received", p.amount);
    for (const p of refunded) bump(p.currency, "refunded", p.amount);
    if (paid.length || refunded.length)
      children.push({
        sponsorshipId: l.sponsorship.id,
        name: l.orphan.display_name,
        code: l.orphan.code,
        paid: paid.sort((a, b) => a.month.localeCompare(b.month)),
        refunded: refunded.sort((a, b) => a.month.localeCompare(b.month)),
      });
  }
  return {
    year,
    children,
    totals: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
  };
}

/** السنوات التي فيها فاتورةٌ في أيّ سجلّ، الأحدث أولاً. */
export function statementYears(ledgers: readonly SponsorshipLedger[]): number[] {
  const ys = new Set<number>();
  for (const l of ledgers)
    for (const m of monthsOf(l)) for (const p of m.payments ?? []) ys.add(yearOf(p, m.month));
  return [...ys].sort((a, b) => b - a);
}
