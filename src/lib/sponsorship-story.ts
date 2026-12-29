/**
 * «قصة الكفالة»: كلّ ما قُيِّد في كفالةٍ واحدة حدثاً حدثاً بيومه، الأحدث أولاً. دالّةٌ صافية تقرأ ما
 * يحمله السجلّ والتقارير المعتمدة وحدها: لا تاريخ يُخترع، ولا خبر تحويلٍ أو وصولٍ حيث لا يقوله
 * السجلّ (`tellsTransfer`). «رحلة الكفالة» تعرض الأشهر بإيصالاتها، وهذه تحكي الأحداث.
 */
import { moneyMonth } from "@/lib/format";
import {
  handedOf,
  tellsTransfer,
  type LedgerMonth,
  type SponsorshipLedger,
} from "@/lib/ledger.functions";
import { childMilestones, type JourneyReport } from "@/lib/sponsor-center";

export type StoryKind =
  "started" | "paid" | "sent" | "delivered" | "refunded" | "report" | "anniversary";

export type StoryEvent = {
  id: string;
  kind: StoryKind;
  /** the day it was recorded: an ISO instant or a plain day, as the record carries it */
  at: string;
  /** YYYY-MM of the ledger month the row belongs to and links to (money rows only) */
  month?: string;
  /** paid: what was paid; refunded: what came back. In the payment's own currency */
  amount?: number;
  currency?: string;
  /** delivered: what the family was really handed, per currency, when the record says it */
  handed?: { amount: number; currency: string }[];
  /** delivered: the first month that ever reached the child */
  first?: boolean;
  report?: JourneyReport;
  years?: number;
  /**
   * delivered, for a finished earlier month told in one row: the days it was paid and sent, and
   * what was paid. The newest month keeps its events one by one
   */
  steps?: { paid: string; sent?: string; amount: number; currency: string };
};

/** rows shown before «عرض القصة كاملة» */
export const STORY_RECENT = 6;

/**
 * within one day the story still reads forward in time from the bottom up: it began, was paid,
 * was sent, arrived; what merely shares the day (a report, a year together) sits above
 */
const RANK: Record<StoryKind, number> = {
  started: 0,
  paid: 1,
  sent: 2,
  delivered: 3,
  refunded: 4,
  report: 5,
  anniversary: 6,
};

/** the platform's day of an instant; a plain day stays as written */
const dayOf = (at: string) => (at.length > 10 ? `${moneyMonth(at)}-${riyadhDay(at)}` : at);
const riyadhDay = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(8, 10);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", day: "2-digit" }).format(d);
};

function monthEvents(m: LedgerMonth, told: boolean, firstDelivered: string | null): StoryEvent[] {
  const out: StoryEvent[] = [];
  const base = { month: m.month };
  let deliveredDated = false;
  (m.payments ?? []).forEach((p, i) => {
    const key = `${m.month}-${i}`;
    const settled = p.status === "paid" || p.status === "refunded" || p.status === "disputed";
    if (settled && p.paid_at)
      out.push({
        ...base,
        id: `paid-${key}`,
        kind: "paid",
        at: p.paid_at,
        amount: Number(p.amount),
        currency: p.currency,
      });
    const back = Number(p.refunded_amount ?? 0);
    if (back > 0 && p.refunded_on)
      out.push({
        ...base,
        id: `refunded-${key}`,
        kind: "refunded",
        at: p.refunded_on,
        amount: back,
        currency: p.currency,
      });
    if (!told) return;
    if (p.sent_on) out.push({ ...base, id: `sent-${key}`, kind: "sent", at: p.sent_on });
    if (p.delivered_on) {
      deliveredDated = true;
      out.push({ ...base, id: `delivered-${key}`, kind: "delivered", at: p.delivered_on });
    }
  });
  if (told && !deliveredDated && m.delivery_status === "delivered" && m.delivered_at)
    out.push({ ...base, id: `delivered-${m.month}`, kind: "delivered", at: m.delivered_at });
  const handed = handedOf(m);
  for (const e of out) {
    if (e.kind !== "delivered") continue;
    if (handed) e.handed = handed;
    if (m.month === firstDelivered) e.first = true;
  }
  return out;
}

export function storyEvents(
  ledger: Pick<SponsorshipLedger, "months" | "sponsorship" | "country_open">,
  reports: readonly JourneyReport[] = [],
  now: Date = new Date(),
): StoryEvent[] {
  const told = tellsTransfer(ledger);
  const out: StoryEvent[] = [];
  const milestones = childMilestones(ledger, now);
  const firstDelivered =
    milestones.flatMap((ms) => (ms.kind === "first_delivered" ? [ms.month] : []))[0] ?? null;

  const started = ledger.sponsorship.started_at;
  if (started) out.push({ id: "started", kind: "started", at: started });
  for (const m of ledger.months) {
    if (!m.upcoming) out.push(...monthEvents(m, told, firstDelivered));
  }
  for (const r of reports) {
    // the story is this sponsorship's: a report published before its first day is not part of it
    if (r.published_at && (!started || dayOf(r.published_at) >= dayOf(started)))
      out.push({ id: `report-${r.id}`, kind: "report", at: r.published_at, report: r });
  }
  for (const ms of milestones) {
    if (ms.kind === "anniversary")
      out.push({ id: `year-${ms.years}`, kind: "anniversary", at: ms.on, years: ms.years });
  }
  // one delivery is the first: a month with several payments marks its earliest row only
  let seenFirst = false;
  for (const e of [...out].sort((a, b) => dayOf(a.at).localeCompare(dayOf(b.at)))) {
    if (!e.first) continue;
    if (seenFirst) delete e.first;
    seenFirst = true;
  }
  return foldFinished(out).sort(
    (a, b) =>
      dayOf(b.at).localeCompare(dayOf(a.at)) ||
      RANK[b.kind] - RANK[a.kind] ||
      a.id.localeCompare(b.id),
  );
}

/**
 * a year of «paid, sent, arrived» three times a month buries the story. A month that arrived, and
 * is not the newest month with anything recorded, is told in one row: its arrival, carrying the
 * days it was paid and sent. Only the plain case folds (one payment, one arrival); a month with a
 * refund or several payments keeps every row.
 */
function foldFinished(events: StoryEvent[]): StoryEvent[] {
  const months = events.flatMap((e) => (e.month ? [e.month] : []));
  const newest = months.sort().at(-1);
  const drop = new Set<StoryEvent>();
  for (const month of new Set(months)) {
    if (month === newest) continue;
    const mine = events.filter((e) => e.month === month);
    const of = (k: StoryKind) => mine.filter((e) => e.kind === k);
    const [paid, sent, delivered] = [of("paid"), of("sent"), of("delivered")];
    if (paid.length !== 1 || delivered.length !== 1 || sent.length > 1 || of("refunded").length)
      continue;
    const p = paid[0]!;
    delivered[0]!.steps = {
      paid: p.at,
      ...(sent[0] ? { sent: sent[0].at } : {}),
      amount: p.amount ?? 0,
      currency: p.currency ?? "",
    };
    drop.add(p);
    if (sent[0]) drop.add(sent[0]);
  }
  return events.filter((e) => !drop.has(e));
}

/**
 * the year to name above each row: only where it differs from the row before it, and never
 * above the newest row (the reader knows what year it is)
 */
export function storyYears(events: readonly Pick<StoryEvent, "at">[]): (string | null)[] {
  return events.map((e, i) => {
    const year = dayOf(e.at).slice(0, 4);
    return i > 0 && year !== dayOf(events[i - 1]!.at).slice(0, 4) ? year : null;
  });
}
