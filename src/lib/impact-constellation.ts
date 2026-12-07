/**
 * «كوكبة أثرك» (docs/design/impact-constellation.ar.md, K1–K4): نموذجٌ صافٍ يبني نجوم الكوكبة
 * من بيانات «أثري» المحمّلة أصلاً، بلا قراءةٍ جديدة من الخادم:
 * - نجمة كفالة لكلّ سجلّ كفالة (`sponsor.ledger`، يُعاد لكافله وحده)، ونقطة لكلّ شهرٍ له
 *   إيصالٌ أو مستند تسليم، وخطٌّ بين الشهور المتتالية ينقطع عند الفجوة؛
 * - نجمة تأهيل ونجمة عينية لكلّ تعهّد (`support_pledges` عبر `useMyPledgeImpact`)؛
 * - هالةٌ حين يُمرَّر تقرير مكتبٍ منشور في دولة النجمة بعد بدء الدعم (K7، `my_office_report_months`):
 *   المطابقة على رمز الدولة، فالاسم العربي أو المحلّي أو الرمز يُردّ إلى الرمز قبل المقارنة.
 * لا جمع للمبالغ ولا تحويل عملة: النموذج لا يحمل مبلغاً أصلاً. اسم الطفل لكافله المخوَّل
 * وحده (كفالةٌ جارية أو موقوفة أو مكتملة)، ولا صورة أبداً.
 */
import type { SponsorshipLedger } from "@/lib/ledger.functions";
import type { EvidenceMonth } from "@/lib/impact-evidence";
import type { ImpactKind } from "@/lib/impact-record";
import type { InKindImpact, QualificationImpact } from "@/lib/support-impact";

export type MonthDot = {
  /** YYYY-MM */
  month: string;
  /** the month reached the child with a delivery document */
  delivered: boolean;
  /** the month's receipt reference, when it has one */
  receipt: string | null;
};

export type ConstellationStar = {
  id: string;
  kind: ImpactKind;
  /** ISO date the support began (sort key) */
  at: string;
  /** YYYY-MM the support began */
  month: string;
  country: string | null;
  /** the child's display name: only for the authorized sponsor of that child */
  childName: string | null;
  /** a place or group target of a pledge; never a child's name */
  target: string | null;
  /** proven months (sponsorship only), oldest first */
  months: MonthDot[];
  /** runs of consecutive proven months; a new run starts after a gap */
  runs: MonthDot[][];
  /** how bright the star is drawn: 0.4 with nothing proven, up to 1 */
  glow: number;
  /** a published office report in the same country after the support began */
  halo: boolean;
  /** the star's evidence: a receipt, the sponsorship page or the pledge's card */
  href: string | null;
  /** the newest proven month, if any */
  lastProven: string | null;
};

/** one published office report month in one of the sponsor's countries; nothing else */
export type PublishedReport = {
  /** ISO country code, the matching key */
  code: string;
  /** the country's names as stars may carry them (Arabic, local) */
  names: readonly string[];
  /** YYYY-MM the report was published */
  month: string;
};

export type ConstellationInput = {
  /** the viewer's own sponsorship ledgers, as `sponsor.ledger` returns them */
  ledgers: readonly SponsorshipLedger[];
  qualification: readonly QualificationImpact[];
  inKind: readonly InKindImpact[];
  /** published office reports, if the page has them; absent means no halo */
  reports?: readonly PublishedReport[] | undefined;
};

/** statuses under which the sponsor is the child's authorized sponsor */
const AUTHORIZED = new Set(["active", "paused", "completed"]);

const ym = (v: string) => v.slice(0, 7);
const monthIndex = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;

/** months that stand on a receipt or a delivery document; upcoming and failed ones never count */
export function provenMonths(l: SponsorshipLedger): MonthDot[] {
  const out = new Map<string, MonthDot>();
  for (const m of l.months) {
    if (m.upcoming) continue;
    const bad =
      m.payment_status === "failed" ||
      m.payment_status === "refunded" ||
      m.payment_status === "disputed";
    if (bad) continue;
    const delivered = m.delivery_status === "delivered";
    const paid = (Number(m.paid) || 0) > 0 && m.payment_status === "paid";
    const receipt = m.receipt ?? null;
    if (!delivered && !(paid && receipt)) continue;
    out.set(ym(m.month), { month: ym(m.month), delivered, receipt });
  }
  return [...out.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/** consecutive months as runs; a missing month breaks the line */
export function monthRuns(months: readonly MonthDot[]): MonthDot[][] {
  const runs: MonthDot[][] = [];
  for (const d of months) {
    const run = runs.at(-1);
    const prev = run?.at(-1);
    if (run && prev && monthIndex(d.month) - monthIndex(prev.month) === 1) run.push(d);
    else runs.push([d]);
  }
  return runs;
}

const glowOf = (proven: number) => Math.round((0.4 + 0.6 * Math.min(1, proven / 12)) * 100) / 100;

const norm = (s: string | null | undefined) => (s ?? "").trim().toLocaleLowerCase();

/** every spelling a report's country goes by, normalized, → its code */
function codeIndex(reports: readonly PublishedReport[]): Map<string, string> {
  const idx = new Map<string, string>();
  for (const r of reports) {
    const code = r.code.trim().toUpperCase();
    idx.set(norm(code), code);
    for (const n of r.names) if (norm(n)) idx.set(norm(n), code);
  }
  return idx;
}

/** a star's country (a name or a code) as a code, when it can be told */
export function countryCodeOf(
  country: string | null,
  idx: ReadonlyMap<string, string>,
): string | null {
  if (!country) return null;
  const hit = idx.get(norm(country));
  if (hit) return hit;
  const raw = country.trim();
  return /^[A-Za-z]{2}$/.test(raw) ? raw.toUpperCase() : null;
}

function hasHalo(
  country: string | null,
  since: string,
  reports: readonly PublishedReport[],
  idx: ReadonlyMap<string, string>,
) {
  const code = countryCodeOf(country, idx);
  if (!code) return false;
  const from = ym(since);
  return reports.some((r) => r.code.trim().toUpperCase() === code && r.month >= from);
}

export function buildConstellation(input: ConstellationInput): ConstellationStar[] {
  const reports = input.reports ?? [];
  const idx = codeIndex(reports);
  const stars: ConstellationStar[] = [];
  for (const l of input.ledgers) {
    const at = l.sponsorship.started_at ?? l.sponsorship.created_at;
    const months = provenMonths(l);
    const country = l.orphan.country ?? null;
    const paidReceipt = [...l.months]
      .reverse()
      .flatMap((m) => m.payments ?? [])
      .find((p) => p.status === "paid" && p.receipt_url)?.receipt_url;
    stars.push({
      id: `s-${l.sponsorship.id}`,
      kind: "sponsorship",
      at,
      month: ym(at),
      country,
      childName: AUTHORIZED.has(l.sponsorship.status) ? l.orphan.display_name : null,
      target: null,
      months,
      runs: monthRuns(months),
      glow: glowOf(months.length),
      halo: hasHalo(country, at, reports, idx),
      href: paidReceipt ?? `/sponsorships/${l.sponsorship.id}`,
      lastProven: months.at(-1)?.month ?? null,
    });
  }
  const pledges = [...input.qualification, ...input.inKind];
  for (const p of pledges) {
    const proven =
      p.kind === "in_kind"
        ? (p as InKindImpact).deliveries.filter((d) => d.stage === "delivered" && d.documented)
            .length
        : 0;
    stars.push({
      id: `${p.kind === "in_kind" ? "k" : "q"}-${p.id}`,
      kind: p.kind,
      at: p.at,
      month: ym(p.at),
      country: p.place ?? (p.scope === "country" ? p.label : null),
      childName: null,
      // a pledge to one child names that child: never shown here
      target: p.scope === "orphan" ? null : p.label,
      months: [],
      runs: [],
      glow: glowOf(proven),
      halo: hasHalo(p.place ?? (p.scope === "country" ? p.label : null), p.at, reports, idx),
      href: `#pledge-${p.id}`,
      lastProven: null,
    });
  }
  return stars.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}

/** the first and last month the sky spans (inclusive) */
export function skySpan(stars: readonly ConstellationStar[]): { from: string; to: string } | null {
  const all = stars.flatMap((s) => [s.month, ...s.months.map((m) => m.month)]).sort();
  if (all.length === 0) return null;
  return { from: all[0]!, to: all.at(-1)! };
}

/** a month's horizontal position, 0..1, within the span */
export function monthPosition(month: string, span: { from: string; to: string }): number {
  const a = monthIndex(span.from);
  const b = monthIndex(span.to);
  if (b <= a) return 0.5;
  return (monthIndex(month) - a) / (b - a);
}

/**
 * K5: the sponsorship stars new since the last visit, from the same «جديد» snapshot «أثري» keeps
 * (`kh-impact-seen`, evidence row id → step reached; the trial borrows `impact.previousVisit`).
 * A star is new when none of its rows was in the snapshot, or one of its rows moved on since.
 * No snapshot (a first visit) marks nothing; pledges have no row there and never fade.
 */
export function freshStarIds(
  rows: readonly Pick<EvidenceMonth, "id" | "reached" | "issue" | "upcoming">[],
  before: Readonly<Record<string, number>> | null | undefined,
): string[] {
  if (!before) return [];
  const sid = (id: string) => id.slice(0, id.lastIndexOf(":"));
  const known = new Set(Object.keys(before).map(sid));
  const out = new Set<string>();
  for (const r of rows) {
    if (r.upcoming) continue;
    const s = sid(r.id);
    const moved = !r.issue && r.reached > (before[r.id] ?? 0);
    if (!known.has(s) || moved) out.add(`s-${s}`);
  }
  return [...out];
}
