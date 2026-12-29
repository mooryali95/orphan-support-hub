import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Calculator, CheckCircle2, ChevronDown, Download, Hourglass } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { RefusalNote } from "@/components/admin/transfers/parts";
import { SettlementImport } from "@/components/admin/transfers/SettlementImport";
import { SELECT, useSend } from "@/components/admin/transfers/use-transfer";
import { DashboardShell } from "@/components/DashboardShell";
import type { BandFigure } from "@/components/kit/RoleBand";
import { DESK_CARD, DutyNote, DutyRead } from "@/components/staff/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PanelEmpty } from "@/components/ui/panel-state";
import { StateChip, type ChipTone } from "@/components/ui/state-chip";
import { formatDate, formatMoneyPaid, isolate, riyadhToday } from "@/lib/format";
import { jumpTo } from "@/lib/jump-to";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import { refocus } from "@/lib/refocus";
import {
  accountantCsv,
  batchOf,
  monthsBack,
  type AccountBatch,
  type AccountOrg,
  type AccountOverview,
  type AccountPayment,
  type AccountRefund,
  type PaymentRow,
} from "@/lib/staff-duties";
import {
  exportAccountMonth,
  getAccountLines,
  getAccountOverview,
  recordAccountRefund,
} from "@/lib/staff-duties.functions";
import { readMoney } from "@/lib/transfers";
import { prepareTransfer, submitTransfer } from "@/lib/transfers.functions";
import { cn } from "@/lib/utils";

export const ACCOUNT_COPY = defineCopy("components/staff/AccountDesk", {
  ar: {
    role: "المحاسب",
    title: "حسابات الكفالات",
    lead: "تطابق المدفوعات بكشف المزوّد، وتجهّز التحويل، وتسجّل الاسترداد، وتنزّل التقارير. والاعتماد لمديرٍ دائماً، والطفل هنا رقمٌ محاسبيّ لا اسم.",
    fMatch: "مدفوعات تنتظر المطابقة",
    fPrepare: "تحويلات جاهزة للتجهيز",
    fRefund: "استردادات تنتظر التسجيل",
    fAdmin: "تنتظر اعتماد مدير",
    month: "الشهر",
    match: "مطابقة المدفوعات",
    matchLead: "ارفع كشف مزوّد الدفع، فيُطابَق كلّ صفٍّ بدفعته. وما لم يتساوَ يعود إليك بسببه.",
    upload: "ارفع كشف المزوّد",
    matchDone: "كلّ مدفوعات هذا الشهر مطابقة.",
    none: "لا مدفوعات في هذا الشهر",
    noneText: "اختر شهراً آخر من أعلى القائمة.",
    file: (f: string) => `ملفّ ${f}`,
    paid: "المدفوع",
    refunded: "المردود",
    fee: "رسم المزوّد",
    net: "الصافي",
    settledOn: (d: string) => `طوبقت في ${d}`,
    unmatched: "لم تُطابَق",
    byBank: "تحويل بنكي",
    isRefunded: "رُدّت",
    disputed: "منازَعة",
    more: "اعرض البقيّة",
    capped: (shown: number, all: number) => `المعروض ${shown} من ${all}. الكلّ في ملفّ الشهر.`,
    transfers: "التحويل إلى الجهات",
    transfersLead: "جهّز الدفعة وأرسلها، ثم يعتمدها مديرٌ قبل أن يخرج المال.",
    noOrgs: "لا مبالغ تنتظر التحويل",
    noOrgsText: "ما يُدفع ويُطابَق يظهر هنا لكلّ جهةٍ وعملة.",
    ready: "جاهز",
    held: "موقوف",
    files: pluralOf(
      { one: "ملفّ واحد", two: "ملفّان", few: "{0} ملفّات", many: "{0} ملفّاً", other: "{0} ملفّ" },
      0,
      "ar",
    ),
    heldNote: "الموقوف لا يدخل في المجموع. للسؤال عنه ارجع إلى الإدارة.",
    notNamed: "لم تُسمَّ مجهِّزاً لهذه الجهة. يسمّيك مديران من إعداد التحويل.",
    prepare: "جهّز الدفعة",
    refresh: "أعد التجهيز بما استجدّ",
    submit: "أرسلها للاعتماد",
    prepared: (n: string) => `جُهّزت الدفعة ${n}`,
    submitted: (n: string) => `أُرسلت الدفعة ${n} للاعتماد`,
    status: {
      draft: "مجهّزة ولم تُرسل",
      submitted: "تنتظر اعتماد مدير",
      authorised: "اعتُمدت وتنتظر التحويل",
      recorded: "حُوّلت",
    } as Record<AccountBatch["status"], string>,
    lines: "اعرض الملفّات",
    inBatch: "في الدفعة",
    outside: "خارج الدفعة",
    history: "آخر التحويلات",
    historyNone: "لم يُجهَّز تحويلٌ بعد.",
    refunds: "الاستردادات",
    refundsLead: "سجّل ما خرج من البنك فعلاً، ثم يؤكّده مديرٌ قبل أن يُبلَّغ الكافل.",
    refundsNone: "لا استرداد بنكيّاً مطلوباً الآن.",
    own: "دفعتك أنت، ويسجّلها غيرك",
    record: "سجّل الاسترداد",
    day: "تاريخ خروج المبلغ من البنك",
    amount: (c: string) => `المبلغ الذي خرج (${c})`,
    bankRef: "مرجع التحويل البنكي",
    note: "ملاحظة",
    save: "احفظ التسجيل",
    cancel: "إلغاء",
    recorded: "سُجّل الاسترداد، وينتظر مديراً",
    waits: "سُجّل وينتظر تأكيد مدير",
    named: (v: string, r: string) => `${v}: ${r}`,
    report: "تقرير الشهر",
    reportLead: "كلّ عملةٍ وحدها، بلا جمعٍ ولا تحويلٍ بينها. وكلّ تنزيلٍ يُسجَّل باسمك.",
    download: "نزّل ملفّ الشهر",
    downloaded: "نُزّل الملفّ",
    empty: "لا مدفوعات في هذا الشهر، فلا ملفّ يُنزَّل.",
    fileName: (m: string) => `payments-${m}.csv`,
    head: {
      ref: "المرجع",
      provider_ref: "مرجع المزوّد",
      file: "الرقم المحاسبي",
      country: "الدولة",
      month: "شهر الكفالة",
      paid_on: "تاريخ الدفع",
      currency: "العملة",
      paid: "المدفوع",
      refunded: "المردود",
      fee: "رسم المزوّد",
      net: "الصافي",
      settled_on: "تاريخ المطابقة",
      payout_ref: "مرجع الإيداع",
      batch_no: "رقم التحويل",
      sent: "المرسل",
      bank_ref: "مرجع البنك",
      transferred_on: "تاريخ التحويل",
    } as Record<keyof PaymentRow, string>,
  },
  en: {
    role: "Accountant",
    title: "Sponsorship accounts",
    lead: "You match payments with the provider's statement, prepare transfers, record refunds and download reports. An admin always approves, and a child here is an accounting number, never a name.",
    fMatch: "Payments to match",
    fPrepare: "Transfers ready to prepare",
    fRefund: "Refunds to record",
    fAdmin: "Awaiting an admin",
    month: "Month",
    match: "Match payments",
    matchLead:
      "Upload the payment provider's statement and each row is matched with its payment. A row that does not agree comes back with its reason.",
    upload: "Upload the provider's statement",
    matchDone: "Every payment this month is matched.",
    none: "No payments in this month",
    noneText: "Choose another month above the list.",
    file: (f: string) => `File ${f}`,
    paid: "Paid",
    refunded: "Refunded",
    fee: "Provider fee",
    net: "Net",
    settledOn: (d: string) => `Matched on ${d}`,
    unmatched: "Not matched",
    byBank: "Bank transfer",
    isRefunded: "Refunded",
    disputed: "Disputed",
    more: "Show the rest",
    capped: (shown: number, all: number) =>
      `Showing ${shown} of ${all}. The month's file has them all.`,
    transfers: "Transfers to organizations",
    transfersLead:
      "Prepare the batch and send it, then an admin approves it before any money leaves.",
    noOrgs: "Nothing is waiting to be transferred",
    noOrgsText: "Money that is paid and matched shows here for each organization and currency.",
    ready: "Ready",
    held: "On hold",
    files: pluralOf({ one: "{0} file", other: "{0} files" }, 0, "en"),
    heldNote: "What is on hold is left out of the total. Ask the admin team about it.",
    notNamed:
      "You are not named as a preparer for this organization. Two admins name you in the transfer settings.",
    prepare: "Prepare batch",
    refresh: "Prepare again with what is new",
    submit: "Send for approval",
    prepared: (n: string) => `Batch ${n} prepared`,
    submitted: (n: string) => `Batch ${n} sent for approval`,
    status: {
      draft: "Prepared, not sent",
      submitted: "Awaiting an admin's approval",
      authorised: "Approved, awaiting the bank transfer",
      recorded: "Transferred",
    } as Record<AccountBatch["status"], string>,
    lines: "Show the files",
    inBatch: "In the batch",
    outside: "Outside the batch",
    history: "Latest transfers",
    historyNone: "No transfer has been prepared yet.",
    refunds: "Refunds",
    refundsLead:
      "Record what actually left the bank, then an admin confirms it before the sponsor is told.",
    refundsNone: "No bank refund is due now.",
    own: "Your own payment, recorded by someone else",
    record: "Record refund",
    day: "Date the amount left the bank",
    amount: (c: string) => `Amount that left (${c})`,
    bankRef: "Bank transfer reference",
    note: "Note",
    save: "Save the record",
    cancel: "Cancel",
    recorded: "Refund recorded, waiting for an admin",
    waits: "Recorded, awaiting an admin's confirmation",
    named: (v: string, r: string) => `${v}: ${r}`,
    report: "This month's report",
    reportLead:
      "Each currency alone, never added or converted. Every download is recorded in your name.",
    download: "Download the month's file",
    downloaded: "File downloaded",
    empty: "No payments in this month, so there is no file to download.",
    fileName: (m: string) => `payments-${m}.csv`,
    head: {
      ref: "Reference",
      provider_ref: "Provider reference",
      file: "Accounting number",
      country: "Country",
      month: "Sponsorship month",
      paid_on: "Paid on",
      currency: "Currency",
      paid: "Paid",
      refunded: "Refunded",
      fee: "Provider fee",
      net: "Net",
      settled_on: "Matched on",
      payout_ref: "Payout reference",
      batch_no: "Transfer number",
      sent: "Sent",
      bank_ref: "Bank reference",
      transferred_on: "Transferred on",
    } as Record<keyof PaymentRow, string>,
  },
});

const KEY = ["accountant"] as const;
const SHOWN = 8;
const useMoney = () => {
  const locale = useLocale();
  return (n: number, c: string) => formatMoneyPaid(n, c, locale);
};
const useMonthName = () => {
  const locale = useLocale();
  return (m: string) =>
    new Date(`${m}-15T12:00:00Z`).toLocaleDateString(locale, {
      numberingSystem: "latn",
      calendar: "gregory",
      month: "long",
      year: "numeric",
    });
};

/**
 * مكتب المحاسب: مطابقةٌ ثم تحويلٌ ثم استردادٌ ثم تقرير. لا زرّ اعتمادٍ هنا أبداً، ولا اسم طفلٍ ولا رقم ملفّه المنشور
 * (الرقم محاسبيّ)، والموقوف كلمةٌ واحدة بلا سبب.
 */
export function AccountDesk() {
  const t = useCopy(ACCOUNT_COPY);
  const fetchOverview = useServerFn(getAccountOverview);
  const today = riyadhToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const q = useQuery({
    queryKey: [...KEY, "overview", month],
    queryFn: () => fetchOverview({ data: { month } }),
    placeholderData: (before) => before,
  });
  const v = q.data?.ok ? q.data.data : null;
  const prepare = v?.orgs.filter(
    (o) => o.can_prepare && o.ready > 0 && !batchOf(v.batches, o.org_id, o.currency),
  );
  const waiting =
    v &&
    v.batches.filter((b) => b.status === "submitted").length +
      v.refunds.filter((r) => r.recorded).length;
  const figure = (label: string, n: number | null | undefined, id: string, dot: string) => ({
    label,
    value: n === null || n === undefined ? null : String(n),
    waiting: q.isPending,
    dot,
    onClick: () => jumpTo(id),
  });
  const figures: BandFigure[] = [
    figure(t.fMatch, v?.unmatched, "acc-match", "bg-gold"),
    figure(t.fPrepare, prepare?.length, "acc-transfers", "bg-gold"),
    figure(
      t.fRefund,
      v?.refunds.filter((r) => !r.recorded && !r.own).length,
      "acc-refunds",
      "bg-gold",
    ),
    figure(t.fAdmin, waiting, "acc-transfers", "bg-gold-soft"),
  ];
  return (
    <DashboardShell
      title={t.title}
      description={t.lead}
      band={{ role: t.role, icon: <Calculator />, figures: v || !q.data ? figures : [] }}
    >
      <DutyRead
        data={q.data}
        failed={q.isError}
        onRetry={() => void q.refetch()}
        children={(o) => (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <div className="grid min-w-0 gap-6">
              <Match
                key={o.month}
                v={o}
                month={month}
                months={monthsBack(today)}
                onMonth={setMonth}
              />
              <Refunds rows={o.refunds} today={today} />
            </div>
            <div className="grid min-w-0 gap-6">
              <Transfers v={o} today={today} />
            </div>
            <Report v={o} />
          </div>
        )}
      />
    </DashboardShell>
  );
}

function Match({
  v,
  month,
  months,
  onMonth,
}: {
  v: AccountOverview;
  month: string;
  months: string[];
  onMonth: (m: string) => void;
}) {
  const t = useCopy(ACCOUNT_COPY);
  const name = useMonthName();
  const qc = useQueryClient();
  const [all, setAll] = useState(false);
  const rows = all ? v.payments : v.payments.slice(0, SHOWN);
  return (
    <section aria-labelledby="acc-match" className={DESK_CARD}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="acc-match" className="scroll-mt-32 text-lg font-bold">
          {t.match}
        </h2>
        <label className="text-sm font-semibold">
          <span className="sr-only">{t.month}</span>
          <select
            className={cn(SELECT, "mt-0")}
            value={month}
            onChange={(e) => onMonth(e.target.value)}
          >
            {months.map((m) => (
              <option key={m} value={m}>
                {name(m)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-1 text-sm leading-7 text-muted-foreground" role="status">
        {v.payments_count > 0 && v.unmatched === 0 ? t.matchDone : t.matchLead}
      </p>
      <Fold label={t.upload} hook="import">
        <SettlementImport admin={false} onSaved={() => qc.invalidateQueries({ queryKey: KEY })} />
      </Fold>
      {rows.length === 0 ? (
        <div className="mt-4">
          <PanelEmpty title={t.none} text={t.noneText} />
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {rows.map((p) => (
            <Payment key={p.id} p={p} />
          ))}
        </ul>
      )}
      {!all && v.payments.length > SHOWN && (
        <Button variant="outline" className="mt-2 min-h-11 w-full" onClick={() => setAll(true)}>
          {t.more} ({v.payments.length - SHOWN})
        </Button>
      )}
      {all && v.payments_count > v.payments.length && (
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          {t.capped(v.payments.length, v.payments_count)}
        </p>
      )}
    </section>
  );
}

function Payment({ p }: { p: AccountPayment }) {
  const t = useCopy(ACCOUNT_COPY);
  const locale = useLocale();
  const money = useMoney();
  const cells: [string, number][] = [[t.paid, p.paid]];
  if (p.refunded > 0) cells.push([t.refunded, p.refunded]);
  if (p.fee !== null) cells.push([t.fee, p.fee]);
  if (p.net !== null) cells.push([t.net, p.net]);
  const chip: [string, ChipTone] | null =
    p.state === "refunded"
      ? [t.isRefunded, "neutral"]
      : p.state === "disputed"
        ? [t.disputed, "warning"]
        : p.by_bank
          ? [t.byBank, "neutral"]
          : p.settled_on
            ? null
            : [t.unmatched, "warning"];
  return (
    <li className="py-4 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <bdi dir="ltr" className="font-mono font-bold break-all">
          {p.ref ?? p.provider_ref ?? "—"}
        </bdi>
        <span className="text-muted-foreground">{t.file(isolate(p.file))}</span>
        {chip && <StateChip tone={chip[1]}>{chip[0]}</StateChip>}
      </div>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <dl className="flex flex-wrap gap-x-5 gap-y-1">
          {cells.map(([label, n]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-bold tabular-nums">{money(n, p.currency)}</dd>
            </div>
          ))}
        </dl>
        {p.settled_on && <Done>{t.settledOn(formatDate(p.settled_on, locale))}</Done>}
      </div>
    </li>
  );
}

function Transfers({ v, today }: { v: AccountOverview; today: string }) {
  const t = useCopy(ACCOUNT_COPY);
  const locale = useLocale();
  const money = useMoney();
  const name = useMonthName();
  // دفعةٌ مفتوحة لجهةٍ لم يبقَ خارجها شيء: تبقى ظاهرةً بحالها وإن خلت قائمة «ما ينتظر» منها.
  const lonely = v.batches
    .filter(
      (b) =>
        batchOf([b], b.org_id, b.currency) &&
        !v.orgs.some((o) => o.org_id === b.org_id && o.currency === b.currency),
    )
    .map((b): AccountOrg => ({
      org_id: b.org_id,
      org: b.org,
      country: b.country,
      currency: b.currency,
      can_prepare: b.mine,
      ready: 0,
      ready_sum: 0,
      unmatched: 0,
      held: 0,
    }));
  const orgs = [...v.orgs, ...lonely];
  const sent = v.batches.filter((b) => b.status === "recorded").slice(0, 5);
  return (
    <section aria-labelledby="acc-transfers" className={DESK_CARD}>
      <h2 id="acc-transfers" className="scroll-mt-32 text-lg font-bold">
        {t.transfers}
      </h2>
      <p className="mt-1 text-sm leading-7 text-muted-foreground">{t.transfersLead}</p>
      {orgs.length === 0 ? (
        <div className="mt-4">
          <PanelEmpty title={t.noOrgs} text={t.noOrgsText} />
        </div>
      ) : (
        <ul className="mt-4 grid gap-3">
          {orgs.map((o) => (
            <Org
              key={`${o.org_id}-${o.country}-${o.currency}`}
              o={o}
              batch={batchOf(v.batches, o.org_id, o.currency)}
              today={today}
            />
          ))}
        </ul>
      )}
      <h3 className="mt-6 text-sm font-bold">{t.history}</h3>
      {sent.length === 0 ? (
        <p className="mt-1 text-sm leading-7 text-muted-foreground">{t.historyNone}</p>
      ) : (
        <ul className="mt-1 divide-y divide-border text-sm">
          {sent.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="min-w-0">
                <span className="font-bold">{b.org}</span>
                <span className="block text-muted-foreground">
                  <bdi dir="ltr" className="font-mono text-xs">
                    {b.batch_no}
                  </bdi>{" "}
                  · {b.transferred_on ? formatDate(b.transferred_on, locale) : name(b.month)} ·{" "}
                  {t.files(b.lines)}
                </span>
              </span>
              <span className="font-bold tabular-nums">{money(b.total ?? 0, b.currency)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Org({
  o,
  batch,
  today,
}: {
  o: AccountOrg;
  batch: AccountBatch | undefined;
  today: string;
}) {
  const t = useCopy(ACCOUNT_COPY);
  const money = useMoney();
  const prepare = useServerFn(prepareTransfer);
  const submit = useServerFn(submitTransfer);
  const qc = useQueryClient();
  const { busy, refused, send } = useSend();
  const row = `acc-${o.org_id}-${o.currency}`;
  const said = async (text: string) => {
    toast.success(text);
    await qc.invalidateQueries({ queryKey: KEY });
    refocus(row);
  };
  const doPrepare = () =>
    send(() =>
      prepare({
        data: {
          country: o.country,
          org: o.org_id,
          currency: o.currency,
          month: today.slice(0, 7),
        },
      }),
    ).then((done) => done && said(t.prepared(isolate(done.batch_no))));
  const doSubmit = (b: AccountBatch) =>
    send(() => submit({ data: { id: b.id, hash: b.hash ?? "" } })).then(
      (done) => done && said(t.submitted(isolate(b.batch_no))),
    );
  const counts: [string, number, ChipTone][] = [
    [t.ready, o.ready, "success"],
    [t.unmatched, o.unmatched, "warning"],
    [t.held, o.held, "neutral"],
  ];
  return (
    <li id={row} className="rounded-xl border border-border p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold">{o.org}</p>
          {batch && (
            <p className="text-muted-foreground">
              <bdi dir="ltr" className="font-mono text-xs">
                {batch.batch_no}
              </bdi>{" "}
              · {t.files(batch.lines)}
            </p>
          )}
        </div>
        <p className="text-lg font-bold tabular-nums">
          {money(batch ? (batch.total ?? 0) : o.ready_sum, o.currency)}
        </p>
      </div>
      <p className="mt-2 flex flex-wrap gap-2">
        {counts
          .filter(([, n]) => n > 0)
          .map(([label, n, tone]) => (
            <StateChip key={label} tone={tone}>
              {label}: {n}
            </StateChip>
          ))}
      </p>
      {o.held > 0 && <p className="mt-2 leading-6 text-muted-foreground">{t.heldNote}</p>}
      <Fold label={t.lines} hook="lines">
        <Lines org={o.org_id} currency={o.currency} />
      </Fold>
      <div className="mt-3 space-y-3">
        <RefusalNote refused={refused} />
        {batch && batch.status !== "draft" ? (
          <Done waits>{t.status[batch.status]}</Done>
        ) : !o.can_prepare ? (
          <p className="leading-6 text-muted-foreground">{t.notNamed}</p>
        ) : batch ? (
          <>
            <p className="font-bold">{t.status.draft}</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button className="min-h-11" disabled={busy} onClick={() => void doSubmit(batch)}>
                {t.submit}
              </Button>
              <Button
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => void doPrepare()}
              >
                {t.refresh}
              </Button>
            </div>
          </>
        ) : (
          o.ready > 0 && (
            <Button
              className="min-h-11 w-full sm:w-auto"
              disabled={busy}
              aria-label={t.named(t.prepare, o.org)}
              onClick={() => void doPrepare()}
            >
              {t.prepare}
            </Button>
          )
        )}
      </div>
    </li>
  );
}

function Lines({ org, currency }: { org: string; currency: string }) {
  const t = useCopy(ACCOUNT_COPY);
  const money = useMoney();
  const name = useMonthName();
  const fetchLines = useServerFn(getAccountLines);
  const q = useQuery({
    queryKey: [...KEY, "lines", org, currency],
    queryFn: () => fetchLines({ data: { org, currency } }),
  });
  const word = { ready: t.ready, unmatched: t.unmatched, held: t.held };
  return (
    <DutyRead
      data={q.data}
      failed={q.isError}
      onRetry={() => void q.refetch()}
      children={(d) => {
        const groups = [
          {
            title: t.inBatch,
            rows: d.lines.map((l) => ({ ...l, amount: l.sent, state: null })),
          },
          { title: t.outside, rows: d.waiting },
        ].filter((g) => g.rows.length > 0);
        return (
          <div className="max-h-80 space-y-3 overflow-y-auto" tabIndex={0} aria-label={t.lines}>
            {groups.map((g) => (
              <div key={g.title}>
                {d.lines.length > 0 && (
                  <p className="text-xs font-bold text-muted-foreground">{g.title}</p>
                )}
                <ul className="mt-1 space-y-1">
                  {g.rows.map((l, i) => (
                    <li key={i} className="flex items-center justify-between gap-3">
                      <span className="min-w-0">
                        <bdi dir="ltr" className="font-mono text-xs">
                          {l.file}
                        </bdi>{" "}
                        <span className="text-xs text-muted-foreground">{name(l.month)}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2 tabular-nums">
                        {l.state !== "held" && money(l.amount, currency)}
                        {l.state && l.state !== "ready" && <StateChip>{word[l.state]}</StateChip>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        );
      }}
    />
  );
}

function Refunds({ rows, today }: { rows: AccountRefund[]; today: string }) {
  const t = useCopy(ACCOUNT_COPY);
  const money = useMoney();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section aria-labelledby="acc-refunds" className={DESK_CARD}>
      <h2 id="acc-refunds" className="scroll-mt-32 text-lg font-bold">
        {t.refunds}
      </h2>
      <p className="mt-1 text-sm leading-7 text-muted-foreground">{t.refundsLead}</p>
      {rows.length === 0 && <p className="mt-3 text-sm leading-7">{t.refundsNone}</p>}
      <ul className="mt-2 divide-y divide-border">
        {rows.map((r) => (
          <li key={r.id} id={`refund-${r.id}`} className="py-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="font-bold tabular-nums">
                  {money(r.recorded?.amount ?? r.due, r.currency)}
                </span>
                <span className="block text-muted-foreground">
                  <bdi dir="ltr" className="font-mono text-xs">
                    {r.ref ?? "—"}
                  </bdi>{" "}
                  · {t.file(isolate(r.file))}
                </span>
              </span>
              {r.recorded ? (
                <Done waits>{t.waits}</Done>
              ) : r.own ? (
                <span className="text-muted-foreground">{t.own}</span>
              ) : (
                open !== r.id && (
                  <Button
                    variant="outline"
                    className="min-h-11"
                    aria-label={t.named(t.record, r.ref ?? r.file)}
                    onClick={() => setOpen(r.id)}
                  >
                    {t.record}
                  </Button>
                )
              )}
            </div>
            {open === r.id && !r.recorded && (
              <RefundForm r={r} today={today} onClose={() => setOpen(null)} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RefundForm({
  r,
  today,
  onClose,
}: {
  r: AccountRefund;
  today: string;
  onClose: () => void;
}) {
  const t = useCopy(ACCOUNT_COPY);
  const record = useServerFn(recordAccountRefund);
  const qc = useQueryClient();
  const { busy, refused, setRefused, send } = useSend();
  const id = useId();
  const [day, setDay] = useState(today);
  const [amount, setAmount] = useState(String(r.due));
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const stop = (code: string) => setRefused({ code, more: {} });
  const fields = [
    { k: "day", label: t.day, value: day, set: setDay, type: "date", min: r.paid_on, max: today },
    { k: "amount", label: t.amount(r.currency), value: amount, set: setAmount, mode: "decimal" },
    { k: "ref", label: t.bankRef, value: reference, set: setReference, max: 100 },
    { k: "note", label: t.note, value: note, set: setNote, max: 500 },
  ] as const;
  return (
    <form
      className="mt-3 space-y-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const sum = readMoney(amount, r.currency);
        if (!day) return stop("bad_date");
        if (!sum) return stop("bad_amount");
        if (Number(sum) > r.due) return stop("over_due");
        if (reference.trim().length < 3) return stop("bad_reference");
        if (note.trim().length < 10) return stop("note_required");
        void send(() =>
          record({
            data: {
              id: r.id,
              returnedOn: day,
              reference: reference.trim(),
              note: note.trim(),
              amount: Number(sum),
            },
          }),
        ).then(async (done) => {
          if (!done) return;
          toast.success(t.recorded);
          onClose();
          await qc.invalidateQueries({ queryKey: KEY });
          refocus(`refund-${r.id}`);
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((f, i) => (
          <div key={f.k}>
            <label htmlFor={`${id}-${f.k}`} className="font-bold">
              {f.label}
            </label>
            <Input
              id={`${id}-${f.k}`}
              autoFocus={i === 0}
              autoComplete="off"
              value={f.value}
              onChange={(e) => f.set(e.target.value)}
              className="mt-1 h-11 text-start text-base"
              {...(f.k === "note" ? {} : { dir: "ltr" })}
              {...("type" in f ? { type: f.type, min: f.min, max: f.max } : {})}
              {...("mode" in f ? { inputMode: f.mode } : {})}
              {...("max" in f && typeof f.max === "number" ? { maxLength: f.max } : {})}
            />
          </div>
        ))}
      </div>
      <DutyNote refused={refused} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11" disabled={busy}>
          {t.save}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
          {t.cancel}
        </Button>
      </div>
    </form>
  );
}

function Report({ v }: { v: AccountOverview }) {
  const t = useCopy(ACCOUNT_COPY);
  const money = useMoney();
  const name = useMonthName();
  const exportMonth = useServerFn(exportAccountMonth);
  const { busy, refused, send } = useSend();
  const download = () =>
    send(() => exportMonth({ data: { month: v.month } })).then((rows) => {
      if (!rows) return;
      if (rows.length === 0) return void toast(t.empty);
      const url = URL.createObjectURL(
        new Blob([accountantCsv(rows, t.head)], { type: "text/csv;charset=utf-8" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = t.fileName(v.month);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(t.downloaded);
    });
  return (
    <section aria-labelledby="acc-report" className={cn(DESK_CARD, "min-w-0 lg:col-span-2")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="acc-report" className="text-lg font-bold">
            {t.report}: {name(v.month)}
          </h2>
          <p className="mt-1 text-sm leading-7 text-muted-foreground">{t.reportLead}</p>
        </div>
        <Button
          variant="outline"
          className="min-h-11 w-full sm:w-auto"
          disabled={busy}
          onClick={() => void download()}
        >
          <Download aria-hidden="true" />
          {t.download}
        </Button>
      </div>
      <DutyNote refused={refused} />
      {v.totals.length === 0 ? (
        <p className="mt-4 text-sm leading-7">{t.none}</p>
      ) : (
        <ul className="mt-4 divide-y divide-border border-t border-border">
          {v.totals.map((c) => (
            <li key={c.currency} className="py-4 sm:flex sm:items-center sm:gap-6">
              <h3 className="w-16 font-bold">{c.currency}</h3>
              <dl className="mt-2 grid flex-1 grid-cols-2 gap-x-6 gap-y-3 sm:mt-0 sm:grid-cols-4">
                {(
                  [
                    [t.paid, c.paid],
                    [t.refunded, c.refunded],
                    [t.fee, c.fee],
                    [t.net, c.net],
                  ] as const
                ).map(([label, n]) => (
                  <div key={label}>
                    <dt className="text-xs leading-6 text-muted-foreground">{label}</dt>
                    <dd className="font-bold tabular-nums">{money(n, c.currency)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** طيّةٌ لا يُقرأ ما فيها إلا حين تُفتح. */
function Fold({ label, hook, children }: { label: string; hook: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      data-fold={hook}
      className="group mt-3"
      onToggle={(e) => {
        if (e.target === e.currentTarget && e.currentTarget.open) setOpen(true);
      }}
    >
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg text-sm font-bold text-primary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <ChevronDown
          className="size-4 shrink-0 transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
        {label}
      </summary>
      {open && <div className="pt-2">{children}</div>}
    </details>
  );
}

/** ما انتهى عند المحاسب: بعلامة صحٍّ إن تمّ، وبساعةٍ رملية إن صار عند مدير. */
function Done({ waits = false, children }: { waits?: boolean; children: string }) {
  const Icon = waits ? Hourglass : CheckCircle2;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-sm font-bold",
        waits ? "min-h-11 text-bridge-ink" : "text-shore-thrive",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {children}
    </span>
  );
}
