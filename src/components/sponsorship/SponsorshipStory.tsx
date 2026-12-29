import { useState, type CSSProperties } from "react";
import {
  Award,
  Banknote,
  Check,
  ChevronLeft,
  FileText,
  HandHeart,
  Landmark,
  Undo2,
  type LucideIcon,
} from "lucide-react";

import { SampleBadge } from "@/components/impact/SupportImpactParts";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/lib/demo-mode";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import { tellsTransfer, type SponsorshipLedger } from "@/lib/ledger.functions";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import { useInView } from "@/lib/motion/use-in-view";
import type { JourneyReport } from "@/lib/sponsor-center";
import {
  STORY_RECENT,
  storyEvents,
  storyYears,
  type StoryEvent,
  type StoryKind,
} from "@/lib/sponsorship-story";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/sponsorship/SponsorshipStory", {
  ar: {
    title: "قصة الكفالة",
    lead: "من أوّل يومٍ إلى آخر ما قُيِّد: كلّ حدثٍ بتاريخه، الأحدث أولاً.",
    leadUntold:
      "من أوّل يومٍ إلى آخر دفعة: كلّ حدثٍ بتاريخه، الأحدث أولاً. لا نعرض خبر التحويل هنا بعد.",
    empty: "تبدأ القصة مع أوّل دفعة.",
    started: (name: string) => `بدأت كفالتك لـ${name}`,
    paid: (month: string) => `دُفعت كفالة ${month}`,
    sent: (month: string) => `حُوِّلت كفالة ${month} للجهة الميدانية`,
    delivered: (month: string) => `وصلت كفالة ${month} بمستند تسليم`,
    deliveredFirst: "أوّل شهرٍ وصل الطفل بمستند",
    deliveredDoc: "مستند التسليم محفوظٌ لدى الإدارة.",
    handed: (sum: string) => `سُلّم للأسرة ${sum}`,
    stepPaid: (date: string) => `دُفعت في ${date}`,
    stepSent: (date: string) => `حُوِّلت في ${date}`,
    stepArrived: (date: string) => `وصلت في ${date}`,
    refunded: (back: string, month: string) => `رُدّ إليك ${back} من كفالة ${month}`,
    report: (period: string) => `تقرير ${period} المعتمد`,
    anniversary: pluralOf(
      {
        one: "عامٌ مع {1}",
        two: "عامان مع {1}",
        few: "{0} أعوام مع {1}",
        other: "{0} عاماً مع {1}",
      },
      0,
      "ar",
    ),
    toMonth: "تفاصيل الشهر",
    toMonthFull: (month: string) => `تفاصيل ${month} وإيصاله`,
    toUpdates: "التحديثات المعتمدة",
    showAll: (n: number) => `عرض القصة كاملة (${n})`,
    latestOnly: "عرض الأحدث فقط",
  },
  en: {
    title: "The sponsorship story",
    lead: "From the first day to the latest record: every event on its date, newest first.",
    leadUntold:
      "From the first day to the latest payment: every event on its date, newest first. Transfer news is not shown here yet.",
    empty: "The story begins with the first payment.",
    started: (name: string) => `Your sponsorship of ${name} began`,
    paid: (month: string) => `${month} was paid`,
    sent: (month: string) => `${month} was sent to the field organization`,
    delivered: (month: string) => `${month} arrived with a delivery document`,
    deliveredFirst: "The first month to reach the child with a document",
    deliveredDoc: "The delivery document is kept by the administration.",
    handed: (sum: string) => `${sum} handed to the family`,
    stepPaid: (date: string) => `Paid on ${date}`,
    stepSent: (date: string) => `Sent on ${date}`,
    stepArrived: (date: string) => `Arrived on ${date}`,
    refunded: (back: string, month: string) => `${back} of ${month} was returned to you`,
    report: (period: string) => `Approved report for ${period}`,
    anniversary: pluralOf({ one: "{0} year with {1}", other: "{0} years with {1}" }),
    toMonth: "Month details",
    toMonthFull: (month: string) => `${month}: details and receipt`,
    toUpdates: "Approved updates",
    showAll: (n: number) => `Show the whole story (${n})`,
    latestOnly: "Show newest only",
  },
});

/** the same tones «أثري»'s month band speaks in: arrived, on its way, quiet */
const NODE: Record<StoryKind, { icon: LucideIcon; tone: string }> = {
  delivered: { icon: Check, tone: "bg-shore-thrive text-background" },
  sent: { icon: Landmark, tone: "bg-bridge-ink text-background" },
  paid: { icon: Banknote, tone: "border border-bridge/50 bg-card text-bridge-ink" },
  refunded: { icon: Undo2, tone: "border border-border bg-card text-muted-foreground" },
  report: { icon: FileText, tone: "border border-primary/40 bg-card text-primary" },
  anniversary: { icon: Award, tone: "border border-bridge/50 bg-card text-bridge-ink" },
  started: { icon: HandHeart, tone: "bg-primary text-primary-foreground" },
};

/** how many of the newest rows take their turn in the one-time draw; older ones are simply there */
const DRAWN = 5;

/**
 * «قصة الكفالة» في صفحة الطفل: خطٌّ زمنيّ واحد لكلّ ما قُيِّد في الكفالة حدثاً حدثاً، من أوّل يومٍ
 * إلى آخر مستند تسليم. كلّ سطرٍ بتاريخه ورابطٍ إلى تفاصيله في «رحلة الكفالة» تحته (الشهر بإيصاله)
 * أو إلى التحديثات المعتمدة. لا شيء هنا لا يحمله السجلّ: لا تحويل ولا وصول حيث لا يُقالان
 * (`tellsTransfer`)، ولا يُفتح مستند التسليم (يحمل توقيع الوليّ).
 *
 * الحركة واحدة ومرّةً واحدة (`step-chain` في motion.css): حين يدخل الخطّ الشاشة يُرسم من الأقدم
 * صعوداً إلى الأحدث. ما كان ظاهراً عند الفتح، ومن طلب تقليل الحركة، يرى الحالة الأخيرة.
 */
export function SponsorshipStory({
  ledger,
  reports = [],
  now,
}: {
  ledger: SponsorshipLedger;
  reports?: JourneyReport[];
  now?: Date;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const demo = useDemo();
  const [all, setAll] = useState(false);
  const [ref, inView] = useInView<HTMLOListElement>({ margin: "0px" });

  const events = storyEvents(ledger, reports, now);
  const years = storyYears(events);
  const told = tellsTransfer(ledger);
  const shown = all ? events : events.slice(0, STORY_RECENT);
  const name = ledger.orphan.display_name;

  const title = (e: StoryEvent): string => {
    const month = e.month ? monthLabel(e.month, locale) : "";
    switch (e.kind) {
      case "started":
        return c.started(name);
      case "paid":
        return c.paid(month);
      case "sent":
        return c.sent(month);
      case "delivered":
        return c.delivered(month);
      case "refunded":
        return c.refunded(formatMoneyPaid(e.amount, e.currency ?? "", locale), month);
      case "report":
        return c.report(e.report?.period ?? "");
      case "anniversary":
        return c.anniversary(e.years ?? 1, name);
    }
  };

  return (
    <section id="story" aria-labelledby="story-h" className="scroll-mt-24" data-story="">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="story-h" className="text-lg font-bold">
          {c.title}
        </h2>
        {demo && <SampleBadge />}
      </div>
      <p className="mt-1 max-w-prose text-sm leading-7 text-pretty text-muted-foreground">
        {told ? c.lead : c.leadUntold}
      </p>

      {events.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          {c.empty}
        </p>
      ) : (
        <>
          <ol
            ref={ref}
            id="story-rows"
            data-inview={inView}
            className="step-chain story-line mt-5 rounded-2xl bg-card px-4 py-5 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] sm:px-6 dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]"
          >
            {shown.map((e, i) => {
              const node = NODE[e.kind];
              const Icon = node.icon;
              const last = i === shown.length - 1;
              const newest = i === 0;
              const year = years[i];
              const href = e.month
                ? `#m-${e.month}`
                : e.kind === "report"
                  ? "#child-updates"
                  : null;
              const linkLabel = e.month ? c.toMonth : e.kind === "report" ? c.toUpdates : null;
              return (
                <li
                  key={e.id}
                  data-story-kind={e.kind}
                  className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 sm:grid-cols-[8rem_2rem_minmax(0,1fr)] sm:gap-x-4"
                  style={{ "--n": Math.max(0, DRAWN - i) } as CSSProperties}
                >
                  {/* the day, in its own column on wider screens so the eye runs down the dates */}
                  <time
                    dateTime={e.at}
                    className={cn(
                      "hidden pt-1 text-end text-small tabular-nums sm:block",
                      newest ? "font-semibold text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {formatDate(e.at, locale, year || newest ? "long" : "day")}
                  </time>

                  <span aria-hidden="true" className="relative flex justify-center">
                    {!last && (
                      <span
                        className={cn(
                          "step-rail absolute inset-x-0 top-8 -bottom-0 mx-auto w-0.5 rounded-full",
                          e.kind === "delivered" ? "bg-shore-thrive/45" : "bg-border",
                        )}
                      />
                    )}
                    <span
                      className={cn(
                        "step-node relative z-10 grid size-8 place-items-center rounded-full",
                        node.tone,
                        newest &&
                          (e.kind === "delivered"
                            ? "ring-4 ring-shore-thrive/15"
                            : "ring-4 ring-bridge/15"),
                      )}
                    >
                      <Icon className="size-4" strokeWidth={e.kind === "delivered" ? 2.75 : 2} />
                    </span>
                  </span>

                  <div className={cn("min-w-0", last ? "pb-0" : "pb-6")}>
                    <p
                      className={cn(
                        "text-pretty",
                        newest ? "text-title font-bold" : "text-body font-semibold",
                        (e.kind === "paid" || e.kind === "refunded") &&
                          !newest &&
                          "font-normal text-foreground",
                      )}
                    >
                      <bdi>{title(e)}</bdi>
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-small text-muted-foreground">
                      {!e.steps && (
                        <time dateTime={e.at} className="tabular-nums sm:hidden">
                          {formatDate(e.at, locale, year || newest ? "long" : "day")}
                        </time>
                      )}
                      {e.kind === "paid" && e.currency && (
                        <span className="font-semibold text-foreground tabular-nums">
                          {formatMoneyPaid(e.amount, e.currency, locale)}
                        </span>
                      )}
                      {e.steps && (
                        <>
                          <span className="tabular-nums">
                            {c.stepPaid(formatDate(e.steps.paid, locale, "day"))}
                          </span>
                          {e.steps.sent && (
                            <span className="tabular-nums">
                              {c.stepSent(formatDate(e.steps.sent, locale, "day"))}
                            </span>
                          )}
                          {/* phones have no date column: the arrival says its own day, in order */}
                          <time dateTime={e.at} className="tabular-nums sm:hidden">
                            {c.stepArrived(formatDate(e.at, locale, year ? "long" : "day"))}
                          </time>
                          <span className="font-semibold text-foreground tabular-nums">
                            {formatMoneyPaid(e.steps.amount, e.steps.currency, locale)}
                          </span>
                        </>
                      )}
                      {e.kind === "delivered" &&
                        (e.handed ? (
                          <span className="tabular-nums">
                            {c.handed(
                              e.handed
                                .map((h) => formatMoneyPaid(h.amount, h.currency, locale))
                                .join(" + "),
                            )}
                          </span>
                        ) : (
                          !e.steps && <span>{c.deliveredDoc}</span>
                        ))}
                      {href && linkLabel && (
                        <a
                          href={href}
                          aria-label={
                            e.month ? c.toMonthFull(monthLabel(e.month, locale)) : undefined
                          }
                          className="relative inline-flex items-center gap-0.5 rounded font-semibold text-primary underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          {linkLabel}
                          <ChevronLeft
                            className="size-4 ltr:-scale-x-100"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </a>
                      )}
                    </p>
                    {e.first && (
                      <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl bg-shore-thrive/10 px-2.5 py-0.5 text-caption font-semibold text-foreground">
                        <Award
                          className="size-3.5 text-shore-thrive"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        {c.deliveredFirst}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {events.length > STORY_RECENT && (
            <Button
              type="button"
              variant="outline"
              className="mt-3 min-h-11 w-full sm:w-auto"
              aria-expanded={all}
              aria-controls="story-rows"
              onClick={() => setAll((v) => !v)}
            >
              {all ? c.latestOnly : c.showAll(events.length)}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
