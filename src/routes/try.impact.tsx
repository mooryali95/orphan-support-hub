import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Info } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { useNow } from "@/hooks/useHydrated";

import { ImpactStatement } from "@/components/impact/ImpactStatement";
import { NextStepBar } from "@/components/impact/NextStepBar";
import { NearView } from "@/components/NearView";
import { MyChildrenNow } from "@/components/impact/MyChildrenNow";
import { TrySupportCards } from "@/components/try/TryImpactKinds";
import { GiftDedication } from "@/components/support/GiftDedication";
import { Button } from "@/components/ui/button";
import { pageTitle } from "@/config/brand";
import type { GivingTrack } from "@/config/giving-tracks";
import { kindSummary, type KindFilter } from "@/lib/impact-record";
import { myImpact } from "@/lib/my-impact";
import { dedicationLine } from "@/lib/gift-dedication";
import { copyOf, defineCopy, dirOf, useCopy, useLocale } from "@/lib/locale";
import { trialRoute } from "@/lib/trial-gate";
import {
  giftsAsSponsorships,
  loadGifts,
  seedSampleGift,
  localTryChild,
  TRY_EVENT,
  tryChild,
  type TryGift,
} from "@/lib/try-demo";
import { SectionJump } from "@/components/kit/SectionJump";
import { loadVisits, useTrialValue, type Visit } from "@/lib/try-role-state";
import { registerDashboardDemos } from "@/lib/try-dashboard";
import { tryEvidence } from "@/lib/try-evidence";
import { trySponsorships } from "@/lib/try-sponsor-center";
import {
  loadPledges,
  seedSamplePledges,
  tryInKind,
  tryQualification,
  type TryPledge,
} from "@/lib/try-support";

/**
 * the kinds in the order the impact page shows them. Spelled here, not imported: the search
 * validation runs in the entry bundle, and must not pull the giving copy into it.
 */
const KINDS: readonly GivingTrack[] = ["monthly", "qualification", "in_kind"];

// what opens later (a celebration, a tool's panel) or sits below the cards loads when it is needed
// (page budget, PERF-TRY)
const CelebrateOverlay = lazy(() =>
  import("@/components/kit/Celebrate").then((m) => ({ default: m.CelebrateOverlay })),
);
const ActionStrip = lazy(() =>
  import("@/components/sponsorship/ActionStrip").then((m) => ({ default: m.ActionStrip })),
);
const PaymentLookup = lazy(() =>
  import("@/components/sponsorship/PaymentLookup").then((m) => ({ default: m.PaymentLookup })),
);
const TryJourneyAhead = lazy(() =>
  import("@/components/try/TryJourneyAhead").then((m) => ({ default: m.TryJourneyAhead })),
);
// the sample trail registers its demo with the panel's own chunk, near the viewport (page budget)
// the closing invite (and the proposal lines behind it) sits last: it loads near the viewport
const TryRealInvite = lazy(() =>
  import("@/components/try/TryRealInvite").then((m) => ({ default: m.TryRealInvite })),
);
const TryVirtualNote = lazy(() =>
  import("@/components/try/TryRealInvite").then((m) => ({ default: m.TryVirtualNote })),
);
const FundTrail = lazy(() =>
  Promise.all([import("@/components/impact/FundTrail"), import("@/lib/try-fund")]).then(
    ([m, fund]) => {
      fund.registerFundDemos();
      return m;
    },
  ),
);
// the empty state shows only before a first gift: it loads then (page budget)
const NoSponsorships = lazy(() =>
  import("@/components/sponsorship/NoSponsorships").then((m) => ({ default: m.NoSponsorships })),
);
// only what the visitor recorded in another role this session: nothing to load on a first visit
const TryGiftFollowUp = lazy(() =>
  import("@/components/try/TryGiftFollowUp").then((m) => ({ default: m.TryGiftFollowUp })),
);
const TryShareCard = lazy(() =>
  import("@/components/try/TryShareCard").then((m) => ({ default: m.TryShareCard })),
);

export const Route = createFileRoute("/try/impact")({
  validateSearch: (raw: Record<string, unknown>): { done?: string; kind?: GivingTrack } => ({
    ...(typeof raw["done"] === "string" ? { done: raw["done"] } : {}),
    ...(KINDS.includes(raw["kind"] as GivingTrack) ? { kind: raw["kind"] as GivingTrack } : {}),
  }),
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return { meta: [{ title: pageTitle(copyOf(COPY_HEAD, l).pageTitle, false, l) }] };
  },
  component: TryImpact,
});

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/try.impact.head", {
  ar: {
    pageTitle: "أثري · جرّب المنصّة",
  },
  en: {
    pageTitle: "My impact · Try the platform",
  },
});

const COPY = defineCopy("routes/try.impact", {
  ar: {
    ...COPY_HEAD.ar,
    celebrateTitle: (name: string) => `من اليوم، انتهى انتظار ${name}`,
    celebrateText: "بدأ عطاؤك. حين يُقيَّد تحويل دفعتك أو تسليمها يظهر هنا، وهذه صورة أثرك الآن.",
    see: "شاهد أثرك",
    toBoard: "عد إلى لوحة الانتظار",
    jump: {
      label: "أقسام الصفحة",
      children: "هذا الشهر",
      record: "سجلّ الأثر",
      picture: "صورة أثرك",
      fund: "أين ذهب دعمك",
    },
    title: "أثري",
    payDemo: "الدفع في التجربة محاكاة، فلا يُفتح بابٌ للدفع ولا يُحصَّل شيء.",
    sampleBanner:
      "وضع التجربة: بياناتٌ نموذجية تُحاكى في متصفّحك، فلا طفل حقيقي ولا دفعٌ ولا تسليمٌ حقيقي.",
    fold: {
      ahead: "قدّم الزمن",
      share: "شارك أثرك",
      journey: "رحلتك",
      followed: "من تتابعهم",
      suggestions: "مقترحون لك",
      lookup: "ابحث عن دفعة",
    },
  },
  en: {
    ...COPY_HEAD.en,
    celebrateTitle: (name: string) => `From today, ${name} no longer waits alone`,
    celebrateText:
      "Your giving has begun. When the transfer or delivery of your payment is recorded, it shows here. This is your impact today.",
    see: "See your impact",
    toBoard: "Back to the waiting board",
    jump: {
      label: "Page sections",
      children: "This month",
      record: "Impact record",
      picture: "Your impact",
      fund: "Where it went",
    },
    title: "My impact",
    payDemo: "Payment in the trial is simulated, so no checkout opens and nothing is charged.",
    sampleBanner:
      "Trial mode: sample data simulated in your browser, with no real child, payment or delivery.",
    fold: {
      ahead: "Move time forward",
      share: "Share your impact",
      journey: "Your journey",
      followed: "Children you follow",
      suggestions: "Suggested for you",
      lookup: "Find a payment",
    },
  },
});

/** «أثري» التجربة: الصورة الحقيقية نفسها، مبنيّةً من عطاءات الزائر المحاكاة في متصفّحه. */
function TryImpact() {
  const { done, kind } = Route.useSearch();
  const locale = useLocale();
  // أقسام «المزيد» في لوحة الكافل تُسجَّل نسخها صراحةً قبل الرسم (sideEffects: false).
  useState(() => registerDashboardDemos(locale));
  const c = useCopy(COPY);
  // «عد إلى اللوحة» on the country last looked at there (the browser's session, after mount)
  const [boardHref, setBoardHref] = useState("/try/board");
  useEffect(() => {
    let live = true;
    void import("@/lib/try-board-place").then((m) => live && setBoardHref(m.boardReturnHref()));
    return () => {
      live = false;
    };
  }, []);
  const local = (id: string) => {
    const k = tryChild(id);
    return k ? localTryChild(k, locale) : undefined;
  };
  const navigate = useNavigate();
  const [gifts, setGifts] = useState<TryGift[] | null>(null);
  useEffect(() => {
    const read = () => setGifts(loadGifts());
    // a first visit with no gift opens on one sample sponsorship and its report, not an empty page
    seedSampleGift();
    read();
    window.addEventListener(TRY_EVENT, read);
    return () => window.removeEventListener(TRY_EVENT, read);
  }, []);
  const visits = useTrialValue<Visit[]>(loadVisits, []);
  const [pledges, setPledges] = useState<TryPledge[] | null>(null);
  useEffect(() => {
    const read = () => setPledges(loadPledges());
    // and one sample pledge of each other kind, so the three kinds of giving all show
    seedSamplePledges();
    read();
    window.addEventListener(TRY_EVENT, read);
    return () => window.removeEventListener(TRY_EVENT, read);
  }, []);
  /* a `?kind=` link opens the record filtered to that kind; the record says «all» otherwise */
  const initialKind: KindFilter = !kind ? "all" : kind === "monthly" ? "sponsorship" : kind;
  const doneGift = done ? gifts?.find((g) => g.childId === done) : undefined;
  /* the celebration answers a gift that exists: a shared or stale `?done=` link celebrates nothing */
  const doneChild = doneGift ? local(doneGift.childId) : undefined;
  /* «قدّم شهراً»: the same gifts read as they will stand `ahead` months from now (not stored) */
  const [ahead, setAhead] = useState(0);
  /* whole months as «أثري» counts them (30.44 days), plus an hour so the n-th month has fully
     passed: the hero, the milestones and the record then all say the same number */
  const now = useNow();
  const then = new Date((now ?? 0) + ahead * 30.44 * 86_400_000 + 3_600_000);
  const impact = myImpact(giftsAsSponsorships(gifts ?? [], locale), then);
  const rows = tryEvidence(gifts ?? [], ahead, locale);
  /* the gifts as sponsorships, with what the visitor changed in «إدارة الكفالة» (re-read on every
     TRY_EVENT through `gifts`); the cards then read each ledger through the data port */
  const list = gifts ? trySponsorships(locale) : [];
  const ready = gifts !== null;
  const year = new Date().getUTCFullYear();
  // no payment in the trial: «ادفع الآن» says it is simulated and opens nothing
  const onPay = () => void toast.message(c.payDemo);
  const waited = Object.fromEntries(
    (gifts ?? []).map((x) => [x.id, tryChild(x.childId)?.waitingDays ?? 0]),
  );
  const qualification = tryQualification(pledges ?? [], then, locale);
  const inKind = tryInKind(pledges ?? [], then, locale);
  const kinds = kindSummary({
    sponsored: list.filter((x) => x.orphan && x.status === "active").length,
    qualification,
    inKind,
  });
  return (
    <>
      {doneChild && (
        <Suspense fallback={null}>
          <CelebrateOverlay
            grand
            title={c.celebrateTitle(doneChild.name)}
            text={
              <>
                {doneGift?.dedication && (
                  <span
                    className="mb-2 block font-bold text-bridge-ink"
                    data-celebrate-dedication={doneGift.dedication}
                  >
                    {dedicationLine(doneGift.dedication, locale)}
                  </span>
                )}
                {c.celebrateText}
                <TryVirtualNote className="mt-3 block text-small text-muted-foreground" />
              </>
            }
            action={c.see}
            onClose={() =>
              void navigate({ to: "/try/impact", search: {}, replace: true, resetScroll: false })
            }
          />
        </Suspense>
      )}
      {/* trust first: the statement letterhead with its one sample note, then the figures */}
      <ImpactStatement
        list={list}
        title={c.title}
        sample
        kinds={kinds.filter((k) => k.kind !== "sponsorship")}
        banner={
          <p
            role="note"
            data-sample-banner
            className="flex items-start gap-2 rounded-xl border border-bridge/40 bg-bridge/15 px-4 py-3 text-small font-semibold text-bridge-ink"
          >
            <Info className="mt-1 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{c.sampleBanner}</span>
          </p>
        }
        statementLink={({ className, children }) => (
          <Link to={trialRoute(`/try/statements/${year}`)} className={className}>
            {children}
          </Link>
        )}
      />

      <a
        href={boardHref}
        data-impact-to-board
        className="mt-4 inline-flex min-h-11 items-center gap-2 text-small font-bold text-primary underline-offset-4 hover:underline"
      >
        <ArrowRight aria-hidden="true" className="size-4 ltr:-scale-x-100" />
        {c.toBoard}
      </a>

      {ready && list.length > 0 && (
        <SectionJump
          label={c.jump.label}
          className="-mx-4 mt-2"
          items={[
            { id: "children-now", label: c.jump.children },
            { id: "impact-record", label: c.jump.record },
            { id: "my-impact", label: c.jump.picture },
            { id: "fund-trail", label: c.jump.fund },
          ]}
        />
      )}

      {/* one first section: the children, then a card for each other kind the visitor has; then
          one chronological record across the kinds, with its filter above it */}
      <div id="sponsorship-cards" className="mt-6 scroll-mt-24 sm:mt-8">
        {!ready ? null : list.length === 0 ? (
          <Suspense fallback={null}>
            <NoSponsorships browseTo="/try" />
          </Suspense>
        ) : (
          <MyChildrenNow
            list={list}
            sample
            className="mt-0"
            initialKind={initialKind}
            support={{ qualification, inKind }}
            kindCards={
              qualification.length + inKind.length > 0 ? (
                <TrySupportCards
                  qualification={qualification}
                  inKind={inKind}
                  pledges={pledges ?? []}
                  ahead={ahead}
                  onAhead={setAhead}
                />
              ) : undefined
            }
            below={(childId, id) => (
              <div className="mt-1 px-1">
                <GiftDedication source="sponsorship" id={id} />
                {(visits.length > 0 || childId.startsWith("try-cycle")) && (
                  <Suspense fallback={null}>
                    <TryGiftFollowUp childId={childId} />
                  </Suspense>
                )}
              </div>
            )}
          />
        )}
      </div>

      {ready && (
        <NearView>
          <Suspense fallback={null}>
            <div className="mt-6 empty:hidden">
              <ActionStrip list={list} onPay={onPay} paying={null} />
            </div>
          </Suspense>
        </NearView>
      )}

      {/* «أين ذهب دعمك»: a labelled sample, line by line per kind, never summed */}
      {ready && (
        <NearView>
          <Suspense fallback={null}>
            <FundTrail className="mt-8" />
          </Suspense>
        </NearView>
      )}

      {/* one closing bar: the door to the real journey, and the former «المزيد» as links on it */}
      <NextStepBar
        className="mt-14"
        tools={[
          ...(gifts && gifts.length > 0
            ? [
                {
                  id: "ahead",
                  label: c.fold.ahead,
                  panel: (
                    <Suspense fallback={null}>
                      <TryJourneyAhead
                        gifts={gifts}
                        impact={impact}
                        rows={rows}
                        ahead={ahead}
                        onAhead={setAhead}
                      />
                    </Suspense>
                  ),
                },
                {
                  id: "share",
                  label: c.fold.share,
                  panel: (
                    <Suspense fallback={null}>
                      <TryShareCard />
                    </Suspense>
                  ),
                },
              ]
            : []),
          {
            id: "lookup",
            label: c.fold.lookup,
            panel: (
              <Suspense fallback={null}>
                <PaymentLookup />
              </Suspense>
            ),
          },
        ]}
      >
        {ready && (
          <NearView className="min-h-40">
            <Suspense fallback={null}>
              <TryRealInvite />
            </Suspense>
          </NearView>
        )}
      </NextStepBar>
    </>
  );
}
