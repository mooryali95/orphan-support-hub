import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  METRICS,
  PERIODS,
  QUALITY_CHECKS,
  retentionPct,
  rollupStalled,
  type CohortCell,
} from "@/lib/contact-center/analytics";
import { getAnalytics } from "@/lib/contact-center/analytics.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { TableScroll } from "@/components/ui/table-scroll";

const COPY = defineCopy("components/admin/contact-center/CommsAnalytics", {
  ar: {
    title: "تحليلات التواصل",
    lead: "أعداد مجمّعة فقط من التجميع اليومي، بلا أسماء ولا أطفال. كل عدد من 1 إلى 4 يظهر «أقل من 5» لفرق الدول. المبالغ لكل عملة على حدة، دون تحويل.",
    country: "البلد (حرفان، فارغ للكل للمدير)",
    period: "الفترة",
    days: (n: number) => `${n} يوماً`,
    show: "اعرض",
    invalid: "اكتب رمز بلد من حرفين أو اتركه فارغاً.",
    forbidden: "دورك لا يسمح بقراءة هذا النطاق.",
    failed: "تعذّر الطلب.",
    small: "أقل من 5",
    pending: "لم يحن",
    rolled: (d: string) => `آخر تجميع: ${d}`,
    stalled: "التجميع متوقّف منذ ذلك الوقت، فالأعداد ناقصةٌ بعده. أبلغ الفريق التقني.",
    never: "لم يُجمع بعد؛ يجمعه تشغيل المطابقة.",
    totals: "المجاميع",
    metric: "المقياس",
    value: "العدد",
    avgReply: "متوسط أول رد (دقائق)",
    gifts: "العطاء لكل عملة",
    currency: "العملة",
    count: "العدد",
    amount: "المبلغ",
    cohorts: "الأفواج: الكفالات حسب شهر البدء",
    month: "الشهر",
    size: "بدأت",
    kept: (m: number) => `باقية بعد ${m} شهر`,
    ltv: "القيمة الدائمة (صافي بعد الاسترداد)",
    donors: "الداعمون",
    total: "المجموع",
    perDonor: "لكل داعم",
    quality: "جودة البيانات",
    check: "الفحص",
    none: "لا شيء.",
    metrics: {
      contacts_new: "جهات جديدة",
      guests_paid: "دفعات ضيوف",
      guests_claimed: "دعم ضيوف رُبط بحساب",
      sponsorships_started: "كفالات بدأت",
      sponsorships_ended: "كفالات انتهت",
      messages_in: "رسائل واردة",
      messages_out: "رسائل صادرة",
      tickets_opened: "تذاكر فُتحت",
      tickets_resolved: "تذاكر حُلّت",
      first_responses: "أول ردود",
    } as Record<string, string>,
    checks: {
      contacts_without_country: "جهات بلا بلد",
      members_without_confirmed_email: "أعضاء بلا بريد مؤكَّد",
      paid_guests_unlinked: "دفعات ضيوف غير مربوطة بجهة",
      email_collisions_30d: "تعارض بريد في 30 يوماً",
      open_tickets_over_30d: "تذاكر مفتوحة منذ أكثر من 30 يوماً",
      bodies_past_retention: "نصوص تجاوزت مدة الاحتفاظ",
    } as Record<string, string>,
  },
  en: {
    title: "Contact analytics",
    lead: "Aggregated counts only from the daily rollup, with no names and no children. Any count from 1 to 4 shows as “under 5” for country teams. Amounts are per currency, never converted.",
    country: "Country (two letters, empty for all, admins only)",
    period: "Period",
    days: (n: number) => `${n} days`,
    show: "Show",
    invalid: "Enter a two letter country code or leave it empty.",
    forbidden: "Your role cannot read this scope.",
    failed: "The request failed.",
    small: "Under 5",
    pending: "Not yet",
    rolled: (d: string) => `Last rollup: ${d}`,
    stalled:
      "The rollup has stopped since then, so later counts are missing. Tell the technical team.",
    never: "Not rolled up yet; the reconcile run does it.",
    totals: "Totals",
    metric: "Metric",
    value: "Count",
    avgReply: "Average first reply (minutes)",
    gifts: "Giving per currency",
    currency: "Currency",
    count: "Count",
    amount: "Amount",
    cohorts: "Cohorts: sponsorships by start month",
    month: "Month",
    size: "Started",
    kept: (m: number) => `Still active after ${m} months`,
    ltv: "Lifetime value (net of refunds)",
    donors: "Supporters",
    total: "Total",
    perDonor: "Per supporter",
    quality: "Data quality",
    check: "Check",
    none: "Nothing.",
    metrics: {
      contacts_new: "New contacts",
      guests_paid: "Guest payments",
      guests_claimed: "Guest supports claimed",
      sponsorships_started: "Sponsorships started",
      sponsorships_ended: "Sponsorships ended",
      messages_in: "Inbound messages",
      messages_out: "Outbound messages",
      tickets_opened: "Tickets opened",
      tickets_resolved: "Tickets resolved",
      first_responses: "First replies",
    } as Record<string, string>,
    checks: {
      contacts_without_country: "Contacts without a country",
      members_without_confirmed_email: "Members without a confirmed email",
      paid_guests_unlinked: "Guest payments not linked to a contact",
      email_collisions_30d: "Email collisions in 30 days",
      open_tickets_over_30d: "Tickets open for over 30 days",
      bodies_past_retention: "Texts past their retention period",
    } as Record<string, string>,
  },
});

/** لوحة «التواصل» للتحليلات: أعداد فقط، والخلايا الصغيرة مخفية عن فرق الدول في القاعدة. */
export default function CommsAnalytics() {
  const t = useCopy(COPY);
  const locale = useLocale();
  const fetch = useServerFn(getAnalytics);
  const [draft, setDraft] = useState("");
  const [days, setDays] = useState<number>(30);
  const [scope, setScope] = useState<{ country: string | null; days: number }>({
    country: null,
    days: 30,
  });
  const [invalid, setInvalid] = useState(false);
  const q = useQuery({
    queryKey: ["cc-analytics", scope.country, scope.days],
    queryFn: () => fetch({ data: scope }),
  });

  const nf = new Intl.NumberFormat(locale === "ar" ? "ar" : "en", { maximumFractionDigits: 2 });
  const cell = (v: CohortCell | undefined) =>
    v === undefined || v === "pending" ? (
      <span className="text-muted-foreground">{t.pending}</span>
    ) : v === null ? (
      <span className="text-muted-foreground">{t.small}</span>
    ) : (
      <bdi className="tabular-nums">{nf.format(v)}</bdi>
    );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const c = draft.trim().toUpperCase();
    if (c && !/^[A-Z]{2}$/.test(c)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setScope({ country: c || null, days });
  };

  const data = q.data?.ok ? q.data.data : null;
  const error =
    q.data && !q.data.ok ? (q.data.error === "forbidden" ? t.forbidden : t.failed) : null;

  return (
    <section
      className="rounded-3xl border border-border bg-card p-6 shadow-soft"
      aria-labelledby="cc-analytics-title"
      data-comms-analytics
    >
      <h2 id="cc-analytics-title" className="font-display text-xl font-bold">
        {t.title}
      </h2>
      <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">{t.lead}</p>
      <form className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={submit}>
        <Input
          dir="ltr"
          maxLength={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={t.country}
          placeholder={t.country}
        />
        <select
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          aria-label={t.period}
        >
          {PERIODS.map((p) => (
            <option key={p} value={p}>
              {t.days(p)}
            </option>
          ))}
        </select>
        <Button type="submit" disabled={q.isFetching}>
          {t.show}
        </Button>
      </form>
      {invalid && (
        <p className="mt-3 text-sm" role="alert">
          {t.invalid}
        </p>
      )}
      {error && (
        <p className="mt-3 text-sm" role="alert">
          {error}
        </p>
      )}
      <PanelState
        pending={q.isPending}
        failed={q.isError}
        onRetry={() => void q.refetch()}
        empty={false}
        emptyTitle=""
        emptyNext=""
      >
        {null}
      </PanelState>

      {data && (
        <div className="mt-6 space-y-8" aria-live="polite">
          <p className="text-xs text-muted-foreground">
            {data.rolled_at
              ? t.rolled(new Date(data.rolled_at).toLocaleString(locale === "ar" ? "ar" : "en"))
              : t.never}
          </p>
          {rollupStalled(data.rolled_at) && (
            <p role="alert" className="text-sm font-bold">
              {t.stalled}
            </p>
          )}

          <Table caption={t.totals} head={[t.metric, t.value]}>
            {METRICS.map((m) => (
              <tr key={m} className="border-t border-border">
                <th scope="row" className="py-2 text-start font-normal">
                  {t.metrics[m]}
                </th>
                <td className="py-2">{cell(data.totals[m] ?? 0)}</td>
              </tr>
            ))}
            <tr className="border-t border-border">
              <th scope="row" className="py-2 text-start font-normal">
                {t.avgReply}
              </th>
              <td className="py-2">{cell(data.totals.first_response_avg_minutes ?? 0)}</td>
            </tr>
          </Table>

          <Table caption={t.gifts} head={[t.currency, t.count, t.amount]} empty={t.none}>
            {data.gifts.map((g) => (
              <tr key={g.currency} className="border-t border-border">
                <th scope="row" className="py-2 text-start font-normal">
                  <bdi dir="ltr">{g.currency}</bdi>
                </th>
                <td className="py-2">{cell(g.count)}</td>
                <td className="py-2">{cell(g.amount)}</td>
              </tr>
            ))}
          </Table>

          <Table
            caption={t.cohorts}
            head={[t.month, t.size, t.kept(1), t.kept(3), t.kept(6)]}
            empty={t.none}
          >
            {data.cohorts.map((c) => (
              <tr key={c.month} className="border-t border-border">
                <th scope="row" className="py-2 text-start font-normal">
                  <bdi dir="ltr">{c.month}</bdi>
                </th>
                <td className="py-2">{cell(c.size)}</td>
                {[c.m1, c.m3, c.m6].map((k, i) => (
                  <td key={i} className="py-2">
                    {cell(k)}
                    {retentionPct(c.size, k) != null && (
                      <span className="ms-1 text-xs text-muted-foreground">
                        ({nf.format(retentionPct(c.size, k)!)}%)
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </Table>

          <Table caption={t.ltv} head={[t.currency, t.donors, t.total, t.perDonor]} empty={t.none}>
            {data.ltv.map((l) => (
              <tr key={l.currency} className="border-t border-border">
                <th scope="row" className="py-2 text-start font-normal">
                  <bdi dir="ltr">{l.currency}</bdi>
                </th>
                <td className="py-2">{cell(l.donors)}</td>
                <td className="py-2">{cell(l.total)}</td>
                <td className="py-2">{cell(l.per_donor)}</td>
              </tr>
            ))}
          </Table>

          <Table caption={t.quality} head={[t.check, t.value]}>
            {QUALITY_CHECKS.filter((k) => k in data.quality).map((k) => (
              <tr key={k} className="border-t border-border" data-quality={k}>
                <th scope="row" className="py-2 text-start font-normal">
                  {t.checks[k]}
                </th>
                <td className="py-2">{cell(data.quality[k] ?? 0)}</td>
              </tr>
            ))}
          </Table>
        </div>
      )}
    </section>
  );
}

function Table({
  caption,
  head,
  empty,
  children,
}: {
  caption: string;
  head: string[];
  empty?: string;
  children: React.ReactNode[] | React.ReactNode;
}) {
  const rows = Array.isArray(children) ? children.filter(Boolean) : [children];
  return (
    <TableScroll label={caption}>
      <table className="w-full text-sm">
        <caption className="mb-2 text-start font-bold">{caption}</caption>
        <thead>
          <tr className="text-muted-foreground">
            {head.map((h) => (
              <th key={h} scope="col" className="pb-2 text-start font-normal">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && empty ? (
            <tr>
              <td colSpan={head.length} className="py-2">
                {empty}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </TableScroll>
  );
}
