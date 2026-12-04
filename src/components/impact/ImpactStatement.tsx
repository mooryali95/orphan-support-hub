import { useMemo, type ReactNode } from "react";

import { StrokeRule } from "@/components/brand/StrokeMotif";
import { StatTile } from "@/components/kit/StatTile";
import { useLedgers } from "@/components/sponsorship/ledger-query";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { useNow } from "@/hooks/useHydrated";
import { formatMoney } from "@/lib/format";
import { evidenceFromLedger, evidenceTotals } from "@/lib/impact-evidence";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import type { KindSummaryPart } from "@/lib/impact-record";
import type { MySponsorship } from "@/lib/sponsorships.functions";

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
    sample: "رقم نموذجي",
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
    sample: "Sample figure",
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
  const totals = useMemo(
    () =>
      evidenceTotals(
        ledgers.flatMap((q) => (q.data?.ledger ? evidenceFromLedger(q.data.ledger) : [])),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ledgers.map((q) => q.dataUpdatedAt).join()],
  );
  const inCare = list.filter(running).length;
  const since = started
    .map((s) => (s.started_at ?? s.created_at).slice(0, 7))
    .sort()
    .at(0);
  const nowMonth = now === null ? null : new Date(now).toISOString().slice(0, 7);
  const summary = [
    since ? c.since(monthLabel(since, locale)) : null,
    c.children(inCare),
    loading ? null : totals.delivered === 0 ? c.noneDelivered : c.delivered(totals.delivered),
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
      : totals.given.map((t) => formatMoney(t.amount, t.currency, locale)).join(" · ");
  const hint = sample ? c.sample : undefined;
  // one figure size and one label structure on every tile; on phones the three sit in one row
  const tile =
    "h-full p-3 sm:p-5 [&>p:first-child]:text-h3 sm:[&>p:first-child]:text-h2 [&>p:nth-child(2)]:text-caption sm:[&>p:nth-child(2)]:text-small";
  const tileLink =
    "block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

  return (
    <div className={className}>
      <header className="reveal" data-statement-head>
        <p className="text-small font-semibold text-muted-foreground">
          {nowMonth ? c.eyebrow(monthLabel(nowMonth, locale)) : c.eyebrowPlain}
        </p>
        {title && <h1 className="mt-1 text-h1 font-bold text-balance">{title}</h1>}
        {started.length > 0 && (
          <p className="mt-2 max-w-[60ch] text-body text-muted-foreground text-pretty">
            {summary.map((part, i) => (
              <span key={i}>
                {i > 0 && <span aria-hidden="true"> · </span>}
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
          className="reveal mt-4 grid grid-cols-3 gap-2 sm:mt-6 sm:gap-4"
          style={{ animationDelay: "60ms" }}
          data-statement-figures
        >
          <h2 className="sr-only">{c.figures}</h2>
          <a href="#impact-record" className={tileLink}>
            <span className="sr-only">{c.openRecord}</span>
            <StatTile
              label={c.tileDelivered}
              value={String(totals.delivered)}
              loading={loading}
              {...(hint ? { hint } : {})}
              className={tile}
            />
          </a>
          <a href="#children-now" className={tileLink}>
            <span className="sr-only">{c.openChildren}</span>
            <StatTile
              label={c.tileChildren}
              value={String(inCare)}
              tone="muted"
              {...(hint ? { hint } : {})}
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
                {...(hint ? { hint } : {})}
                className={tile}
              />
            ),
          })}
        </section>
      )}
    </div>
  );
}
