import { DemoCode } from "@/components/DemoCode";
import { isDemoCode } from "@/lib/demo-label";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useState } from "react";
import { toast } from "sonner";
import { Clock, FileText, Printer, ShieldCheck } from "lucide-react";

import { MuralImage, registerFor } from "@/components/brand/MuralImage";
import { MomentCard } from "@/components/kit/MomentCard";
import { Name } from "@/components/kit/Name";
import { FileArrival } from "@/components/motion/FileArrival";
import { usePublicVerification } from "@/components/orphans/public-verification";
import { VerificationBadge } from "@/components/orphans/VerificationBadge";
import { OrphanProfilePanel } from "@/components/profile/OrphanProfilePanel";
import { ChildExitNote } from "@/components/sponsorship/ChildExitNote";
import { ChildUpdates } from "@/components/sponsorship/ChildUpdates";
import { usePastDue } from "@/components/sponsorship/giving-state";
import { useLedger } from "@/components/sponsorship/ledger-query";
import { ManageSponsorshipLink } from "@/components/sponsorship/ManageSponsorshipLink";
import { QualificationJourney } from "@/components/sponsorship/QualificationJourney";
import { JustResumed } from "@/components/sponsorship/JustResumed";
import { ContactLine } from "@/components/support/ContactLine";
import { GiftDedication } from "@/components/support/GiftDedication";
import { endingOn, useStateWords } from "@/components/sponsorship/state-words";
import { pausedOpenly, useStatusLabel } from "@/components/sponsorship/status-copy";
import { SponsorshipJourney } from "@/components/sponsorship/SponsorshipJourney";
import { SponsorshipStory } from "@/components/sponsorship/SponsorshipStory";
import { PastDueNotice } from "@/components/sponsorship/UpdateCardButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { useDemo } from "@/lib/demo-mode";
import { formatDate, formatMoney, fundingPercent } from "@/lib/format";
import { listReports } from "@/lib/impact.functions";
import { momentsFor } from "@/lib/moments";
import { tellsTransfer, type SponsorshipLedger } from "@/lib/ledger.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { refusalText } from "@/lib/refusal-text";
import type { PayChoice } from "@/components/payments/PayRoutePanel";
import { startCheckout } from "@/lib/payments.functions";
import {
  getSponsorQualification,
  learnedByMonth,
  type SponsorQualification,
} from "@/lib/scopes.functions";
import { deliveredShare } from "@/lib/sponsor-center";
import { sponsorFileLead } from "@/lib/sponsor-file";
import { listMySponsorships, type MySponsorship } from "@/lib/sponsorships.functions";
import { TRIAL_ENABLED, trialRoute } from "@/lib/trial-gate";
import { cn } from "@/lib/utils";

/** طرق دولة الكافل: تُحمَّل حين تنتظر الكفالة دفعاً وحده. */
const LazyPayRoutePanel = lazy(() =>
  import("@/components/payments/PayRoutePanel").then((m) => ({ default: m.PayRoutePanel })),
);

/** لكفالةٍ موقوفة بلا موعد وحدها */
const ChargeStopNotice = lazy(() =>
  import("@/components/sponsorship/ChargeStop").then((m) => ({ default: m.ChargeStopNotice })),
);

const COPY = defineCopy("components/sponsorship/SponsorshipChildPage", {
  ar: {
    actionsNav: "إجراءات الكفالة",
    loadFailed: "تعذّر تحميل الكفالة.",
    back: "العودة إلى أثري",
    since: (date: string) => `كفالتك منذ ${date}`,
    monthly: (amount: string) => `${amount} شهرياً`,
    once: (amount: string) => `${amount} لمرّة واحدة`,
    file: (code: string) => `ملفّ ${code}`,
    noPhoto: "لم تُعرض الصورة حمايةً لخصوصية الطفل.",
    fullProfile: "الملفّ الكامل وطلب الاطّلاع",
    underReview: "ملفّ الطفل قيد المراجعة لدينا.",
    trustTitle: "ما تعنيه شارة الملف",
    trust: {
      two_sources: "موثّق من مصدرين: طابقت المنصّة بيانات الملف بين الندوة ومكتبها في الدولة.",
      primary_source: "موثّق من الندوة: طابقت المنصّة بيانات الملف مع سجلّ الندوة.",
      under_review: "قيد التحقق: لم تكتمل مراجعة بيانات الملف ومطابقتها بعد.",
    },
    trustNote: "الشارة درجةٌ وشهر فقط، ولا تذكر تفاصيل من الملف.",
    evidence: (delivered: number, paid: number) =>
      `${delivered} من ${paid} من الأشهر المدفوعة أُكِّد وصولها بمستند`,
    evidenceAll: (paid: number) => `الأشهر المدفوعة كلّها (${paid}) أُكِّد وصولها بمستند`,
    evidenceNone: "لم يُدفع شهرٌ بعد.",
    next: (amount: string, date: string) => `الدفعة القادمة ${amount} في ${date}`,
    message: {
      none: "لم ترسل رسالةً بعد",
      pending: "رسالتك قيد المراجعة",
      approved: "وصلت رسالتك الجهة الميدانية",
      rejected: "لم تُعتمد رسالتك، حمايةً للطفل",
    } as Record<SponsorshipLedger["sponsorship"]["message_status"], string>,
    messageLabel: "رسالتك للطفل",
    payFailed: "تعذّر بدء الدفع",
    report: "التقرير السنوي للطباعة",
    statement: "سجلّ التبرّعات",
    childFile: "ملفّ الطفل",
    leadNav: "ملخّص الكفالة",
    leadMoment: "آخر لحظةٍ معتمدة",
    leadMomentOf: (period: string) => `تقرير ${period}`,
    leadMomentNone: "لا تقرير معتمداً بعد. ما يُعتمد يظهر هنا.",
    leadNext: "الدفعة القادمة",
    leadNextNone: "لا موعد للدفعة القادمة.",
    leadStatement: (year: number) => `سجلّ ${year}`,
    leadStatementHint: "كلّ ما دفعته هذه السنة",
  },
  en: {
    actionsNav: "Sponsorship actions",
    loadFailed: "The sponsorship couldn't load.",
    back: "Back to my impact",
    since: (date: string) => `Sponsoring since ${date}`,
    monthly: (amount: string) => `${amount} monthly`,
    once: (amount: string) => `${amount} once`,
    file: (code: string) => `File ${code}`,
    noPhoto: "Photo not shared to protect the child's privacy.",
    fullProfile: "Full profile and access requests",
    underReview: "We are reviewing this child's file.",
    trustTitle: "What the file badge means",
    trust: {
      two_sources:
        "Verified by two sources: the platform matched this file between WAMY and its country office.",
      primary_source: "Verified by WAMY: the platform matched this file against WAMY's record.",
      under_review:
        "Under verification: the review and matching of the file's details is not complete yet.",
    },
    trustNote: "The badge is a level and a month only, with no details from the file.",
    evidence: (delivered: number, paid: number) =>
      `${delivered} of ${paid} paid months confirmed delivered with a document`,
    evidenceAll: (paid: number) => `All ${paid} paid months confirmed delivered with a document`,
    evidenceNone: "No month has been paid yet.",
    next: (amount: string, date: string) => `Next payment ${amount} on ${date}`,
    message: {
      none: "You haven't sent a message yet",
      pending: "Your message is under review",
      approved: "Your message reached the field organization",
      rejected: "Your message was not approved, to protect the child",
    } as Record<SponsorshipLedger["sponsorship"]["message_status"], string>,
    messageLabel: "Your message to the child",
    payFailed: "Couldn't start the payment",
    report: "Printable yearly report",
    statement: "Record of donations",
    childFile: "Child's file",
    leadNav: "Sponsorship summary",
    leadMoment: "Latest approved moment",
    leadMomentOf: (period: string) => `Report for ${period}`,
    leadMomentNone: "No approved report yet. What is approved shows here.",
    leadNext: "Next payment",
    leadNextNone: "No date for a next payment.",
    leadStatement: (year: number) => `Record for ${year}`,
    leadStatementHint: "Everything you paid this year",
  },
});

/**
 * صفحة الطفل للكافل — البيت الواحد لرحلته: الرأس (صورةٌ مأذونة أو رسمٌ بدلها، الاسم،
 * الشارة، منذ متى)، ثم خطّ الرحلة الموحّد، ثم محطّات التأهيل، ثم الملف بأعمدته المأذونة.
 * كلّ قراءةٍ عبر منفذ البيانات، فتعمل الصفحة نفسها في التجربة ببيانات نموذجية.
 * لا يُعرض سبب مراجعةٍ ولا قيمة حقل: الشارة درجةٌ وشهر فقط (`public_verification`).
 */
export function SponsorshipChildPage({ sponsorshipId }: { sponsorshipId: string }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const demo = useDemo();
  // عنوان الصفحة الحقيقيّة في إطارها («كفالتي»)، وصفحة التجربة بلا إطار فيكون اسم الطفل عنوانها.
  const Title = demo ? "h1" : "h2";
  const statusLabel = useStatusLabel();
  const words = useStateWords();
  const { data, isPending } = useLedger(sponsorshipId);
  const l = data?.ledger ?? null;
  const orphanId = l?.orphan.id;

  const fetchQualification = useDataFn("sponsor.qualification", getSponsorQualification);
  const { data: qRaw } = useQuery({
    queryKey: useDataKey(["sponsor-qualification", orphanId]),
    queryFn: () => fetchQualification({ data: { orphanId: orphanId! } }),
    enabled: !!orphanId,
  });
  const fetchReports = useDataFn("impact.reports", listReports);
  const { data: rep } = useQuery({
    queryKey: useDataKey(["reports", orphanId]),
    queryFn: () => fetchReports({ data: { orphanId: orphanId! } }),
    enabled: !!orphanId,
  });
  // الكفالة كما في القائمة: حاجة الطفل وتمويله لشريط العبور (أعمدةٌ عامّة)
  const fetchList = useDataFn("sponsor.manage.list", listMySponsorships);
  const { data: list } = useQuery({
    queryKey: useDataKey(["my-sponsorships"]),
    queryFn: () => fetchList(),
  });
  const s: MySponsorship | undefined = list?.sponsorships.find((x) => x.id === sponsorshipId);
  const { data: verification } = usePublicVerification(orphanId ?? "");

  const pastDueMonth = usePastDue()[sponsorshipId] ?? null;
  const pay = useDataFn("sponsor.pay", startCheckout);
  const [paying, setPaying] = useState(false);
  const [payChoice, setPayChoice] = useState<PayChoice | null>(null);
  const [payPanel, setPayPanel] = useState({ loaded: false, online: false, manual: false });
  async function onPay() {
    // الدفع ينتظر لوحة الطرق، ويرسل الطريقة المعروضة واليدوي صراحةً حين يكون هو المتاح.
    const { checkoutRequest } = await import("@/lib/checkout-route");
    const request = demo ? {} : checkoutRequest({ ...payPanel, choice: payChoice });
    if (!request) return;
    setPaying(true);
    try {
      const res = await pay({
        data: {
          sponsorshipId,
          ...request,
          storedCountry: (await import("@/lib/payer-country")).readStoredPayerCountry(),
        },
      });
      if (!res.ok) return void toast.error((await refusalText(res, locale)) ?? c.payFailed);
      window.location.href = res.checkoutUrl;
    } catch {
      toast.error(c.payFailed);
    } finally {
      setPaying(false);
    }
  }

  if (isPending) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="flex items-center gap-4">
          <Skeleton className="size-20 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-64" />
          </div>
        </div>
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    );
  }
  if (!l) {
    return (
      <div role="alert" className="rounded-2xl border border-border bg-card p-8 text-center">
        <Title className="text-sm font-normal text-muted-foreground">{c.loadFailed}</Title>
        <Button asChild variant="outline" className="mt-3">
          <Link to={demo ? trialRoute("/try/impact") : "/dashboard"}>{c.back}</Link>
        </Button>
      </div>
    );
  }

  const sp = l.sponsorship;
  const qualification = qRaw ? (JSON.parse(qRaw) as SponsorQualification) : undefined;
  const reports = (rep?.reports ?? [])
    .filter((r) => r.status === "approved")
    .map((r) => ({ id: r.id, period: r.period, published_at: r.published_at }));
  const share = deliveredShare(l.totals);
  const told = tellsTransfer(l);
  const lastReceipt = l.months
    .flatMap((m) => m.payments ?? [])
    .filter((p) => p.status === "paid")
    .at(-1)?.invoice_no;
  const ends = s ? endingOn(s) : null;
  const money = formatMoney(sp.amount, sp.currency, locale);
  const percent = s?.orphan ? fundingPercent(s.orphan.monthly_need, s.orphan.funded_monthly) : 0;
  const lead = sponsorFileLead({
    reports,
    type: sp.type,
    status: sp.status,
    nextChargeAt: sp.next_charge_at,
    cancelEffectiveAt: s?.cancel_effective_at ?? null,
  });
  const statementYear = lead.statementYear;
  const moment = momentsFor([l])[0];
  const tile =
    "flex min-h-11 flex-col rounded-2xl bg-card p-4 text-sm leading-7 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]";

  return (
    <div className="space-y-8">
      {/* ما ينتظره يسبق الملفّ: على الجوال كان الزرّ تحت الطيّة */}
      {pastDueMonth && (
        <PastDueNotice
          sponsorshipId={sponsorshipId}
          name={l.orphan.display_name}
          month={pastDueMonth}
        />
      )}

      <JustResumed id={sponsorshipId} name={l.orphan.display_name} />
      {s && pausedOpenly(s) && (
        <Suspense fallback={<Skeleton className="h-28 rounded-2xl" />}>
          <ChargeStopNotice
            sponsorshipId={sponsorshipId}
            name={l.orphan.display_name}
            amount={money}
          />
        </Suspense>
      )}

      {/* wide screens: the child, this month and the short facts stay in view on one side while
          the journey and the updates scroll beside them; smaller screens keep one column */}
      <div
        data-child-columns
        className="space-y-8 lg:grid lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0"
      >
        <div className="space-y-4 lg:sticky lg:top-[calc(var(--header-h,0px)+1.5rem)] ">
          {/* 1. الرأس */}
          <header className="flex flex-col gap-4 sm:flex-row sm:items-center lg:flex-col lg:items-stretch">
            <figure className="shrink-0">
              <MuralImage
                photoUrl={null}
                displayName={l.orphan.display_name}
                register={registerFor("", percent)}
                className="size-20 rounded-2xl bg-secondary"
              />
              <figcaption className="mt-1 max-w-40 text-xs leading-5 text-muted-foreground sm:max-w-24">
                {c.noPhoto}
              </figcaption>
              {!demo && (
                <a
                  className="mt-1 inline-block text-caption font-semibold text-primary underline"
                  href={`/children/${l.orphan.id}/profile`}
                >
                  {c.fullProfile}
                </a>
              )}
            </figure>
            <div className="min-w-0 flex-1">
              <FileArrival
                as={Title}
                sample={demo}
                heading={<Name>{l.orphan.display_name}</Name>}
                seal={(draw) => <VerificationBadge orphanId={l.orphan.id} draw={draw} />}
              >
                {!ends && (
                  <Badge variant={sp.status === "active" ? "default" : "secondary"}>
                    {statusLabel(sp.status)}
                  </Badge>
                )}
              </FileArrival>
              <p className="mt-2 text-sm text-muted-foreground tabular-nums">
                {!ends && <>{sp.type === "monthly" ? c.monthly(money) : c.once(money)} · </>}
                {isDemoCode(l.orphan.code) ? (
                  <DemoCode code={l.orphan.code} />
                ) : (
                  <bdi>{c.file(l.orphan.code)}</bdi>
                )}
                {sp.started_at && <> · {c.since(formatDate(sp.started_at, locale))}</>}
              </p>
              <GiftDedication source="sponsorship" id={sponsorshipId} className="mt-1" />
            </div>
            {/* the one action a sponsor comes back for sits beside the status, not after the timeline */}
            {s && (
              <div className="shrink-0 sm:self-start lg:self-stretch">
                <ManageSponsorshipLink s={s} />
              </div>
            )}
          </header>

          {/* النهاية بخروج الطفل تُقال أوّلاً، قبل أي كلامٍ عن دفعةٍ أو تقرير */}
          {!demo && s?.end_reason === "child_exit" && <ChildExitNote s={s} />}

          {/* this month's answer comes first, before the short facts */}
          {moment && <MomentCard moment={moment} sample={demo} />}
        </div>

        <div className="min-w-0 space-y-8">
          <div className="space-y-4">
            {/* ملفّ الكفالة يبدأ بالطفل: آخر لحظةٍ معتمدة، ثم الدفعة القادمة، ثم السجلّ */}
            <nav aria-label={c.leadNav} className="grid gap-3 sm:grid-cols-3">
              <a href="#child-updates" className={tile}>
                <span className="text-xs text-muted-foreground">{c.leadMoment}</span>
                <span className="font-semibold">
                  {lead.moment ? (
                    <>
                      <bdi>{c.leadMomentOf(lead.moment.period)}</bdi>
                      {lead.moment.published_at && (
                        <span className="block text-xs font-normal text-muted-foreground tabular-nums">
                          {formatDate(lead.moment.published_at, locale)}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="font-normal text-muted-foreground">{c.leadMomentNone}</span>
                  )}
                </span>
              </a>
              <p className={tile}>
                <span className="text-xs text-muted-foreground">{c.leadNext}</span>
                <span className="font-semibold tabular-nums">
                  {lead.next
                    ? c.next(money, formatDate(lead.next, locale))
                    : s && (ends || s.paused_until)
                      ? words(s)
                      : c.leadNextNone}
                </span>
              </p>
              <Link
                className={tile}
                {...(demo
                  ? { to: trialRoute(`/try/statements/${statementYear}`) }
                  : { to: "/statements/$year", params: { year: String(statementYear) } })}
              >
                <span className="text-xs text-muted-foreground">{c.leadStatementHint}</span>
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <FileText className="size-4" aria-hidden="true" />
                  {c.leadStatement(statementYear)}
                </span>
              </Link>
            </nav>

            {verification?.level === "under_review" && (
              <p
                role="status"
                className="flex items-start gap-2 rounded-2xl border border-border bg-card p-4 text-sm leading-7"
              >
                <Clock className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {c.underReview}
              </p>
            )}

            <div className={cn("grid gap-3", told && "sm:grid-cols-2")}>
              {told && (
                <p className="rounded-2xl bg-card p-4 text-sm leading-7 font-semibold tabular-nums shadow-[0_0_0_1px_rgb(0_0_0/0.06)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]">
                  {share.paid === 0
                    ? c.evidenceNone
                    : share.all
                      ? c.evidenceAll(share.paid)
                      : c.evidence(share.delivered, share.paid)}
                </p>
              )}
              <p className="rounded-2xl bg-card p-4 text-sm leading-7 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]">
                <span className="block text-xs text-muted-foreground">{c.messageLabel}</span>
                <span
                  className={cn(
                    "mt-1 inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                    sp.message_status === "approved" && "bg-primary/10 text-primary",
                    sp.message_status === "pending" && "bg-bridge/10 text-bridge-ink",
                    (sp.message_status === "rejected" || sp.message_status === "none") &&
                      "bg-secondary text-foreground",
                  )}
                >
                  {c.message[sp.message_status]}
                </span>
              </p>
            </div>
          </div>
          {s?.status === "pending_payment" && !demo && (
            <Suspense fallback={null}>
              <LazyPayRoutePanel
                audience="account"
                amount={Number(s.amount) || 0}
                currency={s.currency}
                recurring={s.type === "monthly"}
                onMethod={setPayChoice}
                onState={setPayPanel}
              />
            </Suspense>
          )}

          {/* قصة الكفالة: الأحداث بتواريخها في خطٍّ واحد، وتفاصيل كلّ شهرٍ في الرحلة تحتها */}
          <SponsorshipStory ledger={l} reports={reports} />

          {/* 2. خطّ الرحلة الموحّد */}
          <SponsorshipJourney
            folded
            ledger={l}
            reports={reports}
            learned={learnedByMonth(qualification)}
            onPay={sp.status === "pending_payment" ? onPay : undefined}
            paying={paying || (s?.status === "pending_payment" && !demo && !payPanel.loaded)}
            pastDueMonth={pastDueMonth}
          />

          {/* تحديثات الطفل المعتمدة: صورٌ ومقاطع وملاحظات، شهراً شهراً */}
          <div id="child-updates" className="scroll-mt-24">
            <ChildUpdates orphanId={l.orphan.id} />
          </div>

          {/* 3. محطّات التأهيل */}
          <QualificationJourney q={qualification} />

          {/* شرح الشارة بلغةٍ واضحة — في المنصّة وحدها: العيّنة لا تحمل شارةً تُشرح */}
          {!demo && (
            <details className="group rounded-2xl bg-card p-4 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
                {c.trustTitle}
              </summary>
              <ul className="mt-2 space-y-1.5 text-sm leading-7 text-muted-foreground">
                <li>{c.trust.two_sources}</li>
                <li>{c.trust.primary_source}</li>
                <li>{c.trust.under_review}</li>
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">{c.trustNote}</p>
            </details>
          )}

          {/* 4. الملف بأعمدته المأذونة (في المنصّة وحدها: لا ملفّ حقيقيّ في التجربة) */}
          {!demo && (
            <OrphanProfilePanel orphanId={l.orphan.id} orphanName={l.orphan.display_name} />
          )}
        </div>
      </div>

      {/* 5. روابط */}
      <nav aria-label={c.actionsNav} className="flex flex-wrap gap-2 border-t border-border pt-6">
        {(!demo || TRIAL_ENABLED) && (
          <Button asChild variant="outline" className="min-h-11">
            <Link
              {...(demo
                ? {
                    to: trialRoute(`/try/sponsorships/${encodeURIComponent(sponsorshipId)}/report`),
                  }
                : { to: "/sponsorships/$sponsorshipId/report", params: { sponsorshipId } })}
            >
              <Printer className="size-4" aria-hidden="true" />
              {c.report}
            </Link>
          </Button>
        )}
        <Button asChild variant="outline" className="min-h-11">
          <Link
            {...(demo
              ? { to: trialRoute(`/try/statements/${statementYear}`) }
              : { to: "/statements/$year", params: { year: String(statementYear) } })}
          >
            <FileText className="size-4" aria-hidden="true" />
            {c.statement}
          </Link>
        </Button>
        <Button asChild variant="ghost" className="min-h-11">
          <Link
            {...(demo
              ? { to: trialRoute(`/try/${encodeURIComponent(l.orphan.id)}`) }
              : { to: "/orphans/$orphanId", params: { orphanId: l.orphan.id } })}
          >
            {c.childFile}
          </Link>
        </Button>
      </nav>
      {/* الموقوف خصمها تحمل بابها في صندوقها أعلاه */}
      {!(s && pausedOpenly(s)) && <ContactLine receipt={lastReceipt} />}
    </div>
  );
}
