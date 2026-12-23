import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { decideBankRefund, getBankRefund, recordBankRefund } from "@/lib/charge-hold.functions";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/admin/decisions/BankRefundDecision", {
  ar: {
    owed: (money: string) => `يُرد ${money} إلى الكافل بتحويل بنكي.`,
    came: (date: string, ref: string) => `وصل في ${date}، ومرجعه ${ref}.`,
    explain:
      "حوّل المبلغ من البنك أولًا، ثم سجّل مرجعه هنا. يؤكّده مدير آخر من كشف الحساب، فيُسجّل الرد ويصل الكافل خبره ويُغلق البند.",
    date: "تاريخ خروج المبلغ من البنك",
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
      bad_date: "التاريخ بين يوم وصول الدفعة واليوم.",
      already_recorded: "سجّله مدير قبلك. حدّث الصفحة لتؤكّده.",
      reference_used: "هذا مرجع تحويل آخر. اكتب مرجع التحويل الذي خرج.",
      not_recorded: "لم يُسجّل خروج المبلغ بعد.",
      same_person: "أنت من سجّله، فيؤكّده مدير آخر.",
      bad_decision: "اختر: خرج، أو ليس في الكشف.",
    } as Record<string, string>,
  },
  en: {
    owed: (money: string) => `${money} goes back to the sponsor by bank transfer.`,
    came: (date: string, ref: string) => `It arrived on ${date} with reference ${ref}.`,
    explain:
      "Send the amount from the bank first, then record its reference here. Another admin confirms it from the bank statement. The refund is then recorded, the sponsor is told and the item closes.",
    date: "Date the amount left the bank",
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
      bad_date: "The date is between the day the payment arrived and today.",
      already_recorded: "Another admin recorded it before you. Refresh the page to confirm it.",
      reference_used: "This reference belongs to another transfer. Write the one that left.",
      not_recorded: "The amount is not recorded as sent yet.",
      same_person: "You recorded it, so another admin confirms it.",
      bad_decision: "Choose: it left, or not on the statement.",
    } as Record<string, string>,
  },
});

/** ردٌّ بتحويلٍ بنكي: مديرٌ يسجّل ما خرج، ومديرٌ آخر يؤكّده من الكشف. عندها وحده تُكتب الدفعة مردودة. */
export function BankRefundDecision({ issueId, onDone }: { issueId: string; onDone: () => void }) {
  const c = useCopy(COPY);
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
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (isPending) return <Skeleton className="h-40 rounded-xl" />;
  if (!data?.ok)
    return (
      <p role="alert" className="text-small leading-7">
        {c.errors[data?.error ?? ""] ?? c.loadFailed}
      </p>
    );
  const { amount, currency, paid_on, paid_reference, recorded } = data.data;

  async function run(call: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    if (busy) return;
    if (note.trim().length < 5) return setProblem(c.errors["note_required"]!);
    setBusy(true);
    setProblem(null);
    const res = await call().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setProblem(c.errors[res?.error ?? ""] ?? c.failed);
    toast.success(done);
    await Promise.all([
      client.invalidateQueries({ queryKey: ["decision-inbox"] }),
      client.invalidateQueries({ queryKey: ["bank-refund", issueId] }),
    ]);
    onDone();
  }
  const settle = (confirm: boolean) =>
    run(
      () => decide({ data: { id: issueId, confirm, note: note.trim() } }),
      confirm ? c.confirmed : c.rejected,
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

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border border-border p-4 text-small leading-7">
        <p className="font-semibold tabular-nums">
          {c.owed(formatMoneyPaid(amount, currency, locale))}
        </p>
        {paid_on && paid_reference && <p>{c.came(formatDate(paid_on, locale), paid_reference)}</p>}
        {recorded && (
          <>
            <p>{c.recorded(formatDate(recorded.returned_on, locale), recorded.reference)}</p>
            <p className="text-muted-foreground">{recorded.note}</p>
          </>
        )}
      </div>
      {recorded?.mine ? (
        <p className="text-small leading-7">{c.waiting}</p>
      ) : recorded ? (
        <>
          <p className="text-small leading-7 text-muted-foreground">{c.check}</p>
          {noteField}
          <div role="alert" className="text-small text-destructive empty:hidden">
            {problem}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" disabled={busy} onClick={() => void settle(true)}>
              {spinner}
              {c.confirm}
            </Button>
            <Button
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => void settle(false)}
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
            if (!day) return setProblem(c.errors["bad_date"]!);
            if (reference.trim().length < 3) return setProblem(c.errors["bad_reference"]!);
            void run(
              () =>
                record({
                  data: {
                    id: issueId,
                    returnedOn: day,
                    reference: reference.trim(),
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
            <Label htmlFor="bank-refund-reference">{c.reference}</Label>
            <Input
              id="bank-refund-reference"
              dir="ltr"
              maxLength={100}
              autoComplete="off"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="mt-1.5 h-11 text-start"
            />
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
