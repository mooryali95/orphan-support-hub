import { CircleAlert, Clock3, FileText, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";

import { Name } from "@/components/kit/Name";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { endingOn } from "@/components/sponsorship/state-words";
import { pausedOpenly } from "@/components/sponsorship/status-copy";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import type { EvidenceMonth } from "@/lib/impact-evidence";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { pulseOf, pulseTone, type Pulse, type PulseState, type PulseTone } from "@/lib/month-pulse";
import type { MySponsorship } from "@/lib/sponsorships.functions";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/impact/MonthNow", {
  ar: {
    label: "حال آخر شهر",
    one: {
      delivered: (month: string) => `وصلت كفالة ${month} بمستند تسليم`,
      sent: (month: string) => `كفالة ${month} في الطريق`,
      paid: (month: string) => `دُفعت كفالة ${month}`,
      issue: (month: string) => `تعذّر تحصيل كفالة ${month}`,
      refunded: (month: string) => `رُدّت إليك دفعة ${month}`,
      starting: "بدأت كفالتك",
    } as Record<Exclude<PulseState, "starting">, (month: string) => string> & {
      starting: string;
    },
    to: "إلى",
    sub: {
      delivered: (date: string) => `سُجّل مستند التسليم في ${date}.`,
      deliveredPlain: "مستند التسليم محفوظٌ لدى الإدارة.",
      sent: "حُوِّلت إلى الجهة الميدانية، وننتظر مستند التسليم.",
      paid: "لم يُسجَّل تحويلها بعد.",
      paidUntold: "",
      issue: "تجد الإجراء المطلوب في هذه الصفحة.",
      refunded: "",
      starting: "أوّل شهرٍ مدفوع يكون هنا بعد تسجيله.",
    },
    many: (delivered: number, total: number) => `وصل بمستند: ${delivered} من ${total}`,
    manySub: "آخر شهرٍ مقيَّد لكلّ طفل في رعايتك.",
    word: {
      delivered: "وصل",
      sent: "حُوِّل",
      paid: "دُفع",
      issue: "تعذّر التحصيل",
      refunded: "رُدّت",
      starting: "بدأت",
    } as Record<PulseState, string>,
    details: "التفاصيل",
  },
  en: {
    label: "Latest month",
    one: {
      delivered: (month: string) => `${month} arrived with a delivery document`,
      sent: (month: string) => `${month} is on its way`,
      paid: (month: string) => `${month} is paid`,
      issue: (month: string) => `${month} could not be collected`,
      refunded: (month: string) => `Your ${month} payment was refunded`,
      starting: "Your sponsorship has begun",
    } as Record<Exclude<PulseState, "starting">, (month: string) => string> & {
      starting: string;
    },
    to: "for",
    sub: {
      delivered: (date: string) => `The delivery document was recorded on ${date}.`,
      deliveredPlain: "The delivery document is kept by the administration.",
      sent: "Sent to the field organization; the delivery document is awaited.",
      paid: "No transfer is recorded yet.",
      paidUntold: "",
      issue: "The action needed is on this page.",
      refunded: "",
      starting: "The first paid month is here once recorded.",
    },
    many: (delivered: number, total: number) =>
      `Delivered with a document: ${delivered} of ${total}`,
    manySub: "The latest recorded month of each child in your care.",
    word: {
      delivered: "Delivered",
      sent: "Sent",
      paid: "Paid",
      issue: "Not collected",
      refunded: "Refunded",
      starting: "Begun",
    } as Record<PulseState, string>,
    details: "Details",
  },
});

const TONE: Record<PulseTone, { box: string; mark: string }> = {
  delivered: {
    box: "border-shore-thrive/30 bg-shore-thrive/10",
    mark: "bg-shore-thrive text-background",
  },
  moving: { box: "border-bridge/40 bg-bridge/10", mark: "bg-bridge-ink text-background" },
  issue: { box: "border-shore-need/40 bg-shore-need/10", mark: "bg-shore-need text-background" },
  quiet: { box: "border-border bg-secondary/60", mark: "bg-foreground/70 text-background" },
};

const DOT: Record<PulseState, string> = {
  delivered: "bg-shore-thrive",
  sent: "bg-bridge-ink",
  paid: "bg-bridge-ink",
  issue: "bg-shore-need",
  refunded: "bg-muted-foreground",
  starting: "bg-muted-foreground",
};

const ICON: Record<Exclude<PulseTone, "delivered">, LucideIcon> = {
  moving: Clock3,
  issue: CircleAlert,
  quiet: Clock3,
};

/**
 * «هل وصل عطائي؟» في أعلى «أثري»: سطرٌ واحد بلونٍ واحد عن آخر شهرٍ مقيَّد، قبل أيّ رقم. كلّه
 * من السجلّ نفسه الذي تقرؤه بطاقات الأطفال (`pulseOf` فوق `monthNow`)، فلا يقول الشريط ما
 * لا تقوله البطاقة. الكفالة الموقوفة أو المسجَّل إنهاؤها تبقى لبطاقتها وكلماتها هناك.
 */
export function MonthNow({
  list,
  rows,
  loading,
  className,
}: {
  list: MySponsorship[];
  rows: readonly EvidenceMonth[];
  loading: boolean;
  className?: string;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const live = list.filter(
    (s) => s.orphan && s.status === "active" && !pausedOpenly(s) && !endingOn(s),
  );
  if (live.length === 0) return null;
  if (loading) return <Skeleton className={cn("h-20 w-full rounded-2xl", className)} />;

  const items = live.map((s) => ({ s, p: pulseOf(rows, s.id) }));
  const tone = pulseTone(items.map((x) => x.p));
  const t = TONE[tone];
  const month = (p: Pulse) => (p.month ? monthLabel(p.month, locale) : "");
  const single = items.length === 1 ? items[0]! : null;

  const headline = single
    ? single.p.state === "starting"
      ? c.one.starting
      : c.one[single.p.state](month(single.p))
    : c.many(items.filter((x) => x.p.state === "delivered").length, items.length);
  const sub = !single
    ? c.manySub
    : single.p.state === "delivered"
      ? single.p.at
        ? c.sub.delivered(formatDate(single.p.at, locale, "day"))
        : c.sub.deliveredPlain
      : single.p.state === "paid" && !single.p.told
        ? c.sub.paidUntold
        : c.sub[single.p.state];
  const Icon = tone === "delivered" ? null : ICON[tone];

  return (
    <section
      aria-label={c.label}
      data-month-now={tone}
      className={cn(
        "reveal relative overflow-hidden rounded-2xl border p-4 sm:p-5",
        tone === "delivered" && "mo-shine",
        t.box,
        className,
      )}
    >
      <div className="flex items-start gap-3 sm:items-center sm:gap-4">
        <span
          aria-hidden="true"
          className={cn("mo-settle grid size-10 shrink-0 place-items-center rounded-full", t.mark)}
        >
          {Icon ? (
            <Icon className="size-5" strokeWidth={2} />
          ) : (
            // the tick draws itself once (identity moment); reduced motion shows it complete
            <svg viewBox="0 0 24 24" fill="none" className="size-5">
              <path
                d="M5 12.5l4.5 4.5L19 7.5"
                pathLength={1}
                stroke="currentColor"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mo-draw"
                style={{ "--mo-delay": "240ms" } as CSSProperties}
              />
            </svg>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-title font-bold text-balance sm:text-h3">
            <bdi>{headline}</bdi>
            {single && single.p.state !== "starting" && (
              <>
                {" "}
                <span className="font-semibold">{c.to}</span>{" "}
                <Name>{single.s.orphan!.display_name}</Name>
              </>
            )}
          </p>
          {sub && (
            <p className="mt-0.5 flex items-start gap-1.5 text-small text-muted-foreground text-pretty">
              {single?.p.state === "delivered" && (
                <FileText
                  className="mt-1 size-3.5 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
              <bdi>{sub}</bdi>
            </p>
          )}
        </div>
        <a
          href="#children-now"
          className="hidden min-h-11 shrink-0 items-center rounded-xl px-3 text-small font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:inline-flex"
        >
          {c.details}
        </a>
      </div>
      {!single && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {items.map(({ s, p }) => (
            <li
              key={s.id}
              data-pulse={p.state}
              className="inline-flex min-h-8 items-center gap-2 rounded-full border border-border bg-card px-3 text-small"
            >
              <span
                aria-hidden="true"
                className={cn("size-2 shrink-0 rounded-full", DOT[p.state])}
              />
              <Name className="font-semibold">{s.orphan!.display_name}</Name>
              <span className="text-muted-foreground">
                {c.word[p.state]}
                {p.month && p.state !== "starting" && (
                  <>
                    {" · "}
                    <bdi>{month(p)}</bdi>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
