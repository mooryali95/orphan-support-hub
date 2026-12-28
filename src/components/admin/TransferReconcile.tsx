import { lazy, Suspense, useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { PanelSkeleton, PanelState } from "@/components/admin/PanelState";
import { Loader2, TriangleAlert } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getDecisionContext } from "@/lib/inbox.functions";
import { confirmManualTransfer } from "@/lib/manual-payments.functions";
import { formatDate, formatMoneyPaid, riyadhToday } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";

import { RECONCILE_COPY } from "./transfer-reconcile-copy";

type TransferContext = {
  sponsorship_id: string;
  reference: string;
  amount: number;
  currency: string;
  type: string;
  status?: string;
  created_at: string;
  person_name: string | null;
  person_email: string | null;
  code: string;
  name: string;
  awaiting: boolean;
  /** سجّله من كشف البنك القارئُ نفسه أو غيره، أو لم يُسجَّل بعد. */
  recorded: "mine" | "other" | null;
  /** لا تبدأ به كفالة: سبقه غيره إلى الطفل، أو أُغلق طلبه. يُقيَّد ليُردّ إلى صاحبه. */
  goes_back?: boolean;
  /** غيره عند الطفل الآن: محجوزٌ له أو يدفع. */
  other_now?: boolean;
};

/** طريق الرجوع: تسجيلٌ على غير صاحبه يُسحب، وطلبٌ لم يصل منه شيء يُغلق. */
const TransferWayOut = lazy(() => import("./TransferWayOut"));

/**
 * مطابقة التحويل البنكي قبل تفعيل الكفالة (UX-15).
 *
 * ما وصل فعلاً — المبلغ وتاريخ القيد والمرجع في كشف البنك — يُدخَل قبل
 * التفعيل، ويُعرض الكافل باسمه وبريده ليُطابَق بالمُرسِل. الفرق في المبلغ
 * يُنبَّه إليه ولا يمرّ إلا بإقرارٍ وملاحظة، والتأكيد يُطلب مرّةً ثانية
 * بملخّصه قبل أن يُكتب. القاعدة تفرض كلّ ذلك وتكتب الأثر.
 *
 * شخصان: الأوّل يُسجّل ولا تبدأ به كفالة، والثاني يؤكّد فتبدأ. وكلٌّ يُقال له خطوتُه هو.
 */
export function TransferReconcile({
  sponsorshipId,
  onDone,
}: {
  sponsorshipId: string;
  onDone?: () => void;
}) {
  const c = useCopy(RECONCILE_COPY);
  const locale = useLocale();
  const id = useId();
  const qc = useQueryClient();
  const fetchContext = useServerFn(getDecisionContext);
  const confirm = useServerFn(confirmManualTransfer);
  const {
    data: raw,
    isPending,
    refetch,
  } = useQuery({
    queryKey: ["decision-context", "transfer", sponsorshipId],
    queryFn: () => fetchContext({ data: { kind: "transfer", id: sponsorshipId } }),
  });
  const ctx = raw ? (JSON.parse(raw) as TransferContext | null) : null;

  const [amount, setAmount] = useState("");
  const [valueDate, setValueDate] = useState(() => riyadhToday());
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [accept, setAccept] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  if (isPending) {
    return <PanelSkeleton shape="block" />;
  }
  if (!ctx)
    return (
      <PanelState pending={false} failed onRetry={() => void refetch()}>
        {null}
      </PanelState>
    );
  if (!ctx.awaiting) {
    return <p className="text-muted-foreground text-sm">{c.notWaiting}</p>;
  }
  const second = ctx.recorded === "other";
  const money = (n: number) => formatMoneyPaid(n, ctx.currency, locale);
  const who = ctx.person_email ?? c.sponsor;

  const received = Number(amount);
  const amountOk = amount.trim() !== "" && Number.isFinite(received) && received > 0;
  const mismatch = amountOk && Math.abs(received - Number(ctx.amount)) > 0.004;
  const ready =
    amountOk &&
    /^\d{4}-\d{2}-\d{2}$/.test(valueDate) &&
    reference.trim().length >= 3 &&
    (!mismatch || (accept && note.trim().length >= 3));

  async function submit() {
    setBusy(true);
    setProblem(null);
    const res = await confirm({
      data: {
        sponsorshipId,
        receivedAmount: received,
        currency: ctx!.currency,
        valueDate,
        bankReference: reference.trim(),
        ...(mismatch ? { acceptMismatch: true } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      },
    }).catch(() => null);
    setBusy(false);
    setAsking(false);
    if (!res?.ok) return setProblem(c.errors[res?.code ?? "failed"]);
    await finish(c[res.state]);
  }
  async function finish(said: string) {
    toast.success(said);
    await Promise.all(
      [["decision-inbox"], ["awaiting-transfers"], ["admin-overview"], ["decision-context"]].map(
        (queryKey) => qc.invalidateQueries({ queryKey }),
      ),
    );
    onDone?.();
  }

  const facts = (
    <dl className="border-border grid gap-2 rounded-xl border p-4 text-sm">
      <Row k={c.sponsor} v={ctx.person_name || "—"} />
      <Row k={c.email} v={ctx.person_email ?? "—"} ltr />
      <Row k={c.child} v={`${ctx.name} · ${ctx.code}`} />
      <Row k={c.expected} v={money(ctx.amount)} />
      <Row k={c.reference} v={ctx.reference} ltr />
      <Row k={c.since} v={formatDate(ctx.created_at, locale)} />
    </dl>
  );
  const back = ctx.goes_back === true;
  const wayOut = (
    <Suspense fallback={null}>
      <TransferWayOut
        id={sponsorshipId}
        recorded={ctx.recorded !== null}
        ended={ctx.status !== "pending_payment"}
        onDone={(said) => void finish(said)}
      />
    </Suspense>
  );
  // من سجّل لا يؤكّد: لا تُعرض عليه حقولٌ ترفضها القاعدة بعد أن يملأها.
  if (ctx.recorded === "mine")
    return (
      <div className="space-y-4" data-transfer-recorded="mine">
        <p className="rounded-xl bg-secondary/60 p-3 text-small leading-7">
          {back ? c.mineBack : c.mine}
        </p>
        {facts}
        {wayOut}
      </div>
    );

  return (
    <div className="space-y-4" data-transfer-recorded={ctx.recorded ?? "none"}>
      {(back ? !second : ctx.other_now) && (
        <p className="rounded-xl bg-secondary/60 p-3 text-small leading-7">
          {back ? c.back2 : second ? c.otherStarts : c.other}
        </p>
      )}
      <p className="text-small leading-7 text-muted-foreground">
        {!second ? c.two : back ? c.secondBack : c.second}
      </p>
      {facts}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${id}-amount`}>{c.amount(ctx.currency)}</Label>
          <Input
            id={`${id}-amount`}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-1.5"
            required
          />
        </div>
        <div>
          <Label htmlFor={`${id}-date`}>{c.on}</Label>
          <Input
            id={`${id}-date`}
            type="date"
            max={riyadhToday()}
            value={valueDate}
            onChange={(e) => setValueDate(e.target.value)}
            className="mt-1.5"
            required
          />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor={`${id}-ref`}>{c.bankRef}</Label>
          <Input
            id={`${id}-ref`}
            dir="ltr"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            className="mt-1.5"
            required
          />
        </div>
      </div>

      {mismatch && (
        <div role="alert" className="bg-secondary/60 space-y-1 rounded-xl p-3 text-sm">
          <p className="flex items-center gap-1 font-semibold">
            <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
            {c.differs(money(received), money(ctx.amount))}
          </p>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="size-5"
              checked={accept}
              onChange={(e) => setAccept(e.target.checked)}
            />
            {c.accept}
          </label>
        </div>
      )}
      <div>
        <Label htmlFor={`${id}-note`}>{mismatch ? c.noteNeeded : c.note}</Label>
        <Textarea
          id={`${id}-note`}
          rows={2}
          maxLength={400}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="mt-1.5"
        />
      </div>

      <div role="alert" className="text-small text-destructive empty:hidden">
        {problem}
      </div>
      <Button
        ref={button}
        data-record-transfer
        className="min-h-11"
        disabled={!ready || busy}
        onClick={() => setAsking(true)}
      >
        {!second ? c.record : back ? c.confirmBack : c.confirm}
      </Button>
      {wayOut}

      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent onCloseAutoFocus={() => button.current?.focus()}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {!second
                ? c.recordTitle(ctx.name)
                : back
                  ? c.confirmTitleBack
                  : c.confirmTitle(ctx.name)}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {(!second ? c.recordText : back ? c.confirmTextBack : c.confirmText)(
                amountOk ? money(received) : "—",
                formatDate(valueDate, locale),
                reference.trim(),
                who,
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{c.back}</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {second ? c.yesConfirm : c.yesRecord}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Row({ k, v, ltr }: { k: string; v: string; ltr?: boolean }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-2">
      <dt className="text-muted-foreground text-xs">{k}</dt>
      <dd dir={ltr ? "ltr" : undefined} className="break-words text-start">
        {v}
      </dd>
    </div>
  );
}
