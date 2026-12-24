import { createLazyFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { postalAddress, supportEmail } from "@/config/brand";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isolate } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

export const Route = createLazyFileRoute("/contact")({ component: ContactPage });

const COPY = defineCopy("routes/contact.form", {
  ar: {
    title: "تواصل معنا",
    lead: "اكتب سؤالك أو بلاغك، ويرد عليك الفريق بالبريد. لا ترفق ملفات أو صوراً في هذه المرحلة.",
    email: "بريدك الإلكتروني",
    category: "موضوع الرسالة",
    subject: "العنوان (اختياري)",
    body: "رسالتك",
    send: "أرسل",
    sending: "جارٍ الإرسال",
    sent: "وصلت رسالتك. سيصلك الرد على بريدك.",
    rateLimited: "أرسلت رسائل كثيرة في وقت قصير. حاول بعد ساعة.",
    closed:
      "الإرسال من هنا غير متاح لغير المسجّلين الآن. إن كان لك حساب فادخل إليه ثم أرسل رسالتك.",
    signIn: "تسجيل الدخول",
    from: (email: string) => `ترسلها من بريد حسابك ${email}، ويصل الرد إليه.`,
    receipt: (no: string) => `رقم الإيصال ${no}`,
    post: "أو اكتب إلينا على العنوان:",
    loading: "جارٍ تجهيز النموذج",
    setupFailed: "تعذّر تجهيز النموذج. أعد المحاولة أو حاول لاحقاً.",
    retry: "أعد المحاولة",
    mailInstead: "أو راسلنا بالبريد:",
    faqInstead: "قد تجد جوابك في الأسئلة الشائعة",
    failed: "تعذّر الإرسال. تحقق من البيانات وحاول مرة أخرى.",
    consentFallback:
      "نستعمل بريدك ورسالتك للرد عليك فقط، ولا نضيفك إلى أيّ رسائل دعم أو حملات بسبب هذه الرسالة.",
    safeguardingNote:
      "إن كان طفل في خطر الآن فاتصل بالجهات المحلية المختصة أولاً؛ هذا النموذج لا يُتابَع لحظياً.",
    payment: "دفع أو إيصال",
    claim: "ربط دعم بحسابي",
    report: "تقرير أو أثر",
    complaint: "شكوى",
    safeguarding: "حماية طفل",
    general: "سؤال عام",
  },
  en: {
    title: "Contact us",
    lead: "Write your question or report, and the team replies by email. Please do not attach files or photos at this stage.",
    email: "Your email",
    category: "Topic",
    subject: "Subject (optional)",
    body: "Your message",
    send: "Send",
    sending: "Sending",
    sent: "Your message arrived. The reply will reach your email.",
    rateLimited: "Too many messages in a short time. Please try again in an hour.",
    closed:
      "Sending from here is not available without an account right now. If you have one, sign in and send your message.",
    signIn: "Sign in",
    from: (email: string) => `Sent from your account email ${email}, and the reply goes there.`,
    receipt: (no: string) => `Receipt number ${no}`,
    post: "Or write to us at:",
    loading: "Preparing the form",
    setupFailed: "The form could not be prepared. Try again, or try later.",
    retry: "Try again",
    mailInstead: "Or email us:",
    faqInstead: "Your answer may be in the FAQ",
    failed: "Sending failed. Check your details and try again.",
    consentFallback:
      "We use your email and message only to reply to you, and this message does not add you to any appeals or campaigns.",
    safeguardingNote:
      "If a child is in danger now, contact the local authorities first; this form is not monitored in real time.",
    payment: "Payment or receipt",
    claim: "Link a support to my account",
    report: "Report or impact",
    complaint: "Complaint",
    safeguarding: "Child safeguarding",
    general: "General question",
  },
});

const CATEGORIES = ["general", "payment", "claim", "report", "complaint", "safeguarding"] as const;

type Setup = {
  consent: { version: number; body_ar: string; body_en: string } | null;
  captcha: { mode: "test" } | { mode: "turnstile"; siteKey: string | null };
  open: boolean;
};

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, opts: Record<string, unknown>) => string };
  }
}

function ContactPage() {
  const c = useCopy(COPY);
  const locale = useLocale();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [setupFailed, setSetupFailed] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState<string>("");
  const { about, ref: receipt } = Route.useSearch();
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>(about ?? "general");
  const { user, loading: authLoading } = useAuth();
  /** بريدٌ مؤكَّد لمن دخل: يُرسل من حسابه بلا اختبار بشر، ولو لم يُضبط مفتاحه */
  const mine = user?.email_confirmed_at ? (user.email ?? null) : null;
  const widget = useRef<HTMLDivElement>(null);

  const [attempt, setAttempt] = useState(0);
  const fallbackEmail = supportEmail();
  // the way out when the form cannot be used: the published email, else the FAQ
  const address = postalAddress();
  const fallback = fallbackEmail ? (
    <p className="text-small text-muted-foreground">
      {c.mailInstead}{" "}
      <a
        href={`mailto:${fallbackEmail}`}
        dir="ltr"
        className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
      >
        {fallbackEmail}
      </a>
    </p>
  ) : (
    // no support email published yet: never a dead end, the FAQ answers most questions
    <>
      {address && (
        <p className="text-small text-muted-foreground">
          {c.post} <span className="font-semibold text-foreground">{address}</span>
        </p>
      )}
      <Link
        to="/legal/faq"
        data-contact-faq
        className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
      >
        {c.faqInstead}
      </Link>
    </>
  );
  useEffect(() => {
    // خادمٌ لا يردّ لا يترك النموذج «قيد التجهيز» بلا نهاية.
    fetch("/api/comms/contact", { signal: AbortSignal.timeout(15000) })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<Setup>;
      })
      .then(setSetup)
      .catch(() => setSetupFailed(true));
  }, [attempt]);

  useEffect(() => {
    // من دخل بحسابه لا يُطلب منه اختبار، ومن لم يُعرف بعدُ أداخلٌ هو يُنتظر
    if (!setup || authLoading || mine) return;
    if (setup.captcha.mode === "test") {
      setToken("test-captcha-pass");
      return;
    }
    const siteKey = setup.captcha.siteKey;
    // بلا مفتاح تحقق لا يُترك زرّ الإرسال معطلاً بلا سبب.
    if (!siteKey || !widget.current) return;
    const el = widget.current;
    const render = () =>
      window.turnstile?.render(el, { sitekey: siteKey, callback: (t: string) => setToken(t) });
    if (window.turnstile) return void render();
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
    s.async = true;
    s.onload = render;
    s.onerror = () => setSetupFailed(true);
    document.head.appendChild(s);
  }, [setup, authLoading, mine]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token && !mine) return;
    const f = new FormData(e.currentTarget);
    setState("sending");
    const session = mine
      ? (await (await import("@/integrations/supabase/client")).supabase.auth.getSession()).data
          .session
      : null;
    const res = await fetch("/api/comms/contact", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(session ? { authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: JSON.stringify({
        email: mine ?? f.get("email"),
        category,
        subject: f.get("subject"),
        body: f.get("body"),
        locale: locale === "en" ? "en" : "ar",
        captchaToken: token ?? "account",
        consentVersion: setup?.consent?.version ?? null,
      }),
    }).catch(() => null);
    if (res?.ok) return setState("sent");
    setState("error");
    setError(res?.status === 429 ? c.rateLimited : res?.status === 503 ? c.closed : c.failed);
  }

  /** بعد الدخول يعود إلى هذه الصفحة بموضوعها ورقم إيصالها */
  const here = `/contact${about ? `?about=${about}${receipt ? `&ref=${receipt}` : ""}` : ""}`;
  const consent = setup?.consent
    ? locale === "en"
      ? setup.consent.body_en
      : setup.consent.body_ar
    : c.consentFallback;

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-xl px-4 py-8 sm:py-12">
        <h1 className="text-h1 font-bold">{c.title}</h1>
        {state === "sent" ? (
          <p role="status" className="mt-6 rounded-lg border p-4">
            {c.sent}
          </p>
        ) : setupFailed && !mine ? (
          <div
            role="alert"
            data-contact-setup-failed
            className="mt-6 space-y-3 rounded-lg border p-4"
          >
            <p>{c.setupFailed}</p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setSetupFailed(false);
                setSetup(null);
                setToken(null);
                setAttempt((n) => n + 1);
              }}
            >
              {c.retry}
            </Button>
            {fallback}
          </div>
        ) : setup && !setup.open && !authLoading && !mine ? (
          <div role="status" data-contact-closed className="mt-6 space-y-3 rounded-lg border p-4">
            <p>{c.closed}</p>
            <Button asChild className="min-h-11">
              <Link to="/auth" search={{ redirect: here }}>
                {c.signIn}
              </Link>
            </Button>
            {fallback}
          </div>
        ) : (
          <form onSubmit={submit} aria-busy={!setup && !mine} className="mt-2 space-y-4">
            {/* مع النموذج وحده: لا يُقال «اكتب سؤالك» لمن لا يجد أين يكتبه */}
            <p className="text-muted-foreground">{c.lead}</p>
            {mine ? (
              <p className="text-small text-muted-foreground" data-contact-mine>
                {c.from(isolate(mine))}
              </p>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="cc-email">{c.email}</Label>
                <Input id="cc-email" name="email" type="email" required maxLength={320} dir="ltr" />
              </div>
            )}
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-semibold">{c.category}</legend>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((k) => (
                  <label
                    key={k}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3"
                  >
                    <input
                      type="radio"
                      name="category"
                      value={k}
                      checked={category === k}
                      onChange={() => setCategory(k)}
                    />
                    {c[k]}
                  </label>
                ))}
              </div>
            </fieldset>
            {category === "safeguarding" ? (
              <p className="rounded-md border p-3 text-sm">{c.safeguardingNote}</p>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="cc-subject">{c.subject}</Label>
              <Input
                id="cc-subject"
                name="subject"
                maxLength={200}
                defaultValue={receipt ? c.receipt(receipt) : ""}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cc-body">{c.body}</Label>
              <Textarea
                id="cc-body"
                name="body"
                required
                minLength={10}
                maxLength={5000}
                rows={6}
              />
            </div>
            <p className="text-sm text-muted-foreground">{consent}</p>
            <div ref={widget} />
            {!setup && !mine ? (
              <p role="status" className="text-sm text-muted-foreground">
                {c.loading}
              </p>
            ) : null}
            {state === "error" ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <Button
              type="submit"
              disabled={(!token && !mine) || state === "sending"}
              className="min-h-11"
            >
              {state === "sending" ? c.sending : c.send}
            </Button>
          </form>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
