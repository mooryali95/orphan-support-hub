import { createLazyFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { supportEmail } from "@/config/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
    closed: "النموذج غير متاح الآن. حاول لاحقاً.",
    loading: "جارٍ تجهيز النموذج",
    setupFailed: "تعذّر تجهيز النموذج. أعد المحاولة أو حاول لاحقاً.",
    retry: "أعد المحاولة",
    mailInstead: "أو راسلنا بالبريد:",
    faqInstead: "وإلى أن يعود النموذج، قد تجد جوابك في الأسئلة الشائعة",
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
    closed: "The form is not available right now. Please try later.",
    loading: "Preparing the form",
    setupFailed: "The form could not be prepared. Try again, or try later.",
    retry: "Try again",
    mailInstead: "Or email us:",
    faqInstead: "Until the form is back, your answer may be in the FAQ",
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
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("general");
  const widget = useRef<HTMLDivElement>(null);

  const [attempt, setAttempt] = useState(0);
  const fallbackEmail = supportEmail();
  // the way out when the form cannot be used: the published email, else the FAQ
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
    <Link
      to="/legal/faq"
      data-contact-faq
      className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
    >
      {c.faqInstead}
    </Link>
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
    if (!setup) return;
    if (setup.captcha.mode === "test") {
      setToken("test-captcha-pass");
      return;
    }
    const siteKey = setup.captcha.siteKey;
    // بلا مفتاح تحقق لا يُترك زرّ الإرسال معطلاً بلا سبب.
    if (!siteKey) return void setSetupFailed(true);
    if (!widget.current) return;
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
  }, [setup]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    const f = new FormData(e.currentTarget);
    setState("sending");
    const res = await fetch("/api/comms/contact", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: f.get("email"),
        category,
        subject: f.get("subject"),
        body: f.get("body"),
        locale: locale === "en" ? "en" : "ar",
        captchaToken: token,
        consentVersion: setup?.consent?.version ?? null,
      }),
    }).catch(() => null);
    if (res?.ok) return setState("sent");
    setState("error");
    setError(res?.status === 429 ? c.rateLimited : res?.status === 503 ? c.closed : c.failed);
  }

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
        <p className="mt-2 text-muted-foreground">{c.lead}</p>
        {state === "sent" ? (
          <p role="status" className="mt-6 rounded-lg border p-4">
            {c.sent}
          </p>
        ) : setupFailed ? (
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
        ) : setup && !setup.open ? (
          <div role="status" className="mt-6 space-y-3 rounded-lg border p-4">
            <p>{c.closed}</p>
            {fallback}
          </div>
        ) : (
          <form onSubmit={submit} aria-busy={!setup} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cc-email">{c.email}</Label>
              <Input id="cc-email" name="email" type="email" required maxLength={320} dir="ltr" />
            </div>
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
              <Input id="cc-subject" name="subject" maxLength={200} />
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
            {!setup ? (
              <p role="status" className="text-sm text-muted-foreground">
                {c.loading}
              </p>
            ) : null}
            {state === "error" ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <Button type="submit" disabled={!token || state === "sending"} className="min-h-11">
              {state === "sending" ? c.sending : c.send}
            </Button>
          </form>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
