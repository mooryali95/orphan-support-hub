import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { CircleAlert, Loader2 } from "lucide-react";

import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Button } from "@/components/ui/button";
import { pageTitle } from "@/config/brand";
import { stopTokenFromHash, tokenFromHash } from "@/lib/claim-token";
import { resolveGuestClaim } from "@/lib/guest-reminders.functions";
import { CLAIM_LINK_VALID_DAYS } from "@/lib/claim-validity";
import { keepClaim, latestKeptClaim } from "@/lib/kept-claim";
import { copyOf, defineCopy, useCopy } from "@/lib/locale";

const HEAD = defineCopy("routes/claim.head", {
  ar: { title: "اطّلع على أثرك" },
  en: { title: "See your impact" },
});

const COPY = defineCopy("routes/claim", {
  ar: {
    title: "اطّلع على أثرك",
    opening: "نفتح إيصالك",
    badH: "الرابط غير صالح",
    badP: (days: number) =>
      `قد يكون الرابط ناقصاً، أو انتهت صلاحيته بعد ${days} يوماً من إرساله، أو رُبط الدعم بحسابٍ من قبل. إن كان لك حساب فادخل إليه لترى دعمك.`,
    noneH: "لا إيصال محفوظ على هذا الجهاز",
    noneP:
      "يُفتح الإيصال من الجهاز الذي دفعت منه، أو من رابط بريد الإيصال. وإن ربطت دعمك بحسابٍ فادخل إليه. وإن كان لديك رقم الإيصال فراسلنا به.",
    contact: "تواصل معنا",
    signIn: "تسجيل الدخول",
    home: "الصفحة الرئيسة",
    failH: "تعذّر فتح الإيصال",
    failP: "لم نصل إلى الخادم الآن، والرابط قد يكون سليماً. تحقّق من اتصالك ثم أعد المحاولة.",
    retry: "أعد المحاولة",
  },
  en: {
    title: "See your impact",
    opening: "Opening your receipt",
    badH: "This link isn't valid",
    badP: (days: number) =>
      `The link may be incomplete, may have expired ${days} days after it was sent, or the support may already be linked to an account. If you have an account, sign in to see your support.`,
    noneH: "No receipt is kept on this device",
    noneP:
      "A receipt opens on the device you paid from, or from the receipt email link. If you linked your support to an account, sign in to it. If you have the receipt number, write to us with it.",
    contact: "Contact us",
    signIn: "Sign in",
    home: "Home page",
    failH: "We couldn't open your receipt",
    failP:
      "We couldn't reach the server just now, and the link may still be fine. Check your connection and try again.",
    retry: "Try again",
  },
});

/**
 * رابط تذكيرات التسجيل: `/claim#t=…`. الرمز في الـfragment فلا يصل الخادمَ في
 * الطلب ولا يتسرّب في Referer، ويُحذف من شريط العنوان فور قراءته. الخادم يعرف
 * الدعم من تجزئة الرمز وحده، ثم تنتقل الصفحة إلى صفحة الشكر ومعها الرمز على
 * هذا الجهاز (`kept-claim.ts`)، فيكمل الداعم المسار المعتاد: إيصال، ثم رمز دخولٍ إلى بريد الدفع.
 */
export const Route = createFileRoute("/claim")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(HEAD, l).title, false, l) },
        { name: "robots", content: "noindex" },
        { name: "referrer", content: "no-referrer" },
      ],
    };
  },
  component: ClaimPage,
});

const GuestReminderStop = lazy(() =>
  import("@/components/support/GuestReminderStop").then((m) => ({ default: m.GuestReminderStop })),
);

/** `/claim#s=…` يوقف التذكيرات، و`/claim#t=…` يفتح الإيصال والربط. */
function ClaimPage() {
  const [stop, setStop] = useState(false);
  useEffect(() => {
    if (stopTokenFromHash(window.location.hash)) setStop(true);
  }, []);
  if (stop) {
    return (
      <Suspense fallback={null}>
        <GuestReminderStop />
      </Suspense>
    );
  }
  return <ClaimOpen />;
}

function ClaimOpen() {
  const t = useCopy(COPY);
  const resolve = useServerFn(resolveGuestClaim);
  const navigate = useNavigate();
  /** «bad» رابطٌ مرفوض، و«failed» تعذّر الاتصال فقط: لا نقول للداعم إن رابطه باطلٌ لانقطاع شبكة. */
  const [state, setState] = useState<"opening" | "none" | "bad" | "failed">("opening");
  const [round, setRound] = useState(0);
  const token = useRef<string | null | undefined>(undefined);
  const h1 = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // a stop link is handled by the parent, which swaps in the stop panel
    if (token.current === undefined) {
      if (stopTokenFromHash(window.location.hash)) return;
      token.current = tokenFromHash(window.location.hash);
      if (window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    }
    const tok = token.current;
    if (!tok) {
      // بلا رابط: إيصال هذا الجهاز إن كان محفوظاً عليه، وإلا فلا رابط يُحكم عليه
      const kept = latestKeptClaim();
      if (kept) void navigate({ to: "/support/thanks", search: { g: kept }, replace: true });
      else setState("none");
      return;
    }
    let live = true;
    resolve({ data: { token: tok } })
      .then((res) => {
        if (!live) return;
        if (!res.ok || !res.guestId) {
          setState("bad");
          return;
        }
        if (keepClaim(res.guestId, tok))
          void navigate({ to: "/support/thanks", search: { g: res.guestId }, replace: true });
        // blocked storage: hand the token over in the fragment, which the thanks page clears
        else window.location.replace(`/support/thanks?g=${res.guestId}#t=${tok}`);
      })
      .catch(() => live && setState("failed"));
    return () => {
      live = false;
    };
  }, [resolve, navigate, round]);

  useEffect(() => {
    if (state !== "opening") h1.current?.focus();
  }, [state]);

  const bad = state === "bad" || state === "none";

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-xl px-4 py-20">
        <div className="rounded-2xl border border-border bg-card p-8 text-center">
          {state === "failed" ? (
            <div data-claim-failed>
              <CircleAlert className="mx-auto size-10 text-shore-need" aria-hidden="true" />
              <h1 ref={h1} tabIndex={-1} className="text-h1 mt-5 font-bold outline-none">
                {t.failH}
              </h1>
              <p className="mt-3 text-sm leading-8 text-muted-foreground">{t.failP}</p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <Button
                  type="button"
                  className="min-h-11"
                  onClick={() => {
                    setState("opening");
                    setRound((r) => r + 1);
                  }}
                >
                  {t.retry}
                </Button>
                <Button asChild variant="outline" className="min-h-11">
                  <Link to="/">{t.home}</Link>
                </Button>
              </div>
            </div>
          ) : bad ? (
            <>
              <CircleAlert className="mx-auto size-10 text-shore-need" aria-hidden="true" />
              <h1 ref={h1} tabIndex={-1} className="text-h1 mt-5 font-bold outline-none">
                {state === "none" ? t.noneH : t.badH}
              </h1>
              <p className="mt-3 text-sm leading-8 text-muted-foreground">
                {state === "none" ? t.noneP : t.badP(CLAIM_LINK_VALID_DAYS)}
              </p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <Button asChild className="min-h-11">
                  <Link to="/auth">{t.signIn}</Link>
                </Button>
                {state === "none" && (
                  <Button asChild variant="outline" className="min-h-11">
                    <Link to="/contact">{t.contact}</Link>
                  </Button>
                )}
                <Button asChild variant="outline" className="min-h-11">
                  <Link to="/">{t.home}</Link>
                </Button>
              </div>
            </>
          ) : (
            <>
              <Loader2
                className="mx-auto size-8 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
              <h1 className="text-h1 mt-5 font-bold">{t.title}</h1>
              <p role="status" className="mt-3 text-sm text-muted-foreground">
                {t.opening}
              </p>
            </>
          )}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
