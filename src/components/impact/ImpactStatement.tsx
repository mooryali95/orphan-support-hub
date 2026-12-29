import { useMemo, type ReactNode } from "react";

import { StrokeRule } from "@/components/brand/StrokeMotif";
import { StatTile } from "@/components/kit/StatTile";
import { MonthNow } from "@/components/impact/MonthNow";
import { useLedgers } from "@/components/sponsorship/ledger-query";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { useNow } from "@/hooks/useHydrated";
import { formatMoney, moneyMonth, riyadhToday } from "@/lib/format";
import { evidenceFromLedger, evidenceTotals, writeGiven } from "@/lib/impact-evidence";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import type { KindSummaryPart } from "@/lib/impact-record";
import type { MySponsorship } from "@/lib/sponsorships.functions";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/impact/ImpactStatement", {
  ar: {
    eyebrow: (month: string) => `لوحة أثرك · ${month}`,
    eyebrowPlain: "لوحة أثرك",
    since: (month: string) => `منذ ${month}`,
    children: pluralOf(
      {
        one: "طفلٌ واحد في رعايتك",
        two: "طفلان في رعايتك",
        few: "{0} أطفال في رعايتك",
        many: "{0} طفلًا في رعايتك",
        other: "{0} طفل في رعايتك",
      },
      0,
      "ar",
    ),
    delivered: pluralOf(
      {
        one: "شهرٌ واحد وصل بمستند",
        two: "شهران وصلا بمستند",
        few: "{0} أشهر وصلت بمستند",
        many: "{0} شهرًا وصلت بمستند",
        other: "{0} شهر وصلت بمستند",
      },
      0,
      "ar",
    ),
    noneDelivered: "لم يصل شهرٌ بمستند بعد",
    programmes: pluralOf(
      {
        one: "برنامج تأهيل",
        two: "برنامجا تأهيل",
        few: "{0} برامج تأهيل",
        many: "{0} برنامج تأهيل",
        other: "{0} برنامج تأهيل",
      },
      0,
      "ar",
    ),
    deliveries: pluralOf(
      {
        one: "تسليمٌ عينيّ واحد",
        two: "تسليمان عينيّان",
        few: "{0} تسليمات عينية",
        many: "{0} تسليمًا عينيًّا",
        other: "{0} تسليم عيني",
      },
      0,
      "ar",
    ),
    inKindPledges: pluralOf(
      {
        one: "تعهّدٌ عينيّ قيد التجهيز",
        two: "تعهّدان عينيّان قيد التجهيز",
        few: "{0} تعهّدات عينية قيد التجهيز",
        many: "{0} تعهّدًا عينيًّا قيد التجهيز",
        other: "{0} تعهّد عيني قيد التجهيز",
      },
      0,
      "ar",
    ),
    figures: "أرقام أثرك من السجلّ",
    tileDelivered: "أشهر وصلت بمستند",
    tileGiven: "مجموع عطائك، كلّ عملة وحدها",
    tileChildren: "أطفال في رعايتك",
    noGiven: "لا دفعة مؤكّدة بعد",
    sample: "أرقام نموذجية من التجربة",
    openRecord: "افتح سجلّ الأثر",
    openStatement: "افتح كشف السنة",
    openChildren: "إلى أطفالك",
  },
  en: {
    eyebrow: (month: string) => `Your impact statement · ${month}`,
    eyebrowPlain: "Your impact statement",
    since: (month: string) => `Since ${month}`,
    children: pluralOf({ one: "one child in your care", other: "{0} children in your care" }),
    delivered: pluralOf({
      one: "one month delivered with a document",
      other: "{0} months delivered with a document",
    }),
    noneDelivered: "no month delivered with a document yet",
    programmes: pluralOf({
      one: "one qualification programme",
      other: "{0} qualification programmes",
    }),
    deliveries: pluralOf({ one: "one in-kind delivery", other: "{0} in-kind deliveries" }),
    inKindPledges: pluralOf({
      one: "one in-kind pledge in preparation",
      other: "{0} in-kind pledges in preparation",
    }),
    figures: "Your figures from the record",
    tileDelivered: "Months delivered with a document",
    tileGiven: "Your total giving, each currency on its own",
    tileChildren: "Children in your care",
    noGiven: "No confirmed payment yet",
    sample: "Sample figures from the demo",
    openRecord: "Open the impact record",
    openStatement: "Open the year statement",
    openChildren: "To your children",
  },
});

const running = (s: MySponsorship) =>
  !!s.orphan && (s.status === "active" || s.status === "paused");

/**
 * the statement letterhead of «أثري» and its row of figures, shared by the real page and the
 * trial. Every figure is counted from the ledger (`sponsor.ledger` through the data port, the
 * same cache the child cards read), opens its proof, and money stays in its own currency.
 */
export function ImpactStatement({
  list,
  title,
  banner,
  sample = false,
  statementLink,
  kinds,
  className,
}: {
  /** the donor's other kinds of giving, named after the children (`kindSummary`); never summed */
  kinds?: KindSummaryPart[];
  list: MySponsorship[];
  /** the page's h1 when the page has no shell heading of its own (the trial) */
  title?: string;
  /** the trial's one sample note, set inside the letterhead */
  banner?: ReactNode;
  sample?: boolean;
  /** the year statement, as a link the page builds (real or trial route) */
  statementLink: (props: { className: string; children: ReactNode }) => ReactNode;
  className?: string;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const now = useNow();
  const started = list.filter((s) => s.orphan && s.status !== "pending_payment");
  const ledgers = useLedgers(started.map((s) => s.id));
  const loading = ledgers.some((q) => q.isLoading);
  const { rows, totals, told } = useMemo(
    () => {
      const rows = ledgers.flatMap((q) =>
        q.data?.ledger ? evidenceFromLedger(q.data.ledger) : [],
      );
      // a zero in «أشهر وصلت» would be news we do not have where transfers are not told
      return { rows, totals: evidenceTotals(rows), told: rows.some((r) => r.told !== false) };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ledgers.map((q) => q.dataUpdatedAt).join()],
  );
  const inCare = list.filter(running).length;
  const since = started
    .map((s) => moneyMonth(s.started_at ?? s.created_at))
    .sort()
    .at(0);
  const nowMonth = now === null ? null : riyadhToday(new Date(now)).slice(0, 7);
  const summary = [
    since ? c.since(monthLabel(since, locale)) : null,
    c.children(inCare),
    loading || !told
      ? null
      : totals.delivered === 0
        ? c.noneDelivered
        : c.delivered(totals.delivered),
    ...(kinds ?? []).map((k) =>
      k.kind === "qualification"
        ? c.programmes(k.n)
        : k.kind === "in_kind"
          ? k.unit === "delivery"
            ? c.deliveries(k.n)
            : c.inKindPledges(k.n)
          : null,
    ),
  ].filter(Boolean);
  const given =
    totals.given.length === 0
      ? c.noGiven
      : totals.given.map((t) => writeGiven(t, locale)).join(" · ");
  // one statement band: three figures on one card, parted by hairlines, one number size and
  // one label structure on every cell; on phones the three still sit in one row
  const tile =
    "h-full rounded-none border-0 bg-transparent p-3 sm:px-6 sm:py-5 [&>p:first-child]:text-title sm:[&>p:first-child]:text-h2 [&>p:nth-child(2)]:text-caption sm:[&>p:nth-child(2)]:text-small";
  const tileLink =
    "block h-full hover:bg-secondary/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

  return (
    <div className={className}>
      <header className="reveal" data-statement-head>
        <p className="text-caption font-semibold text-bridge-ink">
          {nowMonth ? c.eyebrow(monthLabel(nowMonth, locale)) : c.eyebrowPlain}
        </p>
        {title && <h1 className="mt-2 text-h1 font-bold text-balance">{title}</h1>}
        {/* the sponsor's first question, answered before any figure: did this month arrive? */}
        <MonthNow list={started} rows={rows} loading={loading} className="mt-4" />
        {started.length > 0 && (
          <p className="mt-3 max-w-[62ch] text-body text-muted-foreground text-pretty">
            {summary.map((part, i) => (
              <span key={i}>
                {i > 0 && (
                  <span aria-hidden="true" className="text-muted-foreground/50">
                    {" · "}
                  </span>
                )}
                <bdi>{part}</bdi>
              </span>
            ))}
          </p>
        )}
        {banner && <div className="mt-4">{banner}</div>}
        <StrokeRule className="mt-6 hidden border-t border-border lg:flex [&>svg]:-mt-2" />
      </header>

      {started.length > 0 && (
        <section
          aria-label={c.figures}
          className="reveal mt-5 sm:mt-6"
          style={{ animationDelay: "110ms" }}
          data-statement-figures
        >
          <h2 className="sr-only">{c.figures}</h2>
          <div
            className={cn(
              "grid divide-x divide-border overflow-hidden rounded-2xl border border-border bg-card",
              told ? "grid-cols-3" : "grid-cols-2",
            )}
          >
            {told && (
              <a href="#impact-record" className={tileLink}>
                <span className="sr-only">{c.openRecord}</span>
                <StatTile
                  label={c.tileDelivered}
                  value={String(totals.delivered)}
                  loading={loading}
                  countOnLoad
                  className={tile}
                />
              </a>
            )}
            <a href="#children-now" className={tileLink}>
              <span className="sr-only">{c.openChildren}</span>
              <StatTile
                label={c.tileChildren}
                value={String(inCare)}
                tone="muted"
                countOnLoad
                className={tile}
              />
            </a>
            {statementLink({
              className: tileLink,
              children: (
                <StatTile
                  label={c.tileGiven}
                  value={given}
                  tone="gold"
                  loading={loading}
                  className={tile}
                />
              ),
            })}
          </div>
          {sample && <p className="mt-2 text-end text-caption text-muted-foreground">{c.sample}</p>}
        </section>
      )}
    </div>
  );
}
