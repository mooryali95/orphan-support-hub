import { createLazyFileRoute } from "@tanstack/react-router";
import { Calculator, CheckCircle2, Download, Hourglass, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { BandFigure } from "@/components/kit/RoleBand";
import { TryRoleHeader } from "@/components/try/TryRoleHeader";
import { Button } from "@/components/ui/button";
import { StateChip } from "@/components/ui/state-chip";
import { formatMoneyPaid } from "@/lib/format";
import { jumpTo } from "@/lib/jump-to";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import {
  bankRefOk,
  BATCHES,
  batchTotal,
  batchWaits,
  currencyLines,
  differenceOf,
  loadAccountant,
  NO_ACCOUNTS,
  PAYMENTS,
  paymentsCsv,
  refocus,
  REFUNDS,
  saveAccountant,
  settlePayment,
  type Payment,
} from "@/lib/try-new-roles";
import { useTrialValue } from "@/lib/try-role-state";
import { cn } from "@/lib/utils";

export const Route = createLazyFileRoute("/try/accountant")({ component: TryAccountant });

const COPY = defineCopy("routes/try.accountant", {
  ar: {
    role: "المحاسب",
    title: "حسابات الكفالات",
    lead: "يطابق المدفوعات بما وصل البنك، ويجهّز التحويل، ويسجّل الاسترداد، وينزّل التقارير. والاعتماد لمديرٍ دائماً، والطفل عنده رقم ملفّ لا اسم.",
    sample: "مدفوعاتٌ وأرقام ملفّاتٍ نموذجية، وما تفعله هنا يبقى في متصفّحك وحده ولا يحرّك مالاً.",
    real: "الدور قيد الإعداد حساباً مستقلاً عن الإدارة. واليوم هذه الشاشات داخل لوحة الإدارة وحدها",
    fMatch: "مدفوعات تنتظر المطابقة",
    fPrepare: "تحويلات تنتظر التجهيز",
    fRefund: "استردادات تنتظر التسجيل",
    fAdmin: "تنتظر اعتماد مدير",
    match: "مطابقة المدفوعات",
    matchLead: "المتوقّع هو المدفوع ناقصاً رسم مزوّد الدفع. طابِق ما تساوى، وسجّل الفرق إن وُجد.",
    matchDone: "طابقت كلّ المدفوعات.",
    file: (f: string) => `ملفّ ${f}`,
    paid: "المدفوع",
    fee: "رسم المزوّد",
    arrived: "وصل البنك",
    gap: (m: string) => `ينقص ${m}`,
    doMatch: "طابِق",
    doGap: "سجّل الفرق",
    matched: "مطابقة",
    gapSaved: "فرقٌ مسجَّل للإدارة",
    named: (v: string, r: string) => `${v}: ${r}`,
    batches: "التحويل إلى الجهات",
    batchesLead: "جهّز الدفعة، ثم يعتمدها مديرٌ غيرك قبل أن يخرج المال.",
    lines: pluralOf(
      { one: "ملفّ واحد", two: "ملفّان", few: "{0} ملفّات", many: "{0} ملفّاً", other: "{0} ملفّ" },
      0,
      "ar",
    ),
    held: "موقوف",
    heldNote: "الموقوف لا يدخل في المجموع. للسؤال عنه ارجع إلى الإدارة.",
    prepare: "جهّز الدفعة",
    waits: "تنتظر اعتماد مدير",
    refunds: "الاستردادات",
    refundsLead: "سجّل ما خرج من البنك فعلاً، ثم يؤكّده مديرٌ قبل أن يُبلَّغ الكافل.",
    record: "سجّل الاسترداد",
    bankRef: "مرجع التحويل البنكي",
    save: "احفظ المرجع",
    cancel: "إلغاء",
    report: "تقرير الشهر",
    reportLead: "كلّ عملةٍ وحدها، بلا جمعٍ ولا تحويلٍ بينها.",
    currency: "العملة",
    download: "نزّل ملفّ المدفوعات",
    fileName: "payments-sample.csv",
    head: ["المرجع", "رقم الملفّ", "الشهر", "العملة", "المدفوع", "الرسم", "وصل", "الفرق"],
    toastMatched: (r: string) => `طوبقت ${r}`,
    toastGap: (r: string) => `سُجّل فرقٌ على ${r}`,
    toastBatch: (r: string) => `جُهّزت الدفعة ${r}`,
    toastRefund: (r: string) => `سُجّل استرداد ${r}`,
    simulated: "محاكاة: لم يتحرّك مال",
  },
  en: {
    role: "Accountant",
    title: "Sponsorship accounts",
    lead: "Matches payments with what reached the bank, prepares transfers, records refunds and downloads reports. An admin always approves, and a child is a file number here, never a name.",
    sample:
      "Sample payments and file numbers; what you do here stays in your browser and moves no money.",
    real: "this role is being prepared as an account separate from administration. Today these screens live inside the admin console only",
    fMatch: "Payments to match",
    fPrepare: "Transfers to prepare",
    fRefund: "Refunds to record",
    fAdmin: "Awaiting an admin",
    match: "Match payments",
    matchLead:
      "What to expect is the amount paid less the payment provider's fee. Match what agrees, and record a gap where there is one.",
    matchDone: "Every payment is settled.",
    file: (f: string) => `File ${f}`,
    paid: "Paid",
    fee: "Provider fee",
    arrived: "Reached the bank",
    gap: (m: string) => `${m} short`,
    doMatch: "Match",
    doGap: "Record the gap",
    matched: "Matched",
    gapSaved: "Gap recorded for administration",
    named: (v: string, r: string) => `${v}: ${r}`,
    batches: "Transfers to organizations",
    batchesLead:
      "Prepare the batch, then another person, an admin, approves it before money leaves.",
    lines: pluralOf({ one: "{0} file", other: "{0} files" }),
    held: "On hold",
    heldNote: "What is on hold is left out of the total. Ask administration about it.",
    prepare: "Prepare batch",
    waits: "Awaiting an admin's approval",
    refunds: "Refunds",
    refundsLead:
      "Record what actually left the bank, then an admin confirms it before the sponsor is told.",
    record: "Record refund",
    bankRef: "Bank transfer reference",
    save: "Save reference",
    cancel: "Cancel",
    report: "This month's report",
    reportLead: "Each currency alone, never added or converted.",
    currency: "Currency",
    download: "Download the payments file",
    fileName: "payments-sample.csv",
    head: ["Reference", "File", "Month", "Currency", "Paid", "Fee", "Arrived", "Gap"],
    toastMatched: (r: string) => `${r} matched`,
    toastGap: (r: string) => `Gap recorded on ${r}`,
    toastBatch: (r: string) => `Batch ${r} prepared`,
    toastRefund: (r: string) => `Refund ${r} recorded`,
    simulated: "Simulated: no money moved",
  },
});

const CARD = "rounded-2xl border border-border bg-card p-5 shadow-soft";

/**
 * واجهة المحاسب في العرض: مطابقةٌ ثم تجهيزٌ ثم استردادٌ ثم تقرير. لا زرّ اعتمادٍ هنا أبداً، ولا اسم
 * طفل، والموقوف كلمةٌ واحدة بلا سبب.
 */
function TryAccountant() {
  const t = useCopy(COPY);
  const locale = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const money = (n: number, c: string) => formatMoneyPaid(n, c, locale);
  const state = useTrialValue(loadAccountant, NO_ACCOUNTS);
  const [recording, setRecording] = useState<string | null>(null);
  const [bankRef, setBankRef] = useState("");
  const said = (text: string, row: string) => {
    toast.success(text, { description: t.simulated });
    refocus(row);
  };

  const month = (m: string) =>
    new Date(`${m}-15T12:00:00Z`).toLocaleDateString(locale, {
      numberingSystem: "latn",
      month: "long",
      year: "numeric",
    });

  const settle = (p: Payment) => {
    saveAccountant(settlePayment(state, p));
    said(differenceOf(p) === 0 ? t.toastMatched(p.ref) : t.toastGap(p.ref), p.ref);
  };
  const download = () => {
    const url = URL.createObjectURL(
      new Blob([paymentsCsv(t.head)], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = t.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const unmatched = PAYMENTS.filter((p) => !state.payments[p.ref]);
  const toPrepare = BATCHES.filter((b) => !batchWaits(state, b));
  const toRecord = REFUNDS.filter((r) => !state.refunds[r.id]);
  const waiting = BATCHES.length - toPrepare.length + (REFUNDS.length - toRecord.length);
  const figures: BandFigure[] = [
    {
      label: t.fMatch,
      value: String(unmatched.length),
      dot: "bg-gold",
      onClick: () => jumpTo("acc-match"),
    },
    {
      label: t.fPrepare,
      value: String(toPrepare.length),
      dot: "bg-gold",
      onClick: () => jumpTo("acc-batches"),
    },
    {
      label: t.fRefund,
      value: String(toRecord.length),
      dot: "bg-gold",
      onClick: () => jumpTo("acc-refunds"),
    },
    {
      label: t.fAdmin,
      value: String(waiting),
      dot: "bg-gold-soft",
      onClick: () => jumpTo("acc-batches"),
    },
  ];

  return (
    <div>
      <TryRoleHeader
        role={t.role}
        title={t.title}
        lead={t.lead}
        real={t.real}
        sample={t.sample}
        icon={<Calculator />}
        figures={figures}
      />

      <div className="mt-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="grid min-w-0 gap-6">
          <section aria-labelledby="acc-match" className={CARD}>
            <h2 id="acc-match" className="scroll-mt-32 text-lg font-bold">
              {t.match}
            </h2>
            <p className="mt-1 text-sm leading-7 text-muted-foreground" role="status">
              {unmatched.length ? t.matchLead : t.matchDone}
            </p>
            <ul className="mt-3 divide-y divide-border">
              {PAYMENTS.map((p) => {
                const gap = differenceOf(p);
                const done = state.payments[p.ref];
                return (
                  <li key={p.ref} id={p.ref} className="py-4 text-sm">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <bdi dir="ltr" className="font-mono font-bold">
                        {p.ref}
                      </bdi>
                      <span className="text-muted-foreground">
                        {t.file(`\u2068${p.file}\u2069`)}
                      </span>
                      {gap !== 0 && !done && (
                        <StateChip tone="warning">
                          <TriangleAlert className="me-1 size-3.5" aria-hidden="true" />
                          {t.gap(money(gap, p.currency))}
                        </StateChip>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
                      <dl className="flex flex-wrap gap-x-5 gap-y-1">
                        {(
                          [
                            [t.paid, p.paid],
                            [t.fee, p.fee],
                            [t.arrived, p.arrived],
                          ] as const
                        ).map(([label, n]) => (
                          <div key={label}>
                            <dt className="text-xs text-muted-foreground">{label}</dt>
                            <dd className="font-bold tabular-nums">{money(n, p.currency)}</dd>
                          </div>
                        ))}
                      </dl>
                      {done ? (
                        <Done waits={done === "difference"}>
                          {done === "matched" ? t.matched : t.gapSaved}
                        </Done>
                      ) : (
                        <Button
                          className="min-h-11"
                          variant={p.ref === unmatched[0]?.ref ? "default" : "outline"}
                          aria-label={t.named(gap === 0 ? t.doMatch : t.doGap, p.ref)}
                          onClick={() => settle(p)}
                        >
                          {gap === 0 ? t.doMatch : t.doGap}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="acc-refunds" className={CARD}>
            <h2 id="acc-refunds" className="scroll-mt-32 text-lg font-bold">
              {t.refunds}
            </h2>
            <p className="mt-1 text-sm leading-7 text-muted-foreground">{t.refundsLead}</p>
            <ul className="mt-2 divide-y divide-border">
              {REFUNDS.map((r) => (
                <li key={r.id} id={r.id} className="py-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="font-bold tabular-nums">{money(r.amount, r.currency)}</span>
                      <span className="block text-muted-foreground">
                        <bdi dir="ltr" className="font-mono text-xs">
                          {r.ref}
                        </bdi>{" "}
                        · {t.file(`\u2068${r.file}\u2069`)}
                      </span>
                    </span>
                    {state.refunds[r.id] ? (
                      <Done waits>{t.waits}</Done>
                    ) : (
                      recording !== r.id && (
                        <Button
                          variant="outline"
                          className="min-h-11"
                          aria-label={t.named(t.record, r.ref)}
                          onClick={() => {
                            setRecording(r.id);
                            setBankRef("");
                          }}
                        >
                          {t.record}
                        </Button>
                      )
                    )}
                  </div>
                  {recording === r.id && (
                    <form
                      className="mt-3 space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!bankRefOk(bankRef)) return;
                        saveAccountant({
                          ...state,
                          refunds: { ...state.refunds, [r.id]: bankRef.trim() },
                        });
                        setRecording(null);
                        said(t.toastRefund(r.ref), r.id);
                      }}
                    >
                      <label className="block">
                        <span className="font-bold">{t.bankRef}</span>
                        <input
                          autoFocus
                          dir="ltr"
                          value={bankRef}
                          onChange={(e) => setBankRef(e.target.value)}
                          className="mt-1 min-h-11 w-full rounded-xl border border-input bg-background px-3 text-base"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" className="min-h-11" disabled={!bankRefOk(bankRef)}>
                          {t.save}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          className="min-h-11"
                          onClick={() => setRecording(null)}
                        >
                          {t.cancel}
                        </Button>
                      </div>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="grid min-w-0 gap-6">
          <section aria-labelledby="acc-batches" className={CARD}>
            <h2 id="acc-batches" className="scroll-mt-32 text-lg font-bold">
              {t.batches}
            </h2>
            <p className="mt-1 text-sm leading-7 text-muted-foreground">{t.batchesLead}</p>
            <ul className="mt-4 grid gap-3">
              {BATCHES.map((b) => {
                const waits = batchWaits(state, b);
                const anyHeld = b.lines.some((l) => l.held);
                return (
                  <li key={b.id} id={b.id} className="rounded-xl border border-border p-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-bold">{b.org[lang]}</p>
                        <p className="text-muted-foreground">
                          <bdi dir="ltr" className="font-mono text-xs">
                            {b.id}
                          </bdi>{" "}
                          · {month(b.month)} · {t.lines(b.lines.length)}
                        </p>
                      </div>
                      <p className="text-lg font-bold tabular-nums">
                        {money(batchTotal(b), b.currency)}
                      </p>
                    </div>
                    <ul className="mt-3 space-y-1">
                      {b.lines.map((l) => (
                        <li key={l.file} className="flex items-center justify-between gap-3">
                          <bdi dir="ltr" className="font-mono text-xs">
                            {l.file}
                          </bdi>
                          {l.held ? (
                            <StateChip>{t.held}</StateChip>
                          ) : (
                            <span className="tabular-nums">{money(l.amount, b.currency)}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                    {anyHeld && (
                      <p className="mt-2 leading-6 text-muted-foreground">{t.heldNote}</p>
                    )}
                    <div className="mt-3">
                      {waits ? (
                        <Done waits>{t.waits}</Done>
                      ) : (
                        <Button
                          variant="outline"
                          className="min-h-11 w-full sm:w-auto"
                          aria-label={t.named(t.prepare, b.id)}
                          onClick={() => {
                            saveAccountant({
                              ...state,
                              batches: { ...state.batches, [b.id]: true },
                            });
                            said(t.toastBatch(b.id), b.id);
                          }}
                        >
                          {t.prepare}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <section aria-labelledby="acc-report" className={cn(CARD, "lg:col-span-2")}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="acc-report" className="text-lg font-bold">
                {t.report}
              </h2>
              <p className="mt-1 text-sm leading-7 text-muted-foreground">{t.reportLead}</p>
            </div>
            <Button variant="outline" className="min-h-11 w-full sm:w-auto" onClick={download}>
              <Download className="size-4" aria-hidden="true" />
              {t.download}
            </Button>
          </div>
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                {[t.currency, t.paid, t.fee, t.arrived].map((h) => (
                  <th key={h} scope="col" className="py-2 pe-2 text-start font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {currencyLines().map((c) => (
                <tr key={c.currency}>
                  <th scope="row" className="py-3 pe-2 text-start font-bold">
                    {c.currency}
                  </th>
                  {[c.paid, c.fee, c.arrived].map((n, i) => (
                    <td key={i} className="py-3 pe-2 tabular-nums">
                      {money(n, c.currency)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

/** ما انتهى عند المحاسب: بعلامة صحٍّ إن تمّ، وبساعةٍ رملية إن صار عند مدير. */
function Done({ waits = false, children }: { waits?: boolean; children: string }) {
  const Icon = waits ? Hourglass : CheckCircle2;
  return (
    <span
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 text-sm font-bold",
        waits ? "text-bridge-ink" : "text-shore-thrive",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {children}
    </span>
  );
}
