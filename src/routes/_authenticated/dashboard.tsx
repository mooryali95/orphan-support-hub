import { createFileRoute, Link } from "@tanstack/react-router";
import { ContactLine } from "@/components/support/ContactLine";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";

import { GeneralSupportTrack } from "@/components/support/GeneralSupportTrack";
import { GiftDedication } from "@/components/support/GiftDedication";
import { useMyPledgeImpact } from "@/components/support/MyPledgeImpact";
import { SupportKindCards } from "@/components/impact/SupportKindCards";
import { kindSummary } from "@/lib/impact-record";
import { getMyPledges } from "@/lib/support.functions";
import { trialSlots } from "@/lib/trial-slots";
import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { listMySponsorships } from "@/lib/sponsorships.functions";
import { NoSponsorships } from "@/components/sponsorship/NoSponsorships";
import { formatMoneyTotals, riyadhToday, totalsByCurrency } from "@/lib/format";
import { brandFor, pageTitle } from "@/config/brand";
import { copyOf, defineCopy, useCopy, useLocale } from "@/lib/locale";
import { Skeleton } from "@/components/ui/skeleton";
import { MilestonesCard } from "@/components/impact/MilestonesCard";
import { MyEvidence } from "@/components/impact/MyEvidence";
import { MyChildrenNow } from "@/components/impact/MyChildrenNow";
import { MyImpactHero } from "@/components/impact/MyImpactHero";
import { ImpactStatement } from "@/components/impact/ImpactStatement";
import { NextStepBar } from "@/components/impact/NextStepBar";
import { SectionJump } from "@/components/kit/SectionJump";
import { myImpact } from "@/lib/my-impact";

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/_authenticated/dashboard.head", {
  ar: {
    pageTitle: "كفالاتي",
  },
  en: {
    pageTitle: "My sponsorships",
  },
});

const COPY = defineCopy("routes/_authenticated/dashboard", {
  ar: {
    ...COPY_HEAD.ar,
    title: "أثري",
    celebrateTitle: "شكراً لك",
    celebrateText: "حين تتأكّد دفعتك تُسجَّل في كفالتك ومعها إيصالها.",
    celebrateAction: "إلى كفالاتي",
    cancelledLead: "لم يكتمل الدفع، ولم يُخصم شيء.",
    cancelledText: "كفالتك محفوظة تنتظر الدفع في «يحتاج إجراءك» أدناه، وتكملها متى شئت.",
    gotIt: "فهمت",
    another: "اكفل طفلًا آخر",
    first: "اختر طفلًا تكفله",
    tools: {
      journey: "رحلتك",
      followed: "من تتابعهم",
      suggestions: "مقترحون لك",
      lookup: "ابحث عن دفعة",
    },
    jump: {
      label: "أقسام الصفحة",
      children: "هذا الشهر",
      record: "سجلّ الأثر",
      picture: "صورة أثرك",
      support: "دعمٌ آخر",
      fund: "أين ذهب دعمك",
    },
    commitment: (amounts: string) => `التزامك الشهري: ${amounts}`,
    loadFailed: "تعذّر تحميل كفالاتك. هذا خللٌ في التحميل، لا قائمةٌ فارغة.",
    retry: "إعادة المحاولة",
  },
  en: {
    ...COPY_HEAD.en,
    title: "My impact",
    celebrateTitle: "Thank you",
    celebrateText:
      "Once your payment is confirmed, it is recorded in your sponsorship with its receipt.",
    celebrateAction: "Go to my sponsorships",
    cancelledLead: "The payment wasn't completed, and nothing was charged.",
    cancelledText:
      'Your sponsorship is saved and waits for payment under "Needs your action" below. Complete it whenever you like.',
    gotIt: "Got it",
    another: "Sponsor another child",
    first: "Choose a child to sponsor",
    tools: {
      journey: "Your journey",
      followed: "Children you follow",
      suggestions: "Suggested for you",
      lookup: "Find a payment",
    },
    jump: {
      label: "Page sections",
      children: "This month",
      record: "Impact record",
      picture: "Your impact",
      support: "Other support",
      fund: "Where it went",
    },
    commitment: (amounts: string) => `Your monthly commitment: ${amounts}`,
    loadFailed: "Your sponsorships couldn't load. This is a loading problem, not an empty list.",
    retry: "Try again",
  },
});

/** من التجربة إن وُجدت (`@/lib/trial-slots`) */
const ProposalCard = trialSlots?.ProposalCard;

// «أين ذهب دعمك»: المعتمد من صرف دعم الكافل، لكلّ نوع، يُحمَّل كسولاً.
const FundTrail = lazy(() => import("@/components/impact/FundTrail"));

// «يحتاج إجراءك» وزرّ دفعه: لمن له كفالة وحده
const SponsorActions = lazy(() =>
  import("@/components/sponsorship/SponsorActions").then((m) => ({ default: m.SponsorActions })),
);

// أدوات الشريط الختامي تُحمَّل حين تُفتح، والاحتفاء حين يعود من الدفع (ميزانية الصفحات)
const MyJourney = lazy(() =>
  import("@/components/support/MyJourney").then((m) => ({ default: m.MyJourney })),
);
const FollowedChildren = lazy(() =>
  import("@/components/support/FollowedChildren").then((m) => ({ default: m.FollowedChildren })),
);
const SuggestionsPanel = lazy(() =>
  import("@/components/matching/SuggestionsPanel").then((m) => ({ default: m.SuggestionsPanel })),
);
const PaymentLookup = lazy(() =>
  import("@/components/sponsorship/PaymentLookup").then((m) => ({ default: m.PaymentLookup })),
);
const CelebrateOverlay = lazy(() =>
  import("@/components/kit/Celebrate").then((m) => ({ default: m.CelebrateOverlay })),
);

export const Route = createFileRoute("/_authenticated/dashboard")({
  // العودة من الدفع: ?payment=done — تُحتفى مرّةً ثم تُزال من الرابط.
  // والعودة بلا دفع: ?payment=cancelled — يُقال إن الكفالة ما زالت تنتظر، ثم تُزال كذلك.
  validateSearch: (raw: Record<string, unknown>): { payment?: "done" | "cancelled" } => {
    const p = raw["payment"];
    return p === "done" || p === "cancelled" ? { payment: p } : {};
  },
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    const title = pageTitle(copyOf(COPY_HEAD, l).pageTitle, true, l);
    const description = brandFor(l).description;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
        { property: "og:description", content: description },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: DashboardPage,
});

/** لوحة أداةٍ تُحمَّل حين تُفتح */
const tool = (panel: ReactNode) => <Suspense fallback={null}>{panel}</Suspense>;

/**
 * «أثري» — الشاشة الأولى تجيب سؤالي الكافل قبل أيّ مجموع: كيف حال من أكفله، وهل وصل
 * عطائي. فالترتيب: ما يحتاج إجراءك (إن وُجد)، ثم أطفالي ببطاقاتهم وخطّ طرد الشهر، ثم الأثر
 * في بطاقةٍ واحدة، ثم التعهّدات، ثم «المزيد».
 */
function DashboardPage() {
  const { payment } = Route.useSearch();
  const navigate = Route.useNavigate();
  const c = useCopy(COPY);
  const locale = useLocale();
  // the hall reads the very same list with the same key (hall/source.test.ts): one source
  const fetchList = useServerFn(listMySponsorships);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["my-sponsorships"],
    queryFn: () => fetchList(),
  });

  const sponsorships = data?.sponsorships ?? [];
  const listFailed = isError || Boolean(data?.error);
  // بعملة كل كفالة: €40 + €60 لا تُكتب «$ 100»، ولا يُجمع يورو مع دولار.
  const activeTotals = totalsByCurrency(
    sponsorships.filter((s) => s.status === "active" && !s.cancel_effective_at),
  );
  const fallbackCurrency = sponsorships[0]?.currency ?? "EUR";

  const fetchPledges = useServerFn(getMyPledges);
  const { data: pledgeRes } = useQuery({
    queryKey: ["my-pledges"],
    queryFn: () => fetchPledges(),
  });
  const pledgeCount = (pledgeRes?.pledges ?? []).filter((p) => p.status !== "cancelled").length;

  const pending = sponsorships.filter((s) => s.status === "pending_payment");
  const others = sponsorships.filter((s) => s.status !== "pending_payment");
  const ready = !isLoading && !listFailed;
  const impact = myImpact(sponsorships);
  /* qualification and in-kind pledges join the first section, the summary and the record */
  const support = useMyPledgeImpact();
  const kinds = kindSummary({ sponsored: 0, ...support });
  const year = riyadhToday().slice(0, 4);

  return (
    <DashboardShell title={c.title}>
      {payment === "done" && (
        <Suspense fallback={null}>
          <CelebrateOverlay
            title={c.celebrateTitle}
            text={c.celebrateText}
            action={c.celebrateAction}
            onClose={() => void navigate({ search: {}, replace: true, resetScroll: false })}
          />
        </Suspense>
      )}

      {payment === "cancelled" && (
        // عاد من بوابة الدفع بلا إتمام: لا يُترك أمام لوحةٍ صامتة يتساءل هل خُصم شيء.
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-bridge/40 bg-bridge/8 p-4 text-small"
        >
          <p className="min-w-0 flex-1">
            <strong>{c.cancelledLead}</strong> {c.cancelledText}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void navigate({ search: {}, replace: true, resetScroll: false })}
          >
            {c.gotIt}
          </Button>
        </div>
      )}

      {/* ما اختاره في الوضع التجريبي: مقترحٌ من متصفّحه، يؤكّده هو في موضعه الحقيقي. لا يُنشأ عنه شيء. */}
      {ProposalCard && <ProposalCard className="mb-6" />}

      {/* فهرس الصفحة: لمن له كفالة وحده، يظهر مع أقسامه فلا يحجز فراغاً لقائمةٍ فارغة */}
      {ready && others.length > 0 && (
        <SectionJump
          label={c.jump.label}
          className="-mx-4 mb-6"
          items={[
            { id: "children-now", label: c.jump.children },
            { id: "impact-record", label: c.jump.record },
            { id: "my-impact", label: c.jump.picture },
            { id: "general-support", label: c.jump.support },
            { id: "fund-trail", label: c.jump.fund },
          ]}
        />
      )}

      {/* 0. الثقة: ترويسة الكشف وأرقامه من السجلّ، كلّ عملة وحدها */}
      {ready && others.length > 0 && (
        <ImpactStatement
          list={others}
          kinds={kinds}
          className="mb-10"
          statementLink={({ className, children }) => (
            <Link to="/statements/$year" params={{ year }} className={className}>
              {children}
            </Link>
          )}
        />
      )}

      {/* 1. ما يحتاج إجراءك — يغيب كلّه إن لم يكن شيء */}
      {ready && sponsorships.length > 0 && (
        <Suspense fallback={null}>
          <SponsorActions list={sponsorships} />
        </Suspense>
      )}

      {/* 2. القصّة: أطفالك هذا الشهر وسجلّ أثرهم، قائمةٌ واحدة */}
      <div id="sponsorship-cards" className="scroll-mt-24">
        {isLoading ? (
          // هيكلٌ بأبعاد البطاقة (UI-17): لا دوّارة وسط فراغ.
          <div className="grid gap-4 lg:grid-cols-2" aria-hidden="true">
            {Array.from({ length: 2 }, (_, i) => (
              <div key={i} className="flex gap-4 rounded-2xl border border-border bg-card p-5">
                <Skeleton className="size-16 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-2 w-full max-w-sm" />
                </div>
              </div>
            ))}
          </div>
        ) : listFailed ? (
          // تعذّر التحميل لا يشبه القائمة الفارغة أبداً: تنبيهٌ وزرّ إعادة.
          <div
            role="alert"
            className="space-y-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-6 text-center"
          >
            <p className="text-destructive">{c.loadFailed}</p>
            <Button variant="outline" className="min-h-11" onClick={() => void refetch()}>
              {c.retry}
            </Button>
          </div>
        ) : others.length === 0 ? (
          <NoSponsorships pendingOnly={pending.length > 0} />
        ) : (
          <MyChildrenNow
            list={others}
            className="mt-0"
            support={support}
            kindCards={
              support.qualification.length + support.inKind.length > 0 ? (
                <SupportKindCards qualification={support.qualification} inKind={support.inKind} />
              ) : undefined
            }
            below={(_, id) => <GiftDedication source="sponsorship" id={id} className="mt-1 px-1" />}
          />
        )}
      </div>

      {/* 3. الدليل: ما وصل بمستند، ثم صورة الأثر والقاعة */}
      {ready && others.length > 0 && (
        <MyEvidence
          impact={impact}
          sponsorshipIds={others.filter((s) => s.orphan).map((s) => s.id)}
        />
      )}
      {!listFailed && (
        <MyImpactHero
          impact={impact}
          loading={isLoading}
          statement
          hallSearch={{ me: 1, from: "/dashboard" }}
          {...(ready && sponsorships.length > 0
            ? { milestones: <MilestonesCard impact={impact} className="border-0 p-0 sm:p-0" /> }
            : {})}
        />
      )}

      {/* الدعم العام: بابا التأهيل والعيني، وتعهّداته تحتهما */}
      {ready && (
        <GeneralSupportTrack hasPledges={pledgeCount > 0} showImpact={others.length === 0} />
      )}

      {ready && (
        <Suspense fallback={null}>
          <FundTrail className="mt-8" />
        </Suspense>
      )}

      {/* 4. الفعل: شريطٌ ختاميٌّ واحد، وأدوات «المزيد» روابط ثانوية فيه */}
      <NextStepBar
        className="mt-12"
        tools={[
          { id: "journey", label: c.tools.journey, panel: tool(<MyJourney limit={5} />) },
          { id: "followed", label: c.tools.followed, panel: tool(<FollowedChildren />) },
          ...(ready
            ? [{ id: "suggestions", label: c.tools.suggestions, panel: tool(<SuggestionsPanel />) }]
            : []),
          { id: "lookup", label: c.tools.lookup, panel: tool(<PaymentLookup />) },
        ]}
      >
        <ContactLine className="mb-3" />
        {ready && activeTotals.length > 0 && (
          <p className="mb-3 text-small text-muted-foreground tabular-nums">
            {c.commitment(formatMoneyTotals(activeTotals, fallbackCurrency, locale))}
          </p>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Button asChild size="lg" className="min-h-11 w-full sm:w-auto">
            <Link to="/orphans">{others.length > 0 ? c.another : c.first}</Link>
          </Button>
        </div>
      </NextStepBar>
    </DashboardShell>
  );
}
