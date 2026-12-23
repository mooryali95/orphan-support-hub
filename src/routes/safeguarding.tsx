import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CircleCheck, ShieldAlert, Loader2 } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useHydrated } from "@/hooks/useHydrated";
import { BRAND, brandFor, pageTitle, safeguardingOfficer } from "@/config/brand";
import { Link } from "@tanstack/react-router";
import {
  CONCERN_MAX,
  CONCERN_MIN,
  sendSafeguardingReport,
} from "@/lib/safeguarding-report.functions";
import { copyOf, defineCopy, useCopy, useLocale } from "@/lib/locale";

// عنوان الصفحة وحده في حزمة الدخول (head)؛ بقيّة النصوص مع المكوّن في حزمته المقسومة.
const HEAD_COPY = defineCopy("routes/safeguarding.head", {
  ar: { title: "الإبلاغ عن قلقٍ يخصّ حماية طفل" },
  en: { title: "Report a child protection concern" },
});

const COPY = defineCopy("routes/safeguarding", {
  ar: {
    title: "الإبلاغ عن قلقٍ يخصّ حماية طفل",
    intro:
      "إن رأيت أو سمعت ما يقلقك على سلامة طفلٍ مرتبطٍ بالمنصّة أو بجهةٍ ميدانية فيها، فأخبرنا هنا. لا يلزمك حساب، ولا يقرأ البلاغ إلا مسؤولو الحماية.",
    emergency: "إن كان الطفل في خطرٍ الآن، فاتّصل بالطوارئ أو الشرطة في بلدك أوّلاً، ثم أبلغنا.",
    officerHeading: "مسؤول الحماية",
    officerPending:
      "لم تُعلن الندوة اسم مسؤول الحماية بعد. يُحفظ بلاغك له وحده، وإن لم يكن مفعّلاً أُخبرت الإدارة أنّ بلاغاً ينتظر، ولا يظهر لها نصّه.",
    officerNamed: "يتلقّى البلاغات ويتابعها:",
    responseHeading: "متى نردّ",
    fallbackHeading: "إن تعذّر النموذج",
    fallbackEmail: "اكتب إلينا مباشرة على:",
    fallbackOffice: "أو تواصل مع أقرب مكتبٍ للندوة من صفحة المكاتب.",
    offices: "مكاتب الندوة",
    responseTimes: "أزمنة الاستجابة للبلاغات: بانتظار اعتماد الندوة.",
    concern: "ما الذي يقلقك؟",
    concernHint: "صف ما حدث ومتى وأين بقدر ما تعرف. 20 حرفاً على الأقل.",
    childRef: "رمز ملفّ الطفل أو رابط صفحته (اختياري)",
    name: "اسمك (اختياري)",
    contact: "بريدك أو هاتفك لنعود إليك (اختياري)",
    anonymous:
      "يمكنك الإبلاغ دون ذكر اسمك، ووسيلة التواصل تساعدنا على المتابعة. وإن كنت داخلاً بحسابك ظهر حسابك لمسؤول الحماية.",
    submit: "أرسل البلاغ",
    sending: "جارٍ الإرسال",
    loading: "جارٍ تجهيز النموذج",
    sent: "وصل بلاغك إلى طابور حماية الطفل، ولا يقرؤه إلا مسؤولوه. شكراً لك.",
    ref: "رقم بلاغك",
    keep: "احفظه واذكره إن راسلتنا.",
    quiet: "لا تُخبر المنصّة الجهةَ الميدانية بأنّك أبلغت.",
    next: "يفتحه مسؤول الحماية ويقرّر ما يلزم. وإن تركت بريدك أو هاتفك فبه يصل إليك إن احتاج إلى مزيد.",
    another: "بلاغ آخر",
    tooShort: "اكتب وصفاً أطول قليلاً حتى نفهم ما حدث.",
    rateLimited:
      "وصلنا منك أكثر من بلاغٍ في هذه الساعة. حاول بعد ساعة، وإن كان الطفل في خطرٍ الآن فاتّصل بالشرطة في بلدك.",
    failed:
      "لم يصل بلاغك، وما كتبته باقٍ هنا. أعد الإرسال، وإن كان الطفل في خطرٍ الآن فاتّصل بالشرطة في بلدك.",
  },
  en: {
    title: "Report a child protection concern",
    intro:
      "If you have seen or heard something that worries you about the safety of a child connected to the platform or one of its field organisations, tell us here. No account is needed, and only safeguarding officers read reports.",
    emergency:
      "If a child is in danger right now, call the emergency services or police in your country first, then tell us.",
    officerHeading: "Safeguarding officer",
    officerPending:
      "WAMY has not announced its safeguarding officer yet. Your report is kept for the officer alone. If no officer is active, the admin team is told that a report is waiting, without its text.",
    officerNamed: "Receives and follows up reports:",
    responseHeading: "When we respond",
    fallbackHeading: "If the form does not work",
    fallbackEmail: "Write to us directly at:",
    fallbackOffice: "Or contact the nearest WAMY office from the offices page.",
    offices: "WAMY offices",
    responseTimes: "Response times for reports: pending WAMY confirmation.",
    concern: "What worries you?",
    concernHint:
      "Describe what happened, when and where, as far as you know. At least 20 characters.",
    childRef: "Child file code or page link (optional)",
    name: "Your name (optional)",
    contact: "Your email or phone so we can reply (optional)",
    anonymous:
      "You may report without giving your name, and a way to reach you helps us follow up. If you are signed in, the officer sees your account.",
    submit: "Send report",
    sending: "Sending",
    loading: "Preparing the form",
    sent: "Your report is in the child protection queue, and only its officers read it. Thank you.",
    ref: "Your report number",
    keep: "Keep it, and mention it if you write to us.",
    quiet: "The platform does not tell the field organisation that you reported.",
    next: "The safeguarding officer opens it and decides what is needed. If you left an email or phone, that is how the officer reaches you if more is needed.",
    another: "Another report",
    tooShort: "Please write a little more so we can understand what happened.",
    rateLimited:
      "We received several reports from you in the past hour. Try again in an hour, and if a child is in danger right now, call the police in your country.",
    failed:
      "Your report did not reach us, and what you wrote is still here. Send it again, and if a child is in danger right now, call the police in your country.",
  },
});

export const Route = createFileRoute("/safeguarding")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(HEAD_COPY, l).title, false, l) },
        { name: "description", content: brandFor(l).description },
      ],
    };
  },
  component: Safeguarding,
});

function Safeguarding() {
  const c = useCopy(COPY);
  useLocale();
  const officer = safeguardingOfficer();
  const ready = useHydrated();
  const [concern, setConcern] = useState("");
  const [childRef, setChildRef] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [ref, setRef] = useState("");
  const send = useServerFn(sendSafeguardingReport);
  const sentBox = useRef<HTMLDivElement>(null);
  // النموذج يختفي ويحلّ محلّه الجواب، فينتقل إليه القارئ بدل أن يبقى حيث لا شيء.
  useEffect(() => {
    if (state === "sent") sentBox.current?.focus();
  }, [state]);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const text = concern.trim();
    if (text.length < CONCERN_MIN) {
      setError(c.tooShort);
      return;
    }
    setError(null);
    setState("sending");
    const r = await send({ data: { concern: text, childRef, name, contact } }).catch(() => null);
    if (!r?.ok) {
      setState("idle");
      setError(
        r?.error === "rate_limited"
          ? c.rateLimited
          : r?.error === "concern_length"
            ? c.tooShort
            : c.failed,
      );
      return;
    }
    setRef(r.ref);
    setState("sent");
    setConcern("");
    setChildRef("");
    setName("");
    setContact("");
  }

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-4 py-12">
        <h1 className="text-h1 flex items-center gap-2 font-bold">
          <ShieldAlert className="size-6 shrink-0 text-primary" aria-hidden="true" />
          {c.title}
        </h1>
        <p className="mt-3 text-muted-foreground">{c.intro}</p>
        <p className="mt-3 rounded-md border border-border bg-secondary/40 p-3 text-sm font-semibold">
          {c.emergency}
        </p>

        <section className="mt-6" aria-labelledby="sg-officer" data-testid="safeguarding-officer">
          <h2 id="sg-officer" className="text-base font-bold">
            {c.officerHeading}
          </h2>
          {officer ? (
            <p className="mt-1 text-sm">
              {c.officerNamed} <strong>{officer.name}</strong>{" "}
              <span dir="ltr" className="break-all">
                {officer.contact}
              </span>
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">{c.officerPending}</p>
          )}
        </section>

        <section className="mt-6" aria-labelledby="sg-response" data-testid="safeguarding-response">
          <h2 id="sg-response" className="text-base font-bold">
            {c.responseHeading}
          </h2>
          {/* no promised durations until WAMY approves them */}
          <p className="mt-1 text-sm text-muted-foreground" data-response-times>
            {c.responseTimes}
          </p>
        </section>

        <section className="mt-6" aria-labelledby="sg-fallback" data-testid="safeguarding-fallback">
          <h2 id="sg-fallback" className="text-base font-bold">
            {c.fallbackHeading}
          </h2>
          {BRAND.owner.supportEmail && (
            <p className="mt-1 text-sm">
              {c.fallbackEmail}{" "}
              <a
                className="inline-flex min-h-11 items-center text-primary underline"
                href={`mailto:${BRAND.owner.supportEmail}`}
              >
                <bdi dir="ltr">{BRAND.owner.supportEmail}</bdi>
              </a>
            </p>
          )}
          <p className="mt-1 text-sm">
            {c.fallbackOffice}{" "}
            <Link
              to="/organizations"
              className="inline-flex min-h-11 items-center font-bold text-primary underline"
            >
              {c.offices}
            </Link>
          </p>
        </section>

        {state === "sent" ? (
          <div
            ref={sentBox}
            tabIndex={-1}
            className="mt-8 rounded-md border border-border p-4"
            role="status"
            data-report-sent
          >
            <p className="flex items-center gap-2 font-semibold">
              <CircleCheck className="size-5 shrink-0 text-success" aria-hidden="true" />
              {c.sent}
            </p>
            <p className="mt-3">
              {c.ref}{" "}
              <bdi dir="ltr" className="font-bold tabular-nums">
                {ref}
              </bdi>
              . {c.keep}
            </p>
            <p className="mt-3 text-sm">{c.next}</p>
            <p className="mt-1 text-sm">{c.quiet}</p>
            <Button className="mt-4" variant="outline" onClick={() => setState("idle")}>
              {c.another}
            </Button>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate>
            {/* قبل أن تحيا الصفحة يرسل المتصفّح النموذج بنفسه، فيعيد تحميلها ويضيع البلاغ بلا كلمة */}
            <fieldset disabled={!ready} aria-busy={!ready} className="mt-8 min-w-0 space-y-5">
              <div className="space-y-2">
                <Label htmlFor="sg-concern">{c.concern}</Label>
                <Textarea
                  id="sg-concern"
                  required
                  rows={6}
                  maxLength={CONCERN_MAX}
                  value={concern}
                  onChange={(e) => setConcern(e.target.value)}
                  aria-describedby="sg-concern-hint"
                />
                <p id="sg-concern-hint" className="text-xs text-muted-foreground">
                  {c.concernHint}
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="sg-child">{c.childRef}</Label>
                <Input
                  id="sg-child"
                  maxLength={200}
                  value={childRef}
                  onChange={(e) => setChildRef(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sg-name">{c.name}</Label>
                <Input
                  id="sg-name"
                  maxLength={200}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sg-contact">{c.contact}</Label>
                <Input
                  id="sg-contact"
                  maxLength={200}
                  dir="ltr"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">{c.anonymous}</p>
              </div>
              {error ? (
                <p className="text-sm font-semibold text-destructive" role="alert">
                  {error}
                </p>
              ) : null}
              <Button type="submit" disabled={state === "sending"} className="min-h-11">
                {state === "sending" || !ready ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    {ready ? c.sending : c.loading}
                  </>
                ) : (
                  c.submit
                )}
              </Button>
            </fieldset>
          </form>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
