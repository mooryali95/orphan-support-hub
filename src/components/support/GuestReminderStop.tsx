import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Loader2, MailX } from "lucide-react";

import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Button } from "@/components/ui/button";
import { stopTokenFromHash } from "@/lib/claim-token";
import { stopGuestReminders } from "@/lib/guest-reminders.functions";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("support/guest-reminder-stop", {
  ar: {
    title: "إيقاف تذكيرات التسجيل",
    idleP:
      "بالضغط أدناه تتوقّف تذكيرات التسجيل لهذا البريد، ولكلّ دعمٍ تقدّمه بلا حساب بعد اليوم. دعمك نفسه لا يتأثّر، وإيصالك السابق يبقى صالحاً.",
    confirm: "أوقف التذكيرات",
    working: "جارٍ الإيقاف",
    doneH: "أُوقفت التذكيرات",
    doneP:
      "لن نرسل إلى هذا البريد تذكيراً بالتسجيل بعد الآن. ولو أردت رؤية أثرك لاحقاً، فرابط الإيصال يبقى في بريدك.",
    badH: "الرابط غير صالح",
    badP: "هذا الرابط ناقص أو لم يعد صالحاً.",
    errH: "تعذّر التنفيذ",
    errP: "حدث خطأ غير متوقّع. حاول مرّة أخرى بعد قليل.",
    retry: "أعد المحاولة",
    home: "الصفحة الرئيسة",
  },
  en: {
    title: "Stop sign up reminders",
    idleP:
      "Pressing below stops sign up reminders to this email, for every support you give without an account from now on. Your support itself is unaffected, and your earlier receipt stays valid.",
    confirm: "Stop reminders",
    working: "Stopping",
    doneH: "Reminders stopped",
    doneP:
      "We won't send sign up reminders to this email again. If you want to see your impact later, the receipt link stays in your inbox.",
    badH: "This link isn't valid",
    badP: "This link is incomplete or no longer valid.",
    errH: "Could not complete",
    errP: "Something unexpected happened. Please try again shortly.",
    retry: "Try again",
    home: "Home page",
  },
});

/**
 * إيقاف تذكيرات الضيف: `/claim#s=…`. لا يقع الإيقاف عند الفتح (عملاء البريد
 * يجلبون الروابط لفحصها) بل عند الضغط. الرمز يُقرأ من الـfragment ثم يُحذف.
 */

type State = "idle" | "working" | "done" | "bad" | "error";

export function GuestReminderStop() {
  const t = useCopy(COPY);
  const run = useServerFn(stopGuestReminders);
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<State>("idle");
  const h1 = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const s = stopTokenFromHash(window.location.hash);
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
    setToken(s);
    if (!s) setState("bad");
  }, []);

  useEffect(() => {
    if (state === "done" || state === "bad" || state === "error") h1.current?.focus();
  }, [state]);

  async function confirm() {
    if (!token) return;
    setState("working");
    try {
      const res = await run({ data: { token } });
      setState(res.ok ? "done" : res.code === "invalid" ? "bad" : "error");
    } catch {
      setState("error");
    }
  }

  const hc = "mt-5 text-2xl font-extrabold outline-none";
  const pc = "mt-3 text-sm leading-8 text-muted-foreground";
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-xl px-4 py-20">
        <div className="rounded-2xl border border-border bg-card p-8 text-center">
          {state === "done" ? (
            <>
              <CircleCheck className="mx-auto size-10 text-shore-thrive" aria-hidden="true" />
              <h1 ref={h1} tabIndex={-1} className={hc}>
                {t.doneH}
              </h1>
              <p className={pc}>{t.doneP}</p>
            </>
          ) : state === "bad" || state === "error" ? (
            <>
              <CircleAlert className="mx-auto size-10 text-shore-need" aria-hidden="true" />
              <h1 ref={h1} tabIndex={-1} className={hc}>
                {state === "bad" ? t.badH : t.errH}
              </h1>
              <p className={pc}>{state === "bad" ? t.badP : t.errP}</p>
              {state === "error" && (
                <Button onClick={confirm} className="mt-7 min-h-11">
                  {t.retry}
                </Button>
              )}
            </>
          ) : (
            <>
              <MailX className="mx-auto size-10 text-muted-foreground" aria-hidden="true" />
              <h1 className="mt-5 text-2xl font-extrabold">{t.title}</h1>
              <p className={pc}>{t.idleP}</p>
              <Button
                onClick={confirm}
                disabled={state === "working" || !token}
                className="mt-7 min-h-11 gap-2"
              >
                {state === "working" && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                {t.confirm}
              </Button>
              <p role="status" className="sr-only">
                {state === "working" ? t.working : ""}
              </p>
            </>
          )}
          <Button asChild variant="outline" className="mt-7 min-h-11">
            <Link to="/">{t.home}</Link>
          </Button>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
