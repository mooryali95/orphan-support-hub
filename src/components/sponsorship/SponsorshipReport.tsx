import { DemoCode } from "@/components/DemoCode";
import { codeFont, displayCode, isDemoCode } from "@/lib/demo-label";
import { cn } from "@/lib/utils";
import { DirIcon } from "@/components/ui/dir-icon";
import { Link } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { Loader2, Printer } from "lucide-react";

import { KahataynMark } from "@/components/brand/KahataynMark";
import { SampleBadge } from "@/components/impact/SupportImpactParts";
import { Name } from "@/components/kit/Name";
import { useLedger } from "@/components/sponsorship/ledger-query";
import { Button } from "@/components/ui/button";
import { brandFor } from "@/config/brand";
import { useDemo } from "@/lib/demo-mode";
import {
  formatDate,
  formatMoney,
  formatMoneyPaid,
  formatMoneyExact,
  riyadhToday,
} from "@/lib/format";
import {
  handedOf,
  monthsOf,
  monthState,
  refundOf,
  tellsTransfer,
  type LedgerMonth,
} from "@/lib/ledger.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { trialRoute } from "@/lib/trial-gate";
import { TableScroll } from "@/components/ui/table-scroll";

const RequestLine = lazy(() =>
  import("@/components/sponsorship/RequestState").then((m) => ({ default: m.RequestLine })),
);

const COPY = defineCopy("components/sponsorship/SponsorshipReport", {
  ar: {
    loadError: "تعذّر تحميل الكفالة.",
    dashboard: "لوحتي",
    back: "العودة إلى الكفالة",
    year: "السنة",
    print: "طباعة أو حفظ PDF",
    title: (y: string) => `تقرير الكفالة لعام ${y}`,
    sponsorshipOf: "كفالة",
    file: "ملفّ",
    monthly: (m: string) => `${m} شهرياً`,
    paidYear: "المدفوع في السنة",
    paidYearNet: (back: string) => `صافي المدفوع في السنة، بعد ردّ ${back}`,
    returned: (back: string) => `رُدّ منه ${back}`,
    handed: (sum: string) => `سُلّم للأسرة ${sum}`,
    paidMonths: "أشهرٌ مدفوعة",
    delivered: "أشهرٌ وصلت موثّقة",
    month: "الشهر",
    paid: "المدفوع",
    status: "الحالة",
    receipt: "رقم الإيصال",
    code: "رمز التحقق",
    none: "لا أشهر في هذه السنة.",
    notPaid: "لم يُدفع",
    noReceipt: "لا إيصال",
    issued: (d: string) => `صدر في ${d}.`,
    footerDelivered:
      "«الوصول الموثّق» يعني أن الجهة الميدانية سجّلت التسليم ورفعت مستند استلامه؛ المستند محفوظ في المنصّة ولا يمرّ بمراجعةٍ مستقلّة قبل وسمه.",
    footer: "رمز التحقق يثبت أن سجلّ الشهر لم يتغيّر منذ طُبع: قارنه متى شئت بما في صفحة الكفالة.",
    watermark: "نموذجٌ محاكى للتجربة، وليس مستنداً رسمياً.",
    sampleMonth: "شهرٌ نموذجي · للعرض",
    deliveredSample: "أشهرٌ نموذجية للعرض",
  },
  en: {
    loadError: "Could not load the sponsorship.",
    dashboard: "My dashboard",
    back: "Back to the sponsorship",
    year: "Year",
    print: "Print or save as PDF",
    title: (y: string) => `Sponsorship report for ${y}`,
    sponsorshipOf: "Sponsorship of",
    file: "file",
    monthly: (m: string) => `${m} a month`,
    paidYear: "Paid this year",
    paidYearNet: (back: string) => `Paid this year, net of ${back} returned`,
    returned: (back: string) => `${back} returned`,
    handed: (sum: string) => `${sum} handed to the family`,
    paidMonths: "Months paid",
    delivered: "Months delivered with proof",
    month: "Month",
    paid: "Paid",
    status: "Status",
    receipt: "Receipt number",
    code: "Verification code",
    none: "No months in this year.",
    notPaid: "Not paid",
    noReceipt: "No receipt",
    issued: (d: string) => `Issued on ${d}.`,
    footerDelivered:
      "“Delivered with proof” means the field organization recorded the handover and uploaded its receipt document; the document is kept on the platform and is not independently reviewed before it is marked.",
    footer:
      "The verification code shows that a month's record has not changed since this was printed: compare it any time with the sponsorship page.",
    watermark: "A simulated sample for the trial, not an official document.",
    sampleMonth: "Sample month · for display",
    deliveredSample: "Sample months for display",
  },
});

/**
 * تقرير الكفالة السنوي للطباعة أو الحفظ من المتصفّح. لا يحمل إلا ما في سجلّ الكفالة: الاسم
 * المعروض والأشهر وحالاتها. في التجربة يحمل علامة «بيانات نموذجية» وعلامةً مائية.
 */
export function SponsorshipReport({ sponsorshipId }: { sponsorshipId: string }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const brand = brandFor(locale);
  const demo = useDemo();
  const { data, isPending } = useLedger(sponsorshipId);
  const thisYear = riyadhToday().slice(0, 4);
  const [year, setYear] = useState(thisYear);
  const backLink = demo
    ? { to: trialRoute(`/try/sponsorships/${encodeURIComponent(sponsorshipId)}`) }
    : { to: "/sponsorships/$sponsorshipId" as const, params: { sponsorshipId } };

  if (isPending) {
    return (
      <div role="status" className="flex justify-center py-24">
        <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }
  const l = data?.ledger;
  if (!l) {
    return (
      <div role="alert">
        <h1 className="p-10 text-center text-sm font-normal">
          {c.loadError}{" "}
          <Link to={demo ? trialRoute("/try/impact") : "/dashboard"} className="underline">
            {c.dashboard}
          </Link>
        </h1>
      </div>
    );
  }
  const all = monthsOf(l);
  const years = Array.from(new Set(all.map((m) => m.month.slice(0, 4))))
    .sort()
    .reverse();
  const months = all.filter((m) => m.month.startsWith(year) && !m.upcoming).reverse();
  const told = tellsTransfer(l);
  const paid = months.reduce((a, m) => a + Number(m.net ?? m.paid), 0);
  const returned = months.reduce((a, m) => a + (refundOf(m)?.back ?? 0), 0);
  const delivered = months.filter((m) => m.delivery_status === "delivered").length;
  const cur = l.sponsorship.currency;

  return (
    <div className="print-doc relative mx-auto max-w-3xl bg-background px-4 py-10 sm:px-6 print:max-w-none print:p-0">
      {demo && (
        <div className="print-watermark" aria-hidden="true">
          <span>{c.watermark}</span>
        </div>
      )}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link {...backLink} className="inline-flex min-h-11 items-center gap-1 text-sm underline">
          <DirIcon sense="back" kind="arrow" className="size-4" />
          {c.back}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={c.year}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="h-11 rounded-md border border-input bg-background px-3 text-sm"
          >
            {(years.length ? years : [thisYear]).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <Button className="min-h-11" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden="true" /> {c.print}
          </Button>
        </div>
      </div>

      {demo && (
        <p className="mb-6 flex flex-wrap items-center gap-2 rounded-xl border border-bridge/40 bg-bridge/8 p-3 text-sm font-bold print:border-2">
          <SampleBadge />
          {c.watermark}
        </p>
      )}

      <header className="flex items-center justify-between gap-4 border-b-2 border-primary pb-4">
        <div className="min-w-0">
          <p className="font-serif text-2xl font-bold text-primary">{brand.name}</p>
          <p className="text-xs text-bridge-ink">{brand.tagline}</p>
        </div>
        <KahataynMark className="h-14 w-auto shrink-0" />
      </header>

      <h1 className="text-h1 mt-8 font-bold">{c.title(year)}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {c.sponsorshipOf} <Name>{l.orphan.display_name}</Name> ·{" "}
        {isDemoCode(l.orphan.code) ? (
          <DemoCode code={l.orphan.code} />
        ) : (
          <>
            {c.file} <Name>{l.orphan.code}</Name>
          </>
        )}{" "}
        · {c.monthly(formatMoney(l.sponsorship.amount, cur, locale))}
      </p>

      <div
        className={cn("mt-6 grid grid-cols-1 gap-3", told ? "sm:grid-cols-3" : "sm:grid-cols-2")}
      >
        {[
          returned > 0
            ? [
                c.paidYearNet(formatMoneyExact(returned, cur, locale)),
                formatMoneyExact(paid, cur, locale),
              ]
            : [c.paidYear, formatMoneyPaid(paid, cur, locale)],
          [c.paidMonths, String(months.filter((m) => Number(m.paid) > 0).length)],
          ...(told ? [[demo ? c.deliveredSample : c.delivered, String(delivered)]] : []),
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border p-4">
            <p className="text-xl font-bold tabular-nums text-primary">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>

      <TableScroll label={c.title(year)} className="mt-8">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th className="py-2 text-start font-semibold">{c.month}</th>
              <th className="py-2 text-start font-semibold">{c.paid}</th>
              <th className="py-2 text-start font-semibold">{c.status}</th>
              <th className="py-2 text-start font-semibold">{c.receipt}</th>
            </tr>
          </thead>
          <tbody>
            {months.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-muted-foreground">
                  {l.request ? (
                    <Suspense fallback={null}>
                      <RequestLine request={l.request} />
                    </Suspense>
                  ) : (
                    c.none
                  )}
                </td>
              </tr>
            ) : (
              months.map((m) => (
                <tr key={m.month} className="border-b border-border/60">
                  <td className="whitespace-nowrap py-2 pe-3 tabular-nums">
                    <bdi dir="ltr">{m.month}</bdi>
                  </td>
                  <td className="py-2 pe-3 tabular-nums">
                    <PaidCell m={m} currency={cur} />
                  </td>
                  <td className="py-2 pe-3">
                    {/* a sample month never claims verification */}
                    {isDemoCode(m.receipt) && monthState(m, locale).tone === "done"
                      ? c.sampleMonth
                      : monthState(m, locale, told).label}
                    <HandedLine m={m} />
                  </td>
                  <td className="py-2">
                    <MonthReceipts m={m} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableScroll>

      <footer className="mt-10 border-t border-border pt-4 text-xs leading-6 text-muted-foreground">
        {c.issued(formatDate(new Date().toISOString(), locale))} {told && c.footerDelivered}{" "}
        {c.footer} «{brand.tagline}».
      </footer>
    </div>
  );
}

/** رقم إيصال كلّ دفعةٍ في الشهر كما يحمله صاحبها، وتحته رمز التحقق من سجلّ الشهر. */
function MonthReceipts({ m }: { m: LedgerMonth }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const numbers = (m.payments ?? []).map((p) => p.invoice_no);
  if (isDemoCode(m.receipt) || isDemoCode(numbers[0]))
    return <bdi className="text-xs">{displayCode(m.receipt ?? numbers[0], locale, "receipt")}</bdi>;
  if (numbers.length === 0 && !m.receipt) return <span className="text-xs">{c.noReceipt}</span>;
  return (
    <>
      {numbers.map((no) => (
        <bdi key={no} dir="ltr" className="block font-mono text-xs">
          {no}
        </bdi>
      ))}
      {m.receipt && (
        <span className="block text-xs text-muted-foreground">
          {c.code}{" "}
          <bdi dir="ltr" className="font-mono">
            {m.receipt}
          </bdi>
        </span>
      )}
    </>
  );
}

/** بجوار «وصل» ما سُلّم للأسرة حقّاً: المدفوع في عموده. */
function HandedLine({ m }: { m: LedgerMonth }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const handed = handedOf(m)?.map((x) => formatMoneyExact(x.amount, x.currency, locale));
  if (!handed) return null;
  return (
    <span className="block text-xs text-muted-foreground tabular-nums">
      {c.handed(handed.join(" + "))}
    </span>
  );
}

/** ما دُفع في الشهر، وتحته ما رُدّ منه إن رُدّ شيء. */
function PaidCell({ m, currency }: { m: LedgerMonth; currency: string }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const back = refundOf(m);
  if (!back)
    return <>{Number(m.paid) > 0 ? formatMoneyPaid(m.paid, currency, locale) : c.notPaid}</>;
  return (
    <>
      {formatMoneyExact(back.paid, currency, locale)}
      <span className="block text-xs text-muted-foreground">
        {c.returned(formatMoneyExact(back.back, currency, locale))}
      </span>
    </>
  );
}
