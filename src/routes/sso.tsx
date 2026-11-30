import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { KahataynMark } from "@/components/brand/KahataynMark";

import { Button } from "@/components/ui/button";
import { brandFor, pageTitle } from "@/config/brand";
import { supabase } from "@/integrations/supabase/client";
import { copyOf, defineCopy, useCopy, useLocale } from "@/lib/locale";
import { safeNext } from "@/lib/sso/launch-token";
import { checkSsoNonce } from "@/lib/sso/nonce.functions";
import { useServerFn } from "@tanstack/react-start";

// the head's title alone stays in the route's first chunk; the page copy loads with the page
const HEAD = defineCopy("routes/sso.head", {
  ar: { title: "الدخول من منصّة الندوة" },
  en: { title: "Sign in from WAMY" },
});

const COPY = defineCopy("routes/sso", {
  ar: {
    title: "الدخول من منصّة الندوة",
    working: "نُكمل دخولك من منصّة الندوة…",
    failed: "تعذّر إكمال الدخول من منصّة الندوة.",
    retry: "عد إلى منصّة الندوة وافتح الرابط من جديد، أو سجّل الدخول هنا مباشرة.",
    signIn: "تسجيل الدخول",
    back: "العودة إلى الرئيسية",
    handover: (owner: string) => `تنقلك ${owner} إلى منصّة الكفالة الخاصة بها.`,
    reasons: {
      expired: "انتهت صلاحية الرابط. الرابط يعمل دقيقتين فقط.",
      token_used: "استُعمل هذا الرابط من قبل. كل رابطٍ يعمل مرّةً واحدة.",
      origin_denied: "لم يصل الطلب من منصّة الندوة. ادخل منها مباشرة.",
      email_unconfirmed: "البريد مسجّلٌ هنا ولم يوثَّق بعد. وثّقه أوّلاً ثم ادخل من منصّة الندوة.",
      email_unverified: "بريدك غير موثَّق في منصّة الندوة.",
      subject_taken: "هذا البريد مربوطٌ بحسابٍ آخر من منصّة الندوة. تواصل مع الإدارة.",
      not_configured: "الدخول من منصّة الندوة لم يُفعَّل بعد.",
      sso_disabled: "أوقفت الإدارة الدخول من منصّة الندوة مؤقّتاً. سجّل الدخول هنا مباشرة.",
      not_this_browser: "هذا الرابط لم يبدأ من هذا المتصفّح. افتح المنصّة من منصّة الندوة مباشرة.",
      missing:
        "فُتحت هذه الصفحة بلا رابط دخول. هي محطّةٌ يمرّ بها من يدخل من منصّة الندوة، ولا شيء فيها حين تُفتح وحدها.",
    } as Record<string, string>,
  },
  en: {
    title: "Sign in from WAMY",
    working: "Completing your sign-in from WAMY's platform…",
    failed: "We couldn't complete your sign-in from WAMY's platform.",
    retry: "Go back to WAMY's platform and open the link again, or sign in here directly.",
    signIn: "Sign in",
    back: "Back to home",
    handover: (owner: string) => `${owner} is handing you over to its sponsorship platform.`,
    reasons: {
      expired: "The link expired. It works for two minutes only.",
      token_used: "This link was already used. Each link works once.",
      origin_denied:
        "The request did not come from the WAMY platform. Sign in from there directly.",
      email_unconfirmed:
        "This email is registered here but not confirmed. Confirm it, then sign in from the WAMY platform.",
      email_unverified: "Your email isn't verified on WAMY's platform.",
      subject_taken: "This email is linked to another WAMY account. Contact the admin team.",
      not_configured: "Sign-in from WAMY's platform isn't enabled yet.",
      sso_disabled:
        "The admin team has paused sign-in from WAMY's platform. Sign in here directly.",
      not_this_browser:
        "This link didn't start in this browser. Open the platform from WAMY's platform directly.",
      missing:
        "This page was opened without a sign-in link. It is a stop on the way in from WAMY's platform, and holds nothing when opened on its own.",
    } as Record<string, string>,
  },
});

export const Route = createFileRoute("/sso")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(HEAD, l).title, false, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: SsoPage,
});

/**
 * يُكمل الدخول القادم من `/api/sso/wamy`: الرمز في جزء الرابط (#) لا يبلغ الخادم،
 * ويُمسح من الشريط فور قراءته، ثم يُنقل المستخدم إلى صفحته.
 */
function SsoPage() {
  const c = useCopy(COPY);
  const brand = brandFor(useLocale());
  const alertRef = useRef<HTMLParagraphElement>(null);
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const checkNonce = useServerFn(checkSsoNonce);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    window.history.replaceState(null, "", window.location.pathname);
    const err = params.get("error");
    const nonce = params.get("n");
    if (err || !nonce) {
      setError(err ?? "missing");
      return;
    }
    void (async () => {
      // الرابط لا يُكمَل إلا في المتصفّح الذي بدأ الدخول من منصّة الندوة.
      const bound = await checkNonce({ data: { nonce } }).catch(() => ({
        ok: false,
        tokenHash: undefined,
      }));
      if (!bound.ok || !bound.tokenHash) return setError("not_this_browser");
      const { error: e } = await supabase.auth.verifyOtp({
        token_hash: bound.tokenHash,
        type: "email",
      });
      if (e) return setError("session_failed");
      void navigate({ to: safeNext(params.get("next")) as "/workspaces", replace: true });
    })();
  }, [navigate, checkNonce]);

  // عند الخطأ ينتقل التركيز إلى التنبيه فيُقرأ سببه أوّلاً.
  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <KahataynMark className="size-14" title={brand.name} />
      <h1 className="text-xl font-bold text-balance">{c.title}</h1>
      {error ? (
        <>
          <p
            ref={alertRef}
            role="alert"
            tabIndex={-1}
            className="text-sm leading-7 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {c.reasons[error] ?? c.failed}
          </p>
          <p className="text-sm leading-7 text-muted-foreground">{c.retry}</p>
          <Button asChild className="min-h-11">
            <a href="/auth">{c.signIn}</a>
          </Button>
          <a
            href="/"
            className="text-sm text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {c.back}
          </a>
        </>
      ) : (
        <div role="status" className="flex flex-col items-center gap-2">
          <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            {c.working}
          </p>
          <p className="text-sm text-muted-foreground">{c.handover(brand.ownerShort)}</p>
        </div>
      )}
    </main>
  );
}
