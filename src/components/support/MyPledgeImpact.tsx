import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { SupportKindCards } from "@/components/impact/SupportKindCards";
import { defineCopy, useCopy } from "@/lib/locale";
import { getMyQualificationJourneys } from "@/lib/qualification.functions";
import { getMyPledges } from "@/lib/support.functions";
import {
  inKindFromPledges,
  journeyFromQualification,
  pledgeCard,
  type InKindImpact,
  type PledgeRow,
  type QualificationImpact,
} from "@/lib/support-impact";

const COPY = defineCopy("components/support/MyPledgeImpact", {
  ar: {
    label: "أثر تعهّداتك بحسب نوع العطاء",
    lead: "التأهيل تطوّرٌ يُقاس، والعيني تسليمٌ موثّق.",
    emptyQualification:
      "لم يُعيَّن بعدُ برنامجٌ للطفل الذي دعمت تأهيله، أو كان دعمك لمجموعةٍ أو منطقة: يظهر التطوّر هنا حين تبدأ الرحلة.",
  },
  en: {
    label: "Your pledges' impact by kind of giving",
    lead: "Qualification is development that is measured; in-kind giving is a documented delivery.",
    emptyQualification:
      "No programme has been assigned yet to the child whose qualification you support, or your support went to a group or region: progress shows here once the journey starts.",
  },
});

/**
 * أثر تعهّدات التأهيل والعيني الحقيقية: العيني من `my_pledges()`، والتأهيل من رحلة الطفل كما
 * تعرضها صفحته للعامّة. تقرؤه «أثري» لبطاقات الأنواع ولسجلّ الأثر وسطر الملخّص.
 */
export function useMyPledgeImpact(): {
  qualification: QualificationImpact[];
  inKind: InKindImpact[];
  waiting: boolean;
} {
  const fetchPledges = useServerFn(getMyPledges);
  const fetchJourneys = useServerFn(getMyQualificationJourneys);
  const { data } = useQuery({ queryKey: ["my-pledges"], queryFn: () => fetchPledges() });
  const rows = ((data?.pledges ?? []) as PledgeRow[]).filter((p) => p.status !== "cancelled");
  const hasQualification = rows.some((p) => p.kind === "qualification");
  const { data: jr } = useQuery({
    queryKey: ["my-qualification-journeys"],
    queryFn: () => fetchJourneys(),
    enabled: hasQualification,
  });

  const now = new Date();
  const inKind = inKindFromPledges(rows, now);
  const qualification = rows
    .filter((p) => p.kind === "qualification")
    .flatMap((p): QualificationImpact[] => {
      const j = jr?.journeys[p.id];
      if (!j) return [];
      return [
        {
          ...pledgeCard(p, now),
          kind: "qualification",
          journey: journeyFromQualification({
            program: j.program,
            target_trait: j.target_trait,
            units_total: j.units_total ?? 0,
            units_accepted: j.units_accepted ?? 0,
            has_supervisor: j.has_supervisor,
            has_consent: j.has_consent,
            measured_before: j.measured_before ?? false,
            measured_after: j.measured_after ?? false,
          }),
        },
      ];
    });
  return {
    qualification,
    inKind,
    // a qualification pledge whose programme is not assigned yet has no card
    waiting: hasQualification && qualification.length === 0,
  };
}

/**
 * أثر التأهيل والعيني لداعمٍ بلا كفالة مادية: البطاقتان نفساهما اللتان تعرضهما «أثري» في
 * قسمها الأوّل. من له كفالة يراهما هناك مع سجلّ الأثر الموحّد، فلا تُكرَّران هنا.
 */
export function MyPledgeImpact() {
  const c = useCopy(COPY);
  const { qualification, inKind, waiting } = useMyPledgeImpact();
  if (qualification.length + inKind.length === 0 && !waiting) return null;
  return (
    <section aria-label={c.label} className="mt-8">
      <p className="text-small leading-7 text-muted-foreground">{c.lead}</p>
      {waiting && (
        <p className="mt-4 rounded-2xl border border-border bg-card p-6 text-small leading-7 text-muted-foreground">
          {c.emptyQualification}
        </p>
      )}
      <SupportKindCards className="mt-4" qualification={qualification} inKind={inKind} />
    </section>
  );
}
