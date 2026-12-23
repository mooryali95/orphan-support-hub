/**
 * «سجلّ الأثر» عبر أنواع العطاء الثلاثة: كفالةٌ مادية، وتأهيل، وعيني. دوالّ صافية يقرؤها
 * المنظر الحقيقي والتجربة معاً: الدمج بالتاريخ، والتصفية بالنوع، وعدّ ما لدى الداعم من كلّ
 * نوع لسطر الملخّص. لا جمع بين الأنواع ولا تحويل عملة: كلّ صفٍّ يبقى بدليله هو.
 */
import { moneyMonth } from "@/lib/format";
import {
  deliveryReached,
  journeySteps,
  type InKindImpact,
  type QualificationImpact,
} from "@/lib/support-impact";

export type ImpactKind = "sponsorship" | "qualification" | "in_kind";
/** the order the chips, cards and summary always follow */
export const IMPACT_KINDS: readonly ImpactKind[] = ["sponsorship", "qualification", "in_kind"];
export type KindFilter = ImpactKind | "all";

/** what every record row carries, whatever else its kind adds */
export type KindRow = { id: string; kind: ImpactKind; at: string; month: string };

/** one chronological record, newest first; ties keep a stable order by id */
export function mergeRecord<T extends KindRow>(lists: ReadonlyArray<ReadonlyArray<T>>): T[] {
  return lists
    .flat()
    .slice()
    .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}

export function countKinds(rows: ReadonlyArray<Pick<KindRow, "kind">>): Record<ImpactKind, number> {
  const out: Record<ImpactKind, number> = { sponsorship: 0, qualification: 0, in_kind: 0 };
  for (const r of rows) out[r.kind] += 1;
  return out;
}

/** the kinds with something on record, in the fixed order */
export const kindsPresent = (counts: Record<ImpactKind, number>): ImpactKind[] =>
  IMPACT_KINDS.filter((k) => counts[k] > 0);

/** the filter shows only when there is more than one kind to choose between */
export const showKindFilter = (counts: Record<ImpactKind, number>) =>
  kindsPresent(counts).length > 1;

/** rows of the chosen kind; a filter on a kind the donor no longer has falls back to all */
export function filterRecord<T extends KindRow>(rows: readonly T[], filter: KindFilter): T[] {
  if (filter === "all" || !rows.some((r) => r.kind === filter)) return rows.slice();
  return rows.filter((r) => r.kind === filter);
}

/** how many rows «سجلّ الأثر» shows at once */
export const RECORD_LIMIT = 8;

/**
 * the rows the record shows and, per kind, how many of that kind stay hidden. With «الكل»
 * the newest row of every kind present is always kept within the limit, then the newest of
 * the rest fill it; the result stays chronological (the input's order, newest first).
 */
export function pickRecord<T extends KindRow>(
  rows: readonly T[],
  filter: KindFilter,
  limit: number = RECORD_LIMIT,
): { rows: T[]; hidden: Record<ImpactKind, number> } {
  const pool = filterRecord(rows, filter);
  const keep = new Set<T>();
  if (pool.length > limit) {
    for (const k of IMPACT_KINDS) {
      const newest = pool.find((r) => r.kind === k);
      if (newest && keep.size < limit) keep.add(newest);
    }
    for (const r of pool) {
      if (keep.size >= limit) break;
      keep.add(r);
    }
  } else pool.forEach((r) => keep.add(r));
  const shown = pool.filter((r) => keep.has(r));
  const all = countKinds(pool);
  const seen = countKinds(shown);
  const hidden = { sponsorship: 0, qualification: 0, in_kind: 0 } as Record<ImpactKind, number>;
  for (const k of IMPACT_KINDS) hidden[k] = all[k] - seen[k];
  return { rows: shown, hidden };
}

/** consecutive rows under their month heading, in record order */
export function groupByMonth<T extends KindRow>(
  rows: readonly T[],
): { month: string; rows: T[] }[] {
  const groups: { month: string; rows: T[] }[] = [];
  for (const r of rows) {
    const g = groups.at(-1);
    if (g && g.month === r.month) g.rows.push(r);
    else groups.push({ month: r.month, rows: [r] });
  }
  return groups;
}

/** where a qualification row stands: a child's open stage, `complete`, or a place's `area` */
export type QualificationStage =
  "supervisor" | "before" | "sessions" | "after" | "complete" | "area";

/** a record row of a qualification or in-kind pledge, worded by the component */
export type SupportRecordRow = KindRow & {
  kind: "qualification" | "in_kind";
  /** the pledge's card the row links to (its proof view on the same page) */
  pledgeId: string;
  label: string;
} & (
    | {
        kind: "qualification";
        /** child journey: the open stage, or `complete`; area: sessions accepted of planned */
        stage: QualificationStage;
        held: number;
        planned: number;
      }
    | { kind: "in_kind"; reached: 1 | 2 | 3; ref: string | null; once?: boolean }
  );

const MONTH_MS = 30.44 * 86_400_000;

/**
 * the qualification and in-kind pledges as rows of the record: one row a programme for its
 * measured progress as it stands, one row a delivery month for its documented stage.
 */
export function supportRecord(
  qualification: readonly QualificationImpact[],
  inKind: readonly InKindImpact[],
): SupportRecordRow[] {
  const q = qualification.map((item): SupportRecordRow => {
    const t = Date.parse(item.at);
    const at = Number.isNaN(t)
      ? item.at
      : new Date(t + Math.max(0, item.months) * MONTH_MS).toISOString();
    const base = { id: `q-${item.id}`, kind: "qualification" as const, at, month: moneyMonth(at) };
    if (item.journey) {
      const open = journeySteps(item.journey).find((s) => s.current);
      return {
        ...base,
        pledgeId: item.id,
        label: item.label,
        stage: item.journey.measuredAfter ? "complete" : (open?.key ?? "supervisor"),
        held: item.journey.sessionsHeld,
        planned: item.journey.sessionsPlanned,
      };
    }
    return {
      ...base,
      pledgeId: item.id,
      label: item.label,
      stage: "area",
      held: item.area.sessionsHeld,
      planned: item.area.sessionsPlanned,
    };
  });
  const d = inKind.flatMap((item) =>
    item.deliveries.map((r): SupportRecordRow => ({
      id: `k-${item.id}-${r.id}`,
      kind: "in_kind",
      at: `${r.month}-01`,
      month: r.month,
      pledgeId: item.id,
      label: item.label,
      reached: deliveryReached(r),
      ref: r.ref ?? null,
      ...(item.once ? { once: true } : {}),
    })),
  );
  return [...q, ...d];
}

/** what the statement's summary line names, kind by kind, only for kinds the donor has */
export type KindSummaryPart =
  | { kind: "sponsorship"; n: number }
  | { kind: "qualification"; n: number }
  | { kind: "in_kind"; n: number; unit: "delivery" | "pledge" };

export function kindSummary(input: {
  sponsored: number;
  qualification: readonly QualificationImpact[];
  inKind: readonly InKindImpact[];
}): KindSummaryPart[] {
  const parts: KindSummaryPart[] = [];
  if (input.sponsored > 0) parts.push({ kind: "sponsorship", n: input.sponsored });
  if (input.qualification.length > 0)
    parts.push({ kind: "qualification", n: input.qualification.length });
  if (input.inKind.length > 0) {
    const delivered = input.inKind
      .flatMap((i) => i.deliveries)
      .filter((r) => deliveryReached(r) === 3).length;
    parts.push(
      delivered > 0
        ? { kind: "in_kind", n: delivered, unit: "delivery" }
        : { kind: "in_kind", n: input.inKind.length, unit: "pledge" },
    );
  }
  return parts;
}
