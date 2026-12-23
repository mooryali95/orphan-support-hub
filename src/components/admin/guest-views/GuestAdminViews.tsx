import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";

import { PanelState } from "@/components/admin/PanelState";
import { useQuietWhenEmpty } from "@/components/admin/QuietPanels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { countryName } from "@/lib/countries";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import {
  deadlineState,
  refundSteps,
  stopState,
  type GuestAdminRow,
  type ReviewHistoryRow,
} from "@/lib/guest-admin-views";
import {
  getNotificationsQueue,
  listGuestReviewHistory,
  listGuestUnclaimed,
  searchGuestReceipt,
} from "@/lib/guest-admin-views.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

/**
 * قراءات الإدارة لدعم الضيف وطابور البريد، في جزءٍ كسول داخل لوحة الإدارة.
 * للاطّلاع فقط: لا نصّ رسالة، والبريد مقنّع، ولا هويّة طفل لأيّ دعمٍ بلا حساب.
 */
const COPY = defineCopy("components/admin/guest-views/GuestAdminViews", {
  ar: {
    readOnly: "للاطّلاع فقط. البريد مقنّع، ولا يظهر هنا أيّ طفل.",
    queue: {
      title: "طابور البريد",
      states: {
        pending: "ينتظر الإرسال",
        sent: "أُرسل",
        failed: "تعذّر",
        skipped: "تُخطّي",
      } as Record<string, string>,
      held: (n: number) => `البريد محجوب الآن: ${n} رسالة تنتظر رفع الحجب.`,
      open: "البريد غير محجوب.",
      oldest: (d: string) => `أقدم رسالة تنتظر منذ ${d}`,
      failures: "آخر الرسائل التي تعذّر إرسالها",
      noFailures: "لا رسالة تعذّر إرسالها.",
      attempts: (n: number) => `${n} محاولات`,
    },
    unclaimed: {
      name: "دعمٌ مدفوع لم يُربط بحساب",
      title: (n: number) => `دعمٌ مدفوع لم يُربط بحساب (${n})`,
      empty: "لا دعم مدفوعاً ينتظر الربط.",
      next: "يظهر هنا كلّ دعمٍ دفعه ضيفٌ ولم يربطه بحسابٍ بعد.",
    },
    search: {
      title: "بحثٌ برقم الإيصال",
      label: "رقم الإيصال",
      placeholder: "G-202612-…",
      go: "ابحث",
      invalid: "اكتب رقم إيصالٍ يبدأ بـ G- (حروفٌ وأرقام فقط).",
      none: "لا دعم بهذا الرقم.",
      failed: "تعذّر البحث، حاول مرّة أخرى.",
    },
    history: {
      title: "سجلّ المراجعات المُقرّة",
      empty: "لم يُقرّ أيّ بندٍ بعد.",
      next: "كلّ إقرارٍ في طابور المراجعة يظهر هنا بملاحظته.",
      by: (h: string) => `أقرّه ${h}`,
      atReview: (s: string) => `الحالة عند الإقرار: ${s}`,
      refunds: "الردود",
      refundFull: (m: string) => `ردٌّ كامل (${m})`,
      refundPartial: (m: string) => `ردٌّ جزئيّ ${m}`,
      backfilled: "منقولٌ من قبل بدء السجلّ",
      more: "عرض الأقدم",
      loading: "يُحمَّل…",
    },
    row: {
      receipt: (r: string) => `إيصال ${r}`,
      paid: (d: string) => `دُفع ${d}`,
      claimBy: (d: string) => `مهلة الربط ${d}`,
      reservedUntil: (d: string) => `محفوظ حتى ${d}`,
      deadline: { soon: "قريبة", passed: "انقضت" } as Record<string, string>,
      stop: {
        none: "",
        pending: "إيقاف الاشتراك جارٍ",
        failing: "تعذّر إيقاف الاشتراك",
        done: "أُوقف الاشتراك",
      } as Record<string, string>,
      kind: {
        general: "دعمٌ لمرّة واحدة",
        child_once: "دعم طفلٍ لمرّة واحدة",
        child_monthly: "كفالة طفلٍ شهرية",
      } as Record<string, string>,
      status: {
        paid: "مدفوع",
        past_due: "متأخّر",
        refunded: "رُدّ كاملاً",
        disputed: "منازعة",
        needs_review: "لا تطابق ما حُفظ",
        claimed: "مربوط بحساب",
        cancelled: "ملغى",
      } as Record<string, string>,
      claimed: "مربوط بحساب",
      notClaimed: "غير مربوط",
      refunded: (m: string) => `رُدّ ${m}`,
    },
  },
  en: {
    readOnly: "Read only. Emails are masked and no child is shown here.",
    queue: {
      title: "Email queue",
      states: {
        pending: "Waiting to send",
        sent: "Sent",
        failed: "Failed",
        skipped: "Skipped",
      } as Record<string, string>,
      held: (n: number) => `Email is on hold: ${n} messages wait for the hold to lift.`,
      open: "Email is not on hold.",
      oldest: (d: string) => `Oldest waiting message since ${d}`,
      failures: "Latest messages that failed to send",
      noFailures: "No message has failed to send.",
      attempts: (n: number) => `${n} attempts`,
    },
    unclaimed: {
      name: "Paid support not linked to an account",
      title: (n: number) => `Paid support not linked to an account (${n})`,
      empty: "No paid support is waiting to be linked.",
      next: "Every support a guest paid and has not linked to an account yet appears here.",
    },
    search: {
      title: "Search by receipt number",
      label: "Receipt number",
      placeholder: "G-202612-…",
      go: "Search",
      invalid: "Type a receipt number starting with G- (letters and digits only).",
      none: "No support has this number.",
      failed: "Search failed, please try again.",
    },
    history: {
      title: "Acknowledged reviews",
      empty: "No item has been acknowledged yet.",
      next: "Each acknowledgement in the review queue appears here with its note.",
      by: (h: string) => `Acknowledged by ${h}`,
      atReview: (s: string) => `Status when acknowledged: ${s}`,
      refunds: "Refunds",
      refundFull: (m: string) => `Full refund (${m})`,
      refundPartial: (m: string) => `Partial refund ${m}`,
      backfilled: "Carried over from before the log started",
      more: "Show older",
      loading: "Loading…",
    },
    row: {
      receipt: (r: string) => `Receipt ${r}`,
      paid: (d: string) => `Paid ${d}`,
      claimBy: (d: string) => `Link by ${d}`,
      reservedUntil: (d: string) => `Reserved until ${d}`,
      deadline: { soon: "soon", passed: "passed" } as Record<string, string>,
      stop: {
        none: "",
        pending: "Subscription stop in progress",
        failing: "Subscription stop failing",
        done: "Subscription stopped",
      } as Record<string, string>,
      kind: {
        general: "One time support",
        child_once: "One time child support",
        child_monthly: "Monthly child sponsorship",
      } as Record<string, string>,
      status: {
        paid: "Paid",
        past_due: "Past due",
        refunded: "Fully refunded",
        disputed: "Disputed",
        needs_review: "Does not match",
        claimed: "Linked to an account",
        cancelled: "Cancelled",
      } as Record<string, string>,
      claimed: "Linked to an account",
      notClaimed: "Not linked",
      refunded: (m: string) => `Refunded ${m}`,
    },
  },
});

type T = (typeof COPY)["ar"];

export default function GuestAdminViews() {
  const t = useCopy(COPY);
  return (
    <div className="space-y-10">
      <p className="text-muted-foreground text-sm">{t.readOnly}</p>
      <NotificationsQueuePanel />
      <ReceiptSearch />
      <UnclaimedPanel />
      <ReviewHistory />
    </div>
  );
}

function NotificationsQueuePanel() {
  const t = useCopy(COPY).queue;
  const fetchQueue = useServerFn(getNotificationsQueue);
  const q = useQuery({ queryKey: ["admin-notifications-queue"], queryFn: () => fetchQueue() });
  if (q.data && !q.data.allowed) return null;
  const queue = q.data?.queue;
  return (
    <section aria-labelledby="notif-queue-title">
      <h2 id="notif-queue-title" className="text-lg font-bold">
        {t.title}
      </h2>
      <PanelState pending={q.isPending} failed={q.isError} onRetry={() => void q.refetch()}>
        {null}
      </PanelState>
      {queue && (
        <div className="mt-4 space-y-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(["pending", "sent", "failed", "skipped"] as const).map((s) => (
              <div key={s} className="border-border bg-card rounded-2xl border p-3">
                <dt className="text-muted-foreground text-xs">{t.states[s]}</dt>
                <dd className="text-xl font-bold tabular-nums">{queue.counts[s] ?? 0}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm">{queue.email_on_hold ? t.held(queue.held) : t.open}</p>
          {queue.oldest_pending && (
            <p className="text-muted-foreground text-xs">
              {t.oldest(formatDate(queue.oldest_pending))}
            </p>
          )}
          <h3 className="font-bold">{t.failures}</h3>
          {queue.failures.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t.noFailures}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {queue.failures.map((f) => (
                <li key={f.id} className="border-border bg-card rounded-xl border p-3">
                  <p className="flex flex-wrap gap-x-3">
                    <span className="tabular-nums">{formatDate(f.created_at)}</span>
                    <span dir="ltr">{f.recipient_hint ?? "…"}</span>
                    <span>{f.guest_mail ?? f.kind}</span>
                    <span>{t.attempts(f.attempts)}</span>
                  </p>
                  {f.error && (
                    <p className="text-muted-foreground mt-1 text-xs break-words" dir="ltr">
                      {f.error}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function RowLine({ r, t }: { r: GuestAdminRow; t: T }) {
  const locale = useLocale();
  const cur = r.paid_currency ?? r.currency;
  const parts = [
    r.receipt_no ? t.row.receipt(r.receipt_no) : null,
    t.row.kind[r.kind] ?? r.kind,
    formatMoneyPaid(r.paid_amount ?? r.amount, cur, locale),
    r.country && countryName(r.country, locale),
    r.paid_at ? t.row.paid(formatDate(r.paid_at, locale)) : null,
    r.email_hint,
    r.claimed ? t.row.claimed : t.row.notClaimed,
    r.refunded_amount > 0 ? t.row.refunded(formatMoneyPaid(r.refunded_amount, cur, locale)) : null,
  ].filter(Boolean);
  return <p className="text-sm break-words">{parts.join(" · ")}</p>;
}

function Deadlines({ r, t }: { r: GuestAdminRow; t: T }) {
  const items: string[] = [];
  for (const [at, label] of [
    [r.claim_deadline, t.row.claimBy],
    [r.reserved_until, t.row.reservedUntil],
  ] as const) {
    if (!at) continue;
    const s = deadlineState(at);
    items.push(label(formatDate(at)) + (t.row.deadline[s] ? ` (${t.row.deadline[s]})` : ""));
  }
  const stop = t.row.stop[stopState(r)];
  if (stop) items.push(stop);
  if (items.length === 0) return null;
  return <p className="text-muted-foreground mt-1 text-xs">{items.join(" · ")}</p>;
}

function UnclaimedPanel() {
  const t = useCopy(COPY);
  const fetchRows = useServerFn(listGuestUnclaimed);
  const q = useQuery({ queryKey: ["admin-guest-unclaimed"], queryFn: () => fetchRows() });
  const rows = q.data?.rows ?? [];
  const allowed = q.data?.allowed;
  const quiet = useQuietWhenEmpty(
    t.unclaimed.name,
    allowed === true && !q.isError && rows.length === 0,
  );
  if (allowed === false || quiet) return null;
  return (
    <section aria-labelledby="guest-unclaimed-title">
      <h2 id="guest-unclaimed-title" className="text-lg font-bold">
        {t.unclaimed.title(rows.length)}
      </h2>
      <div className="mt-4 space-y-3">
        <PanelState
          pending={q.isPending}
          failed={q.isError}
          onRetry={() => void q.refetch()}
          empty={rows.length === 0}
          emptyTitle={t.unclaimed.empty}
          emptyNext={t.unclaimed.next}
        >
          {null}
        </PanelState>
        {rows.map((r) => (
          <div key={r.id} className="border-border bg-card rounded-2xl border p-4">
            <RowLine r={r} t={t} />
            <Deadlines r={r} t={t} />
          </div>
        ))}
      </div>
    </section>
  );
}

function ReceiptSearch() {
  const t = useCopy(COPY);
  const search = useServerFn(searchGuestReceipt);
  const [q, setQ] = useState("");
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "busy" }
    | { kind: "error"; msg: string }
    | { kind: "done"; rows: GuestAdminRow[] }
  >({ kind: "idle" });
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setState({ kind: "busy" });
    try {
      const res = await search({ data: { q } });
      setState(
        res.invalid ? { kind: "error", msg: t.search.invalid } : { kind: "done", rows: res.rows },
      );
    } catch {
      setState({ kind: "error", msg: t.search.failed });
    }
  }
  return (
    <section aria-labelledby="guest-receipt-search-title">
      <h2 id="guest-receipt-search-title" className="text-lg font-bold">
        {t.search.title}
      </h2>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={onSubmit}>
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          {t.search.label}
          <Input
            dir="ltr"
            value={q}
            maxLength={60}
            placeholder={t.search.placeholder}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <Button
          type="submit"
          disabled={state.kind === "busy" || !q.trim()}
          aria-busy={state.kind === "busy"}
        >
          {t.search.go}
        </Button>
      </form>
      <div className="mt-3 space-y-3" aria-live="polite">
        {state.kind === "error" && <p className="text-destructive text-sm">{state.msg}</p>}
        {state.kind === "done" && state.rows.length === 0 && (
          <p className="text-muted-foreground text-sm">{t.search.none}</p>
        )}
        {state.kind === "done" &&
          state.rows.map((r) => (
            <div key={r.id} className="border-border bg-card rounded-2xl border p-4">
              <RowLine r={r} t={t} />
              <Deadlines r={r} t={t} />
            </div>
          ))}
      </div>
    </section>
  );
}

function ReviewHistory() {
  const t = useCopy(COPY);
  const locale = useLocale();
  const fetchPage = useServerFn(listGuestReviewHistory);
  const q = useInfiniteQuery({
    queryKey: ["admin-guest-review-history"],
    initialPageParam: null as ReviewHistoryRow | null,
    queryFn: ({ pageParam }) =>
      fetchPage({ data: pageParam ? { before: pageParam.reviewed_at } : {} }),
    getNextPageParam: (last) => (last.more ? (last.rows[last.rows.length - 1] ?? null) : null),
  });
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];
  const h = t.history;
  const allowed = q.data?.pages[0]?.allowed;
  const quiet = useQuietWhenEmpty(h.title, allowed === true && !q.isError && rows.length === 0);
  if (allowed === false || quiet) return null;
  return (
    <section aria-labelledby="guest-review-history-title">
      <h2 id="guest-review-history-title" className="text-lg font-bold">
        {h.title}
      </h2>
      <div className="mt-4 space-y-3">
        <PanelState
          pending={q.isPending}
          failed={q.isError && rows.length === 0}
          onRetry={() => void q.refetch()}
          empty={rows.length === 0}
          emptyTitle={h.empty}
          emptyNext={h.next}
        >
          {null}
        </PanelState>
        {rows.map((r) => {
          const cur = r.support.paid_currency ?? r.support.currency;
          return (
            <article key={r.log_id} className="border-border bg-card rounded-2xl border p-4">
              <p className="text-xs tabular-nums">
                {formatDate(r.reviewed_at, locale)}
                {r.reviewer_hint && (
                  <>
                    {" · "}
                    <span dir="ltr">{h.by(r.reviewer_hint)}</span>
                  </>
                )}
              </p>
              {r.note && <p className="mt-1 text-sm break-words whitespace-pre-line">{r.note}</p>}
              <div className="mt-2">
                <RowLine r={r.support} t={t} />
              </div>
              <p className="text-muted-foreground mt-1 text-xs">
                {h.atReview(t.row.status[r.status_at_review] ?? r.status_at_review)}
              </p>
              {r.refunds.length > 0 && (
                <div className="mt-2">
                  <h3 className="text-xs font-bold">{h.refunds}</h3>
                  <ul className="text-muted-foreground text-xs">
                    {refundSteps(r.refunds).map((e, i) => (
                      <li key={i}>
                        {formatDate(e.at, locale)} ·{" "}
                        {(e.full ? h.refundFull : h.refundPartial)(
                          formatMoneyPaid(e.step, cur, locale),
                        )}
                        {e.backfilled ? ` · ${h.backfilled}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </article>
          );
        })}
        {q.hasNextPage && (
          <Button
            size="sm"
            variant="outline"
            disabled={q.isFetchingNextPage}
            aria-busy={q.isFetchingNextPage}
            onClick={() => void q.fetchNextPage()}
          >
            {q.isFetchingNextPage ? h.loading : h.more}
          </Button>
        )}
      </div>
    </section>
  );
}
