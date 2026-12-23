import { useEffect, useRef, useState } from "react";
import { ArrowRight, Fingerprint, Loader2, Mail, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { useHydrated } from "@/hooks/useHydrated";
import { lovable } from "@/integrations/lovable";
import { phoneTabOn, serverAuthMethods, type AuthMethods } from "@/lib/auth-methods";
import { supabase } from "@/integrations/supabase/client";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";
import {
  addPasskey,
  deviceHasPasskey,
  deviceName,
  dismissOffer,
  listPasskeys,
  offerDismissed,
  passkeyCapabilities,
  passkeyServerDisabled,
  signInWithPasskey,
  type PasskeyCapabilities,
  type PasskeyFailure,
} from "@/lib/passkey";

/** أطوال رموز الدخول كما يُرسلها مزوّد المصادقة. */
const EMAIL_OTP_LENGTH = 6;
const SMS_OTP_LENGTH = 6;

/**
 * الدخول بكلمة مرور مُزال بقرار: رمز البريد وحده يُثبت ملكية الصندوق في كلّ
 * دخول، ولا كلمة مرورٍ تُسرَّب أو تُخمَّن. الكود باقٍ خلف هذا المفتاح.
 */
const PASSWORD_SIGN_IN = false;

const COPY = defineCopy("components/auth/AuthPanel", {
  ar: {
    title: "ادخل لتكمل",
    noPasskey: "لم نجد بصمةً لهذا الحساب على هذا الجهاز. ادخل برمزٍ ثم أضفها.",
    passkeyFail: "تعذّر الدخول بالبصمة. جرّب رمزاً إلى بريدك.",
    passkeyUnconfirmed: "أكّد بريدك أو جوالك أوّلاً: ادخل برمزٍ يصلك، ثم تعمل البصمة.",
    passkeyWait: "أكّد هويتك على جهازك…",
    welcomeBackH: "أهلاً بعودتك",
    welcomeBackP: "ادخل بلمسةٍ كما في المرّة الماضية.",
    passkeyAutofill: "أو اختر بصمتك من اقتراحات حقل البريد.",
    otherWays: "طرقٌ أخرى للدخول",
    enrolFail: "تعذّرت إضافة البصمة. يمكنك إضافتها لاحقاً من «حسابي».",
    enrolDuplicate: "هذا الجهاز يحمل بصمةً لحسابك من قبل.",
    enrolOk: "أُضيفت بصمتك: في المرّة القادمة تدخل بلمسة.",
    googleFail: "تعذّر الدخول بجوجل. جرّب البريد.",
    smsOff: "الدخول بالجوال لم يُفعَّل بعد، استعمل البريد أو جوجل.",
    rate: "طلبتَ رموزاً كثيرة. انتظر دقيقة ثم أعد المحاولة.",
    sendFail: "تعذّر إرسال الرمز. تحقّق ممّا كتبت.",
    badCode: "الرمز غير صحيح أو انتهت مدّته.",
    welcome: "أهلاً بك",
    badPassword: "البريد أو كلمة المرور غير صحيحة.",
    offerH: "ادخل في المرّة القادمة بلمسة",
    offerP:
      "أضف بصمتك أو وجهك على هذا الجهاز. لا رمز ينتظرك، ولا كلمة مرور تُنسى، وبصمتك لا تغادر جهازك.",
    offerDevice: (device: string) => `سيُحفظ باسم «${device}» ويمكنك حذفه من «حسابي» متى شئت.`,
    addPasskey: "أضف بصمتي",
    later: "لاحقاً",
    sentTo: "أرسلنا رمز الدخول إلى",
    codeLabel: "رمز الدخول",
    changeEmail: "تغيير البريد",
    changePhone: "تغيير الرقم",
    resendIn: "إعادة الإرسال بعد",
    resend: "أعد إرسال الرمز",
    verifying: "نتحقّق…",
    email: "البريد الإلكتروني",
    password: "كلمة المرور",
    signIn: "دخول",
    useCode: "الدخول برمز بدلاً من ذلك",
    passkey: "الدخول بالبصمة",
    google: "المتابعة بحساب جوجل",
    orCode: "أو برمزٍ يصلك",
    codeMethod: "طريقة الرمز",
    tabEmail: "البريد",
    tabPhone: "الجوال",
    phoneLabel: "رقم الجوال مع رمز الدولة",
    send: "أرسل الرمز",
    loading: "جارٍ التجهيز…",
    phoneHint: "اكتب الرقم مع رمز الدولة (+…).",
    havePassword: "لديك كلمة مرور؟ ادخل بها",
  },
  en: {
    title: "Sign in to continue",
    noPasskey:
      "We couldn't find a passkey for this account on this device. Sign in with a code, then add one.",
    passkeyFail: "Passkey sign-in didn't work. Try a code to your email.",
    passkeyUnconfirmed:
      "Confirm your email or phone first; sign in with a code, then your passkey will work.",
    passkeyWait: "Confirm it's you on your device…",
    welcomeBackH: "Welcome back",
    welcomeBackP: "Sign in with a touch, like last time.",
    passkeyAutofill: "Or pick your passkey from the email field's suggestions.",
    otherWays: "Other ways to sign in",
    enrolFail: "The passkey couldn't be added. You can add it later from “My account”.",
    enrolDuplicate: "This device already holds a passkey for your account.",
    enrolOk: "Passkey added: next time, sign in with a touch.",
    googleFail: "Google sign-in didn't work. Try email instead.",
    smsOff: "Phone sign-in isn't enabled yet; use email or Google.",
    rate: "Too many codes requested. Wait a minute, then try again.",
    sendFail: "The code couldn't be sent. Check what you entered.",
    badCode: "The code is wrong or has expired.",
    welcome: "Welcome",
    badPassword: "The email or password is incorrect.",
    offerH: "Next time, sign in with a touch",
    offerP:
      "Add your fingerprint or face on this device. No code to wait for, no password to forget, and your biometrics never leave your device.",
    offerDevice: (device: string) =>
      `It will be saved as “${device}”; you can remove it from “My account” at any time.`,
    addPasskey: "Add my passkey",
    later: "Later",
    sentTo: "We sent your sign-in code to",
    codeLabel: "Sign-in code",
    changeEmail: "Change email",
    changePhone: "Change number",
    resendIn: "Resend in",
    resend: "Resend the code",
    verifying: "Checking…",
    email: "Email",
    password: "Password",
    signIn: "Sign in",
    useCode: "Sign in with a code instead",
    passkey: "Sign in with a passkey",
    google: "Continue with Google",
    orCode: "or with a code sent to you",
    codeMethod: "Code method",
    tabEmail: "Email",
    tabPhone: "Phone",
    phoneLabel: "Mobile number with country code",
    send: "Send code",
    loading: "Getting ready…",
    phoneHint: "Enter the number with its country code (+…).",
    havePassword: "Have a password? Sign in with it",
  },
});

type Method = "email" | "phone";
type Stage =
  { step: "ask" } | { step: "code"; to: string } | { step: "password" } | { step: "offer" };

/** شعار جوجل بألوانه — العلامة الوحيدة المسموح فيها بلونٍ خارج الهوية. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z"
      />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1Z" />
      <path
        fill="#EA4335"
        d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z"
      />
    </svg>
  );
}

/**
 * الدخول دون مغادرة ما كنت فيه — بصمة، أو رمزٌ إلى البريد أو الجوال، أو جوجل.
 *
 * لا كلمة مرور أولاً: الرمز يصل، يُكتب في المكان نفسه، ويبقى الزائر على
 * الدولة أو المنطقة التي فتحها. وكلمة المرور باقيةٌ لمن اعتادها.
 * الحساب يُنشأ عند أوّل رمز — لا شاشة «تسجيل» منفصلة.
 *
 * البصمة بثلاث درجاتٍ من السهولة: جهازٌ معروف يفتح عليها مباشرةً؛ وحقل
 * البريد يقترحها فوق لوحة المفاتيح حيث يدعم المتصفّح ذلك؛ وبعد أوّل دخولٍ
 * برمزٍ عرضٌ واحد لإضافتها. وإن لم يفعّلها الخادم بعد اختفت بلا ضجيج.
 */
export function AuthPanel({
  onDone,
  title,
  hint,
  className,
  simple,
}: {
  onDone?: () => void;
  title?: string;
  hint?: string;
  className?: string;
  /** أقصر طريق (التسجيل من الوضع التجريبي): جوجل والبصمة ورمز البريد، بلا رابط كلمة المرور */
  simple?: boolean;
}) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const ready = useHydrated();
  const [method, setMethod] = useState<Method>("email");
  const [stage, setStage] = useState<Stage>({ step: "ask" });
  const [value, setValue] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  /* لا تُعرض طريقةٌ لا تعمل: الجوال يظهر حين يقول الخادم إنّ مزوّد الرسائل مفعّل وحده؛
     قبل الجواب أو إن تعذّر السؤال لا يظهر، والبريد هو الافتراضيّ. */
  const [methods, setMethods] = useState<AuthMethods | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void serverAuthMethods().then((m) => live && setMethods(m));
    return () => {
      live = false;
    };
  }, []);
  const phoneOn = phoneTabOn(methods);

  // مهلة إعادة الإرسال: لا يُغرَق البريد ولا يُستنفد حدّ الرسائل.
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  /* ── البصمة: الملاءمة والذاكرة ──
   * على الخادم لا شيء؛ في العميل تُحسب مرّة. `known` يعني أنّ هذا الجهاز
   * سجّل بصمةً أو دخل بها من قبل، فتُقدَّم البصمة أوّل الطرق. */
  const [caps, setCaps] = useState<PasskeyCapabilities>({
    supported: false,
    platform: false,
    conditional: false,
  });
  const [known, setKnown] = useState(false);
  const [serverOff, setServerOff] = useState(false);
  const [ceremony, setCeremony] = useState(false);
  useEffect(() => {
    let live = true;
    void passkeyCapabilities().then((c) => live && setCaps(c));
    setKnown(deviceHasPasskey());
    setServerOff(passkeyServerDisabled());
    return () => {
      live = false;
    };
  }, []);
  // جوجل والبصمة يظهران حين يفعّلهما الخادم فعلاً، لا قبل: زرٌّ لا يعمل يُفهم عطلاً.
  const googleOn = methods?.google === true;
  const canPasskey = caps.supported && !serverOff && methods?.passkey === true;

  /* ── الإكمال التلقائي (Conditional UI) ──
   * حين يلمس الزائر حقل البريد يعرض المتصفّح بصماته فوق لوحة المفاتيح،
   * فيدخل دون أن يكتب شيئاً. يُلغى عند مغادرة الخطوة أو فتح النافذة الصريحة. */
  const autofill = useRef<AbortController | null>(null);
  const stopAutofill = () => {
    autofill.current?.abort();
    autofill.current = null;
  };
  useEffect(() => {
    if (!canPasskey || !caps.conditional || stage.step !== "ask") return;
    const ctl = new AbortController();
    autofill.current = ctl;
    void signInWithPasskey({ mediation: "conditional", signal: ctl.signal }).then((r) => {
      if (ctl.signal.aborted || autofill.current !== ctl) return;
      autofill.current = null;
      if (r.ok) {
        toast.success(t.welcome);
        onDone?.();
      } else if (r.why === "disabled") {
        setServerOff(true);
      }
      // ما عدا ذلك صمت: الإكمال التلقائي عرضٌ لا طلب.
    });
    return stopAutofill;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPasskey, caps.conditional, stage.step]);

  /** بعد الدخول برمزٍ أو كلمة مرور: عرضٌ واحد لإضافة البصمة، إن لم تكن له. */
  async function finish() {
    if (canPasskey && caps.platform && !offerDismissed() && (await listPasskeys()).length === 0) {
      setStage({ step: "offer" });
      return;
    }
    onDone?.();
  }

  function explain(why: PasskeyFailure) {
    switch (why) {
      case "cancelled":
      case "expired":
        return; // ليس خطأً يُعلَن
      case "disabled":
        setServerOff(true);
        return;
      case "none":
        setKnown(false);
        toast.error(t.noPasskey);
        return;
      case "unconfirmed":
        toast.error(t.passkeyUnconfirmed);
        return;
      default:
        toast.error(t.passkeyFail);
    }
  }

  async function passkey() {
    stopAutofill();
    setBusy(true);
    setCeremony(true);
    const r = await signInWithPasskey();
    setCeremony(false);
    setBusy(false);
    if (!r.ok) return explain(r.why);
    toast.success(t.welcome);
    onDone?.();
  }

  async function enrol() {
    setBusy(true);
    setCeremony(true);
    const r = await addPasskey(locale);
    setCeremony(false);
    setBusy(false);
    if (!r.ok) {
      if (r.why === "duplicate") {
        toast.success(t.enrolDuplicate);
        onDone?.();
      } else if (r.why !== "cancelled") {
        toast.error(t.enrolFail);
      }
      return;
    }
    toast.success(t.enrolOk);
    onDone?.();
  }

  const here = () => (typeof window === "undefined" ? "/" : window.location.href);
  const withLang = (href: string, lang: string) => {
    try {
      const u = new URL(href, "https://x.invalid");
      u.searchParams.set("lang", lang);
      return u.origin === "https://x.invalid" ? `${u.pathname}${u.search}${u.hash}` : u.toString();
    } catch {
      return href;
    }
  };

  async function google() {
    stopAutofill();
    setBusy(true);
    // يعود إلى الرابط نفسه — بالدولة والمنطقة المفتوحتين.
    const res = await lovable.auth.signInWithOAuth("google", { redirect_uri: here() });
    setBusy(false);
    if ("error" in res && res.error) toast.error(t.googleFail);
    else if (!("redirected" in res && res.redirected)) onDone?.();
  }

  async function send() {
    const to = value.trim();
    if (!to) return;
    stopAutofill();
    setBusy(true);
    const { error } =
      method === "email"
        ? await supabase.auth.signInWithOtp({
            email: to,
            // لغة المستلم تسافر مع الطلب: في بيانات الحساب الجديد (لمُصرِّف البريد)
            // وفي عنوان العودة (لخطاف رسائل المصادقة، الذي لا يقرأ الحساب).
            options: {
              shouldCreateUser: true,
              emailRedirectTo: withLang(here(), locale),
              data: { locale },
            },
          })
        : await supabase.auth.signInWithOtp({ phone: normalizePhone(to) });
    setBusy(false);
    if (error) {
      toast.error(
        method === "phone" && /provider|sms|phone/i.test(error.message)
          ? t.smsOff
          : /rate|seconds/i.test(error.message)
            ? t.rate
            : t.sendFail,
      );
      return;
    }
    setCode("");
    setWait(45);
    setStage({ step: "code", to: method === "phone" ? normalizePhone(to) : to });
  }

  // طول الرمز من إعداد المصادقة (Supabase Auth): ستّة أرقام للبريد والرسائل النصية.
  // إن تغيّر الطول في الإعداد فليتغيّر هنا معه، وإلا لا يُكتب الرمز كاملاً.
  const codeLength = method === "email" ? EMAIL_OTP_LENGTH : SMS_OTP_LENGTH;

  async function verify(token: string) {
    if (stage.step !== "code" || token.length < codeLength) return;
    setBusy(true);
    const { error } =
      method === "email"
        ? await supabase.auth.verifyOtp({ email: stage.to, token, type: "email" })
        : await supabase.auth.verifyOtp({ phone: stage.to, token, type: "sms" });
    setBusy(false);
    if (error) {
      toast.error(t.badCode);
      setCode("");
      return;
    }
    toast.success(t.welcome);
    await finish();
  }

  async function withPassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: value.trim(), password });
    setBusy(false);
    if (error) {
      toast.error(t.badPassword);
      return;
    }
    await finish();
  }

  return (
    <div className={cn("w-full", className)}>
      <h2 className="text-xl font-bold">{title ?? t.title}</h2>
      {hint && <p className="mt-1 text-sm leading-7 text-muted-foreground">{hint}</p>}

      {stage.step === "offer" ? (
        <div key="offer" className="map-rise mt-5 text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-primary/10 text-primary">
            <Fingerprint className="size-8" strokeWidth={1.5} aria-hidden="true" />
          </span>
          <p className="mt-4 font-bold">{t.offerH}</p>
          <p className="mt-1 text-sm leading-7 text-muted-foreground">{t.offerP}</p>
          <p className="mt-2 text-xs text-muted-foreground">{t.offerDevice(deviceName(locale))}</p>
          <Button
            size="lg"
            className="mt-5 h-11 w-full"
            disabled={busy}
            onClick={() => void enrol()}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Fingerprint aria-hidden="true" />}
            {ceremony ? t.passkeyWait : t.addPasskey}
          </Button>
          <button
            type="button"
            onClick={() => {
              dismissOffer();
              onDone?.();
            }}
            className="mt-3 min-h-11 w-full text-sm text-muted-foreground hover:text-foreground"
          >
            {t.later}
          </button>
        </div>
      ) : stage.step === "code" ? (
        <div key="code" className="map-rise mt-5">
          <p className="text-sm leading-7">
            {t.sentTo}{" "}
            <bdi dir="ltr" className="font-semibold">
              {stage.to}
            </bdi>
            .
          </p>
          <div dir="ltr" className="mt-4 flex justify-center">
            <InputOTP
              maxLength={codeLength}
              value={code}
              onChange={(v) => {
                setCode(v);
                if (v.length === codeLength) void verify(v);
              }}
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label={t.codeLabel}
              disabled={busy}
            >
              <InputOTPGroup>
                {Array.from({ length: codeLength }, (_, i) => (
                  <InputOTPSlot key={i} index={i} className="size-10 text-lg sm:size-11" />
                ))}
              </InputOTPGroup>
            </InputOTP>
          </div>
          <div className="mt-4 flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={() => setStage({ step: "ask" })}
              className="inline-flex min-h-11 items-center gap-1 text-muted-foreground hover:text-foreground"
            >
              <ArrowRight className="size-4 ltr:-scale-x-100" aria-hidden="true" />
              {method === "email" ? t.changeEmail : t.changePhone}
            </button>
            <button
              type="button"
              disabled={wait > 0 || busy}
              onClick={() => void send()}
              className="min-h-11 font-semibold text-primary disabled:text-muted-foreground"
            >
              {wait > 0 ? (
                <>
                  {t.resendIn} <span className="tabular-nums">{wait}</span>
                </>
              ) : (
                t.resend
              )}
            </button>
          </div>
          {busy && (
            <p className="mt-3 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {t.verifying}
            </p>
          )}
        </div>
      ) : stage.step === "password" ? (
        <form key="password" onSubmit={withPassword} className="map-rise mt-5 space-y-3">
          <div>
            <Label htmlFor="ap-email">{t.email}</Label>
            <Input
              id="ap-email"
              type="email"
              dir="ltr"
              autoComplete="email"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="mt-1.5 h-11 text-base"
              required
            />
          </div>
          <div>
            <Label htmlFor="ap-pass">{t.password}</Label>
            <Input
              id="ap-pass"
              type="password"
              dir="ltr"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 h-11 text-base"
              required
            />
          </div>
          <Button type="submit" size="lg" className="h-11 w-full" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {t.signIn}
          </Button>
          <button
            type="button"
            onClick={() => setStage({ step: "ask" })}
            className="w-full text-center text-sm text-muted-foreground hover:text-foreground"
          >
            {t.useCode}
          </button>
        </form>
      ) : (
        // قبل أن تحيا الصفحة لا كتابة ولا إرسال: النموذج الخام يعيد تحميلها وينسى إلى أين كان ذاهباً.
        <fieldset
          key="ask"
          disabled={!ready}
          aria-busy={!ready}
          // a fieldset does not merge its margin with the first line inside it, as the div here did
          className="mt-5 min-w-0 [&>:first-child]:mt-0"
        >
          {/* جهازٌ معروف: البصمة بطلةُ الشاشة، والباقي تحتها.
              جهازٌ جديد: جوجل أوّلاً والبصمة تليه مخطّطةً — لمن يحملها على جهازٍ آخر. */}
          {canPasskey && known && (
            <div className="map-rise mb-5 text-center">
              <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
                <Fingerprint className="size-7" strokeWidth={1.5} aria-hidden="true" />
              </span>
              <p className="mt-3 font-bold">{t.welcomeBackH}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{t.welcomeBackP}</p>
            </div>
          )}
          {canPasskey && known && (
            <Button
              type="button"
              size="lg"
              className="mb-2 h-12 w-full gap-3 text-base"
              disabled={busy}
              onClick={() => void passkey()}
              autoFocus
            >
              {ceremony ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <Fingerprint className="size-5" strokeWidth={1.5} aria-hidden="true" />
              )}
              {ceremony ? t.passkeyWait : t.passkey}
            </Button>
          )}
          {googleOn && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-11 w-full gap-3 bg-card text-base"
              disabled={busy}
              onClick={() => void google()}
            >
              <GoogleMark />
              {t.google}
            </Button>
          )}
          {canPasskey && !known && !simple && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="mt-2 h-11 w-full gap-3 bg-card text-base"
              disabled={busy}
              onClick={() => void passkey()}
            >
              {ceremony ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <Fingerprint className="size-5" strokeWidth={1.5} aria-hidden="true" />
              )}
              {ceremony ? t.passkeyWait : t.passkey}
            </Button>
          )}
          {canPasskey && caps.conditional && !(simple && !known) && (
            <p className="mt-2 text-center text-xs text-muted-foreground">{t.passkeyAutofill}</p>
          )}

          {/* الفاصل «أو برمزٍ يصلك» حين يسبقه طريقٌ آخر فقط */}
          {(googleOn || canPasskey) && (
            <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              {known ? t.otherWays : t.orCode}
              <span className="h-px flex-1 bg-border" />
            </div>
          )}

          {phoneOn && (
            <div
              role="tablist"
              aria-label={t.codeMethod}
              className="flex rounded-xl bg-secondary p-1"
            >
              {(
                [
                  ["email", t.tabEmail, Mail],
                  ["phone", t.tabPhone, Smartphone],
                ] as const
              ).map(([m, label, Icon]) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={method === m}
                  onClick={() => {
                    setMethod(m);
                    setValue("");
                  }}
                  className={cn(
                    "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-[background-color,color,box-shadow] duration-200",
                    method === m
                      ? "bg-card text-foreground shadow-sm dark:bg-foreground/10"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="mt-3 flex flex-col gap-2 sm:flex-row"
          >
            <Input
              key={method}
              type={method === "email" ? "email" : "tel"}
              dir="ltr"
              inputMode={method === "email" ? "email" : "tel"}
              // «webauthn» يفتح اقتراحات البصمة فوق لوحة المفاتيح حين يُدعم الإكمال التلقائي.
              autoComplete={
                method === "email"
                  ? canPasskey && caps.conditional
                    ? "username webauthn"
                    : "email"
                  : "tel"
              }
              placeholder={method === "email" ? "name@example.com" : "+355 69 123 4567"}
              aria-label={method === "email" ? t.email : t.phoneLabel}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="h-11 min-h-11 flex-1 text-base"
              required
            />
            <Button
              type="submit"
              size="lg"
              className="h-11 w-full sm:w-auto"
              // enabled while empty: the browser's own required check explains what is missing
              disabled={busy}
            >
              {!ready ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  {t.loading}
                </>
              ) : busy ? (
                <Loader2 className="animate-spin" />
              ) : (
                t.send
              )}
            </Button>
          </form>
          {method === "phone" && (
            <p className="mt-2 text-xs text-muted-foreground">{t.phoneHint}</p>
          )}

          {PASSWORD_SIGN_IN && !simple && (
            <button
              type="button"
              onClick={() => setStage({ step: "password" })}
              className="mt-3 min-h-11 w-full text-center text-sm text-muted-foreground hover:text-foreground"
            >
              {t.havePassword}
            </button>
          )}
        </fieldset>
      )}
    </div>
  );
}

/** «00355…» و«٠٦٩…» ومسافات ← صيغة E.164 التي يقبلها مزوّد الرسائل. */
export function normalizePhone(raw: string): string {
  const latin = raw.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const digits = latin.replace(/[^\d+]/g, "");
  if (digits.startsWith("00")) return `+${digits.slice(2)}`;
  return digits.startsWith("+") ? digits : `+${digits}`;
}
