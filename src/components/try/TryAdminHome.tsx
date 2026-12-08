import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { lazy, Suspense, type ComponentProps } from "react";

import type { OverviewActions } from "@/components/admin/overview/parts";
import { PanelSkeleton } from "@/components/admin/PanelState";
import type { RecordKind } from "@/lib/admin-console.functions";
import type { AdminTab } from "@/lib/admin-overview";
import { defineCopy, useCopy } from "@/lib/locale";

// النظرة الشاملة نفسها التي تفتحها الإدارة، على العيّنة: لا شاشةٌ مقلَّدة.
// with its server functions (ADMIN_FNS): only the home tab needs them (page budget, PERF-TRY)
const ManagementOverview = lazy(() =>
  Promise.all([
    import("@/components/admin/overview/ManagementOverview"),
    import("@/components/admin/overview/admin-fns"),
  ]).then(([m, f]) => ({
    default: (p: Omit<ComponentProps<typeof m.default>, "fns">) => (
      <m.default {...(p as ComponentProps<typeof m.default>)} fns={f.ADMIN_FNS} />
    ),
  })),
);
const CycleAdminTask = lazy(() =>
  import("@/components/try/TryCycleTasks").then((m) => ({ default: m.CycleAdminTask })),
);

type Verify = "sources" | "trust" | "decisions";
const VERIFY: Verify[] = ["sources", "trust", "decisions"];
const CARDS: RecordKind[] = ["orphans", "documents", "pledges", "access_log", "sponsorships"];

/** ما يقابل لسان النظرة الشاملة من جداول العرض؛ وما لا مقابل له يبقى في النظرة. */
const TAB_TO_RECORDS: Partial<Record<AdminTab, RecordKind>> = {
  orphans: "orphans",
  sponsors: "sponsorships",
  queue: "orphans",
  access: "access_log",
  integrity: "documents",
};

const COPY = defineCopy("components/try/TryAdminHome", {
  ar: {
    verifyCards: {
      sources: "احسم تنبيهاً أو تعارضاً، وارفع ملفّاً، وشاهد العدّادات تتغيّر.",
      trust: "صحة الدول الخمس في نظرةٍ واحدة.",
      decisions: "من حسم ماذا ومتى، وحسمك يظهر فيه فوراً.",
    } satisfies Record<Verify, string>,
    try: "ماذا تجرّب هنا؟",
    cards: {
      orphans: "افتح طفلاً وشاهد شارة توثيقه وما ينقص ملفّه",
      documents: "وثّق مستنداً، أو اسحب توثيقه بملاحظة",
      pledges: "فعّل تعهّداً أو ألغه بسبب، ويتغيّر العدّاد",
      access_log: "من اطّلع على ملفّ طفل ومتى، وفيه اطّلاعك أنت في هذه الجلسة",
      sponsorships: "كفالتك في العرض تظهر هنا فور إتمامها، مع دفعتها في «المدفوعات»",
    } as Partial<Record<RecordKind, string>>,
    open: "افتح",
    cycleLead: "وللدورة كاملةً من إدخال الملفّ إلى تقرير الشهر الأوّل:",
    cycle: "افتح «الدورة الكاملة»",
  },
  en: {
    verifyCards: {
      sources: "Settle an alert or a conflict, upload a file and watch the counts change.",
      trust: "The health of the five countries at a glance.",
      decisions: "Who settled what and when; your own settlements appear at once.",
    } satisfies Record<Verify, string>,
    try: "What to try here",
    cards: {
      orphans: "Open a child and see the verification badge and what the file is missing",
      documents: "Verify a document, or withdraw its verification with a note",
      pledges: "Activate a pledge or cancel it with a reason, and watch the counter change",
      access_log: "Who opened a child's file and when, including your own views this session",
      sponsorships:
        "Your sponsorship in the demo appears here as soon as it is made, with its payment",
    } as Partial<Record<RecordKind, string>>,
    open: "Open",
    cycleLead: "For the whole cycle, from file entry to the first monthly report:",
    cycle: "open the full cycle",
  },
});

/** «ابدأ من هنا» في لوحة الإدارة التجريبية: المهمّة، والنظرة الشاملة، وما يُجرَّب. */
export function TryAdminHome({
  labels,
  verify,
  onOpen,
}: {
  labels: Record<RecordKind, string>;
  verify: Record<Verify, string>;
  onOpen: (key: RecordKind | Verify) => void;
}) {
  const t = useCopy(COPY);
  return (
    <>
      <div className="mb-6">
        <Suspense fallback={null}>
          <CycleAdminTask />
        </Suspense>
      </div>
      <Suspense fallback={<PanelSkeleton shape="cards" count={4} />}>
        <ManagementOverview
          sample
          embedded
          noSampleBanner
          period={undefined}
          actions={
            {
              open: (t: AdminTab) => {
                const k = TAB_TO_RECORDS[t];
                if (k) onOpen(k);
              },
              href: () => "#",
              setSample: () => {},
              setPeriod: () => {},
            } satisfies OverviewActions
          }
        />
      </Suspense>
      <section className="mt-10">
        <h2 className="text-2xl font-bold">{t.try}</h2>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {[
            ...VERIFY.map((key) => [key, verify[key], t.verifyCards[key]] as const),
            ...CARDS.map((key) => [key, labels[key], t.cards[key] ?? ""] as const),
          ].map(([key, label, text]) => (
            <li key={key}>
              <button
                type="button"
                onClick={() => onOpen(key)}
                className="group flex h-full w-full flex-col rounded-2xl border border-border bg-card p-5 text-start transition-colors hover:border-primary/50"
              >
                <span className="font-bold">{label}</span>
                <span className="mt-1 text-sm leading-7 text-muted-foreground">{text}</span>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-primary">
                  {t.open}
                  <ArrowLeft
                    className="size-4 transition-transform group-hover:-translate-x-0.5 ltr:-scale-x-100"
                    aria-hidden="true"
                  />
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm leading-7 text-muted-foreground">
          {t.cycleLead}{" "}
          <Link
            to="/try/cycle"
            className="font-bold text-primary underline-offset-4 hover:underline"
          >
            {t.cycle}
          </Link>
          .
        </p>
      </section>
    </>
  );
}
