import { codeFont, displayCode, isDemoCode } from "@/lib/demo-label";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Award,
  Banknote,
  Check,
  ChevronDown,
  Copy,
  FileText,
  GraduationCap,
  HandHeart,
  Landmark,
  Loader2,
  TriangleAlert,
} from "lucide-react";

import { hijriLabel, monthLabel } from "@/components/sponsorship/sponsor-format";
import { UpdateCardButton } from "@/components/sponsorship/UpdateCardButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDataFn } from "@/lib/data-port";
import { useDemo } from "@/lib/demo-mode";
import { SampleBadge } from "@/components/impact/SupportImpactParts";
import { formatDate, formatMoneyExact, formatMoneyPaid as formatMoney } from "@/lib/format";
import {
  handedOf,
  refundOf,
  tellsTransfer,
  verifyLedgerReceipt,
  type LedgerMonth,
  type LedgerPayment,
  type SponsorshipLedger,
} from "@/lib/ledger.functions";
import { defineCopy, pluralOf, useCopy, useLocale, type Locale } from "@/lib/locale";
import {
  journeyByMonth,
  packageLine,
  PACKAGE_STEPS,
  stepReached,
  type JourneyEvent,
  type JourneyReport,
  type PackageStep,
} from "@/lib/sponsor-center";
import { VerifiedSeal } from "@/components/brand/VerifiedSeal";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/sponsorship/SponsorshipJourney", {
  ar: {
    title: "رحلة الكفالة",
    lead: "كلّ ما حدث في كفالتك، شهراً بشهر، الأحدث أولاً.",
    leadUntold: "كلّ شهرٍ دفعته بإيصاله، الأحدث أولاً. لا نعرض خبر التحويل هنا بعد.",
    empty: "تبدأ الرحلة مع أوّل دفعة: يظهر هنا كلّ شهرٍ بإيصاله.",
    steps: {
      scheduled: "دُفع",
      transferred: "حُوِّل للجهة الميدانية",
      delivered: "وصل الطفل بمستند",
    } as Record<PackageStep, string>,
    stepState: (n: number, label: string, state: string) => `المحطّة ${n} من 3: ${label}، ${state}`,
    reached: "تمّت",
    waiting: "لم تتمّ بعد",
    monthLine: "محطّات الشهر",
    foldOpen: (n: number) => `الإيصالات والتفاصيل (${n})`,
    foldClose: "إخفاء الإيصالات والتفاصيل",
    showOlder: (n: number) => `عرض الأشهر الأقدم (${n})`,
    hideOlder: "إخفاء الأشهر الأقدم",
    delivered: (date: string) => `وصل ${date} بمستند استلام`,
    waitingFor: {
      scheduled: "لم يُسجَّل دفعه بعد",
      transferred: "دُفع، ولم يُسجَّل تحويله بعد",
      delivered: "حُوِّل، ولم يُسجَّل وصوله بعد",
    } as Record<PackageStep, string>,
    paidOn: (date: string) => `دُفع في ${date}`,
    notPaid: "لم يُدفع هذا الشهر",
    pay: {
      paid: "مدفوع",
      pending: "الدفع قيد التأكيد",
      failed: "تعذّر الدفع",
      refunded: "رُدّ المبلغ",
      disputed: "قيد منازعة",
    } as Record<NonNullable<LedgerMonth["payment_status"]>, string>,
    failedHint: "لم يكتمل دفع هذا الشهر، ولم يُخصم منك شيء عنه.",
    disputedHint: "فُتحت منازعةٌ على هذا الدفع لدى مزوّد الدفع، ويبقى الشهر معلّقاً حتى تُحسم.",
    refundedHint: "رُدّ مبلغ هذا الشهر إليك، فلا يُحسب في سجلّ تبرّعاتك.",
    partBack: (paid: string, back: string) => `دُفع ${paid}، ورُدّ إليك منه ${back}`,
    handed: (sum: string) => `سُلّم للأسرة ${sum}`,
    wholeBack: (paid: string) => `دُفع ${paid}، ورُدّ إليك كلّه`,
    invoiceBack: (back: string) => `رُدّ منها ${back}`,
    payNow: "ادفع الآن",
    invoices: "إيصالات الشهر",
    invoice: "رقم الإيصال",
    providerReceipt: "إيصال المزوّد",
    bankRef: (provider: string) => `رقم المعاملة لدى ${provider}، إن سألك عنه بنكك`,
    provider: "المزوّد",
    copyTx: "نسخ رقم المعاملة",
    copiedTx: "نُسخ رقم المعاملة",
    receipt: "رمز التحقق",
    copyReceipt: "نسخ رمز التحقق",
    copiedReceipt: "نُسخ رمز التحقق",
    verifyOpen: "قارن رمزاً حفظته",
    verifyOpenSample: "قارن رمزاً (محاكاة)",
    receiptHint: "يثبت أن سجلّ هذا الشهر لم يتغيّر. احفظه، وقارنه بما هنا متى شئت.",
    savedReceipt: "الرمز الذي حفظته",
    verify: "تحقّق",
    verifyFailed: "تعذّر التحقّق",
    match: "يطابق، لم يتغيّر شيء",
    noMatch: "لا يطابق: تغيّر شيءٌ في سجلّ هذا الشهر بعد حفظه. راسلنا لتعرف ما تغيّر",
    report: (period: string) => `تقرير ${period} المعتمد`,
    learned: "الجلسات المجتازة هذا الشهر",
    firstDelivered: "أوّل شهرٍ وصل الطفل بمستند",
    anniversary: pluralOf(
      {
        one: "عامٌ مع {1}",
        two: "عامان مع {1}",
        few: "{0} أعوام مع {1}",
        other: "{0} عاماً مع {1}",
      },
      0,
      "ar",
    ),
  },
  en: {
    title: "Sponsorship journey",
    lead: "Everything that happened in your sponsorship, month by month, newest first.",
    leadUntold:
      "Your paid months, each with its receipt, newest first. We don't show transfer news here yet.",
    empty: "The journey starts with the first payment: each month appears here with its receipt.",
    steps: {
      scheduled: "Paid",
      transferred: "Sent to the field organization",
      delivered: "Delivered with a document",
    } as Record<PackageStep, string>,
    stepState: (n: number, label: string, state: string) => `Step ${n} of 3: ${label}, ${state}`,
    reached: "done",
    waiting: "not yet",
    monthLine: "This month's steps",
    foldOpen: (n: number) => `Receipts and details (${n})`,
    foldClose: "Hide receipts and details",
    showOlder: (n: number) => `Show older months (${n})`,
    hideOlder: "Hide older months",
    delivered: (date: string) => `Delivered ${date} with a receipt document`,
    waitingFor: {
      scheduled: "No payment recorded yet",
      transferred: "Paid. No transfer recorded yet",
      delivered: "Sent. No delivery recorded yet",
    } as Record<PackageStep, string>,
    paidOn: (date: string) => `Paid on ${date}`,
    notPaid: "Not paid this month",
    pay: {
      paid: "Paid",
      pending: "Payment being confirmed",
      failed: "Payment failed",
      refunded: "Refunded",
      disputed: "Disputed",
    } as Record<NonNullable<LedgerMonth["payment_status"]>, string>,
    failedHint: "This month's payment did not go through, and nothing was charged for it.",
    disputedHint:
      "A dispute is open on this payment with the payment provider; the month stays on hold until it is settled.",
    refundedHint:
      "This month's amount was refunded to you, so it does not count in your record of donations.",
    partBack: (paid: string, back: string) => `${paid} paid, ${back} of it returned to you`,
    handed: (sum: string) => `${sum} handed to the family`,
    wholeBack: (paid: string) => `${paid} paid, all of it returned to you`,
    invoiceBack: (back: string) => `${back} returned`,
    payNow: "Pay now",
    invoices: "Receipts for the month",
    invoice: "Receipt number",
    providerReceipt: "Provider receipt",
    bankRef: (provider: string) => `Transaction number at ${provider}, if your bank asks for it`,
    provider: "the provider",
    copyTx: "Copy transaction number",
    copiedTx: "Transaction number copied",
    receipt: "Verification code",
    copyReceipt: "Copy the verification code",
    copiedReceipt: "Verification code copied",
    verifyOpen: "Compare a code you saved",
    verifyOpenSample: "Compare a code (simulated)",
    receiptHint:
      "It shows that this month's record has not changed. Keep it, and compare it with this page any time.",
    savedReceipt: "The code you saved",
    verify: "Check",
    verifyFailed: "Couldn't check",
    match: "Matches, nothing has changed",
    noMatch:
      "Doesn't match: something in this month's record changed after you saved it. Write to us to learn what",
    report: (period: string) => `Approved report for ${period}`,
    learned: "Passed this month",
    firstDelivered: "First month delivered to the child with a document",
    anniversary: pluralOf({ one: "{0} year with {1}", other: "{0} years with {1}" }),
  },
});

const STEP_ICONS: Record<PackageStep, typeof Banknote> = {
  scheduled: Banknote,
  transferred: Landmark,
  delivered: HandHeart,
};

/**
 * خطّ الطرد لشهر: مُجدول ← حُوِّل ← وصل، بالنصّ واللون معاً، ويُعلن كلّ محطّةٍ وموضعها.
 * يتبع اتجاه الصفحة (يمين إلى يسار في العربية).
 */
export function PackageSteps({
  m,
  compact = false,
  className,
}: {
  m: LedgerMonth;
  compact?: boolean;
  className?: string;
}) {
  const c = useCopy(COPY);
  const line = packageLine(m);
  return (
    <ol aria-label={c.monthLine} className={cn("flex items-start gap-1", className)}>
      {PACKAGE_STEPS.map((s, i) => {
        const done = stepReached(line, s);
        const Icon = STEP_ICONS[s];
        return (
          <li
            key={s}
            aria-label={c.stepState(i + 1, c.steps[s], done ? c.reached : c.waiting)}
            className="min-w-0 flex-1"
          >
            <span
              aria-hidden="true"
              className={cn("block h-1.5 rounded-full", done ? "bg-primary" : "bg-border")}
            />
            {!compact && (
              <span
                aria-hidden="true"
                className={cn(
                  "mt-1.5 flex items-center gap-1 text-xs leading-5",
                  done ? "font-semibold text-foreground" : "text-muted-foreground",
                )}
              >
                {done && s === "delivered" ? (
                  <VerifiedSeal size="xs" />
                ) : done ? (
                  <Check className="size-3.5 shrink-0 text-primary" strokeWidth={2.5} />
                ) : (
                  <Icon className="size-3.5 shrink-0" strokeWidth={1.5} />
                )}
                <span className="min-w-0">{c.steps[s]}</span>
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * رحلة الكفالة: خطٌّ واحد مجموعٌ بالشهر، الأحدث أولاً، برأس شهرٍ ثابتٍ ميلاديّ وتحته الهجري.
 * فيه الأشهر بمحطّاتها وفواتيرها وإيصالها، والتقارير المعتمدة، وما اجتازه الطفل، والمحطّات.
 * ما لم يحدث بعدُ يُقال كما هو، ولا يُوهَم بإنجاز.
 */
export function SponsorshipJourney({
  ledger,
  reports = [],
  learned = {},
  onPay,
  paying = false,
  pastDueMonth = null,
  folded = false,
  now,
}: {
  ledger: SponsorshipLedger;
  reports?: JourneyReport[];
  /** الجلسات التي اجتازها الطفل في كلّ شهر — من رحلة التأهيل. */
  learned?: Record<string, string[]>;
  /** «ادفع الآن» لكفالةٍ لم تبدأ بعد؛ وما بدأ خصمُه تلقائيّ لا يُدفع من هنا */
  onPay?: (() => void) | undefined;
  paying?: boolean;
  /** الشهر الذي ما زال متعثّراً لدى المزوّد: «حدّث بطاقتك» فيه وحده */
  pastDueMonth?: string | null;
  /**
   * the page tells the events above («قصة الكفالة»), so the months wait behind one button with
   * everything in them. Never folded while something here needs the sponsor: a payment to make,
   * a past due month, or a month that failed, was refunded or is disputed
   */
  folded?: boolean;
  now?: Date;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const groups = journeyByMonth(ledger, reports, learned, now);
  const needsEye =
    !!onPay ||
    !!pastDueMonth ||
    ledger.months.some(
      (m) =>
        !m.upcoming &&
        (m.payment_status === "failed" ||
          m.payment_status === "refunded" ||
          m.payment_status === "disputed" ||
          Number(m.refunded_amount ?? 0) > 0),
    );
  const [foldChosen, setFoldChosen] = useState<boolean | null>(null);
  const open = !folded || groups.length === 0 || (foldChosen ?? needsEye);
  const s = ledger.sponsorship;
  const told = tellsTransfer(ledger);
  const [showOlder, setShowOlder] = useState(false);
  // a link to a month («قصة الكفالة» above) opens the older months on phones, where they are
  // folded, and then lands on that month: a link never points at something hidden
  useEffect(() => {
    const go = () => {
      const id = window.location.hash.slice(1);
      if (!/^m-\d{4}-\d{2}$/.test(id)) return;
      setShowOlder(true);
      setFoldChosen(true);
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    };
    // a second press on the same month link changes no hash, and must still open and land
    const pressed = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="#m-"]');
      if (a) setTimeout(go);
    };
    go();
    window.addEventListener("hashchange", go);
    document.addEventListener("click", pressed);
    return () => {
      window.removeEventListener("hashchange", go);
      document.removeEventListener("click", pressed);
    };
  }, []);

  return (
    <section aria-labelledby="journey-h">
      <h2 id="journey-h" className="text-lg font-bold">
        {c.title}
      </h2>
      <p className="mt-1 text-sm leading-7 text-muted-foreground">{told ? c.lead : c.leadUntold}</p>
      {folded && groups.length > 0 && (
        <Button
          type="button"
          variant="outline"
          className="mt-3 min-h-11 w-full justify-between sm:w-auto sm:justify-center"
          aria-expanded={open}
          aria-controls="journey-months"
          data-journey-fold=""
          onClick={() => setFoldChosen(!open)}
        >
          {open ? c.foldClose : c.foldOpen(groups.length)}
          <ChevronDown
            className={cn(
              "size-4 transition-transform duration-[var(--dur-1)]",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
        </Button>
      )}
      {groups.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          {c.empty}
        </p>
      ) : (
        <div id="journey-months" hidden={!open} className="mt-4 space-y-6">
          {groups.map((g, gi) => (
            <section
              key={g.month}
              id={gi === RECENT ? "journey-older" : undefined}
              className={cn(
                gi >= RECENT && !showOlder && g.month !== pastDueMonth && "max-md:hidden",
              )}
              aria-labelledby={`m-${g.month}`}
            >
              <h3
                id={`m-${g.month}`}
                className="sticky top-0 z-10 -mx-1 flex scroll-mt-24 flex-wrap items-baseline gap-x-2 bg-secondary/80 px-1 py-2 backdrop-blur-sm"
              >
                <span className="font-bold">{monthLabel(g.month, locale)}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {hijriLabel(g.month, locale)}
                </span>
              </h3>
              <ul className="mt-2 space-y-2">
                {sortEvents(g.events).map((e, i) => (
                  <EventRow
                    key={`${e.kind}-${i}`}
                    e={e}
                    ledger={ledger}
                    currency={s.currency}
                    defaultOpen={gi === 0 || g.month === pastDueMonth}
                    onPay={onPay}
                    paying={paying}
                    pastDue={g.month === pastDueMonth}
                    locale={locale}
                  />
                ))}
              </ul>
            </section>
          ))}
          {/* phones keep the recent months and fold the older ones behind one disclosure */}
          {groups.length > RECENT && (
            <Button
              type="button"
              variant="outline"
              className="w-full md:hidden"
              aria-expanded={showOlder}
              aria-controls="journey-older"
              onClick={() => setShowOlder((v) => !v)}
            >
              {showOlder ? c.hideOlder : c.showOlder(groups.length - RECENT)}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/** months shown on phones before the older ones are folded */
const RECENT = 1;

const ORDER: Record<JourneyEvent["kind"], number> = {
  milestone: 0,
  report: 1,
  learned: 2,
  month: 3,
};
const sortEvents = (es: JourneyEvent[]) => [...es].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);

function EventRow({
  e,
  ledger,
  currency,
  defaultOpen,
  onPay,
  paying,
  pastDue,
  locale,
}: {
  e: JourneyEvent;
  ledger: SponsorshipLedger;
  currency: string;
  defaultOpen: boolean;
  onPay: (() => void) | undefined;
  paying: boolean;
  pastDue: boolean;
  locale: Locale;
}) {
  const c = useCopy(COPY);
  if (e.kind === "month")
    return (
      <MonthNode
        m={e.m}
        currency={currency}
        sponsorshipId={ledger.sponsorship.id}
        defaultOpen={defaultOpen}
        onPay={onPay}
        paying={paying}
        pastDue={pastDue}
        told={tellsTransfer(ledger)}
      />
    );
  const card =
    "flex items-start gap-3 rounded-2xl bg-card px-4 py-3 text-sm leading-7 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]";
  if (e.kind === "report")
    return (
      <li className={card}>
        <FileText
          className="mt-1 size-4 shrink-0 text-primary"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span className="min-w-0">
          <span className="block font-semibold">{c.report(e.report.period)}</span>
          {e.report.published_at && (
            <span className="block text-xs text-muted-foreground">
              {formatDate(e.report.published_at, locale)}
            </span>
          )}
        </span>
      </li>
    );
  if (e.kind === "learned")
    return (
      <li className={card}>
        <GraduationCap
          className="mt-1 size-4 shrink-0 text-primary"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span className="min-w-0">
          <span className="block font-semibold">{c.learned}</span>
          <span className="block">{e.titles.join(" · ")}</span>
        </span>
      </li>
    );
  const ms = e.milestone;
  return (
    <li className={cn(card, "bg-primary/6")}>
      <Award
        className="mt-1 size-4 shrink-0 text-bridge-ink"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="font-semibold">
        {ms.kind === "first_delivered" ? (
          c.firstDelivered
        ) : (
          <>{c.anniversary(ms.years, ledger.orphan.display_name)}</>
        )}
      </span>
    </li>
  );
}

function MonthNode({
  m,
  currency,
  sponsorshipId,
  defaultOpen,
  onPay,
  paying,
  pastDue,
  told,
}: {
  m: LedgerMonth;
  currency: string;
  sponsorshipId: string;
  defaultOpen: boolean;
  onPay: (() => void) | undefined;
  paying: boolean;
  pastDue: boolean;
  /** هل يُذكر التحويل والوصول (`tellsTransfer`)؛ وإلا فالشهر «دُفع» بتاريخه وحده */
  told: boolean;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  // حال البطاقة تصل بعد الرسم الأوّل: الشهر المتعثّر يُفتح حين تصل، وما اختاره القارئ يبقى
  const [chosen, setChosen] = useState<boolean | null>(null);
  const line = packageLine(m);
  // شهرٌ لا شيء تحته (لم يُدفع، ولا خبر تحويل يُقال) سطرٌ يُقرأ، لا بابٌ يُفتح على فراغ
  const inside =
    told || !!line.issue || line.refunded || (m.payments?.length ?? 0) > 0 || !!m.receipt;
  const open = inside && (chosen ?? defaultOpen);
  const Head = inside ? "button" : "div";
  const next = PACKAGE_STEPS.find((s) => !stepReached(line, s));
  const status = m.payment_status;
  const back = refundOf(m);
  const handed = handedOf(m)?.map((x) => formatMoneyExact(x.amount, x.currency, locale));
  const paidAt = m.payments?.find((p) => p.status === "paid" && p.paid_at)?.paid_at;
  const plainPaid = !told && !line.issue && !line.refunded && line.reached !== null;
  const summary = plainPaid
    ? paidAt
      ? c.paidOn(formatDate(paidAt, locale))
      : c.pay.paid
    : line.issue
      ? c.pay[line.issue]
      : line.refunded
        ? c.pay.refunded
        : line.reached === "delivered"
          ? c.delivered(m.delivered_at ? formatDate(m.delivered_at, locale) : "")
          : line.reached === null
            ? c.notPaid
            : next
              ? c.waitingFor[next]
              : "";

  return (
    <li className="rounded-2xl bg-card shadow-[0_0_0_1px_rgb(0_0_0/0.06)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]">
      <Head
        {...(inside && {
          type: "button" as const,
          onClick: () => setChosen(!open),
          "aria-expanded": open,
        })}
        className="flex min-h-11 w-full items-center gap-3 px-4 py-3 text-start"
      >
        <span
          aria-hidden="true"
          className={cn(
            "grid size-6 shrink-0 place-items-center rounded-full",
            line.reached === "delivered"
              ? ""
              : line.issue
                ? "bg-destructive text-white"
                : "bg-secondary",
          )}
        >
          {line.reached === "delivered" ? (
            <VerifiedSeal size="sm" className="size-6" />
          ) : line.issue ? (
            <TriangleAlert className="size-3.5" />
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{summary}</span>
          {(Number(m.paid) > 0 || back) && (
            <span
              className="block text-xs text-muted-foreground tabular-nums"
              data-part-back={back ? "" : undefined}
            >
              {handed && c.handed(handed.join(" + "))}
              {handed && back && " · "}
              {!back
                ? !handed && formatMoney(m.paid, currency, locale)
                : line.refunded
                  ? c.wholeBack(formatMoneyExact(back.paid, currency, locale))
                  : c.partBack(
                      formatMoneyExact(back.paid, currency, locale),
                      formatMoneyExact(back.back, currency, locale),
                    )}
            </span>
          )}
        </span>
        {status && !plainPaid && (
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold",
              status === "paid" && "bg-primary/10 text-primary",
              (status === "failed" || status === "disputed") &&
                "bg-destructive/10 text-destructive",
              (status === "pending" || status === "refunded") && "bg-secondary text-foreground",
            )}
          >
            {c.pay[status]}
          </span>
        )}
        {inside && (
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
        )}
      </Head>
      {open && (
        <div className="border-t border-border px-4 pt-4 pb-4">
          {told && <PackageSteps m={m} />}
          {line.issue === "failed" && (
            <div className="mt-4 rounded-xl bg-destructive/8 p-3 text-sm leading-7">
              <p>{c.failedHint}</p>
              {pastDue ? (
                <UpdateCardButton sponsorshipId={sponsorshipId} className="mt-2" />
              ) : (
                onPay && (
                  <Button className="mt-2 min-h-11" onClick={onPay} disabled={paying}>
                    {paying && <Loader2 className="size-4 animate-spin" />}
                    {c.payNow}
                  </Button>
                )
              )}
            </div>
          )}
          {line.issue === "disputed" && (
            <p className="mt-4 rounded-xl bg-destructive/8 p-3 text-sm leading-7">
              {c.disputedHint}
            </p>
          )}
          {line.refunded && (
            <p className="mt-4 rounded-xl bg-secondary/60 p-3 text-sm leading-7">
              {c.refundedHint}
            </p>
          )}
          {(m.payments?.length ?? 0) > 0 && <Invoices payments={m.payments!} told={told} />}
          {m.receipt && (
            <Receipt receipt={m.receipt} month={m.month} sponsorshipId={sponsorshipId} />
          )}
        </div>
      )}
    </li>
  );
}

/** فواتير الشهر برقمنا وتاريخها، ورقم المزوّد مطويٌّ لمن سأله عنه مصرفه. */
function Invoices({ payments, told }: { payments: LedgerPayment[]; told: boolean }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  // في جلسة التجربة تحمل الفاتورة علامة «بيانات نموذجية» داخلها، لا في رأس الصفحة وحده.
  const demo = useDemo();
  return (
    <>
      {demo && <SampleBadge className="mt-4 inline-block" />}
      <ul className="mt-4 space-y-2" aria-label={c.invoices}>
        {payments.map((p) => (
          <li key={p.invoice_no} className="rounded-xl bg-secondary/40 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-xs text-muted-foreground">{c.invoice}</span>
              <bdi
                dir={isDemoCode(p.invoice_no) ? "auto" : "ltr"}
                className={cn(codeFont(p.invoice_no), "font-semibold")}
              >
                {displayCode(p.invoice_no, locale, "receipt")}
              </bdi>
              <span className="tabular-nums">{formatMoney(p.amount, p.currency, locale)}</span>
              {p.paid_at && (
                <span className="text-xs text-muted-foreground">
                  {formatDate(p.paid_at, locale)}
                </span>
              )}
              {(told || p.status !== "paid") && (
                <span
                  className={cn(
                    "text-xs font-semibold",
                    p.status === "paid"
                      ? "text-primary"
                      : p.status === "refunded"
                        ? "text-muted-foreground"
                        : "text-destructive",
                  )}
                >
                  {c.pay[p.status]}
                </span>
              )}
              {p.status === "paid" && refundOf(p) && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {c.invoiceBack(formatMoneyExact(refundOf(p)!.back, p.currency, locale))}
                </span>
              )}
              {p.receipt_url && (
                <a
                  href={p.receipt_url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="ms-auto inline-flex min-h-11 items-center text-xs font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {c.providerReceipt}
                </a>
              )}
            </div>
            {p.provider_payment_id && (
              <details className="text-xs text-muted-foreground" data-bank-ref>
                <summary className="w-fit cursor-pointer py-3.5 leading-4 underline underline-offset-4">
                  {c.bankRef(p.provider === "creem" ? "Creem" : (p.provider ?? c.provider))}
                </summary>
                <div className="flex items-center gap-2">
                  <bdi dir="ltr" className="min-w-0 font-mono break-all text-foreground">
                    {p.provider_payment_id}
                  </bdi>
                  <button
                    type="button"
                    aria-label={c.copyTx}
                    className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-secondary"
                    onClick={async () => {
                      await navigator.clipboard.writeText(p.provider_payment_id!);
                      toast.success(c.copiedTx);
                    }}
                  >
                    <Copy className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </details>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** رمز التحقق من سجلّ الشهر، مطويٌّ: رقم الإيصال فوقه هو ما يحمله الكافل (`sponsor.verifyReceipt`). */
function Receipt({
  receipt,
  month,
  sponsorshipId,
}: {
  receipt: string;
  month: string;
  sponsorshipId: string;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const verify = useDataFn("sponsor.verifyReceipt", verifyLedgerReceipt);
  const demo = useDemo();
  const [checking, setChecking] = useState(false);
  const [input, setInput] = useState("");
  const [result, setResult] = useState<null | boolean>(null);

  return (
    <details className="group mt-2 rounded-xl bg-secondary/40 px-3 group-open:pb-3" data-month-code>
      <summary className="w-fit cursor-pointer py-3.5 text-xs leading-4 text-muted-foreground underline underline-offset-4">
        {c.receipt}
      </summary>
      <div className="flex flex-wrap items-center gap-2">
        {demo && <SampleBadge />}
        <bdi
          dir={isDemoCode(receipt) ? "auto" : "ltr"}
          className={cn(codeFont(receipt), "text-sm font-semibold")}
        >
          {displayCode(receipt, locale, "receipt")}
        </bdi>
        <Button
          size="icon"
          variant="ghost"
          className="size-11"
          aria-label={c.copyReceipt}
          onClick={async () => {
            await navigator.clipboard.writeText(receipt);
            toast.success(c.copiedReceipt);
          }}
        >
          <Copy className="size-3.5" />
        </Button>
        <button
          type="button"
          onClick={() => setChecking((v) => !v)}
          className="ms-auto inline-flex min-h-11 items-center text-xs font-semibold text-primary"
          aria-expanded={checking}
        >
          {demo ? c.verifyOpenSample : c.verifyOpen}
        </button>
      </div>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{c.receiptHint}</p>
      {checking && (
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              const r = await verify({ data: { sponsorshipId, month, receipt: input } });
              setResult(r.ok ? r.match : null);
              if (!r.ok) toast.error(c.verifyFailed);
            } catch {
              toast.error(c.verifyFailed);
            }
          }}
        >
          <Input
            dir="ltr"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setResult(null);
            }}
            placeholder="XXXX-XXXX-XXXX"
            aria-label={c.savedReceipt}
            className="h-11 w-48 font-mono text-base md:text-sm"
          />
          <Button
            type="submit"
            variant="outline"
            className="min-h-11"
            disabled={input.trim().length < 12}
          >
            {c.verify}
          </Button>
          {result !== null && (
            <span
              role="status"
              className={cn("text-sm font-semibold", result ? "text-primary" : "text-destructive")}
            >
              {result ? c.match : c.noMatch}
            </span>
          )}
        </form>
      )}
    </details>
  );
}
