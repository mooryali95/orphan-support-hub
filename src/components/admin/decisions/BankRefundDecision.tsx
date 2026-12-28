import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { focusSoon } from "@/components/admin/transfers/use-transfer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { decideBankRefund, getBankRefund, recordBankRefund } from "@/lib/charge-hold.functions";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { readMoney } from "@/lib/transfers";

export const BANK_REFUND_COPY = defineCopy("components/admin/decisions/BankRefundDecision", {
  ar: {
    owed: (money: string) => `يُرد ${money} إلى الكافل بتحويل بنكي.`,
    left: (money: string) => `سُجّل أن ${money} خرج إلى الكافل بتحويل بنكي.`,
    dueNow: (money: string) =>
      `المطلوب رده الآن ${money}، وهو غير المبلغ المسجّل. يُؤكَّد المسجّل وحده، وما بقي بعده يُرد بتحويل آخر.`,
    moot: "لم يعد هذا المبلغ مطلوبًا: ردّه مزوّد الدفع، أو نازعه صاحبه لدى بنكه. إن خرج من بنكنا فأكّده، ويُفتح بند بما خرج مرتين.",
    came: (date: string, ref: string) => `وصل في ${date}، ومرجعه ${ref}.`,
    provider: (money: string) =>
      `رُدّ ${money} من لوحة مزوّد الدفع. يُغلق البند وحده حين يصل خبر الرد من المزوّد، ولا يدخل المبلغ أي تحويل قبل ذلك.`,
    providerNo:
      "إن كان المزوّد لا يردّه فرُدّه بتحويل بنكي. ولا ترده من الطريقين: يخرج المبلغ مرتين.",
    byBank: "المزوّد لا يردّه: سجّل تحويلًا بنكيًا",
    explain:
      "حوّل المبلغ من البنك أولًا، ثم سجّل مرجعه هنا. يؤكّده مدير آخر من كشف الحساب، فيُسجّل الرد ويصل الكافل خبره ويُغلق البند.",
    date: "تاريخ خروج المبلغ من البنك",
    amount: (currency: string) => `المبلغ الذي خرج من البنك (${currency})`,
    referenceHint:
      "إن رد تحويل واحد دفعات لهذا الكافل نفسه، فسجّل مرجعه وتاريخه في بند كل دفعة، ومعه نصيبها.",
    whole: (n: number, money: string) =>
      `بهذا المرجع ${n === 2 ? "دفعتان" : n <= 10 ? `${n} دفعات` : `${n} دفعة`}، ومبلغ التحويل كله في كشف الحساب ${money}.`,
    amountHint: (money: string) =>
      `المطلوب رده الآن ${money}، واكتبه كما في كشف البنك. إن كان أقل بقي الباقي موعودًا، ويُرد بتحويل آخر.`,
    reference: "مرجع التحويل",
    note: "ملاحظة",
    noteHint: "من 5 أحرف إلى 500، ويراها المديرون وحدهم.",
    record: "سجّل الرد",
    recorded: (date: string, ref: string) =>
      `سُجّل أن المبلغ خرج من البنك في ${date}، ومرجعه ${ref}.`,
    waiting: "سجّلته أنت. يؤكّده مدير آخر من كشف الحساب.",
    check: "افتح كشف الحساب، وتأكّد من المبلغ والمرجع والمستفيد، ثم أكّد.",
    confirm: "أؤكّد أنه خرج",
    reject: "ليس في الكشف",
    saved: "سُجّل، وينتظر مديرًا آخر",
    confirmed: "سُجّل الرد وأُغلق البند",
    partly: (left: string) => `سُجّل الرد. بقي ${left} يُرد بتحويل آخر.`,
    rejected: "أُلغي التسجيل، والبند ما زال مفتوحًا",
    failed: "تعذّر التنفيذ. حاول من جديد.",
    loadFailed: "تعذّر تحميل البند.",
    errors: {
      mfa_required: "يحتاج هذا التحقّق بخطوتين. فعّله ثم عد.",
      not_authorised: "هذا للإدارة وحدها، بعد التحقّق بخطوتين.",
      not_found: "أُغلق هذا البند.",
      person_is_org: "أنت صاحب حساب الجهة الميدانية لهذا الطفل. يعمل هذا مدير آخر.",
      note_required: "اكتب ملاحظة من 5 أحرف إلى 500.",
      bad_reference: "اكتب مرجع التحويل من 3 أحرف إلى 100.",
      bad_amount: "اكتب المبلغ الذي خرج من البنك رقمًا، بخانتين بعد الفاصلة على الأكثر.",
      over_due:
        "هذا أكثر من المطلوب رده الآن، وقد يكون تغيّر بعد أن فتحت البند. المبلغ الصحيح معروض هنا.",
      stale_view:
        "تغيّر المسجّل بعد أن فتحت البند. راجع المبلغ والمرجع المعروضين الآن من كشف الحساب.",
      bad_date: "التاريخ بين يوم وصول الدفعة واليوم.",
      already_recorded: "سجّله مدير قبلك. حدّث الصفحة لتؤكّده.",
      reference_used:
        "هذا مرجع تحويل آخر: لكافل آخر، أو بتاريخ آخر، أو لهذه الدفعة من قبل. اكتب مرجع التحويل الذي خرج.",
      not_recorded: "لم يُسجّل خروج المبلغ بعد.",
      same_person: "أنت من سجّله، فيؤكّده مدير آخر.",
      bad_decision: "اختر: خرج، أو ليس في الكشف.",
    } as Record<string, string>,
  },
  en: {
    owed: (money: string) => `${money} goes back to the sponsor by bank transfer.`,
    left: (money: string) => `${money} is recorded as sent to the sponsor by bank transfer.`,
    dueNow: (money: string) =>
      `${money} is due back now, which is not the recorded amount. Only the recorded amount is confirmed. Whatever remains after it is returned by another transfer.`,
    moot: "This amount is no longer due: the payment provider returned it, or the sponsor disputed it at their bank. If it left our bank, confirm it, and an item opens for what left twice.",
    came: (date: string, ref: string) => `It arrived on ${date} with reference ${ref}.`,
    provider: (money: string) =>
      `Refund ${money} on the payment provider's dashboard. The item closes by itself when the provider reports the refund, and the amount enters no transfer before that.`,
    providerNo:
      "If the provider will not return it, return it by bank transfer. Do not use both: the amount would leave twice.",
    byBank: "The provider will not return it: record a bank transfer",
    explain:
      "Send the amount from the bank first, then record its reference here. Another admin confirms it from the bank statement. The refund is then recorded, the sponsor is told and the item closes.",
    date: "Date the amount left the bank",
    amount: (currency: string) => `Amount that left the bank (${currency})`,
    referenceHint:
      "If one transfer returns several payments of this same sponsor, record its reference and date in the item of each payment, with that payment's share.",
    whole: (n: number, money: string) =>
      `${n} payments share this reference, and the whole transfer on the bank statement is ${money}.`,
    amountHint: (money: string) =>
      `${money} is due back now. Write the amount as the bank statement shows it. If it is less, the rest stays promised and is returned by another transfer.`,
    reference: "Transfer reference",
    note: "Note",
    noteHint: "5 to 500 characters, seen by admins only.",
    record: "Record the refund",
    recorded: (date: string, ref: string) =>
      `The amount is recorded as leaving the bank on ${date} with reference ${ref}.`,
    waiting: "You recorded it. Another admin confirms it from the bank statement.",
    check: "Open the bank statement, check the amount, the reference and the payee, then confirm.",
    confirm: "I confirm it left",
    reject: "Not on the statement",
    saved: "Recorded, waiting for another admin",
    confirmed: "The refund is recorded and the item closed",
    partly: (left: string) =>
      `The refund is recorded. ${left} is left, to be returned by another transfer.`,
    rejected: "The record was cancelled and the item stays open",
    failed: "This could not be done. Try again.",
    loadFailed: "The item could not load.",
    errors: {
      mfa_required: "This needs two-factor sign in. Turn it on and come back.",
      not_authorised: "Only an admin can do this, after two-factor sign in.",
      not_found: "This item is closed.",
      person_is_org: "You own the field organisation of this child. Another admin does this.",
      note_required: "Write a note of 5 to 500 characters.",
      bad_reference: "Write the transfer reference in 3 to 100 characters.",
      bad_amount: "Write the amount that left the bank as a number, with two decimals at most.",
      over_due:
        "This is more than what is due back now, which may have changed after you opened the item. The right amount is shown here.",
      stale_view:
        "The record changed after you opened the item. Check the amount and reference shown now against the bank statement.",
      bad_date: "The date is between the day the payment arrived and today.",
      already_recorded: "Another admin recorded it before you. Refresh the page to confirm it.",
      reference_used:
        "This reference belongs to another transfer: for another sponsor, on another date, or already recorded for this payment. Write the one that left.",
      not_recorded: "The amount is not recorded as sent yet.",
      same_person: "You recorded it, so another admin confirms it.",
      bad_decision: "Choose: it left, or not on the statement.",
    } as Record<string, string>,
  },
});

/** ما يُقال بعد التأكيد: المسجّل قد يكون أقلّ من المطلوب، فيبقى البند مفتوحاً بما بقي. */
export function confirmedLine(
  c: { confirmed: string; partly: (left: string) => string },
  due: number,
  recorded: number,
  money: (n: number) => string,
): string {
  return recorded < due ? c.partly(money(due - recorded)) : c.confirmed;
}

/** ردٌّ بتحويلٍ بنكي: مديرٌ يسجّل ما خرج، ومديرٌ آخر يؤكّده من الكشف. عندها وحده تُكتب الدفعة مردودة. */
export function BankRefundDecision({ issueId, onDone }: { issueId: string; onDone: () => void }) {
  const c = useCopy(BANK_REFUND_COPY);
  const locale = useLocale();
  const load = useServerFn(getBankRefund);
  const record = useServerFn(recordBankRefund);
  const decide = useServerFn(decideBankRefund);
  const client = useQueryClient();
  const { data, isPending } = useQuery({
    queryKey: ["bank-refund", issueId],
    queryFn: () => load({ data: { id: issueId } }),
  });
  const [day, setDay] = useState("");
  const [sum, setSum] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [byBank, setByBank] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (isPending) return <Skeleton className="h-40 rounded-xl" />;
  if (!data?.ok)
    return (
      <p role="alert" className="text-small leading-7">
        {c.errors[data?.error ?? ""] ?? c.loadFailed}
      </p>
    );
  const { amount, currency, paid_on, paid_reference, by_provider, recorded } = data.data;
  const money = (n: number) => formatMoneyPaid(n, currency, locale);

  async function run(call: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    if (busy) return;
    if (note.trim().length < 5) return setProblem(c.errors["note_required"]!);
    setBusy(true);
    setProblem(null);
    const res = await call().catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      setProblem(c.errors[res?.error ?? ""] ?? c.failed);
      // تغيّر البند بعد أن فُتح: يُقرأ من جديد، فيرى القارئ ما يقرّره الآن لا ما كان.
      if (["over_due", "stale_view", "already_recorded"].includes(res?.error ?? ""))
        await client.invalidateQueries({ queryKey: ["bank-refund", issueId] });
      return;
    }
    toast.success(done);
    await Promise.all([
      client.invalidateQueries({ queryKey: ["decision-inbox"] }),
      client.invalidateQueries({ queryKey: ["bank-refund", issueId] }),
    ]);
    onDone();
  }
  const settle = (refund: NonNullable<typeof recorded>, confirm: boolean) =>
    run(
      () => decide({ data: { id: issueId, refund: refund.id, confirm, note: note.trim() } }),
      confirm ? confirmedLine(c, amount, refund.amount, money) : c.rejected,
    );
  const spinner = busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />;
  const noteField = (
    <div>
      <Label htmlFor="bank-refund-note">{c.note}</Label>
      <Textarea
        id="bank-refund-note"
        rows={2}
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        aria-describedby="bank-refund-hint"
        className="mt-1.5"
      />
      <p id="bank-refund-hint" className="mt-1 text-caption text-muted-foreground">
        {c.noteHint}
      </p>
    </div>
  );

  // ما دُفع لدى مزوّدٍ يُردّ من لوحته أوّلاً: البنك طريقُ ما لا يردّه، ويُفتح بضغطةٍ تقول ذلك.
  const providerFirst = by_provider && !recorded && !byBank;

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border border-border p-4 text-small leading-7">
        <p className="font-semibold tabular-nums">
          {recorded
            ? c.left(money(recorded.amount))
            : (providerFirst ? c.provider : c.owed)(money(amount))}
        </p>
        {recorded && recorded.amount !== amount && (
          <p data-bank-refund-due>{amount > 0 ? c.dueNow(money(amount)) : c.moot}</p>
        )}
        {paid_on && paid_reference && <p>{c.came(formatDate(paid_on, locale), paid_reference)}</p>}
        {recorded && (
          <>
            <p>{c.recorded(formatDate(recorded.returned_on, locale), recorded.reference)}</p>
            {(recorded.payments ?? 1) > 1 && recorded.total != null && (
              <p data-bank-refund-whole>{c.whole(recorded.payments!, money(recorded.total))}</p>
            )}
            <p className="text-muted-foreground" dir="auto">
              {recorded.note}
            </p>
          </>
        )}
      </div>
      {providerFirst ? (
        <>
          <p className="text-small leading-7 text-muted-foreground">{c.providerNo}</p>
          <Button
            variant="outline"
            className="h-auto min-h-11 whitespace-normal"
            onClick={() => {
              setByBank(true);
              focusSoon(() => document.getElementById("bank-refund-day"));
            }}
          >
            {c.byBank}
          </Button>
        </>
      ) : recorded?.mine ? (
        <p className="text-small leading-7">{c.waiting}</p>
      ) : recorded ? (
        <>
          <p className="text-small leading-7 text-muted-foreground">{c.check}</p>
          {noteField}
          <div role="alert" className="text-small text-destructive empty:hidden">
            {problem}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              className="min-h-11"
              disabled={busy}
              onClick={() => void settle(recorded, true)}
            >
              {spinner}
              {c.confirm}
            </Button>
            <Button
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => void settle(recorded, false)}
            >
              {c.reject}
            </Button>
          </div>
        </>
      ) : (
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const left = readMoney(sum, currency);
            if (!day) return setProblem(c.errors["bad_date"]!);
            if (!left) return setProblem(c.errors["bad_amount"]!);
            if (Number(left) > amount) return setProblem(c.errors["over_due"]!);
            if (reference.trim().length < 3) return setProblem(c.errors["bad_reference"]!);
            void run(
              () =>
                record({
                  data: {
                    id: issueId,
                    returnedOn: day,
                    reference: reference.trim(),
                    amount: Number(left),
                    note: note.trim(),
                  },
                }),
              c.saved,
            );
          }}
        >
          <p className="text-small leading-7 text-muted-foreground">{c.explain}</p>
          <div>
            <Label htmlFor="bank-refund-day">{c.date}</Label>
            <Input
              id="bank-refund-day"
              type="date"
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className="mt-1.5 h-11"
            />
          </div>
          <div>
            <Label htmlFor="bank-refund-amount">{c.amount(currency)}</Label>
            <Input
              id="bank-refund-amount"
              dir="ltr"
              inputMode="decimal"
              autoComplete="off"
              value={sum}
              onChange={(e) => setSum(e.target.value)}
              aria-describedby="bank-refund-due"
              className="mt-1.5 h-11 text-start"
            />
            <p id="bank-refund-due" className="mt-1 text-caption text-muted-foreground">
              {c.amountHint(money(amount))}
            </p>
          </div>
          <div>
            <Label htmlFor="bank-refund-reference">{c.reference}</Label>
            <Input
              id="bank-refund-reference"
              dir="ltr"
              maxLength={100}
              autoComplete="off"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              aria-describedby="bank-refund-reference-hint"
              className="mt-1.5 h-11 text-start"
            />
            <p id="bank-refund-reference-hint" className="mt-1 text-caption text-muted-foreground">
              {c.referenceHint}
            </p>
          </div>
          {noteField}
          <div role="alert" className="text-small text-destructive empty:hidden">
            {problem}
          </div>
          <Button type="submit" className="min-h-11" disabled={busy}>
            {spinner}
            {c.record}
          </Button>
        </form>
      )}
    </div>
  );
}
