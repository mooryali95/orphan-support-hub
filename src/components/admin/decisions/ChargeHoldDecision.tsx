import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { decideChargeHold, getChargeHold, type ChargeHold } from "@/lib/charge-hold.functions";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { heldHash } from "@/lib/transfers";

const COPY = defineCopy("components/admin/decisions/ChargeHoldDecision", {
  ar: {
    since: {
      held: (date: string) => `مال هذه الكفالة محتجز منذ ${date}.`,
      left: (date: string) => `غادر الطفل الرعاية في ${date}، فلا يُرسل إليه ما دُفع له.`,
      ended: (date: string) => `انتهت هذه الكفالة في ${date} بغير طلب من صاحبها.`,
    },
    unsent: "دُفع ولم يُرسل:",
    nothing: "لا دفعة تنتظر الإرسال في هذه الكفالة.",
    inBatch: "في تحويل مفتوح",
    disputed: "نازعها صاحبها عند بنكه",
    undecided: "دُفع قبل أن ينتقل الطفل إلى جهته الميدانية اليوم، ولم يُقل أسُوّي باليد أم لا:",
    undecidedHow:
      "قل ذلك أولًا في قسم «المحجوز» من صفحة التحويلات. ما سُوّي يخرج من هذا القرار، وما لم يُسوَّ يدخله.",
    openTransfers: "افتح التحويلات",
    explain:
      "الانتظار يترك كلّ شيء كما هو، ويعود السؤال بعد شهر إن بقي المبلغ. والرد ينهي الكفالة، ويلغي اشتراكها عند مزوّد الدفع إن كان لها اشتراك، ويفتح بندًا لكلّ مبلغ يجب رده: من لوحة المزوّد، أو بتحويل بنكي لما وصل بتحويل. ويُكتب ذلك للكافل بلا سبب.",
    again:
      "قيل لصاحب الكفالة إن هذا المبلغ يُرد إليه، ثم طُلب أن يُقرَّر من جديد. لا يدخل تحويلاً ولا يُرفع حجزه قبل هذا القرار.",
    againExplain:
      "إن أُرسل إلى الطفل أو بقي محفوظًا وصل الكافل سطر واحد: تغيّر القرار، ولا شيء مطلوب منه. وإن بقي الرد كما قيل له لم يصله شيء جديد.",
    send: "يُرسل إلى الطفل",
    keepHeld: "لا يُرد الآن ويبقى محفوظًا",
    keepRefund: "يبقى الرد كما قيل له",
    changed: "تغيّر القرار، وقيل لصاحب الكفالة",
    kept: "بقي الرد كما قيل لصاحب الكفالة",
    note: "سبب القرار",
    noteHint: "من 5 أحرف إلى 500، ويراه المديرون وحدهم.",
    wait: "ننتظر",
    refund: "نرد المبلغ وننهي الكفالة",
    sure: "ستنتهي الكفالة الآن ولا تعود. أتؤكّد؟",
    yes: "نعم، أنهِها وردّ المبلغ",
    no: "تراجع",
    waited: "سُجّل الانتظار",
    refunded: "انتهت الكفالة، وفُتحت بنود الرد",
    failed: "تعذّر التنفيذ. حاول من جديد.",
    loadFailed: "تعذّر تحميل البند.",
    errors: {
      officer_decides:
        "ملفّ هذا الطفل قيد المراجعة، فرد المبلغ وإنهاء الكفالة لمسؤول الحماية. ولك أن تنتظر.",
      in_open_batch: "بعض هذا المبلغ في تحويل مفتوح. ألغِ التحويل أو أعده أولًا.",
      moved_undecided:
        "لا رد قبل أن يُقال عمّا دُفع قبل انتقال الطفل: أسُوّي باليد أم لا. قل ذلك في قسم «المحجوز» من صفحة التحويلات ثم عد.",
      mfa_required: "يحتاج هذا القرار التحقّق بخطوتين. فعّله ثم عد.",
      not_authorised: "القرار للإدارة وحدها، بعد التحقّق بخطوتين.",
      note_required: "اكتب سبب القرار من 5 أحرف إلى 500.",
      same_person: "أنت من قال إن المبلغ يُرد. يغيّر ذلك مدير آخر، ولك أن تُبقي الرد كما هو.",
      refund_recorded:
        "سُجّل أن هذا المبلغ خرج من البنك إلى الكافل، وينتظر تأكيد مدير آخر. احسم ذلك أولًا في بند الرد.",
      cannot_send:
        "لا يُرسل هذا المبلغ الآن: الطفل أو جهته محجوز، أو غادر الطفل الرعاية، أو لا إعداد تحويل لجهته.",
      stale_view:
        "تغيّر مال هذه الكفالة أو حالها بعد أن فتحت البند، فلم يُسجَّل قرارك. راجع ما تراه الآن ثم قرّر.",
      not_found: "حُسم هذا البند أو أُغلق.",
      bad_decision: "اختر: ننتظر، أو نرد المبلغ وننهي الكفالة.",
      person_is_org: "أنت صاحب حساب الجهة الميدانية لهذا الطفل. يقرّر في هذا المال مدير آخر.",
      hold_lifted: "رُفع الحجز عن هذه الكفالة، فلا قرار مطلوب. تكمل كما هي ويُغلق البند وحده.",
      nothing_held: "لم يعد في هذه الكفالة مبلغ ينتظر الإرسال. لا قرار مطلوب، ويُغلق البند وحده.",
      held_less: "حجز هذه الكفالة أقل من شهر. لا قرار الآن، ويعود السؤال إن أكمل شهرًا.",
    } as Record<string, string>,
  },
  en: {
    since: {
      held: (date: string) => `The money of this sponsorship has been held since ${date}.`,
      left: (date: string) =>
        `The child left care on ${date}, so what was paid for them cannot be sent.`,
      ended: (date: string) => `This sponsorship ended on ${date}, not at the sponsor's request.`,
    },
    unsent: "Paid and not sent:",
    nothing: "No payment of this sponsorship is waiting to be sent.",
    inBatch: "In an open transfer",
    disputed: "Disputed by its owner at their bank",
    undecided:
      "Paid before the child moved to today's field organisation, and nobody has said whether it was settled by other means:",
    undecidedHow:
      "Say that first, in the Held section of the transfers page. What was settled leaves this decision, and what was not joins it.",
    openTransfers: "Open transfers",
    explain:
      "Waiting leaves everything as it is, and the question returns after a month if the amount is still here. Refunding ends the sponsorship, cancels its subscription at the provider if it has one, and opens an item for each amount to return: on the provider's dashboard, or by bank transfer for what came by bank transfer. The sponsor is told, with no reason.",
    again:
      "The sponsor was told that this amount goes back to them, and then the decision was asked for again. It enters no transfer and its hold is not lifted before this decision.",
    againExplain:
      "If it is sent to the child or stays held, the sponsor gets one line: the decision changed and nothing is needed from them. If the refund stays as they were told, they get nothing new.",
    send: "Send it to the child",
    keepHeld: "Do not refund now, keep it held",
    keepRefund: "Keep the refund as told",
    changed: "The decision changed and the sponsor was told",
    kept: "The refund stays as the sponsor was told",
    note: "Reason for the decision",
    noteHint: "5 to 500 characters, seen by admins only.",
    wait: "Wait",
    refund: "Refund and end",
    sure: "The sponsorship ends now and does not come back. Are you sure?",
    yes: "Yes, end it and refund",
    no: "Go back",
    waited: "Recorded: we wait",
    refunded: "The sponsorship ended and the refund items are open",
    failed: "This could not be done. Try again.",
    loadFailed: "The item could not load.",
    errors: {
      officer_decides:
        "This child's file is under review, so refunding and ending the sponsorship is for a safeguarding officer. You can choose to wait.",
      in_open_batch: "Part of this amount is in an open transfer. Cancel or return it first.",
      moved_undecided:
        "No refund before someone says whether the months paid before the child moved were settled by other means. Say it in the Held section of the transfers page, then come back.",
      mfa_required: "This decision needs two-factor sign in. Turn it on and come back.",
      not_authorised: "Only an admin can decide this, after two-factor sign in.",
      note_required: "Write the reason in 5 to 500 characters.",
      same_person:
        "You are the one who said this amount is refunded. Another admin changes that. You can keep the refund as it is.",
      refund_recorded:
        "This amount is recorded as having left the bank to the sponsor, and another admin has to confirm it. Settle that first in the refund item.",
      cannot_send:
        "This amount cannot be sent now: the child or the organisation is on hold, the child left care, or the organisation has no transfer settings.",
      stale_view:
        "The money or the state of this sponsorship changed after you opened the item, so your decision was not recorded. Read what you see now, then decide.",
      not_found: "This item was already settled or closed.",
      bad_decision: "Choose: wait, or refund and end.",
      person_is_org:
        "You own the field organisation of this child. Another admin decides this money.",
      hold_lifted:
        "The hold on this sponsorship was lifted, so there is nothing to decide. It goes on as it is and the item closes by itself.",
      nothing_held:
        "This sponsorship no longer has an amount waiting to be sent. There is nothing to decide and the item closes by itself.",
      held_less:
        "This sponsorship has been held for less than a month. There is nothing to decide yet. The question returns if the hold completes a month.",
    } as Record<string, string>,
  },
});

/** تغيّر حالها قبل القرار: لا زرّ يُعرض، والصندوق يُقرأ من جديد لأنّ القاعدة أغلقت البند. */
const MOOT = new Set(["hold_lifted", "nothing_held", "held_less", "not_found"]);

function Months({
  rows,
}: {
  rows: (ChargeHold["undecided"][number] & Partial<ChargeHold["payments"][number]>)[];
}) {
  const locale = useLocale();
  const c = useCopy(COPY);
  return (
    <ul className="space-y-1">
      {rows.map((p, i) => (
        <li key={i} className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
          <span>{monthLabel(p.month, locale)}</span>
          <span className="font-semibold">{formatMoneyPaid(p.amount, p.currency, locale)}</span>
          {p.in_open_batch && <span className="text-bridge-ink">{c.inBatch}</span>}
          {p.disputed && <span className="text-bridge-ink">{c.disputed}</span>}
        </li>
      ))}
    </ul>
  );
}

/** قرار الكفالة المحتجزة: ننتظر، أو نردّ وننهي بتأكيدٍ ثانٍ. لا يُذكر سبب الحجز ولا يُسأل عنه. */
export function ChargeHoldDecision({ issueId, onDone }: { issueId: string; onDone: () => void }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const load = useServerFn(getChargeHold);
  const decide = useServerFn(decideChargeHold);
  const client = useQueryClient();
  const { data, isPending } = useQuery({
    queryKey: ["charge-hold", issueId],
    queryFn: () => load({ data: { id: issueId } }),
  });
  const [note, setNote] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [moot, setMoot] = useState<string | null>(null);

  if (isPending) return <Skeleton className="h-40 rounded-xl" />;
  if (moot || !data?.ok)
    return (
      <p role="alert" className="text-small leading-7">
        {c.errors[moot ?? (data?.ok ? "" : (data?.error ?? ""))] ?? c.loadFailed}
      </p>
    );
  const { since, payments, undecided, cause, country, view } = data.data;
  // ما يمنع الردّ الآن، بالرمز الذي تعيده القاعدة لو ضُغط. والانتظار لا يمنعه شيء.
  const blocked = data.data.officer_decides
    ? "officer_decides"
    : payments.some((p) => p.in_open_batch)
      ? "in_open_batch"
      : undecided.length > 0
        ? "moved_undecided"
        : null;

  // أُعيد سؤاله بعد وعدٍ بالرد: ما يمنع القارئ من تغييره، وهل «يبقى الرد» بلا إنهاءٍ لشيء.
  const again = data.data.again ?? null;
  const locked = again?.mine ? "same_person" : again?.recorded ? "refund_recorded" : null;
  const keeps = again !== null && !data.data.ends;

  async function act(decision: "wait" | "refund" | "send") {
    if (busy) return;
    if (note.trim().length < 5) return setProblem(c.errors["note_required"]!);
    setBusy(true);
    setProblem(null);
    const res = await decide({ data: { id: issueId, decision, note: note.trim(), view } }).catch(
      () => null,
    );
    setBusy(false);
    if (!res?.ok && MOOT.has(res?.error ?? "")) {
      setMoot(res!.error);
      return void client.invalidateQueries({ queryKey: ["decision-inbox"] });
    }
    if (!res?.ok) {
      setProblem(c.errors[res?.error ?? ""] ?? c.failed);
      // تغيّر المال والصفحة مفتوحة: يُقرأ من جديد، ويؤكّد القارئ ما يراه الآن لا ما كان.
      if (res?.error === "stale_view") {
        setSure(false);
        await client.invalidateQueries({ queryKey: ["charge-hold", issueId] });
      }
      return;
    }
    toast.success(
      again
        ? decision !== "refund"
          ? c.changed
          : keeps
            ? c.kept
            : c.refunded
        : decision === "wait"
          ? c.waited
          : c.refunded,
    );
    await client.invalidateQueries({ queryKey: ["decision-inbox"] });
    onDone();
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-xl border border-border p-4 text-small leading-7">
        {since && <p>{(c.since[cause] ?? c.since.held)(formatDate(since, locale))}</p>}
        {payments.length === 0 && undecided.length === 0 && <p>{c.nothing}</p>}
        {payments.length > 0 && (
          <>
            <p className="font-semibold">{c.unsent}</p>
            <Months rows={payments} />
          </>
        )}
        {undecided.length > 0 && (
          <div data-charge-hold-undecided>
            <p className="font-semibold">{c.undecided}</p>
            <Months rows={undecided} />
            <p>{c.undecidedHow}</p>
            <Link
              to="/admin"
              search={{ tab: "transfers" }}
              hash={heldHash(country)}
              className="inline-flex min-h-11 items-center font-semibold text-primary underline"
            >
              {c.openTransfers}
            </Link>
          </div>
        )}
      </div>
      {again && (
        <p className="rounded-xl bg-bridge/8 p-4 text-small leading-7" data-charge-hold-again>
          {c.again}
        </p>
      )}
      <p className="text-small leading-7 text-muted-foreground">
        {again ? c.againExplain : c.explain}
      </p>
      <div>
        <Label htmlFor="charge-hold-note">{c.note}</Label>
        <Textarea
          id="charge-hold-note"
          rows={2}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-describedby="charge-hold-hint"
          className="mt-1.5"
        />
        <p id="charge-hold-hint" className="mt-1 text-caption text-muted-foreground">
          {c.noteHint}
        </p>
      </div>
      <div role="alert" className="text-small text-destructive empty:hidden">
        {problem ||
          (locked && c.errors[locked]) ||
          (again && !again.send && c.errors["cannot_send"]) ||
          (!keeps && blocked && c.errors[blocked])}
      </div>
      {sure ? (
        <div className="space-y-3 rounded-xl bg-bridge/8 p-4">
          <p className="text-small font-semibold">{c.sure}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              className="min-h-11"
              disabled={busy}
              onClick={() => void act("refund")}
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {c.yes}
            </Button>
            <Button
              autoFocus
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => setSure(false)}
            >
              {c.no}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {again?.send && (
            <Button
              className="min-h-11"
              disabled={busy || locked !== null}
              onClick={() => void act("send")}
            >
              {c.send}
            </Button>
          )}
          <Button
            variant={again?.send ? "outline" : "default"}
            className="h-auto min-h-11 whitespace-normal"
            disabled={busy || locked !== null}
            onClick={() => void act("wait")}
          >
            {again ? c.keepHeld : c.wait}
          </Button>
          <Button
            variant="outline"
            className="h-auto min-h-11 whitespace-normal"
            disabled={busy || (!keeps && blocked !== null)}
            onClick={() => {
              if (keeps) return void act("refund");
              if (note.trim().length < 5) return setProblem(c.errors["note_required"]!);
              setProblem(null);
              setSure(true);
            }}
          >
            {keeps ? c.keepRefund : c.refund}
          </Button>
        </div>
      )}
    </div>
  );
}
