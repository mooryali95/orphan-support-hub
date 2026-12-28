import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { useQuietWhenEmpty } from "@/components/admin/QuietPanels";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { focusFirst } from "@/lib/focus-first";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import type { ClaimTransferRow } from "@/lib/claim-transfer-log";
import {
  listClaimTransfers,
  listGuestReviews,
  resolveGuestReview,
  type GuestReviewItem,
} from "@/lib/guest-review.functions";
import { countryName } from "@/lib/countries";
import { defineCopy, useCopy, useLocale, type Locale } from "@/lib/locale";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * دعمٌ بلا حساب ينتظر الإدارة: دفعةٌ لا تطابق ما حُفظ عند البدء، أو ردٌّ جزئيّ أو
 * كامل، أو منازعة. كلّها تبقى هنا حتى تُقرّ بملاحظة؛ والمنازعة بحكمٍ فيها: كسبُها يُسجَّل
 * من هنا (المزوّد لا يرسل حدثاً له) فيعود الدعم إلى حالته قبلها، وخسارتُها تُغلقها.
 */
export const COPY = defineCopy("components/admin/GuestReviewPanel", {
  ar: {
    name: "دعمٌ بلا حساب يحتاج مراجعة",
    title: (n: number) => `دعمٌ بلا حساب يحتاج مراجعة (${n})`,
    empty: "لا دعم بلا حساب ينتظر المراجعة.",
    next: "تظهر هنا الدفعات التي لا تطابق، وما رُدّ أو نوزع فيه، حتى تُقرّها.",
    status: {
      needs_review: "لا تطابق ما حُفظ",
      refunded: "رُدّ كاملاً",
      disputed: "منازعة مفتوحة",
      paid: "مدفوع",
      claimed: "مربوط بحساب",
    } as Record<string, string>,
    reason: {
      amount_mismatch: "مبلغٌ مختلف",
      currency_mismatch: "عملةٌ مختلفة",
      provider_mismatch: "مزوّدٌ مختلف",
      checkout_mismatch: "جلسة دفعٍ مختلفة",
      child_taken: "لم يبق لكفالته مكانٌ عند الطفل",
      paid_twice: "دفع للطفل نفسه مرّتين",
      child_flagged: "ملفّ الطفل قيد التحقّق",
      email_reservation_limit: "لهذا البريد طفلٌ محجوز",
      past_due_before_claim: "تعثّر الخصم قبل ربطه بحساب",
      charge_before_claim: "خُصم شهرٌ ثانٍ قبل ربطه بحساب",
      charge_after_claim: "خُصم مبلغٌ ولا كفالة تحمله",
      first_payment_refunded_after_claim: "رُدّ شهره الأوّل بعد ربطه بحساب",
      first_payment_disputed_after_claim: "نوزع في شهره الأوّل بعد ربطه بحساب",
    } as Record<string, string>,
    /** ما يُردّ من لوحة المزوّد: هذا المرجع وحده. */
    extra: (m: string) => `رُدّ هذا الخصم وحده: ${m}`,
    first: (ref: string) => `الدفعة الأولى تبقى: ${ref}`,
    /** شهرٌ أوّل رُدّ أو نوزع بعد الربط: ما صارت إليه كفالته. */
    continues: "لم تنتهِ الكفالة به: دُفع شهرٌ بعده",
    ended: "انتهت الكفالة",
    refunded: (m: string) => `رُدّ ${m}`,
    receipt: (r: string) => `إيصال ${r}`,
    expected: (m: string) => `المتوقَّع ${m}`,
    open: "قرار",
    close: "إغلاق",
    note: "ملاحظة: ما الذي فُعل؟",
    noteHint: "اكتب ما فُعل قبل الإقرار، من 3 أحرف إلى 1000. يراه المديرون وحدهم.",
    acknowledge: "أُقرّ البند",
    disputeWon: "كسبنا المنازعة",
    disputeLost: "خسرنا المنازعة",
    saved: "حُفظ القرار",
    failed: "تعذّر حفظ القرار. حاول من جديد.",
    stale: "تغيّر ما على الشاشة بعد أن فتحتها، فلم يُسجَّل شيء. حدّثناها. راجع البند ثم أكمل.",
    staleUnread:
      "تغيّر ما على الشاشة بعد أن فتحتها، فلم يُسجَّل شيء. ولم نستطع تحديثها، فما تراه قديم. أعد تحميل الصفحة قبل أن تقرّر.",
    settled:
      "سوّى مديرٌ آخر هذا الدعم قبلك، فلم يُسجَّل ما ضغطته. ما كتبه في «سجلّ المراجعات المُقرّة».",
    log: {
      title: "سجل نقل الدعم",
      intro:
        "دعمٌ دفعه ضيفٌ ثم رُبط بحسابٍ ببريدٍ غير بريد الدفع. للاطّلاع فقط، والبريدان مقنّعان.",
      caption: "سجل نقل الدعم من بريد الدفع إلى حساب، الأحدث أولاً",
      empty: "لم يُنقل دعمٌ إلى حسابٍ ببريدٍ مختلف بعد.",
      next: "يظهر هنا كلّ ربطٍ ببريدٍ مختلف حين يحدث.",
      date: "التاريخ",
      receipt: "رقم الإيصال",
      amount: "المبلغ",
      payer: "بريد الدفع",
      account: "بريد الحساب",
      kind: "النوع",
      kinds: { one_off: "دعمٌ لمرّة واحدة", child_monthly: "كفالة طفل شهرية" },
      more: "عرض الأقدم",
      loading: "يُحمَّل…",
    },
  },
  en: {
    name: "Guest support needing review",
    title: (n: number) => `Guest support needing review (${n})`,
    empty: "No guest support is waiting for review.",
    next: "Mismatched payments, refunds and disputes appear here until you acknowledge them.",
    status: {
      needs_review: "Does not match",
      refunded: "Fully refunded",
      disputed: "Open dispute",
      paid: "Paid",
      claimed: "Linked to an account",
    } as Record<string, string>,
    reason: {
      amount_mismatch: "Different amount",
      currency_mismatch: "Different currency",
      provider_mismatch: "Different provider",
      checkout_mismatch: "Different checkout",
      child_taken: "No place was left with the child for this sponsorship",
      paid_twice: "Paid twice for the same child",
      child_flagged: "The child's file is under verification",
      email_reservation_limit: "This email already has a reserved child",
      past_due_before_claim: "The charge failed before it was linked to an account",
      charge_before_claim: "A second month was charged before it was linked to an account",
      charge_after_claim: "An amount was charged with no sponsorship to carry it",
      first_payment_refunded_after_claim: "First month refunded after it was linked to an account",
      first_payment_disputed_after_claim: "First month disputed after it was linked to an account",
    } as Record<string, string>,
    extra: (m: string) => `Refund this charge only: ${m}`,
    first: (ref: string) => `The first payment stays: ${ref}`,
    continues: "It did not end the sponsorship: a later month was paid",
    ended: "The sponsorship has ended",
    refunded: (m: string) => `Refunded ${m}`,
    receipt: (r: string) => `Receipt ${r}`,
    expected: (m: string) => `Expected ${m}`,
    open: "Decide",
    close: "Close",
    note: "Note: what was done?",
    noteHint: "Write what was done before confirming, 3 to 1000 characters. Only admins see it.",
    acknowledge: "Acknowledge",
    disputeWon: "Dispute won",
    disputeLost: "Dispute lost",
    saved: "Decision saved",
    failed: "Could not save the decision. Try again.",
    stale:
      "What is on the screen changed after you opened it, so nothing was recorded. We refreshed it. Check the item, then continue.",
    staleUnread:
      "What is on the screen changed after you opened it, so nothing was recorded. We could not refresh it, so what you see is old. Reload the page before you decide.",
    settled:
      "Another admin settled this support before you, so what you pressed was not recorded. What they wrote is under “Acknowledged reviews”.",
    log: {
      title: "Support transfer log",
      intro:
        "Guest support linked to an account with an email other than the payer's. Read only, with both emails masked.",
      caption: "Support transferred from the payer email to an account, newest first",
      empty: "No support has been linked to an account with a different email yet.",
      next: "Each link to a different email appears here when it happens.",
      date: "Date",
      receipt: "Receipt",
      amount: "Amount",
      payer: "Payer email",
      account: "Account email",
      kind: "Kind",
      kinds: { one_off: "One time support", child_monthly: "Monthly child sponsorship" },
      more: "Show older",
      loading: "Loading…",
    },
  },
});

export type GuestReviewCopy = typeof COPY.ar;

export function GuestReviewPanel() {
  const t = useCopy(COPY);
  const locale = useLocale();
  // بعد الإقرار يسقط السطر وزرُّه: يعود التركيز إلى عنوان القائمة وفيه عددُ ما بقي.
  const title = useRef<HTMLHeadingElement>(null);
  const fetchRows = useServerFn(listGuestReviews);
  const [open, setOpen] = useState<string | null>(null);
  // سوّاه مديرٌ آخر: يسقط الصفُّ بنموذجه، فيُقال هنا فوق القائمة.
  const [settled, setSettled] = useState(false);
  const settledRef = useRef<HTMLParagraphElement>(null);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["guest-reviews"],
    queryFn: () => fetchRows(),
  });
  const rows = data?.rows ?? [];
  const quiet = useQuietWhenEmpty(
    t.name,
    data?.allowed === true && !isError && rows.length === 0 && !settled,
  );
  if (data && !data.allowed) return null;

  return (
    <>
      <section hidden={quiet}>
        <h2 ref={title} tabIndex={-1} className="text-lg font-bold focus:outline-none">
          {t.title(rows.length)}
        </h2>
        <div className="mt-4 space-y-3">
          {settled && (
            <p
              ref={settledRef}
              tabIndex={-1}
              role="alert"
              className="text-small text-destructive focus:outline-none"
            >
              {t.settled}
            </p>
          )}
          <PanelState
            pending={isPending}
            failed={isError}
            onRetry={() => void refetch()}
            empty={rows.length === 0}
            emptyTitle={t.empty}
            emptyNext={t.next}
          >
            {null}
          </PanelState>
          {rows.map((r) => (
            <div
              key={r.id}
              className="border-border bg-card flex flex-wrap items-center gap-3 rounded-2xl border p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  {t.status[r.status] ?? r.status}
                  {r.review_reason ? ` · ${t.reason[r.review_reason] ?? r.review_reason}` : ""}
                </p>
                <p className="text-muted-foreground mt-1 text-caption break-words">
                  {guestReviewSummary(r, t, locale)}
                </p>
                {guestExtraCharges(r, t, locale).map((line) => (
                  <p key={line} className="mt-1 text-small font-semibold break-words">
                    {line}
                  </p>
                ))}
              </div>
              <Button
                size="sm"
                variant={open === r.id ? "outline" : "default"}
                aria-expanded={open === r.id}
                onClick={() => {
                  setSettled(false);
                  setOpen(open === r.id ? null : r.id);
                }}
              >
                {open === r.id ? t.close : t.open}
              </Button>
              {open === r.id && (
                <div className="basis-full">
                  <Decide
                    item={r}
                    onSettled={() => {
                      setOpen(null);
                      setSettled(true);
                      focusFirst(() => [settledRef.current, title.current]);
                    }}
                    onDone={() => {
                      setOpen(null);
                      focusFirst(() => [title.current, document.getElementById("transfers-title")]);
                    }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
      {data?.allowed && <TransferLog />}
    </>
  );
}

function TransferLog() {
  const t = useCopy(COPY).log;
  const locale = useLocale();
  const fetchPage = useServerFn(listClaimTransfers);
  const q = useInfiniteQuery({
    queryKey: ["guest-claim-transfers"],
    initialPageParam: null as ClaimTransferRow | null,
    queryFn: ({ pageParam }) =>
      fetchPage({
        data: pageParam ? { beforeAt: pageParam.created_at, beforeId: pageParam.id } : {},
      }),
    getNextPageParam: (last) => (last.more ? (last.rows[last.rows.length - 1] ?? null) : null),
  });
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];
  const allowed = q.data?.pages[0]?.allowed;
  const quiet = useQuietWhenEmpty(t.title, allowed === true && !q.isError && rows.length === 0);
  if (allowed === false || quiet) return null;

  return (
    <section className="mt-10" aria-labelledby="claim-transfer-log-title">
      <h2 id="claim-transfer-log-title" className="text-lg font-bold">
        {t.title}
      </h2>
      <p className="text-muted-foreground mt-1 text-sm">{t.intro}</p>
      <div className="mt-4">
        <PanelState
          pending={q.isPending}
          failed={q.isError && rows.length === 0}
          onRetry={() => void q.refetch()}
          empty={rows.length === 0}
          emptyTitle={t.empty}
          emptyNext={t.next}
        >
          {null}
        </PanelState>
        {rows.length > 0 && (
          <TableScroll label={t.title} className="border-border rounded-2xl border">
            <table className="bg-card w-full min-w-[40rem] border-collapse text-sm">
              <caption className="sr-only">{t.caption}</caption>
              <thead>
                <tr className="bg-secondary/60 border-border border-b">
                  {[t.date, t.receipt, t.amount, t.payer, t.account, t.kind].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="text-muted-foreground px-4 py-3 text-start text-xs font-bold"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-border/60 border-b last:border-0">
                    <td className="px-4 py-3 tabular-nums">{formatDate(r.created_at, locale)}</td>
                    <td className="px-4 py-3 tabular-nums" dir="ltr">
                      {r.receipt_no ?? "…"}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatMoneyPaid(r.amount, r.currency, locale)}
                    </td>
                    <td className="px-4 py-3" dir="ltr">
                      {r.payer_hint}
                    </td>
                    <td className="px-4 py-3" dir="ltr">
                      {r.account_hint}
                    </td>
                    <td className="px-4 py-3">{t.kinds[r.kind]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        )}
        {q.hasNextPage && (
          <Button
            className="mt-3"
            size="sm"
            variant="outline"
            disabled={q.isFetchingNextPage}
            aria-busy={q.isFetchingNextPage}
            onClick={() => void q.fetchNextPage()}
          >
            {q.isFetchingNextPage ? t.loading : t.more}
          </Button>
        )}
      </div>
    </section>
  );
}

/** سطرٌ لكلّ خصمٍ زائد لم يُردّ: مبلغه ومرجعه عند المزوّد. */
export function guestExtraCharges(
  r: GuestReviewItem,
  t: GuestReviewCopy,
  locale: Locale,
): string[] {
  return (r.extra_charges ?? []).map((x) =>
    [
      t.extra(formatMoneyPaid(x.amount, x.currency, locale)),
      `${x.provider ?? ""} ${x.provider_payment_id ?? ""}`.trim(),
      x.charged_at ? formatDate(x.charged_at, locale) : "",
    ]
      .filter(Boolean)
      .join(" · "),
  );
}

export function guestReviewSummary(r: GuestReviewItem, t: GuestReviewCopy, locale: Locale): string {
  const ref = r.provider_payment_id ? `${r.provider ?? ""} ${r.provider_payment_id}`.trim() : null;
  const paid =
    r.paid_amount != null && r.paid_currency
      ? formatMoneyPaid(r.paid_amount, r.paid_currency, locale)
      : null;
  return [
    paid,
    r.status === "needs_review" && r.review_reason?.endsWith("_mismatch")
      ? t.expected(formatMoneyPaid(r.amount, r.currency, locale))
      : null,
    Number(r.refunded_amount) > 0
      ? t.refunded(formatMoneyPaid(r.refunded_amount, r.paid_currency ?? r.currency, locale))
      : null,
    r.review_reason?.startsWith("first_payment_")
      ? r.sponsorship_continues
        ? t.continues
        : t.ended
      : null,
    r.receipt_no ? t.receipt(r.receipt_no) : null,
    ref && r.extra_charges?.length ? t.first(ref) : ref,
    r.email_hint,
    r.country && countryName(r.country, locale),
    formatDate(r.updated_at, locale),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function Decide({
  item,
  onDone,
  onSettled,
}: {
  item: GuestReviewItem;
  onDone: () => void;
  onSettled?: () => void;
}) {
  const t = useCopy(COPY);
  const resolve = useServerFn(resolveGuestReview);
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"failed" | "stale" | "staleUnread" | null>(null);
  const ready = note.trim().length >= 3 && !busy;

  async function act(action: "acknowledge" | "dispute_won") {
    setBusy(true);
    setProblem(null);
    try {
      const view = item.view && { view: item.view };
      const res = await resolve({ data: { guestId: item.id, action, note, ...view } });
      if (res.ok) toast.success(t.saved);
      await qc.invalidateQueries({ queryKey: ["guest-reviews"] });
      if (res.ok) return onDone();
      const list = qc.getQueryState<{ rows: GuestReviewItem[] }>(["guest-reviews"]);
      if (list?.status === "error") setProblem("staleUnread");
      else if (list?.data && !list.data.rows.some((r) => r.id === item.id)) onSettled?.();
      else setProblem("stale");
    } catch {
      setProblem("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 pt-2">
      <label className="block text-sm font-semibold" htmlFor={`guest-note-${item.id}`}>
        {t.note}
      </label>
      <Textarea
        id={`guest-note-${item.id}`}
        value={note}
        maxLength={1000}
        aria-describedby={`guest-note-hint-${item.id}`}
        onChange={(e) => setNote(e.target.value)}
      />
      <p id={`guest-note-hint-${item.id}`} className="text-caption text-muted-foreground">
        {t.noteHint}
      </p>
      <div role="alert" className="text-small text-destructive empty:hidden">
        {problem && t[problem]}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-11" disabled={!ready} onClick={() => void act("acknowledge")}>
          {item.status === "disputed" ? t.disputeLost : t.acknowledge}
        </Button>
        {item.status === "disputed" && (
          <Button
            className="min-h-11"
            variant="outline"
            disabled={!ready}
            onClick={() => void act("dispute_won")}
          >
            {t.disputeWon}
          </Button>
        )}
      </div>
    </div>
  );
}
