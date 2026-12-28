/**
 * «سجلّ الأثر الموثّق» — سلسلة كلّ شهر كما قيّدتها المنصّة: دُفع ← حُوِّل إلى الجهة الميدانية ←
 * سُلِّم بمستند. لا يُعدّ هنا إلا ما له قيد: الشهر الحقيقي يأتي من `sponsorship_ledger`
 * (حالة الدفع، حالة التسليم، بصمة الإيصال)، وشهر التجربة يُبنى في `try-evidence` ويوسم
 * نموذجاً. لا وجبات ولا أيام دراسة: المنصّة لا تسجّلها، فلا تُدَّعى.
 */
import { formatMoney, formatMoneyExact, type CurrencyTotal } from "@/lib/format";
import { refundOf, tellsTransfer, type SponsorshipLedger } from "@/lib/ledger.functions";
import type { MyImpact } from "@/lib/my-impact";

export type EvidenceMonth = {
  id: string;
  /** YYYY-MM */
  month: string;
  /** the child's display name, as on the sponsorship card */
  child: string;
  /** what the month paid, net of anything returned; before a payment, what it asks */
  amount: number;
  /** part of the month was returned: what was paid and what came back, same currency */
  back?: { paid: number; back: number } | null;
  currency: string;
  /** how far the record has this month: 0 nothing yet, 1 paid, 2 transferred, 3 delivered */
  reached: 0 | 1 | 2 | 3;
  /** a month that has not come due yet */
  upcoming: boolean;
  /** the payment failed, was refunded or is disputed */
  issue?: boolean;
  /** …and of those, the money went back to the donor: nothing failed and nothing is asked */
  refunded?: boolean;
  deliveredAt?: string | null;
  /** when the month's first payment settled, if the ledger carries it */
  paidAt?: string | null;
  /** the receipt number the donor holds (G- or INV-), the same one on every screen */
  receiptNo?: string | null;
  /** the month's verification code (a fingerprint of its facts) */
  receipt?: string | null;
  /** false: the platform says nothing yet about this child's transfers (`tellsTransfer`) */
  told?: boolean;
  /** a line from the approved report of that month, when there is one */
  note?: string | null;
  /** the real sponsorship whose full ledger this month belongs to */
  sponsorshipId?: string;
};

export type EvidenceTotals = {
  /** months that reached the child with a delivery document */
  delivered: number;
  /** months paid, delivered or not yet */
  paid: number;
  /** what was paid in those months net of refunds, per currency (never summed across currencies) */
  given: CurrencyTotal[];
  /** months that carry a report line */
  reports: number;
};

const monthOf = (v: string) => v.slice(0, 7);

/** one real sponsorship's ledger as evidence rows; months with nothing due are left out */
export function evidenceFromLedger(l: SponsorshipLedger): EvidenceMonth[] {
  return l.months.map((m) => {
    const paid = Number(m.paid) || 0;
    const reached =
      m.delivery_status === "delivered"
        ? 3
        : m.delivery_status === "transferred"
          ? 2
          : paid > 0
            ? 1
            : 0;
    return {
      id: `${l.sponsorship.id}:${monthOf(m.month)}`,
      month: monthOf(m.month),
      child: l.orphan.display_name,
      amount: paid > 0 ? Number(m.net ?? paid) : Number(m.due) || 0,
      back: refundOf(m),
      currency: l.sponsorship.currency,
      reached,
      upcoming: m.upcoming,
      issue:
        m.payment_status === "failed" ||
        m.payment_status === "refunded" ||
        m.payment_status === "disputed",
      refunded: m.payment_status === "refunded",
      deliveredAt: m.delivered_at,
      paidAt: m.payments?.find((p) => p.status === "paid" && p.paid_at)?.paid_at ?? null,
      receiptNo:
        (m.payments?.find((p) => p.status === "paid") ?? m.payments?.[0])?.invoice_no ?? null,
      receipt: m.receipt ?? null,
      told: tellsTransfer(l),
      sponsorshipId: l.sponsorship.id,
    };
  });
}

/**
 * the month a child's card speaks about: the newest with a recorded fact, a payment or a failed
 * one. The days before this month's charge are not a sponsorship that has just begun.
 */
export function monthNow(
  rows: readonly EvidenceMonth[],
  sponsorshipId: string,
): EvidenceMonth | undefined {
  const mine = rows
    .filter((r) => r.sponsorshipId === sponsorshipId && !r.upcoming)
    .sort((a, b) => a.month.localeCompare(b.month));
  return mine.filter((r) => r.reached > 0 || r.issue).at(-1) ?? mine.at(-1);
}

/** newest month first; within a month, the furthest along first, then by name */
export const sortEvidence = (rows: EvidenceMonth[]) =>
  [...rows].sort(
    (a, b) =>
      b.month.localeCompare(a.month) || b.reached - a.reached || a.child.localeCompare(b.child),
  );

/** ما قُدّم بعملته: بكسره إن كان له كسر، فلا يخالف المجموعُ المقرّبُ أسطرَه بعد ردٍّ جزئيّ. */
export const writeGiven = (t: CurrencyTotal, locale: string) =>
  (Number.isInteger(t.amount) ? formatMoney : formatMoneyExact)(t.amount, t.currency, locale);

export function evidenceTotals(rows: EvidenceMonth[]): EvidenceTotals {
  const sums = new Map<string, number>();
  let delivered = 0;
  let paid = 0;
  let reports = 0;
  for (const r of rows) {
    if (r.note) reports += 1;
    if (r.reached === 0 || r.issue) continue;
    paid += 1;
    if (r.reached === 3) delivered += 1;
    sums.set(r.currency, (sums.get(r.currency) ?? 0) + r.amount);
  }
  return {
    delivered,
    paid,
    reports,
    given: [...sums.entries()]
      .map(([currency, amount]) => ({ currency, amount }))
      .sort((a, b) => b.amount - a.amount || a.currency.localeCompare(b.currency)),
  };
}

export type ImpactMoment =
  | { key: "completed"; child: string }
  | { key: "delivered"; child: string; month: string }
  | { key: "begun"; child: string };

/**
 * what has really happened so far that deserves a formal acknowledgement, the weightiest
 * first. Each one stands on a record: a need at 100% with this donor among the sponsors, a
 * month with a delivery document, a first payment entered.
 */
export function impactMoments(impact: MyImpact, rows: EvidenceMonth[]): ImpactMoment[] {
  const out: ImpactMoment[] = [];
  const done = impact.children.find((c) => c.active && c.share > 0 && c.covered >= 1);
  if (done) out.push({ key: "completed", child: done.name });
  const first = [...rows]
    .filter((r) => r.reached === 3)
    .sort((a, b) => a.month.localeCompare(b.month))[0];
  if (first) out.push({ key: "delivered", child: first.child, month: first.month });
  const begun = rows.find((r) => r.reached >= 1 && !r.issue);
  if (begun) out.push({ key: "begun", child: begun.child });
  return out;
}

/** `YYYY-MM` plus `n` whole months, as `YYYY-MM` */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const t = (y ?? 0) * 12 + ((m ?? 1) - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** «نوفمبر 2026» / "November 2026", with Latin digits in every language */
export function monthLabel(month: string, locale: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-u-nu-latn" : locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** the newest months a strip shows: one year */
export const STRIP_MONTHS = 12;

/** one sponsorship's months that have come due, oldest first, the newest twelve */
export function stripMonths(rows: readonly EvidenceMonth[], sponsorshipId: string) {
  return rows
    .filter((r) => r.sponsorshipId === sponsorshipId && !r.upcoming)
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-STRIP_MONTHS);
}
