import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowLeft,
  Building2,
  HeartHandshake,
  LogOut,
  RotateCcw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { LazyPopover } from "@/components/ui/lazy-popover";
import { importWithRetry } from "@/lib/chunk-retry";
import { useTryJourney } from "@/components/try/try-journey-context";
import { REAL_DOOR_TO, realDoorOf } from "@/components/try/real-door";
import { TryRoleChip } from "@/components/try/TryRoleChip";
import { exitDemo } from "@/lib/demo-mode";
import { defineCopy, useCopy } from "@/lib/locale";
import { listOrphanCards } from "@/lib/protection.functions";
import { resetGifts } from "@/lib/try-demo";
import { isSupporterPath, roleOf } from "@/lib/try-roles";
import { resetTrialSession } from "@/lib/try-store";
import { resetPledges } from "@/lib/try-pledge-store";
import { cn } from "@/lib/utils";

/*
 * منافذ الرأس الموحّد في الوضع التجريبي (`TrialHeaderSlots` في src/lib/trial-slots.ts):
 * حبّةٌ واحدة تعلن التجربة وتحمل أبوابها ومخرجها، وزرٌّ واحد إلى الرحلة الحقيقية، وصفٌّ ثانٍ
 * غير ملتصق لسكّة الرحلة. يملؤها غلاف التجربة (`TryShell`)، فلا يستورد الرأس الحقيقي شيئاً منها.
 */
// سكّة الرحلة لصفحات الداعم وحدها: صفحات الأدوار تعرض الدور مكانها، فلا تحمّلها (ميزانية الصفحات).
const TryJourneyRail = lazy(() =>
  importWithRetry(() => import("@/components/try/TryJourneyGuide")).then((m) => ({
    default: m.TryJourneyRail,
  })),
);

const COPY = defineCopy("components/try/TryHeader", {
  ar: {
    pill: "تجريبي",
    pillLabel: "الوضع التجريبي: عن التجربة وأبوابها",
    title: "الوضع التجريبي",
    note: "أسماء مستعارة، والدفع محاكاة، فلا يُخصم شيء.",
    noteRegistered: "حسابك جاهز، وما تختاره هنا يبقى محاكاة حتى تؤكّده في «أثري» الحقيقية.",
    sections: "أبواب التجربة",
    donor: "رحلة الداعم",
    roles: "الأدوار",
    admin: "لوحة الإدارة",
    hall: "قاعة الأثر",
    restart: "ابدأ من جديد",
    restarted: "بدأت التجربة من جديد",
    exit: "الخروج من التجربة",
    start: "ابدأ الرحلة الحقيقية",
    startShort: "الحقيقية",
    realTitle: "مغادرة التجربة إلى المنصّة الحقيقية",
    realText:
      "تغادر البيانات النموذجية إلى أطفالٍ حقيقيين ينتظرون كافلاً. تتصفّح وتدفع دون حساب، والحساب اختياري تفتحه متى شئت لتحفظ كفالتك.",
    realGo: "تصفّح الأطفال الحقيقيين",
    realTextLaunching:
      "المنصّة الحقيقية قيد الإطلاق، ولم يُنشر ملفّ طفلٍ بعد. يمكنك دعم مكانٍ الآن دون حساب، وما اخترته في التجربة لا يُنقل.",
    realGoLaunching: "ادعم مكاناً الآن",
    realTextUnknown:
      "تغادر البيانات النموذجية إلى المنصّة الحقيقية. تتصفّح وتدفع دون حساب، وما اخترته في التجربة لا يُنقل.",
    realGoUnknown: "اذهب إلى المنصّة الحقيقية",
    realStay: "ابقَ في التجربة",
    continueShort: "أكمل",
    continue: "أكمل إلى رحلتك الحقيقية",
    subrow: "مسار التجربة",
    state: "أنت في الوضع التجريبي: البيانات نموذجية والدفع محاكاة.",
  },
  en: {
    pill: "Demo",
    pillLabel: "Demo mode: about the demo and its sections",
    title: "Demo mode",
    note: "Pseudonyms, simulated payment, nothing is charged.",
    noteRegistered:
      "Your account is ready, and what you choose here stays simulated until you confirm it in your real “My impact”.",
    sections: "Demo sections",
    donor: "Supporter journey",
    roles: "Roles",
    admin: "Admin panel",
    hall: "Impact hall",
    restart: "Start over",
    restarted: "The trial has started over",
    exit: "Leave the demo",
    start: "Start the real journey",
    startShort: "Real",
    realTitle: "Leave the demo for the real platform",
    realText:
      "You leave the sample data for real children waiting for a sponsor. Browse and pay without an account; an account is optional, whenever you want to keep your sponsorship.",
    realGo: "Browse real children",
    realTextLaunching:
      "The real platform is launching and no child file is published yet. You can support a place now without an account; what you chose in the demo is not carried over.",
    realGoLaunching: "Support a place now",
    realTextUnknown:
      "You leave the sample data for the real platform. Browse and pay without an account; what you chose in the demo is not carried over.",
    realGoUnknown: "Go to the real platform",
    realStay: "Stay in the demo",
    continueShort: "Continue",
    continue: "Continue to your real journey",
    subrow: "Demo path",
    state: "You are in demo mode: the data are samples and payment is simulated.",
  },
});

const ITEM =
  "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-start text-sm hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring";

/** حبّة «تجريبي» بحدٍّ ذهبي بجوار الشعار: الإعلان الوحيد عن التجربة، ونافذتها أبوابها ومخرجها. */
export function TryModePill() {
  const c = useCopy(COPY);
  const { registered } = useTryJourney();
  const restart = () => {
    // التجربة كلّها: العطاءات والتعهّدات وحالة القاعة والرؤية والمقترحات.
    resetGifts();
    resetPledges();
    resetTrialSession();
    toast.success(c.restarted);
  };
  return (
    <LazyPopover
      content={{
        align: "start",
        sideOffset: 10,
        className: "w-[min(20rem,calc(100vw-2rem))] space-y-1 rounded-xl p-2",
      }}
      trigger={
        <button
          type="button"
          data-trial-pill
          aria-label={c.pillLabel}
          className="inline-flex min-h-11 max-w-[6.5rem] min-w-0 shrink items-center truncate sm:max-w-none sm:shrink-0 gap-1.5 max-sm:size-11 max-sm:shrink-0 max-sm:justify-center max-sm:px-0 rounded-full border-[1.5px] border-bridge bg-bridge/10 px-2.5 text-xs font-bold text-bridge-ink hover:bg-bridge/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span aria-hidden="true" className="size-2 shrink-0 rotate-45 bg-bridge sm:size-1.5" />
          {/* below sm the pill is its mark alone (the header must fit 320px); its name stays the aria-label */}
          <span aria-hidden="true" className="truncate max-sm:hidden">
            {c.pill}
          </span>
        </button>
      }
    >
      <p className="px-3 pt-1 text-sm font-bold text-foreground">{c.title}</p>
      <p className="px-3 pb-1 text-xs leading-6 text-muted-foreground">
        {registered ? c.noteRegistered : c.note}
      </p>
      <nav aria-label={c.sections} className="border-y border-border py-1">
        {(
          [
            ["/try", c.donor, HeartHandshake],
            ["/try#try-roles", c.roles, Users],
            ["/try/admin", c.admin, ShieldCheck],
            ["/hall?try=1", c.hall, Building2],
          ] as const
        ).map(([href, label, Icon]) => (
          <a key={href} href={href} className={ITEM}>
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </a>
        ))}
      </nav>
      <button type="button" onClick={restart} className={ITEM}>
        <RotateCcw className="size-4" aria-hidden="true" />
        {c.restart}
      </button>
      <button
        type="button"
        className={ITEM}
        onClick={() => {
          exitDemo();
          window.location.assign("/");
        }}
      >
        <LogOut className="size-4" aria-hidden="true" />
        {c.exit}
      </button>
    </LazyPopover>
  );
}

/** الزرّ الواحد داخل التجربة: «ابدأ الرحلة الحقيقية» مكان زرَّي الكفالة والدخول الحقيقيَّين. */
// على الجوال لا يتّسع الصفّ الأول للزرّ كاملاً، فينزل إلى الصفّ الثاني بنصّه كاملاً لا مبتوراً؛
// يظهر في موضعٍ واحد في كلّ عرض (الآخر `display: none`)، فهو زرٌّ واحد للعين ولقارئ الشاشة.
export function TryHeaderCta({ inRow = false }: { inRow?: boolean }) {
  const c = useCopy(COPY);
  const { registered } = useTryJourney();
  const [asking, setAsking] = useState(false);
  // the real directory is read only when the door opens: an empty one never gets promised
  const { data: real } = useQuery({
    queryKey: ["try-real-door"],
    queryFn: () => listOrphanCards({ data: {} }),
    enabled: asking && !registered,
    staleTime: 60_000,
  });
  const door = realDoorOf(real);
  const doorText =
    door === "children"
      ? c.realText
      : door === "launching"
        ? c.realTextLaunching
        : c.realTextUnknown;
  const doorGo =
    door === "children" ? c.realGo : door === "launching" ? c.realGoLaunching : c.realGoUnknown;
  const text = registered ? c.continue : c.start;
  // in the phone bar below 420px the full label does not fit: a short visible word («ابدأ») keeps
  // the button from reading as "back", the full label stays its accessible name and tooltip
  const label = (
    <>
      {inRow ? (
        <>
          <span className="max-[419px]:hidden">{text}</span>
          <span aria-hidden="true" className="max-[359px]:hidden min-[420px]:hidden">
            {registered ? c.continueShort : c.startShort}
          </span>
        </>
      ) : (
        // beside the chip, the pill and the menu button the full label fits from `lg`: before it a
        // short visible word, and the full label stays the accessible name
        <>
          <span className="max-lg:sr-only">{text}</span>
          <span aria-hidden="true" className="lg:hidden">
            {registered ? c.continueShort : c.startShort}
          </span>
        </>
      )}
      {/* below 420px the arrow would push the word under the menu button: the word alone */}
      <ArrowLeft
        className={
          inRow
            ? "ltr:-scale-x-100 min-[360px]:max-[419px]:hidden" // under 360px: the arrow alone
            : "ltr:-scale-x-100"
        }
        aria-hidden="true"
      />
    </>
  );
  // في شريط الهاتف الواحد (٤٤ بكسل) الزرّ بارتفاعه كاملاً: هدف الفعل الأساسي ٤٤ بكسل
  const cls = inRow
    ? "h-11 shrink-0 px-3 text-xs min-w-11 whitespace-nowrap max-[419px]:px-3.5 max-[359px]:w-11 max-[359px]:px-0 sm:hidden"
    : "hidden min-h-11 whitespace-nowrap max-md:px-4 sm:inline-flex";
  return registered ? (
    // the longer word of a registered visitor («Continue») keeps its whole pill at 360
    <Button
      asChild
      size={inRow ? "sm" : "default"}
      className={cn(cls, inRow && "max-[419px]:px-3")}
    >
      <Link
        to="/dashboard"
        data-try-real="continue"
        aria-label={inRow ? text : undefined}
        title={inRow ? text : undefined}
        onClick={exitDemo}
      >
        {label}
      </Link>
    </Button>
  ) : (
    // the real sign in never opens straight from the demo bar: one step says it leaves the demo,
    // so «ابدأ الكفالة» and this door are never mistaken for each other
    <LazyPopover
      open={asking}
      onOpenChange={setAsking}
      content={{
        align: "end",
        className: "w-[min(18rem,calc(100vw-2rem))] space-y-3",
        ...({ "data-try-real-confirm": "" } as object),
      }}
      trigger={
        <Button
          type="button"
          size={inRow ? "sm" : "default"}
          className={cls}
          data-try-real="register"
          aria-label={inRow ? text : undefined}
          title={inRow ? text : undefined}
        >
          {label}
        </Button>
      }
    >
      <p className="font-bold">{c.realTitle}</p>
      <p className="text-sm leading-6 text-muted-foreground" aria-live="polite">
        {doorText}
      </p>
      <div className="flex flex-col gap-2">
        <Button type="button" className="min-h-11" asChild data-try-real-go>
          {/* guest first: the real door opens the real list, or «ادعم» while none is published */}
          <Link to={REAL_DOOR_TO[door]} onClick={exitDemo} data-try-real-door={door}>
            {doorGo}
          </Link>
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => setAsking(false)}>
          {c.realStay}
        </Button>
      </div>
    </LazyPopover>
  );
}

/**
 * الصف الثاني (غير ملتصق): سكّة الرحلة بخطواتها الثلاث، أو الدور في صفحات الأدوار. على الهاتف
 * أيضاً، تحت الرأس: الدور والخطوة هنا لا في الشريط الأول، فيبقى الرأس صفّاً واحداً لا يُبتر.
 */
export function TrySubrow({ hidden }: { hidden?: boolean }) {
  const c = useCopy(COPY);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const role = roleOf(path);
  if (hidden) return null;
  const rail = isSupporterPath(path);
  if (!role && !rail) return null;
  return (
    <div
      data-try-subrow
      role="navigation"
      aria-label={c.subrow}
      className="border-b border-bridge/30 bg-background print:hidden"
    >
      <div className="mx-auto grid min-h-11 max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 text-sm sm:flex sm:gap-3">
        {role ? (
          <TryRoleChip role={role} />
        ) : (
          <Suspense fallback={<span className="min-w-0 flex-1" />}>
            <TryJourneyRail className="min-w-0 flex-1" />
          </Suspense>
        )}
        {/* on phones the one button already sits in the header row (TryCompactBar) */}
        <span className="hidden sm:contents">
          <TryHeaderCta inRow />
        </span>
      </div>
    </div>
  );
}

/**
 * شريط الهاتف (تحت `sm`): الزرّ الواحد داخل الرأس نفسه بارتفاع ٤٤ بكسل، ومعه تسميةٌ مخفية
 * بصرياً تقول لقارئ الشاشة إنّها تجربة. الدور والخطوة في الصفّ الثاني تحت الرأس (`TrySubrow`).
 */
export function TryCompactBar(_props: { hidden?: boolean }) {
  const c = useCopy(COPY);
  return (
    <>
      <span className="sr-only" data-trial-state>
        {c.state}
      </span>
      <TryHeaderCta inRow />
    </>
  );
}
