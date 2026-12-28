import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { CircleSlash, Loader2, Pause, Play, SlidersHorizontal } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BottomSheet, BottomSheetContent } from "@/components/ui/bottom-sheet";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ChildTimeline } from "@/components/sponsorship/ChildTimeline";
import { AmountForm, CancelForm, PauseForm } from "@/components/sponsorship/SponsorshipControls";
import { arrived, mayPay } from "@/lib/sponsor-center";
import {
  listMySponsorships,
  resumeSponsorship,
  type MySponsorship,
} from "@/lib/sponsorships.functions";
import { JustResumed } from "@/components/sponsorship/JustResumed";
import { ContactLine } from "@/components/support/ContactLine";
import { endingOn, useStateWords } from "@/components/sponsorship/state-words";
import { pausedOpenly, useStatusLabel } from "@/components/sponsorship/status-copy";
import { formatDate, formatMoney, isolate } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { useDemo } from "@/lib/demo-mode";
import { trialRoute } from "@/lib/trial-gate";
import { cn } from "@/lib/utils";

const ChargeStopNotice = lazy(() =>
  import("@/components/sponsorship/ChargeStop").then((m) => ({ default: m.ChargeStopNotice })),
);

/** لطلبٍ لم تبدأ به كفالة وحده */
const RequestNote = lazy(() => import("@/components/sponsorship/RequestState"));

const COPY = defineCopy("components/sponsorship/ManageSponsorship", {
  ar: {
    manage: "إدارة الكفالة",
    back: "العودة إلى أثري",
    title: (name: string) => `كفالة ${name}`,
    lead: "كلّ ما يمكنك تغييره في كفالتك في مكانٍ واحد. لا يحدث شيءٌ قبل أن تؤكّده، وكلّ خطوةٍ تقول ما سيحدث قبل الضغط.",
    monthly: (amount: string) => `${amount} شهرياً`,
    once: (amount: string) => `${amount} لمرّة واحدة`,
    since: (date: string) => `منذ ${date}`,
    ended: "انتهت هذه الكفالة، فلا شيء فيها يُغيَّر. يبقى سجلّها وأثرها في صفحتها.",
    details: "رحلة الطفل والإيصالات",
    childFile: "ملفّ الطفل",
    pause: {
      title: "إيقاف مؤقّت",
      what: "من شهرٍ إلى ثلاثة بعد آخر شهرٍ دفعته. لا يُنتظر منك تحويلٌ خلالها، ويبقى مكانك مع الطفل، ثم تُستأنف تلقائياً.",
      action: "اختر المدّة",
    },
    resume: {
      title: "الاستئناف الآن",
      what: "تعود الكفالة جاريةً من اليوم، ويُنتظر التحويل القادم بمبلغها الحالي.",
      action: "استأنف",
      confirmTitle: (name: string) => `استئناف كفالة ${name}`,
      confirmText: (amount: string) =>
        `تعود الكفالة جاريةً الآن بمبلغ ${amount} شهرياً، ويُنتظر منك التحويل القادم في موعده.`,
      confirm: "نعم، استأنفها",
      keep: "ابقَ موقوفة",
      done: "استُؤنفت الكفالة",
    },
    amount: {
      title: "تعديل المبلغ",
      what: "المبلغ الجديد يسري من الدفعة القادمة، وما دُفع قبله لا يتغيّر.",
      action: "عدّل المبلغ",
    },
    cancel: {
      title: "إنهاء الكفالة",
      what: "لا تنتهي فوراً: تبقى جاريةً حتى آخر شهرٍ دفعته، ثم تنتهي بلا أيّ تحصيلٍ بعدها.",
      whatOnly: "لا تنتهي فوراً: تبقى جاريةً حتى آخر شهرٍ دفعته، ثم تنتهي.",
      whatPending: "لم يُدفع شيءٌ بعد، فيُلغى الطلب فوراً ولا يُطلب منك تحويل.",
      whatArrived: "يُلغى الطلب فوراً، وما وصلنا منك له نردّه إليك.",
      whatStopped: "لن يُخصم منك شيء بعدها، ويبقى سجلّها وإيصالاتها في صفحتها.",
      whatStoppedOnly: "يبقى سجلّها وإيصالاتها في صفحتها.",
      action: "أنهِ الكفالة",
      actionPending: "ألغِ الطلب",
    },
    why: {
      card: "كفالة البطاقة لا تُوقَف ولا يُعدَّل مبلغها من هنا بعد.",
      ending: "سُجّل إنهاء هذه الكفالة، فلا تُغيَّر بعد الآن.",
      notActive: "متاحٌ للكفالة الجارية وحدها.",
      notPaused: "الكفالة ليست موقوفةً بطلبك.",
    },
    unavailable: "غير متاح الآن",
    notFound: "لم نجد هذه الكفالة في حسابك.",
    loadFailed: "تعذّر تحميل الكفالة. حاول مرّةً أخرى.",
    retry: "إعادة المحاولة",
    timeline: "آخر ما في الرحلة",
  },
  en: {
    manage: "Manage sponsorship",
    back: "Back to my impact",
    title: (name: string) => `Sponsoring ${name}`,
    lead: "Everything you can change in your sponsorship, in one place. Nothing happens until you confirm, and each step says what will happen before you press.",
    monthly: (amount: string) => `${amount} monthly`,
    once: (amount: string) => `${amount} once`,
    since: (date: string) => `since ${date}`,
    ended:
      "This sponsorship has ended, so nothing in it can change. Its record and impact stay on its page.",
    details: "The child's journey and receipts",
    childFile: "Child's file",
    pause: {
      title: "Pause",
      what: "One to three months after your last paid month. No transfer is expected meanwhile, your place with the child is kept, and it resumes on its own.",
      action: "Choose a length",
    },
    resume: {
      title: "Resume now",
      what: "The sponsorship is ongoing again from today, and the next transfer is expected at its current amount.",
      action: "Resume",
      confirmTitle: (name: string) => `Resume sponsoring ${name}`,
      confirmText: (amount: string) =>
        `The sponsorship is ongoing again now at ${amount} monthly, and your next transfer is expected on schedule.`,
      confirm: "Yes, resume it",
      keep: "Keep it paused",
      done: "Sponsorship resumed",
    },
    amount: {
      title: "Change amount",
      what: "The new amount applies from the next payment; what was already paid doesn't change.",
      action: "Change amount",
    },
    cancel: {
      title: "End sponsorship",
      what: "It doesn't end at once: it stays ongoing until the last month you paid, then ends with nothing collected after.",
      whatOnly:
        "It doesn't end at once: it stays ongoing until the last month you paid, then ends.",
      whatPending:
        "Nothing has been paid yet, so the request is cancelled now and no transfer is asked of you.",
      whatArrived:
        "The request is cancelled now, and what reached us from you for it is returned to you.",
      whatStopped: "Nothing more will be charged, and its record and receipts stay on its page.",
      whatStoppedOnly: "Its record and receipts stay on its page.",
      action: "End sponsorship",
      actionPending: "Cancel request",
    },
    why: {
      card: "Card sponsorships can't be paused or changed here yet.",
      ending: "This sponsorship is already set to end, so it no longer changes.",
      notActive: "Available for an ongoing sponsorship only.",
      notPaused: "This sponsorship isn't paused at your request.",
    },
    unavailable: "Not available now",
    notFound: "We couldn't find this sponsorship in your account.",
    loadFailed: "Your sponsorship couldn't load. Please try again.",
    retry: "Try again",
    timeline: "Latest in the journey",
  },
});

type Mode = "pause" | "amount" | "cancel" | "resume" | null;

/** ما يُتاح لكفالةٍ، وسبب ما لا يُتاح — بحكم الدوالّ نفسها في القاعدة. */
function sponsorshipActions(s: MySponsorship) {
  const card = Boolean(s.provider_subscription_id);
  const ending = Boolean(s.cancel_effective_at);
  const ended = s.status === "cancelled" || s.status === "completed";
  const changeable =
    s.status === "active" || s.status === "paused" || s.status === "pending_payment";
  type Why = keyof typeof COPY.ar.why | null;
  const pause: Why = ending ? "ending" : card ? "card" : s.status !== "active" ? "notActive" : null;
  const resume: Why = s.status !== "paused" ? "notPaused" : null;
  const amount: Why = ending ? "ending" : card ? "card" : !changeable ? "notActive" : null;
  const cancel: Why = ending ? "ending" : !changeable ? "notActive" : null;
  return { ended, pause, resume, amount, cancel };
}

export function ManageSponsorship({ sponsorshipId }: { sponsorshipId: string }) {
  const c = useCopy(COPY);
  const demo = useDemo();
  const fetchList = useDataFn("sponsor.manage.list", listMySponsorships);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: useDataKey(["my-sponsorships"]),
    queryFn: () => fetchList(),
  });

  if (isPending) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-40 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }
  if (isError || data?.error) {
    return (
      <div role="alert" className="rounded-2xl border border-border bg-card p-8 text-center">
        <p className="text-destructive">{c.loadFailed}</p>
        <Button variant="outline" className="mt-3" onClick={() => void refetch()}>
          {c.retry}
        </Button>
      </div>
    );
  }
  const s = data?.sponsorships.find((x) => x.id === sponsorshipId);
  if (!s) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-8 text-center">
        <p className="text-muted-foreground">{c.notFound}</p>
        <Button asChild variant="outline" className="mt-3">
          <Link to={demo ? trialRoute("/try/impact") : "/dashboard"}>{c.back}</Link>
        </Button>
      </div>
    );
  }
  return <ManageBody s={s} />;
}

function ManageBody({ s }: { s: MySponsorship }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const statusLabel = useStatusLabel();
  const words = useStateWords();
  const qc = useQueryClient();
  const demo = useDemo();
  const listKey = useDataKey(["my-sponsorships"]);
  const [mode, setModeState] = useState<Mode>(null);
  // الزرّ الذي فتح الحوار: يعود إليه التركيز بعد الإغلاق، فلا يبدأ مستخدم لوحة المفاتيح من أعلى الصفحة.
  const opener = useRef<HTMLElement | null>(null);
  const setMode = (m: Mode) => {
    if (m !== null && mode === null && document.activeElement instanceof HTMLElement)
      opener.current = document.activeElement;
    setModeState(m);
  };
  const name = s.orphan?.display_name ?? "—";
  const a = sponsorshipActions(s);
  const money = formatMoney(s.amount, s.currency, locale);
  const pending = s.status === "pending_payment";

  // بعد الفعل يُحمل القارئ إلى الجملة التي تقول ما صارت إليه كفالته، لا إلى زرٍّ لم يعد له عمل.
  const stateLine = useRef<HTMLParagraphElement>(null);
  const done = async () => {
    await qc.invalidateQueries({ queryKey: listKey });
    if (stateLine.current) opener.current = stateLine.current;
    setMode(null);
  };

  const state =
    endingOn(s) || (s.status === "paused" && s.paused_until)
      ? words(s)
      : a.ended && !s.request
        ? c.ended
        : null;
  // الموقوفة بلا موعد لا تُستأنف بزرّ الإيقاف المؤقّت: حالها وزرّها في `ChargeStopNotice`.
  const open = pausedOpenly(s);

  return (
    <div className="space-y-8">
      <Link
        to={demo ? trialRoute("/try/impact") : "/dashboard"}
        className="inline-flex min-h-11 items-center text-small font-semibold text-primary"
      >
        {c.back}
      </Link>

      <header className="rounded-2xl bg-card p-5 shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_2px_rgb(0_0_0/0.04)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)] sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 text-h2 leading-snug font-bold text-balance">
            {c.title(isolate(name))}
          </h2>
          {!endingOn(s) && (!s.request || mayPay(s)) && (
            <Badge variant={s.status === "active" ? "default" : "secondary"}>
              {statusLabel(s.status)}
            </Badge>
          )}
        </div>
        <p className="mt-2 text-small text-muted-foreground tabular-nums">
          {s.type === "monthly" ? c.monthly(money) : c.once(money)} ·{" "}
          {c.since(formatDate(s.started_at ?? s.created_at, locale))}
        </p>
        {state && (
          <p
            ref={stateLine}
            tabIndex={-1}
            className="mt-3 scroll-mt-24 rounded-xl bg-bridge/8 px-3 py-2 text-small leading-7 font-semibold text-bridge-ink outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {state}
          </p>
        )}
        <p className="mt-3 max-w-prose text-small leading-7 text-pretty text-muted-foreground">
          {c.lead}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {/* صفحة الطفل نفسها؛ في التجربة على كفالات الجلسة */}
          <Button asChild size="sm" variant="outline" className="min-h-11">
            <Link
              {...(demo
                ? { to: trialRoute(`/try/sponsorships/${encodeURIComponent(s.id)}`) }
                : { to: "/sponsorships/$sponsorshipId", params: { sponsorshipId: s.id } })}
            >
              {c.details}
            </Link>
          </Button>
          {s.orphan && (
            <Button asChild size="sm" variant="ghost" className="min-h-11">
              <Link
                {...(demo
                  ? { to: trialRoute(`/try/${encodeURIComponent(s.orphan.id)}`) }
                  : { to: "/orphans/$orphanId", params: { orphanId: s.orphan.id } })}
              >
                {c.childFile}
              </Link>
            </Button>
          )}
        </div>
      </header>

      {s.request && (
        <Suspense fallback={<Skeleton className="h-20 rounded-2xl" />}>
          <RequestNote s={s} />
        </Suspense>
      )}

      <JustResumed id={s.id} name={name} />
      {open && (
        <Suspense fallback={<Skeleton className="h-28 rounded-2xl" />}>
          <ChargeStopNotice sponsorshipId={s.id} name={name} amount={money} />
        </Suspense>
      )}

      {!a.ended && (
        <section aria-label={c.manage} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* الاستئناف أوّلاً حين تكون موقوفة بطلبه: هو الفعل الأقرب لحاله */}
          {s.status === "paused" && !open && (
            <ActionCard
              icon={<Play className="size-4" strokeWidth={1.75} />}
              title={c.resume.title}
              what={c.resume.what}
              action={c.resume.action}
              blocked={a.resume && c.why[a.resume]}
              unavailable={c.unavailable}
              onClick={() => setMode("resume")}
            />
          )}
          {s.status !== "paused" && !pending && (
            <ActionCard
              icon={<Pause className="size-4" strokeWidth={1.75} />}
              title={c.pause.title}
              what={c.pause.what}
              action={c.pause.action}
              blocked={a.pause && c.why[a.pause]}
              unavailable={c.unavailable}
              onClick={() => setMode("pause")}
            />
          )}
          <ActionCard
            icon={<SlidersHorizontal className="size-4" strokeWidth={1.75} />}
            title={c.amount.title}
            what={c.amount.what}
            action={c.amount.action}
            blocked={a.amount && c.why[a.amount]}
            unavailable={c.unavailable}
            onClick={() => setMode("amount")}
          />
          <ActionCard
            icon={<CircleSlash className="size-4" strokeWidth={1.75} />}
            title={c.cancel.title}
            what={
              pending
                ? arrived(s)
                  ? c.cancel.whatArrived
                  : c.cancel.whatPending
                : open
                  ? s.second_live
                    ? c.cancel.whatStoppedOnly
                    : c.cancel.whatStopped
                  : s.second_live
                    ? c.cancel.whatOnly
                    : c.cancel.what
            }
            action={pending ? c.cancel.actionPending : c.cancel.action}
            blocked={a.cancel && c.why[a.cancel]}
            unavailable={c.unavailable}
            quiet
            onClick={() => setMode("cancel")}
          />
        </section>
      )}

      {s.orphan && !pending && (
        <section aria-labelledby="manage-timeline">
          <h3 id="manage-timeline" className="text-title font-bold">
            {c.timeline}
          </h3>
          <ChildTimeline orphanId={s.orphan.id} name={name} />
        </section>
      )}

      {!open && <ContactLine />}

      <BottomSheet open={mode !== null} onOpenChange={(v) => !v && setMode(null)}>
        <BottomSheetContent keepTarget returnFocusTo={opener}>
          {mode === "cancel" && (
            <CancelForm
              s={s}
              name={name}
              card={Boolean(s.provider_subscription_id)}
              onAlternative={(m) => setMode(m)}
              onDone={done}
            />
          )}
          {mode === "pause" && <PauseForm s={s} name={name} onDone={done} />}
          {mode === "amount" && <AmountForm s={s} name={name} onDone={done} />}
          {mode === "resume" && (
            <ResumeConfirm
              s={s}
              name={name}
              money={money}
              onCancel={() => setMode(null)}
              onDone={done}
            />
          )}
        </BottomSheetContent>
      </BottomSheet>
    </div>
  );
}

function ActionCard({
  icon,
  title,
  what,
  action,
  blocked,
  unavailable,
  quiet = false,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  what: string;
  action: string;
  blocked: string | null | false;
  unavailable: string;
  quiet?: boolean;
  onClick: () => void;
}) {
  return (
    <article
      className={cn(
        "flex flex-col rounded-2xl bg-card p-5 shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_1px_2px_rgb(0_0_0/0.04)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]",
        blocked && "bg-secondary/40 shadow-none",
      )}
    >
      <h3 className="flex items-center gap-2 font-bold">
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-foreground"
        >
          {icon}
        </span>
        {title}
      </h3>
      <p className="mt-2 flex-1 text-small leading-7 text-pretty text-muted-foreground">{what}</p>
      {blocked ? (
        <p className="mt-4 text-small leading-6">
          <span className="font-semibold">{unavailable}.</span> {blocked}
        </p>
      ) : (
        <Button
          type="button"
          variant={quiet ? "ghost" : "outline"}
          className={cn(
            "mt-4 min-h-11 self-start",
            quiet && "text-destructive hover:text-destructive",
          )}
          onClick={onClick}
        >
          {action}
        </Button>
      )}
    </article>
  );
}

function ResumeConfirm({
  s,
  name,
  money,
  onCancel,
  onDone,
}: {
  s: MySponsorship;
  name: string;
  money: string;
  onCancel: () => void;
  onDone: () => Promise<void>;
}) {
  const c = useCopy(COPY);
  const resume = useDataFn("sponsor.manage.resume", resumeSponsorship);
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const res = await resume({ data: { id: s.id } });
        setBusy(false);
        if (!res.ok) return void toast.error(res.error);
        toast.success(c.resume.done);
        await onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>{c.resume.confirmTitle(isolate(name))}</DialogTitle>
        <DialogDescription className="leading-7">{c.resume.confirmText(money)}</DialogDescription>
      </DialogHeader>
      <DialogFooter className="mt-6 gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {c.resume.keep}
        </Button>
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          {c.resume.confirm}
        </Button>
      </DialogFooter>
    </form>
  );
}
