import { Link, createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

import { CelebrateMark } from "@/components/kit/Celebrate";
import { DedicationLine } from "@/components/support/DedicationLine";
import { MailStoppedDoor, MailStoppedLine } from "@/components/support/MailStopped";
import { PledgeReceipt } from "@/components/support/PledgeReceipt";
import { FUND_COPY, isFundLevel } from "@/lib/fund-levels";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OwnerLetterhead } from "@/components/brand/OwnerMoments";
import { brandFor, pageTitle } from "@/config/brand";
import { useGivingCopy } from "@/config/giving-tracks";
import { tokenFromHash } from "@/lib/claim-token";
import { forgetClaim, keepClaim, readClaim } from "@/lib/kept-claim";
import { countryName } from "@/lib/countries";
import { formatDate, formatMoney, formatMoneyPaid } from "@/lib/format";
import { claimGuestSupport } from "@/lib/guest-claim.functions";
import {
  cancelGuestMonthly,
  getGuestReceipt,
  sendGuestClaimCode,
  verifyGuestClaimCode,
  type GuestReceipt,
} from "@/lib/guest-checkout.functions";
import { refundSplit, refundStateOf, thanksHeadline } from "@/lib/guest-thanks-state";
import { CLAIM_LINK_VALID_DAYS } from "@/lib/claim-validity";
import { searchUuid } from "@/lib/search-params";
import { copyOf, defineCopy, useCopy, useLocale } from "@/lib/locale";
import { refusalText } from "@/lib/refusal-text";

const HEAD = defineCopy("routes/support.thanks.head", {
  ar: { title: "وصل دعمك" },
  en: { title: "Your support arrived" },
});

const COPY = defineCopy("routes/support.thanks", {
  ar: {
    thanks: "استلمنا دفعتك، جزاك الله خيراً.",
    received: "استلمنا دفعتك.",
    headPending: "نؤكّد دفعتك",
    headNoToken: "إيصال دعمك",
    headPartial: "وصل دعمك، ورُدّ جزءٌ منه",
    headRefunded: "رُدّت دفعتك",
    headReview: "دفعتك قيد المراجعة",
    headCancelled: "لم تكتمل الدفعة",
    refundedPart: "رُدّ منها",
    returningPart: "قيد الردّ إليك",
    keptPart: "يبقى دعماً",
    refundedAll: "رُدّ إليك",
    partialNote: "رددنا جزءاً من دفعتك، وما بقي منها دعمٌ قائم.",
    returningNote: "رددنا جزءاً من دفعتك، ولم يكتمل الردّ بعد.",
    confirming: "نؤكّد دفعتك…",
    once: "لا تدفع مرّةً أخرى. إن خُصم المبلغ فسيظهر هنا.",
    slow: "تأخّر التأكيد. تحقّق مجدّداً بعد قليل، وإن خُصم المبلغ ولم يظهر فراسلنا.",
    checkAgain: "تحقّق مجدّداً",
    contact: "تواصل معنا",
    noToken:
      "يظهر الإيصال هنا برابطه الخاصّ وحده: من نافذة الدفع نفسها، أو من رابط بريد الإيصال إن وصلك.",
    noMail: "لم يصلك البريد؟ تواصل معنا",
    amount: "المبلغ",
    localAmount: "بعملة بلدك",
    place: "الوجهة",
    kind: "نوع الدعم",
    receipt: "رقم الإيصال",
    claimTitle: "احفظ دعمك في حسابك",
    claimStepsLabel: "خطوتان لحفظ دعمك",
    claimSteps: ["أدخل الرمز الذي يصل بريدك", "تمّ: دعمك في حسابك"],
    claimLead: "إيصالاتك، وما يُعتمد من تقارير، وإدارة دعمك في مكان واحد.",
    sendCode: (to: string) => `أرسل رمز الدخول إلى ${to}`,
    noPassword: "لا حاجة لكلمة مرور.",
    later: "لاحقاً",
    laterEmailed: (to: string, days: number) =>
      `أرسلنا إلى ${to} رابطاً خاصّاً بإيصالك؛ افتحه من أيّ متصفّح خلال ${days} يوماً لتربط دعمك.`,
    keepHere: (days: number) =>
      `احفظ رقم الإيصال. ويبقى إيصالك على هذا الجهاز ${days} يوماً، تعود إليه من صفحة «ادعم».`,
    keepOpen: "احفظ رقم الإيصال، ولا تغلق الصفحة قبل التسجيل: متصفّحك لا يحفظ إيصالك بعد إغلاقها.",
    signInTitle: (to: string) => `لـ${to} حسابٌ على المنصّة.`,
    signInLead: "ادخل إلى حسابك كالمعتاد، ثم تعود هنا لتربط دعمك.",
    signIn: "ادخل إلى حسابي",
    needsReview:
      "نراجع هذه الدفعة لأنها لا تطابق ما بدأته. احتفظ برقم إيصالك، وراسلنا من صفحة التواصل إن أردت.",
    codeLabel: "الرمز الذي وصلك",
    codeSent: (to: string) => `أرسلنا رمزاً إلى ${to}.`,
    verify: "تحقّق واربط دعمي",
    resend: "أرسل الرمز مرّة أخرى",
    linkMine: "اربط هذا الدعم بحسابي",
    linkCross: "اربطه بحسابي الحاليّ",
    linked: "ربطنا دعمك بحسابك.",
    toImpact: "شاهد أثرك",
    alreadyLinked: "رُبط هذا الدعم بحساب.",
    mine: "حُفظ دعمك في حسابك. ما يُسجَّل من تجهيزه وتسليمه يظهر في «أثري».",
    refunded: "رُدّت هذه الدفعة.",
    cancelled: "لم تكتمل هذه الدفعة.",
    disputed: "هذه الدفعة قيد المراجعة لدى مزوّد الدفع.",
    failed: "تعذّر ذلك. حاول بعد قليل.",
    another: "دعمٌ آخر",
    monthlyKind: "كفالة طفل شهرية",
    reserved: (place: string) =>
      `الطفل الذي اخترته في ${place} محجوزٌ لك. لن نحصّل الشهر الثاني قبل أن تسجّل.`,
    deadline: (date: string) => `سجّل قبل ${date} ليبقى الحجز وتستمرّ الكفالة.`,
    monthlyClaimTitle: "سجّل الآن لتتعرّف على من تكفله وتتابع كفالته",
    monthlyReview:
      "لم يعد هذا الطفل متاحاً حين وصلت دفعتك، ولم نحصّل منك شيئاً بعدها. فريقنا يراجع دفعتك يدوياً، ويمكنك أن تطلب منه استرداداً كاملاً.",
    paidTwice:
      "دفعت لهذا الطفل من قبل بهذا البريد، ومكانه محفوظٌ لك. لم نحصّل منك شيئاً بعد هذه الدفعة الثانية، وفريقنا يراجعها يدوياً، ويمكنك أن تطلب منه استردادها كاملة.",
    cancelMonthly: "ألغِ الكفالة الشهرية",
    cancelConfirm: "تأكيد الإلغاء",
    cancelNote: "يبقى الشهر الأوّل دعماً لبلد الطفل، ولا نحصّل بعده شيئاً.",
    cancelledMonthly:
      "ألغينا الكفالة الشهرية. يبقى الشهر الأوّل دعماً لبلد الطفل، ولن نحصّل شيئاً بعده.",
    linkedChild: "ربطنا الكفالة بحسابك. تجد الطفل الآن في حسابك.",
    linkedResume:
      "ربطنا الكفالة بحسابك. خصمها الشهري متوقّف، ولن نحصّل شيئاً دون موافقتك. الطفل محفوظ لك إلى موعدٍ تجده في «أثري»، ومنه تتابع الكفالة.",
    linkedGeneral:
      "انتهى الحجز قبل التسجيل، فربطنا دفعتك دعماً لبلد الطفل. يمكنك اختيار طفلٍ تكفله من حسابك.",
  },
  en: {
    thanks: "We received your payment. Thank you.",
    received: "We received your payment.",
    headPending: "Confirming your payment",
    headNoToken: "Your support receipt",
    headPartial: "Your support arrived, and part of it was refunded",
    headRefunded: "Your payment was refunded",
    headReview: "Your payment is under review",
    headCancelled: "The payment wasn't completed",
    refundedPart: "Refunded",
    returningPart: "Still being returned to you",
    keptPart: "Kept as support",
    refundedAll: "Refunded to you",
    partialNote: "We refunded part of your payment, and the rest stays as active support.",
    returningNote: "We refunded part of your payment, and the refund is not complete yet.",
    confirming: "Confirming your payment…",
    once: "Do not pay again. If the amount was charged, it will show here.",
    slow: "The confirmation is late. Check again shortly, and if the amount was charged and does not show, write to us.",
    checkAgain: "Check again",
    contact: "Contact us",
    noToken:
      "This receipt shows only with its private link: from the checkout tab itself, or from the receipt email link if one arrived.",
    noMail: "No email arrived? Contact us",
    amount: "Amount",
    localAmount: "In your currency",
    place: "Destination",
    kind: "Kind of support",
    receipt: "Receipt number",
    claimTitle: "Save your support to your account",
    claimStepsLabel: "Two steps to save your support",
    claimSteps: ["Enter the code sent to your email", "Done: your support is in your account"],
    claimLead:
      "Your receipts, the reports that get approved, and managing your support in one place.",
    sendCode: (to: string) => `Send a sign-in code to ${to}`,
    noPassword: "No password needed.",
    later: "Later",
    laterEmailed: (to: string, days: number) =>
      `We sent a private link to your receipt to ${to}. Open it in any browser within ${days} days to link your support.`,
    keepHere: (days: number) =>
      `Keep the receipt number. Your receipt stays on this device for ${days} days; return to it from the “Support” page.`,
    keepOpen:
      "Keep the receipt number, and don't close this page before you sign up: your browser will not keep the receipt after that.",
    signInTitle: (to: string) => `${to} already has an account on the platform.`,
    signInLead: "Sign in to your account as usual, then come back here to link your support.",
    signIn: "Sign in to my account",
    needsReview:
      "We're reviewing this payment because it doesn't match what you started. Keep your receipt number, and write to us from the contact page if you wish.",
    codeLabel: "The code you received",
    codeSent: (to: string) => `We sent a code to ${to}.`,
    verify: "Verify and link my support",
    resend: "Send the code again",
    linkMine: "Link this support to my account",
    linkCross: "Link it to my current account",
    linked: "Your support is linked to your account.",
    toImpact: "See your impact",
    alreadyLinked: "This support is linked to an account.",
    mine: "Your support is saved in your account. What is recorded of its preparation and delivery shows in “My impact”.",
    refunded: "This payment was refunded.",
    cancelled: "This payment wasn't completed.",
    disputed: "This payment is under review with the payment provider.",
    failed: "That didn't work. Try again shortly.",
    another: "Support again",
    monthlyKind: "Monthly child sponsorship",
    reserved: (place: string) =>
      `The child you chose in ${place} is reserved for you. We will not charge the second month until you sign up.`,
    deadline: (date: string) =>
      `Sign up before ${date} to keep the reservation and the sponsorship.`,
    monthlyClaimTitle: "Sign up now to meet who you sponsor and follow the sponsorship",
    monthlyReview:
      "This child was no longer available when your payment arrived, and nothing more was charged. Our team is reviewing your payment by hand, and you can ask it for a full refund.",
    paidTwice:
      "You had already paid for this child with this email, and the child is still kept for you. Nothing was charged after this second payment. Our team is reviewing it by hand, and you can ask it for a full refund.",
    cancelMonthly: "Cancel the monthly sponsorship",
    cancelConfirm: "Confirm cancellation",
    cancelNote:
      "The first month stays as support for the child's country, and nothing is charged after it.",
    cancelledMonthly:
      "We cancelled the monthly sponsorship. The first month stays as support for the child's country, and nothing is charged after it.",
    linkedChild: "Your sponsorship is linked to your account. You can now meet the child there.",
    linkedResume:
      "Your sponsorship is linked to your account. Its monthly charge is stopped, and we will charge nothing without your consent. The child is kept for you until a date shown in My impact, where you can continue the sponsorship.",
    linkedGeneral:
      "The reservation ended before you signed up, so your payment is linked as support for the child's country. You can choose a child to sponsor from your account.",
  },
});

export const Route = createFileRoute("/support_/thanks")({
  validateSearch: (raw: Record<string, unknown>): { g?: string } => {
    const g = searchUuid(raw["g"]);
    return g ? { g } : {};
  },
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(HEAD, l).title, false, l) },
        { name: "robots", content: "noindex" },
        // the claim token lives in the fragment; nothing from this page leaks via Referer
        { name: "referrer", content: "no-referrer" },
      ],
    };
  },
  component: GuestThanks,
});

const POLL_MS = 3000;
const POLL_LIMIT_MS = 60_000;

function readToken(guestId: string): string | null {
  const fromHash = tokenFromHash(window.location.hash);
  // the token leaves the address bar as soon as it is read
  if (window.location.hash) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
  return fromHash ?? readClaim(guestId);
}

// الربط ببريدٍ مختلف: لوحته ودوالّها تُحمَّل عند الطلب وحده.
const CrossClaimPanel = lazy(() =>
  import("@/components/support/CrossClaimPanel").then((m) => ({ default: m.CrossClaimPanel })),
);

/**
 * صفحة الشكر للدفع بلا حساب. الدفع لا يُعدّ مكتملاً بالعودة إلى هنا بل
 * بإشعار المزوّد، فإن سبقته الصفحة انتظرت دقيقةً تسأل. وما يُعرض: المبلغ
 * والوجهة ورقم الإيصال، بلا اسم طفلٍ ولا بريدٍ كامل. ومن دفع من حسابه تصل دفعته مربوطةً
 * به (`by_account`): إيصالٌ و«شاهد أثرك»، بلا مطالبة ولا تسجيل.
 */
function GuestThanks() {
  const { g: guestId } = Route.useSearch();
  const t = useCopy(COPY);
  const locale = useLocale();
  const g = useGivingCopy();
  const [signedIn, setSignedIn] = useState(false);
  const fetchReceipt = useServerFn(getGuestReceipt);
  const sendCode = useServerFn(sendGuestClaimCode);
  const verifyCode = useServerFn(verifyGuestClaimCode);
  const claim = useServerFn(claimGuestSupport);
  const cancelMonthly = useServerFn(cancelGuestMonthly);
  const [linkedCode, setLinkedCode] = useState<string>("claimed");
  const [mismatch, setMismatch] = useState(false);
  const [cross, setCross] = useState(false);
  const [cancelStage, setCancelStage] = useState<"idle" | "confirm" | "done">("idle");

  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [receipt, setReceipt] = useState<GuestReceipt | null>(null);
  const [slow, setSlow] = useState(false);
  /** بقي الرمز على الجهاز بعد إغلاق الصفحة؛ والتخزين المحجوب يجعله لهذا التبويب وحده */
  const [kept, setKept] = useState(true);
  const [stage, setStage] = useState<"offer" | "code" | "later" | "linked" | "signin">("offer");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(Date.now());
  /** إعادة الفحص من الصفحة نفسها: التحديث قد يُضيع رمزاً وصل في الـfragment حين يُحجب التخزين. */
  const [round, setRound] = useState(0);
  const alertRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const mine = guestId ? readToken(guestId) : null;
    setToken(mine);
    if (guestId && mine) setKept(keepClaim(guestId, mine));
    // the auth client loads on demand: this page stays off the shared entry's graph
    void import("@/integrations/supabase/client")
      .then(({ supabase }) => supabase.auth.getSession())
      .then(({ data }) => setSignedIn(Boolean(data.session)))
      .catch(() => setSignedIn(false));
  }, [guestId]);

  const load = useCallback(async () => {
    if (!guestId || !token) return null;
    const res = await fetchReceipt({ data: { guestId, token } }).catch(() => null);
    const next = res?.ok ? res.receipt : null;
    // أجاب الخادم بأنّ الرمز لا إيصال له: لا «نؤكّد دفعتك» إلى الأبد
    if (res?.ok && !next) {
      forgetClaim(guestId);
      setToken(null);
      return null;
    }
    // انقطاعٌ عابر لا يمحو ما على الشاشة
    if (next) setReceipt(next);
    return next;
  }, [guestId, token, fetchReceipt]);

  useEffect(() => {
    if (!token) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;
    const tick = async () => {
      const r = await load();
      if (!alive) return;
      if (r?.status === "pending_payment" || !r) {
        if (Date.now() - started.current < POLL_LIMIT_MS) timer = setTimeout(tick, POLL_MS);
        else setSlow(true);
      }
    };
    void tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [token, load, round]);

  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);

  async function run(step: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await step();
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  const linkNow = () =>
    run(async () => {
      if (!token || !guestId) return;
      const res = await claim({ data: { token } });
      if (!res.ok) {
        if (res.code === "email_mismatch") setMismatch(true);
        return setError((await refusalText(res, locale)) ?? t.failed);
      }
      forgetClaim(guestId);
      setLinkedCode(res.code);
      setStage("linked");
      void load();
    });

  const requestCode = () =>
    run(async () => {
      if (!token) return;
      const res = await sendCode({ data: { token } });
      if (!res.ok && res.code === "sign_in_required") return setStage("signin");
      if (!res.ok) return setError((await refusalText(res, locale)) ?? t.failed);
      setStage("code");
    });

  const verifyAndLink = () =>
    run(async () => {
      if (!token || !guestId) return;
      const res = await verifyCode({ data: { token, code: code.trim() } });
      if (!res.ok && res.code === "sign_in_required") return setStage("signin");
      if (!res.ok) return setError((await refusalText(res, locale)) ?? t.failed);
      const { supabase } = await import("@/integrations/supabase/client");
      const { error: sessionError } = await supabase.auth.setSession(res.session);
      if (sessionError) return setError(t.failed);
      const linked = await claim({ data: { token } });
      if (!linked.ok) return setError((await refusalText(linked, locale)) ?? t.failed);
      forgetClaim(guestId);
      setLinkedCode(linked.code);
      setStage("linked");
      void load();
    });

  const confirmCancel = () =>
    run(async () => {
      if (!token || !guestId) return;
      const res = await cancelMonthly({ data: { guestId, token } });
      if (!res.ok) return setError(t.failed);
      setCancelStage("done");
      void load();
    });

  const fc = copyOf(FUND_COPY, locale);
  const monthly = receipt?.kind === "child_monthly";
  const hint = receipt?.email_hint ?? "";
  const pending = token && (!receipt || receipt.status === "pending_payment");
  const headline = thanksHeadline(token, receipt);
  const refund = receipt ? refundStateOf(receipt) : "none";
  const refunded = Number(receipt?.refunded_amount ?? 0);
  const split = receipt && refund === "partial" ? refundSplit(receipt) : null;
  // سطر الندوة يحمل الدعاء برقم الإيصال: حين يُكتب لا يسبقه العنوان إليه.
  const trust =
    headline === "paid" && receipt?.receipt_no
      ? brandFor(locale).ownerTrustLine(receipt.receipt_no)
      : null;
  const title = {
    no_token: t.headNoToken,
    pending: t.headPending,
    paid: trust ? t.received : t.thanks,
    claimed: t.thanks,
    partially_refunded: t.headPartial,
    refunded: t.headRefunded,
    needs_review: t.headReview,
    disputed: t.headReview,
    cancelled: t.headCancelled,
  }[headline];
  const celebrate = headline === "paid" || headline === "claimed";

  return (
    <main id="main" className="mx-auto max-w-md px-4 py-10">
      {/* the owner's letterhead; its trust line only for a confirmed payment (thanksHeadline "paid") */}
      <OwnerLetterhead trust={trust}>
        {celebrate && <CelebrateMark className="mx-auto size-12" />}
        <h1
          className={`text-h1 mt-3 font-bold text-balance ${celebrate ? "celebrate-text text-primary" : ""}`}
          data-thanks-headline={headline}
        >
          {title}
        </h1>
      </OwnerLetterhead>

      {token === null && (
        <div className="mt-4 text-center text-sm leading-7 text-muted-foreground">
          <p>{t.noToken}</p>
          <Link
            to="/contact"
            search={{ about: "payment" }}
            data-thanks-no-mail
            className="mt-2 inline-flex min-h-11 items-center px-2 font-semibold text-primary underline underline-offset-4"
          >
            {t.noMail}
          </Link>
        </div>
      )}

      {pending && (
        <div role="status" className="mt-6 text-center text-sm leading-7 text-muted-foreground">
          {receipt && (
            <p className="text-h3 font-bold text-foreground tabular-nums" data-pending-amount>
              {formatMoney(receipt.amount, receipt.currency, locale)}
            </p>
          )}
          <p className="mb-2 font-semibold text-foreground" data-pay-once>
            {t.once}
          </p>
          {slow ? (
            <>
              <p>{t.slow}</p>
              <Button asChild variant="link" className="mt-1 min-h-11">
                <Link to="/contact" search={{ about: "payment" }}>
                  {t.contact}
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="mt-1 min-h-11"
                data-thanks-check-again
                onClick={() => {
                  started.current = Date.now();
                  setSlow(false);
                  setRound((r) => r + 1);
                }}
              >
                {t.checkAgain}
              </Button>
            </>
          ) : (
            <p className="inline-flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {t.confirming}
            </p>
          )}
        </div>
      )}

      {receipt && receipt.status !== "pending_payment" && (
        <PledgeReceipt
          className="mt-6"
          rows={[
            [t.amount, formatMoney(receipt.amount, receipt.currency, locale)],
            ...(receipt.displayLine
              ? [
                  [
                    t.localAmount,
                    locale === "ar" ? receipt.displayLine.ar : receipt.displayLine.en,
                  ] as [string, string],
                ]
              : []),
            [t.place, countryName(receipt.country, locale)],
            ...(isFundLevel(receipt.fund_level)
              ? [[fc.levelTitle, fc.level[receipt.fund_level]] as [string, string]]
              : []),
            [
              t.kind,
              receipt.support_kind === "sponsorship"
                ? t.monthlyKind
                : g.tracks[receipt.support_kind].name,
            ],
            ...(split
              ? (
                  [
                    [t.refundedPart, split.back],
                    [t.returningPart, split.returning],
                    [t.keptPart, split.kept],
                  ] as const
                )
                  .filter(([, amount]) => amount > 0)
                  .map(
                    ([label, amount]) =>
                      [label, formatMoneyPaid(amount, receipt.currency, locale)] as [
                        string,
                        string,
                      ],
                  )
              : refund === "full"
                ? [
                    [
                      t.refundedAll,
                      formatMoney(refunded || receipt.amount, receipt.currency, locale),
                    ] as [string, string],
                  ]
                : []),
            ...(receipt.receipt_no ? [[t.receipt, receipt.receipt_no] as [string, string]] : []),
          ]}
          at={receipt.paid_at ? new Date(receipt.paid_at) : null}
        />
      )}

      {receipt?.mail_stopped && <MailStoppedLine to={receipt.email_hint} />}
      {/* no email carries the link now: this device is the only way back to the receipt */}
      {receipt?.claimable && !receipt.receipt_emailed && stage !== "linked" && (
        <p
          className="mt-3 text-center text-small leading-7 font-semibold text-foreground"
          data-keep-receipt
        >
          {kept ? t.keepHere(CLAIM_LINK_VALID_DAYS) : t.keepOpen}
        </p>
      )}

      {/* only while the gift stands: never beside a refund in full, a review or a dispute */}
      {(celebrate || headline === "partially_refunded") && (
        <DedicationLine
          relation={receipt?.dedication}
          className="mt-4 text-center text-muted-foreground"
        />
      )}
      {refund === "full" && <StatusLine text={t.refunded} />}
      {split && split.returning + split.kept > 0 && (
        <StatusLine text={split.returning > 0 ? t.returningNote : t.partialNote} />
      )}
      {receipt?.status === "cancelled" && <StatusLine text={t.cancelled} />}
      {receipt?.status === "disputed" && <StatusLine text={t.disputed} />}
      {receipt?.status === "needs_review" && (
        <StatusLine
          text={!monthly ? t.needsReview : receipt.paid_twice ? t.paidTwice : t.monthlyReview}
        />
      )}
      {monthly && receipt?.reserved && stage !== "linked" && cancelStage !== "done" && (
        <div className="mt-4 rounded-xl border bg-card p-4 text-sm leading-7" data-guest-reserved>
          <p className="font-bold">{t.reserved(countryName(receipt.country, locale))}</p>
          {receipt.claim_deadline && (
            <p className="text-muted-foreground">
              {t.deadline(formatDate(receipt.claim_deadline, locale, "long"))}
            </p>
          )}
        </div>
      )}
      {cancelStage === "done" && <StatusLine text={t.cancelledMonthly} />}
      {/* paid from an account: the payment linked itself, so there is nothing to claim or explain */}
      {receipt?.status === "claimed" && stage !== "linked" && receipt.by_account && (
        <div className="mt-6 text-center" data-thanks-account>
          <p className="text-sm leading-6 text-muted-foreground">{t.mine}</p>
          <Button asChild size="lg" className="mt-3 w-full">
            <Link to="/dashboard">{t.toImpact}</Link>
          </Button>
        </div>
      )}
      {receipt?.status === "claimed" && stage !== "linked" && !receipt.by_account && (
        <StatusLine text={t.alreadyLinked} />
      )}

      {stage === "linked" && (
        <section className="mt-6 rounded-xl border bg-card p-5 text-center" aria-live="polite">
          <p className="font-bold">
            {linkedCode === "claimed_child"
              ? t.linkedChild
              : linkedCode === "resume_needed"
                ? t.linkedResume
                : linkedCode === "claimed_general"
                  ? t.linkedGeneral
                  : t.linked}
          </p>
          <Button asChild size="lg" className="mt-4 w-full">
            <Link to="/dashboard">{t.toImpact}</Link>
          </Button>
        </section>
      )}

      {receipt?.claimable && stage !== "linked" && stage !== "later" && (
        <section
          aria-labelledby="claim-title"
          className="mt-6 rounded-xl border bg-card p-5"
          data-guest-claim
        >
          <h2 id="claim-title" className="text-h3 font-bold">
            {monthly ? t.monthlyClaimTitle : t.claimTitle}
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{t.claimLead}</p>
          {!signedIn && stage !== "signin" && !receipt.mail_stopped && (
            <ol
              data-claim-steps
              aria-label={t.claimStepsLabel}
              className="mt-4 grid gap-2 sm:grid-cols-2"
            >
              {t.claimSteps.map((label, i) => (
                <li
                  key={label}
                  aria-current={i === 0 ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-3 py-2 text-small",
                    i === 0
                      ? "border-primary font-semibold"
                      : "border-border text-muted-foreground",
                  )}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 font-bold text-primary tabular-nums">
                    {i + 1}
                  </span>
                  {label}
                </li>
              ))}
            </ol>
          )}

          {signedIn ? (
            <Button size="lg" className="mt-4 w-full" disabled={busy} onClick={linkNow}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {t.linkMine}
            </Button>
          ) : null}
          {signedIn && mismatch && token && !cross && !receipt.mail_stopped && (
            <Button
              variant="outline"
              size="lg"
              className="mt-3 w-full"
              disabled={busy}
              onClick={() => {
                setError(null);
                setCross(true);
              }}
            >
              {t.linkCross}
            </Button>
          )}
          {signedIn && cross && token && (
            <Suspense fallback={null}>
              <CrossClaimPanel
                token={token}
                onLinked={(linked) => {
                  if (guestId) forgetClaim(guestId);
                  setLinkedCode(linked);
                  setStage("linked");
                  void load();
                }}
              />
            </Suspense>
          )}
          {signedIn ? null : receipt.mail_stopped ? (
            <MailStoppedDoor guestId={guestId ?? ""} />
          ) : stage === "signin" ? (
            <div className="mt-4 space-y-2">
              <p className="text-sm font-bold leading-6" dir="auto">
                {t.signInTitle(hint)}
              </p>
              <p className="text-sm leading-6 text-muted-foreground">{t.signInLead}</p>
              <Button asChild size="lg" className="w-full">
                <Link to="/auth" search={{ redirect: `/support/thanks?g=${guestId ?? ""}` }}>
                  {t.signIn}
                </Link>
              </Button>
            </div>
          ) : stage === "code" ? (
            <form
              className="mt-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void verifyAndLink();
              }}
            >
              <p className="text-sm leading-6">{t.codeSent(hint)}</p>
              <label htmlFor="claim-code" className="block text-sm font-bold">
                {t.codeLabel}
              </label>
              <Input
                id="claim-code"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6,8}"
                maxLength={8}
                value={code}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "claim-code-error" : undefined}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, ""));
                  setError(null);
                }}
                className="text-center text-lg tracking-widest tabular-nums"
              />
              {error && (
                <p
                  id="claim-code-error"
                  ref={alertRef}
                  role="alert"
                  tabIndex={-1}
                  className="text-sm leading-6 text-destructive outline-none"
                >
                  {error}
                </p>
              )}
              <Button type="submit" size="lg" className="w-full" disabled={busy || code.length < 6}>
                {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {t.verify}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={requestCode}
                disabled={busy}
              >
                {t.resend}
              </Button>
            </form>
          ) : (
            <div className="mt-4 space-y-2">
              <Button
                size="lg"
                className="h-auto min-h-12 w-full whitespace-normal"
                disabled={busy}
                onClick={requestCode}
              >
                {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span dir="auto">{t.sendCode(hint)}</span>
              </Button>
              <p className="text-center text-xs text-muted-foreground">{t.noPassword}</p>
              <Button variant="ghost" className="w-full" onClick={() => setStage("later")}>
                {t.later}
              </Button>
            </div>
          )}
        </section>
      )}

      {monthly &&
        receipt?.cancellable &&
        !pending &&
        stage !== "linked" &&
        cancelStage !== "done" && (
          <div className="mt-4 text-center">
            {cancelStage === "confirm" ? (
              <div className="space-y-2">
                <p className="text-sm leading-6 text-muted-foreground">{t.cancelNote}</p>
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={busy}
                  onClick={confirmCancel}
                >
                  {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  {t.cancelConfirm}
                </Button>
              </div>
            ) : (
              <Button variant="ghost" className="w-full" onClick={() => setCancelStage("confirm")}>
                {t.cancelMonthly}
              </Button>
            )}
          </div>
        )}

      {stage === "later" && receipt?.receipt_emailed && (
        <p className="mt-6 text-center text-sm leading-6 text-muted-foreground" dir="auto">
          {t.laterEmailed(hint, CLAIM_LINK_VALID_DAYS)}
        </p>
      )}

      {/* رفضُ الرمز يُكتب تحت حقله؛ وغيره هنا */}
      {error && !(stage === "code" && receipt?.claimable && !signedIn) && (
        <p
          ref={alertRef}
          role="alert"
          tabIndex={-1}
          className="mt-4 text-center text-sm text-destructive outline-none"
        >
          {error}
        </p>
      )}

      {/* ما لم تُؤكَّد الدفعة لا يُعرض طريقٌ إلى دفعةٍ ثانية */}
      {!pending && (
        <div className="mt-6 text-center">
          <Link
            to="/support"
            className="inline-flex min-h-11 items-center text-sm font-bold text-primary underline-offset-4 hover:underline"
          >
            {t.another}
          </Link>
        </div>
      )}
    </main>
  );
}

function StatusLine({ text }: { text: string }) {
  return <p className="mt-4 text-center text-sm leading-6 text-muted-foreground">{text}</p>;
}
