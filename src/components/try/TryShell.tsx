import { importWithRetry } from "@/lib/chunk-retry";
import { Outlet, useNavigate, useRouter } from "@tanstack/react-router";
import { lazy, type ReactNode, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { enterDemo, exitDemo } from "@/lib/demo-mode";
import { toast } from "sonner";

import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { TryOwnerNote, TrySampleChip } from "@/components/try/TryOwnerNote";
import { TryCompactBar, TryHeaderCta, TryModePill, TrySubrow } from "@/components/try/TryHeader";
import { usePresenting } from "@/components/try/TryRoleChip";
import { AuthDialog } from "@/components/auth/AuthDialog";
import { TryJourneyContext, useTryJourney } from "@/components/try/try-journey-context";
import { TrialHeaderContext } from "@/lib/trial-slots";
import { useAuth } from "@/hooks/useAuth";
import { defineCopy, useCopy } from "@/lib/locale";
import { loadGifts, TRY_CURRENCY, TRY_EVENT, tryChild } from "@/lib/try-demo";
import { registerSponsorCenterDemos } from "@/lib/try-sponsor-center";
import {
  firstLeave,
  markResume,
  proposalsFrom,
  syncHandoff,
  takeResume,
  type TrialProposal,
} from "@/lib/try-handoff";
import { hasStoredPledges } from "@/lib/try-pledge-store";

// نسخ مركز الكافل في منفذ البيانات: تُسجَّل في المتصفّح مع الغلاف، قبل أن تُرسم صفحات «جرّب».
// (`beforeLoad` لا يُعاد في المتصفّح عند الدخول من رابطٍ مباشر بعد رسم الخادم؛ والنداء صريح
// لأنّ `sideEffects: false` يُسقط الاستيراد العاري — كان سبب هيكلٍ بلا نهاية في صفحة الكفالة.)
registerSponsorCenterDemos();

/*
 * نصوص غلاف التجربة هنا لا في ملفّ المسار: ما في ملفّ المسار يدخل حزمة الدخول لكلّ الصفحات
 * (العنوان والوصف يحتاجهما `head`)، وهذه لا يحتاجها إلا من فتح `/try`.
 */
const COPY = defineCopy("components/try/TryShell", {
  ar: {
    leftTitle: "غادرت الوضع التجريبي",
    leftText:
      "ما اخترته محفوظٌ في متصفّحك مقترحاً. الأطفال الحقيقيون ينتظرون، والكفالة لا تحتاج حساباً.",
    leftAction: "تصفّح الأطفال",
    dialogTitle: "احفظ ما اخترته في حساب",
    dialogHint:
      "الحساب يحفظ ما اخترته لتؤكّده في «أثري». بريدك وحده يكفي: يصلك رمزٌ من ستة أرقام، بلا كلمة مرور.",
  },
  en: {
    leftTitle: "You have left demo mode",
    leftText:
      "What you chose is kept in your browser as a proposal. Real children are waiting, and sponsoring needs no account.",
    leftAction: "Browse children",
    dialogTitle: "Keep what you chose in an account",
    dialogHint:
      "An account keeps what you chose so you can confirm it in “My impact”. Your email is enough: a six-digit code arrives, no password.",
  },
});

// شريط وضع العرض يُحمَّل حين يُفعَّل وحده
const TryPresentBar = lazy(() =>
  importWithRetry(() => import("@/components/try/TryPresent")).then((m) => ({
    default: m.TryPresentBar,
  })),
);

/** the paths that are still the trial, or already the way into the real journey */
const stillInside = (path: string) =>
  path === "/try" ||
  path.startsWith("/try/") ||
  path === "/hall" ||
  path === "/auth" ||
  path === "/dashboard";

/** يفتح نافذة الدخول عند كلّ طلب */
function OpenOnAsk({ open, ask }: { open: () => void; ask: number }) {
  useEffect(() => {
    if (ask > 0) open();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);
  return null;
}

/**
 * حال رحلة التجربة لكل ما تحت `/try`، تُقرأ مرّةً واحدة هنا: سجلّات التجربة مقترحاتٍ، وحال
 * الدخول، ونافذة التسجيل الواحدة. التسجيل من داخل التجربة بأقصر طريق (بريدٌ ورمز، أو جوجل)،
 * ثم إلى «أثري» الحقيقية حيث ينتظر المقترح. لا يُرسل من التجربة شيءٌ إلى الخادم غير الدخول نفسه.
 */
function TryJourneyProvider({ children }: { children: ReactNode }) {
  const c = useCopy(COPY);
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [proposals, setProposals] = useState<TrialProposal[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [ask, setAsk] = useState(0);
  useEffect(() => {
    let live = true;
    const settle = (pledges: Parameters<typeof proposalsFrom>[1]) => {
      if (!live) return;
      setProposals(proposalsFrom(loadGifts(), pledges, (id) => tryChild(id)?.co, TRY_CURRENCY));
      setLoaded(true);
    };
    // the pledge reader (and the places catalogue behind it) loads only when a pledge is stored
    const read = () => {
      if (!hasStoredPledges()) return settle([]);
      void import("@/lib/try-support").then(
        (m) => settle(m.loadPledges()),
        () => settle([]),
      );
    };
    read();
    window.addEventListener(TRY_EVENT, read);
    return () => {
      live = false;
      window.removeEventListener(TRY_EVENT, read);
    };
  }, []);
  const value = useMemo(
    () => ({
      proposals,
      has: proposals.length > 0,
      registered: !!user,
      ready: !loading,
      loaded,
      register: () => setAsk((n) => n + 1),
    }),
    [proposals, user, loading, loaded],
  );
  return (
    <TryJourneyContext.Provider value={value}>
      {children}
      <AuthDialog
        simple
        title={c.dialogTitle}
        hint={c.dialogHint}
        // جوجل يغادر الصفحة ويعود إليها: العلامة تُكمل به إلى «أثري» حين يعود داخلاً
        onOpen={markResume}
        onDone={() => {
          takeResume();
          // الرحلة الحقيقية تبدأ: يُغادَر الوضع التجريبي قبلها
          exitDemo();
          void navigate({ to: "/dashboard" });
        }}
        trigger={(open) => <OpenOnAsk open={open} ask={ask} />}
      />
    </TryJourneyContext.Provider>
  );
}

export function TryShell() {
  // كلّ ما تحت «جرّب» داخل الوضع التجريبي: من فتح رابطاً منها مباشرةً يرى شريطه ومخرجه.
  useEffect(() => enterDemo(), []);
  return (
    <TryJourneyProvider>
      <TryShellInner />
    </TryJourneyProvider>
  );
}

/**
 * غلاف صفحات التجربة: الشريط الدائم «رحلة افتراضية» بمحطّاته وبابه إلى الحقيقية، وسطر الشرح،
 * وحفظ ما اختاره الزائر مقترحاً في متصفّحه، ودعوة المغادرة.
 */
function TryShellInner() {
  const c = useCopy(COPY);
  const { proposals, has, registered, ready, loaded } = useTryJourney();
  const router = useRouter();
  const navigate = useNavigate();
  const present = usePresenting();

  /* ما اختاره الزائر يُحفظ مقترحاً في متصفّحه كلّما تغيّر؛ «ابدأ من جديد» يمحوه. لا خادم هنا. */
  useEffect(() => {
    // before the browser has been read, an empty list must not wipe a stored proposal
    if (loaded) syncHandoff(proposals);
  }, [proposals, loaded]);

  /* عاد من الدخول بجوجل بعد أن طلب الرحلة الحقيقية: يُكمل إليها */
  useEffect(() => {
    if (ready && registered && takeResume()) {
      exitDemo();
      void navigate({ to: "/dashboard" });
    }
  }, [ready, registered, navigate]);

  /* عند المغادرة، مرّةً واحدة في التبويب ولمن له عطاءٌ محاكى ولم يسجّل: دعوةٌ هادئة لا نافذة */
  const leaving = useRef({ has, registered, c });
  leaving.current = { has, registered, c };
  useEffect(
    () => () => {
      const now = leaving.current;
      // التجربة من المسار وحده: من غادر «جرّب» إلى صفحةٍ حقيقية غادر الوضع التجريبي، فلا
      // يتسرّب علم الجلسة إلى الرؤية أو الدخول أو لوحة التحكم (القاعة بـ`?try=1` تدخله بنفسها).
      if (!router.state.location.pathname.startsWith("/try")) exitDemo();
      if (stillInside(router.state.location.pathname)) return;
      if (!now.has || now.registered || !firstLeave()) return;
      toast(now.c.leftTitle, {
        description: now.c.leftText,
        duration: 12_000,
        action: {
          label: now.c.leftAction,
          onClick: () => void router.navigate({ to: "/orphans" }),
        },
      });
    },
    [router],
  );

  // منافذ الرأس الموحّد: حبّةٌ وزرٌّ واحد وصفٌّ ثانٍ، يقرؤها `SiteHeader` من trial-slots.
  const header = useMemo(
    () => ({
      modePill: <TryModePill />,
      cta: <TryHeaderCta />,
      subrow: <TrySubrow hidden={present} />,
      compact: <TryCompactBar hidden={present} />,
      // هوية الندوة: الملكية حقيقية، والرقاقة بجوار علامة كهاتين وحدها
      ownerNote: <TryOwnerNote />,
      markChip: <TrySampleChip />,
    }),
    [present],
  );

  return (
    <div className="min-h-dvh bg-background">
      <TrialHeaderContext.Provider value={header}>
        <SiteHeader />
        <main
          id="main"
          tabIndex={-1}
          className={
            present
              ? "try-page mx-auto max-w-6xl px-4 pt-10 pb-32"
              : "try-page mx-auto max-w-6xl px-4 pt-4 pb-10 sm:pt-10"
          }
        >
          <Outlet />
        </main>
        {present && (
          <Suspense fallback={null}>
            <TryPresentBar />
          </Suspense>
        )}
        <SiteFooter />
      </TrialHeaderContext.Provider>
    </div>
  );
}
