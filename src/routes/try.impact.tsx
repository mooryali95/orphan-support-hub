import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Info } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useNow } from "@/hooks/useHydrated";

import { SuggestionsPanel } from "@/components/matching/SuggestionsPanel";
import { PaymentLookup } from "@/components/sponsorship/PaymentLookup";
import { FollowedChildren } from "@/components/support/FollowedChildren";
import { MyJourney } from "@/components/support/MyJourney";
import { ImpactStatement } from "@/components/impact/ImpactStatement";
import { NextStepBar } from "@/components/impact/NextStepBar";
import { MyChildrenNow } from "@/components/impact/MyChildrenNow";
import { MyImpactHero } from "@/components/impact/MyImpactHero";
import { ActionStrip } from "@/components/sponsorship/ActionStrip";
import { NoSponsorships } from "@/components/sponsorship/ChildCard";
import { CelebrateOverlay } from "@/components/kit/Celebrate";
import { TryKindPanel, TryKindSwitch, TrySupportImpact } from "@/components/try/TryImpactKinds";
import { TryFollowUpStrip, TryGiftFollowUp } from "@/components/try/TryGiftFollowUp";
import { TryJourneyAhead } from "@/components/try/TryJourneyAhead";
import { TryRealInvite, TryVirtualNote } from "@/components/try/TryRealInvite";
import { TryShareCard } from "@/components/try/TryShareCard";
import { Button } from "@/components/ui/button";
import { pageTitle } from "@/config/brand";
import type { GivingTrack } from "@/config/giving-tracks";
import { myImpact } from "@/lib/my-impact";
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
import { registerDashboardDemos } from "@/lib/try-dashboard";
import { tryEvidence } from "@/lib/try-evidence";
import { trySponsorships } from "@/lib/try-sponsor-center";
import { loadPledges, tryInKind, tryQualification, type TryPledge } from "@/lib/try-support";

/**
 * the kinds in the order the impact page shows them. Spelled here, not imported: the search
 * validation runs in the entry bundle, and must not pull the giving copy into it.
 */
const KINDS: readonly GivingTrack[] = ["monthly", "qualification", "in_kind"];

export const Route = createFileRoute("/try/impact")({
  validateSearch: (raw: Record<string, unknown>): { done?: string; kind?: GivingTrack } => ({
    ...(typeof raw["done"] === "string" ? { done: raw["done"] } : {}),
    ...(KINDS.includes(raw["kind"] as GivingTrack) ? { kind: raw["kind"] as GivingTrack } : {}),
  }),
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return { meta: [{ title: pageTitle(copyOf(COPY, l).pageTitle, false, l) }] };
  },
  component: TryImpact,
});

const COPY = defineCopy("routes/try.impact", {
  ar: {
    pageTitle: "أثري · جرّب المنصّة",
    celebrateTitle: (name: string) => `من اليوم، انتهى انتظار ${name}`,
    celebrateDedication: (name: string) => `صدقةٌ جارية عن ${name}، تقبّلها الله.`,
    celebrateText: "بدأ عطاؤك. كل شهرٍ ترى متى حُوِّل ومتى وصل بمستند، وهذه صورة أثرك الآن.",
    see: "شاهد أثرك",
    title: "أثري",
    payDemo: "الدفع في التجربة محاكاة، فلا يُفتح بابٌ للدفع ولا يُحصَّل شيء.",
    dedication: (name: string) => `صدقةٌ جارية عن ${name}`,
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
    pageTitle: "My impact · Try the platform",
    celebrateTitle: (name: string) => `From today, ${name} no longer waits alone`,
    celebrateDedication: (name: string) =>
      `Ongoing charity on behalf of ${name}. May God accept it.`,
    celebrateText:
      "Your giving has begun. Each month you will see when it was transferred and when it was delivered, with a receipt. This is your impact today.",
    see: "See your impact",
    title: "My impact",
    payDemo: "Payment in the trial is simulated, so no checkout opens and nothing is charged.",
    dedication: (name: string) => `Ongoing charity on behalf of ${name}`,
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
  const [pledges, setPledges] = useState<TryPledge[] | null>(null);
  useEffect(() => {
    const read = () => setPledges(loadPledges());
    read();
    window.addEventListener(TRY_EVENT, read);
    return () => window.removeEventListener(TRY_EVENT, read);
  }, []);
  /* the kind on show: the link's, else the financial one, else the first kind the visitor has */
  const [picked, setPicked] = useState<GivingTrack | null>(kind ?? null);
  useEffect(() => {
    if (kind) setPicked(kind);
  }, [kind]);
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
  const counts: Record<GivingTrack, number> = {
    monthly: gifts?.length ?? 0,
    qualification: qualification.length,
    in_kind: inKind.length,
  };
  const tab: GivingTrack =
    picked ??
    (gifts === null || pledges === null
      ? "monthly"
      : (KINDS.find((k) => counts[k] > 0) ?? "monthly"));

  return (
    <>
      {doneChild && (
        <CelebrateOverlay
          grand
          title={c.celebrateTitle(doneChild.name)}
          text={
            <>
              {doneGift?.dedication && (
                <span className="mb-2 block font-bold text-bridge-ink">
                  {c.celebrateDedication(doneGift.dedication)}
                </span>
              )}
              {c.celebrateText}
              <TryVirtualNote className="mt-3 block text-sm text-muted-foreground" />
            </>
          }
          action={c.see}
          onClose={() => void navigate({ to: "/try/impact", search: {}, replace: true })}
        />
      )}
      {/* trust first: the statement letterhead with its one sample note, then the figures */}
      <ImpactStatement
        list={list}
        title={c.title}
        sample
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

      <TryKindSwitch kinds={KINDS} value={tab} onChange={setPicked} counts={counts} />

      {tab === "monthly" ? (
        <TryKindPanel kind="monthly">
          {/* what needs you, then the story: one list of children and their record */}
          {ready && (
            <div className="mt-6 empty:hidden">
              <ActionStrip list={list} onPay={onPay} paying={null} />
            </div>
          )}

          {gifts && gifts.length > 0 && (
            <div className="mt-6">
              <TryFollowUpStrip>
                {gifts.map((g) => ({ id: g.childId, name: local(g.childId)?.name ?? "" }))}
              </TryFollowUpStrip>
            </div>
          )}

          <div id="sponsorship-cards" className="mt-8 scroll-mt-24">
            {!ready ? null : list.length === 0 ? (
              <NoSponsorships browseTo="/try" />
            ) : (
              <MyChildrenNow list={list} sample className="mt-0" />
            )}
          </div>
          {(gifts ?? []).some((g) => g.dedication) && (
            <ul className="mt-4 space-y-2">
              {(gifts ?? [])
                .filter((g) => g.dedication)
                .map((g) => (
                  <li key={g.id} className="rounded-xl bg-card px-4 py-3 text-small">
                    <span className="font-bold">{local(g.childId)?.name}</span>
                    <span className="block text-caption font-bold text-bridge-ink">
                      {c.dedication(g.dedication!)}
                    </span>
                    <TryGiftFollowUp childId={g.childId} />
                  </li>
                ))}
            </ul>
          )}

          {/* the evidence picture and the door to the hall; the figures live in the letterhead */}
          <MyImpactHero
            impact={impact}
            loading={gifts === null}
            statement
            anotherTo="/try"
            hallSearch={
              gifts?.[0]
                ? { try: 1, child: gifts[0].childId, cadence: gifts[0].cadence }
                : { try: 1 }
            }
          />
        </TryKindPanel>
      ) : (
        <TrySupportImpact
          kind={tab}
          qualification={qualification}
          inKind={inKind}
          pledges={pledges ?? []}
          ahead={ahead}
          onAhead={setAhead}
        />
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
                    <TryJourneyAhead
                      gifts={gifts}
                      impact={impact}
                      rows={rows}
                      ahead={ahead}
                      onAhead={setAhead}
                    />
                  ),
                },
                {
                  id: "share",
                  label: c.fold.share,
                  panel: (
                    <TryShareCard
                      {...(gifts[0]?.dedication ? { dedication: gifts[0].dedication } : {})}
                    />
                  ),
                },
              ]
            : []),
          { id: "journey", label: c.fold.journey, panel: <MyJourney limit={5} /> },
          { id: "followed", label: c.fold.followed, panel: <FollowedChildren /> },
          { id: "suggestions", label: c.fold.suggestions, panel: <SuggestionsPanel /> },
          { id: "lookup", label: c.fold.lookup, panel: <PaymentLookup /> },
        ]}
      >
        <TryRealInvite />
      </NextStepBar>
    </>
  );
}
