import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { CircleAlert, Loader2 } from "lucide-react";

import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Button } from "@/components/ui/button";
import { pageTitle } from "@/config/brand";
import { claimStorageKey, stopTokenFromHash, tokenFromHash } from "@/lib/claim-token";
import { resolveGuestClaim } from "@/lib/guest-reminders.functions";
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
    badP: "قد يكون الرابط ناقصاً، أو انتهت صلاحيته بعد ثلاثين يوماً من الدفع، أو رُبط الدعم بحسابٍ من قبل. إن كان لك حساب فادخل إليه لترى دعمك.",
    signIn: "تسجيل الدخول",
    home: "الصفحة الرئيسة",
  },
  en: {
    title: "See your impact",
    opening: "Opening your receipt",
    badH: "This link isn't valid",
    badP: "The link may be incomplete, may have expired thirty days after payment, or the support may already be linked to an account. If you have an account, sign in to see your support.",
    signIn: "Sign in",
    home: "Home page",
  },
});

/**
 * رابط تذكيرات التسجيل: `/claim#t=…`. الرمز في الـfragment فلا يصل الخادمَ في
 * الطلب ولا يتسرّب في Referer، ويُحذف من شريط العنوان فور قراءته. الخادم يعرف
 * الدعم من تجزئة الرمز وحده، ثم تنتقل الصفحة إلى صفحة الشكر ومعها الرمز في
 * تخزين الجلسة، فيكمل الداعم المسار المعتاد: إيصال، ثم رمز دخولٍ إلى بريد الدفع.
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
  const [bad, setBad] = useState(false);
  const h1 = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // a stop link is handled by the parent, which swaps in the stop panel
    if (stopTokenFromHash(window.location.hash)) return;
    const token = tokenFromHash(window.location.hash);
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    if (!token) {
      setBad(true);
      return;
    }
    let live = true;
    resolve({ data: { token } })
      .then((res) => {
        if (!live) return;
        if (!res.ok || !res.guestId) {
          setBad(true);
          return;
        }
        try {
          window.sessionStorage.setItem(claimStorageKey(res.guestId), token);
          void navigate({ to: "/support/thanks", search: { g: res.guestId }, replace: true });
        } catch {
          // blocked storage: hand the token over in the fragment, which the thanks page clears
          window.location.replace(`/support/thanks?g=${res.guestId}#t=${token}`);
        }
      })
      .catch(() => live && setBad(true));
    return () => {
      live = false;
    };
  }, [resolve, navigate]);

  useEffect(() => {
    if (bad) h1.current?.focus();
  }, [bad]);

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-xl px-4 py-20">
        <div className="rounded-2xl border border-border bg-card p-8 text-center">
          {bad ? (
            <>
              <CircleAlert className="mx-auto size-10 text-shore-need" aria-hidden="true" />
              <h1 ref={h1} tabIndex={-1} className="mt-5 text-2xl font-extrabold outline-none">
                {t.badH}
              </h1>
              <p className="mt-3 text-sm leading-8 text-muted-foreground">{t.badP}</p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <Button asChild className="min-h-11">
                  <Link to="/auth">{t.signIn}</Link>
                </Button>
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
              <h1 className="mt-5 text-xl font-extrabold">{t.title}</h1>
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
