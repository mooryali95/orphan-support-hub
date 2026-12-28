import { DemoCode } from "@/components/DemoCode";
import { codeFont, displayCode, isDemoCode } from "@/lib/demo-label";
import { cn } from "@/lib/utils";
import type { Locale } from "@/lib/locale";
import type { ReactNode } from "react";
import { StateChip } from "@/components/ui/state-chip";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Printer } from "lucide-react";

import { InstitutionLockup } from "@/components/brand/OwnerLockup";
import { StrokeRule } from "@/components/brand/StrokeMotif";
import { VerifiedSeal } from "@/components/brand/VerifiedSeal";
import { Name } from "@/components/kit/Name";
import { useLedgers } from "@/components/sponsorship/ledger-query";
import { hijriLabel, monthLabel } from "@/components/sponsorship/sponsor-format";
import { DedicationLine } from "@/components/support/DedicationLine";
import { useGiftDedications } from "@/components/support/use-gift-dedications";
import { Button } from "@/components/ui/button";
import { brandFor } from "@/config/brand";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { formatDate, formatMoneyExact as exactMoney, isolate, riyadhToday } from "@/lib/format";
import { relationOf } from "@/lib/gift-dedication";
import type { SponsorshipLedger } from "@/lib/ledger.functions";
import { defineCopy, dirOf, useCopy, useLocale } from "@/lib/locale";
import { statementFor, statementYears } from "@/lib/sponsor-center";
import { listMySponsorships } from "@/lib/sponsorships.functions";
import { TableScroll } from "@/components/ui/table-scroll";

const COPY = defineCopy("components/sponsorship/AnnualStatement", {
  ar: {
    title: "سجلّ التبرّعات",
    titleYear: (year: number) => `سجلّ التبرّعات لعام ${year}`,
    lead: "كلّ دفعةٍ في السنة الميلادية عبر كفالاتك، مجموعةً بالطفل، ومجاميعها بكلّ عملةٍ وحدها.",
    back: "العودة إلى أثري",
    year: "السنة",
    print: "طباعة أو حفظ PDF",
    loading: "يُحمَّل السجلّ…",
    loadFailed: "تعذّر تحميل كفالاتك. حاول مرّةً أخرى.",
    retry: "إعادة المحاولة",
    partial: "تعذّر تحميل سجلّ بعض الكفالات، فهذا السجلّ ناقص. أعد المحاولة قبل حفظه.",
    empty: (year: number) => `لا دفعات في ${year}.`,
    file: (code: string) => `ملفّ ${code}`,
    month: "الشهر",
    invoice: "رقم الإيصال",
    paidOn: "تاريخ الدفع",
    refundedOn: "تاريخ الردّ",
    creditNote: (no: string) => `إشعار دائن ${no}`,
    amount: "المبلغ",
    providerReceipt: "إيصال المزوّد",
    refundedTitle: "مبالغ رُدّت إليك (تُطرح)",
    totals: "المجموع بكلّ عملة",
    currency: "العملة",
    received: "ما دُفع",
    refunded: "ما رُدّ",
    net: "الصافي",
    issued: (date: string) => `صدر في ${date}.`,
    note: "يضمّ السجلّ ما دُفع وحده؛ وما رُدّ يُسرد ويُطرح، والمعلّق والمتعثّر لا يدخل. لا تُجمع عملتان في رقمٍ واحد.",
    zakat:
      "أهلية الزكاة تتبع السياسة التي تنشرها الندوة. هذا السجلّ لا يصنّف التبرّعات زكاةً ولا يذكر خصماً ضريبياً.",
    sample: "بيانات نموذجية · محاكاة",
    watermark: "نموذجٌ محاكى للتجربة، وليس مستنداً رسمياً",
    sampleNote: "بياناتٌ نموذجية من التجربة: لم يُدفع شيء، وهذا ليس مستنداً رسمياً.",
    child: "الطفل",
  },
  en: {
    title: "Record of donations",
    titleYear: (year: number) => `Record of donations for ${year}`,
    lead: "Every payment in the calendar year across your sponsorships, grouped by child, with totals in each currency on its own.",
    back: "Back to my impact",
    year: "Year",
    print: "Print or save as PDF",
    loading: "Loading the record…",
    loadFailed: "Your sponsorships couldn't load. Please try again.",
    retry: "Try again",
    partial:
      "Some sponsorship records couldn't load, so this record is incomplete. Try again before saving it.",
    empty: (year: number) => `No payments in ${year}.`,
    file: (code: string) => `File ${code}`,
    month: "Month",
    invoice: "Receipt number",
    paidOn: "Paid on",
    refundedOn: "Refunded on",
    creditNote: (no: string) => `Credit note ${no}`,
    amount: "Amount",
    providerReceipt: "Provider receipt",
    refundedTitle: "Amounts refunded to you (subtracted)",
    totals: "Totals by currency",
    currency: "Currency",
    received: "Paid",
    refunded: "Refunded",
    net: "Net",
    issued: (date: string) => `Issued on ${date}.`,
    note: "This record includes payments made only; refunded amounts are listed and subtracted, and pending or failed ones are left out. Two currencies are never added into one figure.",
    zakat:
      "Zakat eligibility follows the policy WAMY publishes. This record does not classify donations as zakat and makes no claim of tax deductibility.",
    sample: "Sample data · simulated",
    watermark: "A simulated sample for the trial, not an official document",
    sampleNote:
      "Sample data from the trial: nothing was paid and this is not an official document.",
    child: "Child",
  },
});

/**
 * سجلّ التبرّعات السنوي — صفحةٌ للطباعة أو الحفظ PDF، بتخطيط تقرير الكفالة. يُبنى من
 * `listMySponsorships` ثم سجلّ كلّ كفالة عبر منفذ البيانات (`sponsor.ledger`)، فتعرضه التجربة
 * ببياناتها النموذجية. لا يسمّي شيئاً «زكاة»: لا حقل زكاةٍ في البيانات ولا سياسة منشورة هنا.
 */
export function AnnualStatement({
  year,
  sample = false,
  backTo,
  yearHref,
  emptyAction,
}: {
  year: number;
  /** a next step under the empty state (the trial links back to choosing a child) */
  emptyAction?: ReactNode;
  /** التجربة: شارة «نموذجي · محاكاة» ظاهرة في الشاشة وفي المطبوع */
  sample?: boolean;
  backTo: string;
  /** مسار سنةٍ أخرى */
  yearHref: (y: number) => string;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const brand = brandFor(locale);
  const navigate = useNavigate();
  const fetchList = useDataFn("sponsor.manage.list", listMySponsorships);
  const list = useQuery({ queryKey: useDataKey(["my-sponsorships"]), queryFn: () => fetchList() });
  const ids = (list.data?.sponsorships ?? [])
    .filter((s) => s.status !== "pending_payment")
    .map((s) => s.id);
  const results = useLedgers(ids);
  const dedications = useGiftDedications();
  const ledgers = results.flatMap((r) =>
    r.data?.ok && r.data.ledger ? [r.data.ledger as SponsorshipLedger] : [],
  );
  const loading = list.isPending || results.some((r) => r.isLoading);
  const failed = list.isError || Boolean(list.data?.error);
  const partial = !loading && results.some((r) => r.isError || (r.data && !r.data.ok));
  const st = statementFor(year, ledgers);
  // the seal stands only on a real, loaded statement with records: never on a sample or an empty year
  const sealed = !sample && !loading && !failed && st.children.length > 0;
  const thisYear = Number(riyadhToday().slice(0, 4));
  const years = [...new Set([thisYear, year, ...statementYears(ledgers)])].sort((a, b) => b - a);

  // the trial twin sits inside the trial shell's own <main>: one main landmark per page
  const Root = sample ? "div" : "main";
  return (
    <Root
      dir={dirOf(locale)}
      className="print-doc mx-auto max-w-3xl bg-background px-4 py-8 sm:px-6 sm:py-10 print:max-w-none print:p-0"
    >
      {sample && (
        <div className="print-watermark" aria-hidden="true">
          <span>{c.watermark}</span>
        </div>
      )}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={backTo as "/"} className="inline-flex min-h-11 items-center text-sm underline">
          {c.back}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={c.year}
            value={year}
            onChange={(e) => void navigate({ to: yearHref(Number(e.target.value)) as "/" })}
            className="h-11 rounded-md border border-input bg-background px-3 text-base md:text-sm"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <Button className="min-h-11" onClick={() => window.print()} disabled={loading}>
            <Printer className="size-4" aria-hidden="true" /> {c.print}
          </Button>
        </div>
      </div>

      {/* one letterhead: the lockup once, then a single owner line (the logo already names WAMY) */}
      <header className="flex flex-col gap-3 border-b-2 border-primary pb-4 sm:flex-row sm:items-end sm:justify-between">
        <InstitutionLockup />
        <p className="text-xs text-muted-foreground sm:max-w-[16rem] sm:text-end">
          {brand.ownerLine}
        </p>
      </header>
      {/* the letterhead's signature: the twin strokes set into the wine rule, on screen and in print */}
      <StrokeRule className="-mt-[0.6rem]" />

      {sample && (
        <p className="mt-6 rounded-xl border-2 border-dashed border-bridge/60 p-3 text-sm leading-7 font-semibold text-bridge-ink">
          {c.sampleNote}
        </p>
      )}

      <h1 className="text-h1 mt-8 flex items-center gap-3 font-bold text-balance">
        {/* the platform's seal: a record kept on Kahatayn, not an outside audit */}
        {sealed && <VerifiedSeal size="lg" />}
        {c.titleYear(year)}
      </h1>
      <p className="mt-2 text-sm leading-7 text-muted-foreground">{c.lead}</p>

      {failed ? (
        <div role="alert" className="mt-8 rounded-2xl border border-border p-6 text-center">
          <p className="text-destructive">{c.loadFailed}</p>
          <Button variant="outline" className="mt-3" onClick={() => void list.refetch()}>
            {c.retry}
          </Button>
        </div>
      ) : loading ? (
        <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {c.loading}
        </p>
      ) : (
        <>
          {partial && (
            <p role="alert" className="mt-6 rounded-xl bg-destructive/8 p-3 text-sm leading-7">
              {c.partial}
            </p>
          )}
          {st.children.length === 0 ? (
            <div className="mt-8 rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              <p>{c.empty(year)}</p>
              {emptyAction && <div className="mt-4 print:hidden">{emptyAction}</div>}
            </div>
          ) : (
            st.children.map((ch) => (
              <section key={ch.sponsorshipId} className="mt-8 break-inside-avoid">
                <h2 className="text-lg font-bold">
                  <Name>{ch.name}</Name>{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    ·{" "}
                    {isDemoCode(ch.code) ? (
                      <DemoCode code={ch.code} />
                    ) : (
                      <bdi>{c.file(ch.code)}</bdi>
                    )}
                  </span>
                </h2>
                <DedicationLine
                  relation={relationOf(dedications, "sponsorship", ch.sponsorshipId)}
                  className="mt-1"
                />
                <Lines label={ch.name} lines={ch.paid} locale={locale} c={c} />
                {ch.refunded.length > 0 && (
                  <>
                    <h3 className="mt-4 text-sm font-bold">{c.refundedTitle}</h3>
                    <Lines
                      label={`${ch.name}: ${c.refundedTitle}`}
                      lines={ch.refunded}
                      locale={locale}
                      c={c}
                      negative
                    />
                  </>
                )}
              </section>
            ))
          )}

          {st.totals.length > 0 && (
            <section className="mt-10 break-inside-avoid" aria-labelledby="st-totals">
              <h2 id="st-totals" className="text-lg font-bold">
                {c.totals}
              </h2>
              <TableScroll label={c.totals} className="mt-3">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th className="py-2 text-start font-semibold">{c.currency}</th>
                      <th className="py-2 text-end font-semibold">{c.received}</th>
                      <th className="py-2 text-end font-semibold">{c.refunded}</th>
                      <th className="py-2 text-end font-semibold">{c.net}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {st.totals.map((t) => (
                      <tr key={t.currency} className="border-b border-border/60">
                        <td className="py-2">
                          <bdi dir="ltr">{t.currency}</bdi>
                        </td>
                        <td className="py-2 text-end tabular-nums">
                          {exactMoney(t.received, t.currency, locale)}
                        </td>
                        <td className="py-2 text-end tabular-nums">
                          {t.refunded > 0
                            ? `−${exactMoney(t.refunded, t.currency, locale)}`
                            : exactMoney(0, t.currency, locale)}
                        </td>
                        <td className="py-2 text-end font-bold tabular-nums">
                          {exactMoney(t.net, t.currency, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            </section>
          )}
        </>
      )}

      <footer className="mt-10 space-y-2 border-t border-border pt-4 text-xs leading-6 text-muted-foreground">
        <p>
          {c.issued(formatDate(new Date().toISOString(), locale))} {c.note}
        </p>
        <p>{c.zakat}</p>
        {sample && (
          <p>
            <StateChip tone="sample">{c.sample}</StateChip>
          </p>
        )}
      </footer>
    </Root>
  );
}

function Lines({
  label,
  lines,
  locale,
  c,
  negative = false,
}: {
  label: string;
  lines: ReturnType<typeof statementFor>["children"][number]["paid"];
  locale: string;
  c: (typeof COPY)["ar"];
  negative?: boolean;
}) {
  return (
    <TableScroll label={label} className="mt-3">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            <th className="py-2 text-start font-semibold">{c.month}</th>
            <th className="py-2 text-start font-semibold">{c.invoice}</th>
            <th className="hidden py-2 text-start font-semibold sm:table-cell print:table-cell">
              {negative ? c.refundedOn : c.paidOn}
            </th>
            <th className="py-2 text-end font-semibold">{c.amount}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((p) => (
            <tr key={p.invoice_no} className="border-b border-border/60 align-top">
              <td className="py-2 pe-2">
                {monthLabel(p.month, locale)}
                <span className="block text-xs text-muted-foreground">
                  {hijriLabel(p.month, locale)}
                </span>
              </td>
              <td className="py-2 pe-2">
                <bdi
                  dir={isDemoCode(p.invoice_no) ? "auto" : "ltr"}
                  className={cn(
                    codeFont(p.invoice_no),
                    "text-xs",
                    isDemoCode(p.invoice_no) ? "break-all" : "whitespace-nowrap",
                  )}
                >
                  {displayCode(p.invoice_no, locale as Locale, "receipt")}
                </bdi>
                {negative && p.creditNote && (
                  <span className="block text-xs text-muted-foreground">
                    {c.creditNote(isolate(p.creditNote))}
                  </span>
                )}
                {/* on a phone the refund's own day still shows, under its number: a fourth column
                    cut the number or the amount in two */}
                {negative && p.refundedOn && (
                  <span className="block text-xs text-muted-foreground sm:hidden print:hidden">
                    {c.refundedOn} {formatDate(p.refundedOn, locale)}
                  </span>
                )}
                {p.receipt_url && (
                  <a
                    href={p.receipt_url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="block text-xs text-primary underline print:hidden"
                  >
                    {c.providerReceipt}
                  </a>
                )}
              </td>
              <td className="hidden py-2 pe-2 sm:table-cell print:table-cell">
                {negative
                  ? p.refundedOn
                    ? formatDate(p.refundedOn, locale)
                    : ""
                  : formatDate(p.paid_at, locale)}
              </td>
              <td className="py-2 text-end tabular-nums whitespace-nowrap">
                {negative ? "−" : ""}
                {exactMoney(p.amount, p.currency, locale)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}
