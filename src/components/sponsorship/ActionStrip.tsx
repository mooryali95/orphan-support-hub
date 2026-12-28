import { Link } from "@tanstack/react-router";
import { lazy, Suspense, type ReactNode } from "react";
import { CalendarClock, CreditCard, Loader2, TriangleAlert } from "lucide-react";

import { Name } from "@/components/kit/Name";
import { useChargeStates, usePastDue, usePastDueText } from "@/components/sponsorship/giving-state";
import { useLedgers } from "@/components/sponsorship/ledger-query";
import { ManageSponsorshipLink } from "@/components/sponsorship/ManageSponsorshipLink";
import { OtherChildren, useRequestWords } from "@/components/sponsorship/RequestState";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/lib/demo-mode";
import { formatDate, formatMoney } from "@/lib/format";
import type { SponsorshipLedger } from "@/lib/ledger.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { actionItems, mayPay, newestFirst, type ActionItem } from "@/lib/sponsor-center";
import type { MySponsorship } from "@/lib/sponsorships.functions";
import { trialRoute } from "@/lib/trial-gate";

/** لمن تعثّر شهره وحده: لا يُحمَّل مع «أثري» لغيره */
const UpdateCardButton = lazy(() =>
  import("@/components/sponsorship/UpdateCardButton").then((m) => ({
    default: m.UpdateCardButton,
  })),
);

/** لمن أوقفنا خصمه ثم زال ما أوقفه */
const ContinueItem = lazy(() =>
  import("@/components/sponsorship/ChargeStop").then((m) => ({ default: m.ContinueItem })),
);

const COPY = defineCopy("components/sponsorship/ActionStrip", {
  ar: {
    title: "يحتاج إجراءك",
    pending: (amount: string) => `تنتظر الدفع لتبدأ · ${amount}`,
    disputed: (month: string) => `دفع ${month} قيد منازعة لدى مزوّد الدفع`,
    resumes: (date: string) => `موقوفة بطلبك، وتُستأنف في ${date}`,
    payNow: "ادفع الآن",
    open: "افتح الشهر",
    resumeNow: "استأنف الآن",
    deletedFile: "ملفّ محذوف",
  },
  en: {
    title: "Needs your action",
    pending: (amount: string) => `Waiting for payment to start · ${amount}`,
    disputed: (month: string) => `Payment for ${month} is disputed with the payment provider`,
    resumes: (date: string) => `Paused at your request; resumes on ${date}`,
    payNow: "Pay now",
    open: "Open the month",
    resumeNow: "Resume now",
    deletedFile: "Deleted file",
  },
});

/** the ledgers the strip reads: the same ones the first cards fetch, from the cache only */
const STRIP_LEDGERS = 6;

/**
 * شريط ما يحتاج الكافل، سطرٌ لكلّ أمر: دفعٌ معلّق («ادفع الآن»)، أو شهرٌ لم يكتمل دفعه
 * («حدّث بطاقتك»)، أو نوزع فيه، أو إيقافٌ يُستأنف قريباً. يغيب كلّه إن لم يكن شيء: لا «كلّ شيء بخير» يزاحم الطفل.
 * يقرأ السجلّات من الذاكرة التي ملأتها البطاقات، فلا يزيد طلباً.
 */
export function ActionStrip({
  list,
  onPay,
  paying,
  payLabel,
  children,
}: {
  list: readonly MySponsorship[];
  onPay: (id: string) => void;
  paying: string | null;
  /** «أكمل الدفع» أو «تعليمات التحويل» بحسب وضع الدفع */
  payLabel?: string;
  /** شرح وضع الدفع تحت العنوان */
  children?: ReactNode;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const demo = useDemo();
  const ids = newestFirst(list)
    .filter((s) => s.status !== "pending_payment")
    .slice(0, STRIP_LEDGERS)
    .map((s) => s.id);
  const results = useLedgers(ids, false);
  const ledgers: Record<string, SponsorshipLedger | undefined> = {};
  ids.forEach((id, i) => {
    const d = results[i]?.data;
    if (d?.ok && d.ledger) ledgers[id] = d.ledger;
  });
  const running = list.some((s) => s.status === "active" || s.status === "paused");
  const pastDue = usePastDue(running);
  const charge = useChargeStates(running) ?? {};
  const pastDueText = usePastDueText();
  const requestText = useRequestWords();
  const byId = new Map(list.map((s) => [s.id, s]));
  // ما طُلب إنهاؤه لا يُستأنف: لا موعدَ يُقال، ولا زرَّ له في إدارتها.
  const items = actionItems(list, ledgers, pastDue, new Date(), charge).filter(
    (it) => it.kind !== "resumes" || !byId.get(it.sponsorshipId)?.cancel_effective_at,
  );
  if (items.length === 0) return null;
  const page = (id: string) =>
    demo
      ? { to: trialRoute(`/try/sponsorships/${encodeURIComponent(id)}`) }
      : { to: "/sponsorships/$sponsorshipId" as const, params: { sponsorshipId: id } };
  const manage = (id: string) =>
    demo
      ? { to: trialRoute(`/try/sponsorships/${encodeURIComponent(id)}/manage`) }
      : { to: "/sponsorships/$sponsorshipId/manage" as const, params: { sponsorshipId: id } };

  const line = (it: Exclude<ActionItem, { kind: "released" }>, s: MySponsorship) => {
    if (it.kind === "pending")
      return s.request && (!mayPay(s) || s.request.held_until)
        ? requestText(s.request)
        : c.pending(formatMoney(s.amount, s.currency, locale));
    if (it.kind === "resumes") return c.resumes(formatDate(it.on, locale));
    if (it.kind === "failed") return pastDueText("", it.month).text;
    return c.disputed(monthLabel(it.month, locale));
  };
  const heading = (it: ActionItem, name: string) =>
    it.kind === "failed" ? pastDueText(name, it.month).title : name;

  return (
    <section
      aria-labelledby="action-strip"
      className="rounded-2xl border border-bridge/40 bg-bridge/8 p-4 sm:p-5"
    >
      <h2 id="action-strip" className="text-title font-bold">
        {c.title}
      </h2>
      {children}
      <ul className="mt-3 space-y-2">
        {items.map((it) => {
          const s = byId.get(it.sponsorshipId)!;
          const Icon =
            it.kind === "resumes" || it.kind === "released"
              ? CalendarClock
              : it.kind === "pending"
                ? CreditCard
                : TriangleAlert;
          return (
            <li
              key={`${it.kind}-${it.sponsorshipId}-${"month" in it ? it.month : ""}`}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-card p-3 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]"
            >
              <Icon
                className="size-4 shrink-0 text-bridge-ink"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {it.kind === "released" ? (
                <Suspense fallback={<span className="h-11" />}>
                  <ContinueItem
                    sponsorshipId={s.id}
                    name={s.orphan?.display_name ?? c.deletedFile}
                    amount={formatMoney(s.amount, s.currency, locale)}
                  />
                </Suspense>
              ) : (
                <p className="min-w-0 flex-1 basis-48 text-small">
                  <Name className="font-bold">
                    {heading(it, s.orphan?.display_name ?? c.deletedFile)}
                  </Name>
                  <span className="block text-muted-foreground">{line(it, s)}</span>
                </p>
              )}
              {it.kind === "failed" && (
                <Suspense fallback={<span className="h-11" />}>
                  <UpdateCardButton sponsorshipId={s.id} />
                </Suspense>
              )}
              {it.kind === "pending" && s.request?.state === "taken" && <OtherChildren />}
              {it.kind === "pending" && mayPay(s) && (
                <Button className="min-h-11" onClick={() => onPay(s.id)} disabled={paying === s.id}>
                  {paying === s.id && <Loader2 className="size-4 animate-spin" />}
                  {payLabel ?? c.payNow}
                </Button>
              )}
              {it.kind === "pending" && <ManageSponsorshipLink s={s} />}
              {it.kind === "resumes" ? (
                <Button asChild variant="outline" className="min-h-11">
                  <Link {...manage(s.id)}>{c.resumeNow}</Link>
                </Button>
              ) : it.kind === "disputed" ? (
                <Button asChild variant="outline" className="min-h-11">
                  <Link {...page(s.id)}>{c.open}</Link>
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
