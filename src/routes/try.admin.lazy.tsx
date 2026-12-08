import { useQueryClient } from "@tanstack/react-query";
import { createLazyFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useState, type ComponentProps } from "react";
import { ArrowLeft } from "lucide-react";

import { AdminNav } from "@/components/admin/AdminNav";
import type { Job } from "@/components/admin/nav";
import { PanelSkeleton } from "@/components/admin/PanelState";
import { TRY_SETTINGS_COPY, type SettingsKey } from "@/components/try/TryAdminSettings.copy";
import { TryRoleHeader } from "@/components/try/TryRoleHeader";
import {
  TryAdminDecisions,
  TryAdminSources,
  TryAdminToday,
  TryAdminTrust,
  TrySearch,
} from "@/components/try/TryVerification";
import type { Tab as WorkTab } from "@/components/admin/data/sources/shared";
import type { RecordKind } from "@/lib/admin-console.functions";
import { defineCopy, useCopy } from "@/lib/locale";
import type { OverviewActions } from "@/components/admin/overview/parts";
import type { AdminTab } from "@/lib/admin-overview";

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
// every other tab loads when it opens, so «اليوم» carries only its own queue
const CycleAdminTask = lazy(() =>
  import("@/components/try/TryCycleTasks").then((m) => ({ default: m.CycleAdminTask })),
);
const TryAdminSettings = lazy(() =>
  import("@/components/try/TryAdminSettings").then((m) => ({ default: m.TryAdminSettings })),
);
const RecordsConsole = lazy(() =>
  import("@/components/admin/console/RecordsConsole").then((m) => ({
    default: m.RecordsConsole,
  })),
);

/** ما يقابل لسان النظرة الشاملة من جداول العرض؛ وما لا مقابل له يبقى في النظرة. */
const TAB_TO_RECORDS: Partial<Record<AdminTab, RecordKind>> = {
  orphans: "orphans",
  sponsors: "sponsorships",
  queue: "orphans",
  access: "access_log",
  integrity: "documents",
};

export const Route = createLazyFileRoute("/try/admin")({ component: TryAdmin });

type Verify = "sources" | "trust" | "decisions";
type Key = RecordKind | Verify | SettingsKey | "home" | "today";

const COPY = defineCopy("routes/try.admin", {
  ar: {
    labels: {
      orphans: "الأيتام",
      sponsorships: "الكفالات",
      pledges: "التعهّدات",
      orgs: "الجهات الميدانية",
      offices: "المكاتب",
      supervisors: "المشرفون",
      documents: "المستندات",
      payments: "المدفوعات",
      access_log: "سجلّ الاطّلاع",
    } satisfies Record<RecordKind, string>,
    sections: {
      today: "اليوم",
      countries: "الدول",
      quality: "جودة البيانات",
      money: "المال",
      people: "الناس",
      comms: "التواصل",
      settings: "الإعدادات",
    } satisfies Record<Job, string>,
    today: "ما ينتظر قرارك",
    verify: {
      sources: "درج الدول",
      trust: "مركز الثقة",
      decisions: "سجلّ القرارات",
    } satisfies Record<Verify, string>,
    verifyCards: {
      sources: "احسم تنبيهاً أو تعارضاً، وارفع ملفّاً، وشاهد العدّادات تتغيّر.",
      trust: "صحة الدول الخمس في نظرةٍ واحدة.",
      decisions: "من حسم ماذا ومتى، وحسمك يظهر فيه فوراً.",
    } satisfies Record<Verify, string>,
    role: "الإدارة",
    title: "لوحة الإدارة",
    lead: "جداول الإدارة نفسها على بياناتٍ نموذجية، وما فعلته في جلستك يظهر فيها مظلَّلاً.",
    sample:
      "ملفّاتٌ نموذجية مستعارة ودولٌ خمس بمنصّات مكاتب تجريبية. كلّ حسمٍ وتوثيقٍ وإلغاءٍ محاكاةٌ في هذه الجلسة وحدها، لا تصل الخادم ولا تمسّ طفلاً أو دفعة.",
    real: "دخولٌ برمز البريد ومصادقة ثنائية، وكلّ إجراءٍ في سجلّ التدقيق",
    home: "ابدأ من هنا",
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
    labels: {
      orphans: "Orphans",
      sponsorships: "Sponsorships",
      pledges: "Pledges",
      orgs: "Care organizations",
      offices: "Offices",
      supervisors: "Supervisors",
      documents: "Documents",
      payments: "Payments",
      access_log: "Access log",
    } satisfies Record<RecordKind, string>,
    sections: {
      today: "Today",
      countries: "Countries",
      quality: "Data quality",
      money: "Money",
      people: "People",
      comms: "Contact",
      settings: "Settings",
    } satisfies Record<Job, string>,
    today: "Waiting for you",
    verify: {
      sources: "Country workspace",
      trust: "Trust center",
      decisions: "Decision log",
    } satisfies Record<Verify, string>,
    verifyCards: {
      sources: "Settle an alert or a conflict, upload a file and watch the counts change.",
      trust: "The health of the five countries at a glance.",
      decisions: "Who settled what and when; your own settlements appear at once.",
    } satisfies Record<Verify, string>,
    role: "Administration",
    title: "Administration console",
    lead: "The administration's own tables on sample data, with what you did this session highlighted.",
    sample:
      "Fictional sample files and five countries with demo office platforms. Every settlement, verification and cancellation is simulated in this session only; nothing reaches the server or touches a child or a payment.",
    real: "sign-in with an email code and two-factor authentication, and every action in the audit log",
    home: "Start here",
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

/** المال والناس من السجلّات؛ اليوم والدول وجودة البيانات قبلها، كما في ‎/admin. */
const SECTIONS: Array<[Job, RecordKind[]]> = [
  ["money", ["pledges", "payments", "sponsorships"]],
  ["people", ["orphans", "orgs", "offices", "supervisors", "documents", "access_log"]],
];
const SETTINGS: SettingsKey[] = [
  "country_sources",
  "languages",
  "integrations",
  "health",
  "golive",
];
const isSettings = (k: Key): k is SettingsKey => (SETTINGS as Key[]).includes(k);
const CARDS: RecordKind[] = ["orphans", "documents", "pledges", "access_log", "sponsorships"];

/**
 * لوحة الإدارة للضيف في العرض التفاعلي: الجداول نفسها في المنصّة الحقيقية
 * (`RecordsConsole`)، بالبيانات النموذجية وحدها. لا حساب، ولا مصادقة ثنائية،
 * ولا طلبٌ إلى الخادم: الإجراءات محاكاةٌ في الصفحة وتُنسى عند مغادرتها.
 * المنصّة الحقيقية (/admin) لم تتغيّر: تبقى خلف الدخول والعامل الثاني.
 */
function TryAdmin() {
  const t = useCopy(COPY);
  const s = useCopy(TRY_SETTINGS_COPY);
  const LABELS = t.labels;
  const { country: deep } = Route.useSearch();
  const [tab, setTabState] = useState<Key>(deep ? "sources" : "today");
  const [country, setCountry] = useState(deep ?? "LK");
  const [workTab, setWorkTab] = useState<WorkTab | undefined>(undefined);
  const qc = useQueryClient();
  // ما حُسم في لسانٍ يظهر في الآخر فوراً: ذاكرة التجربة تُقرأ من جديد عند كل انتقال.
  const setTab = (k: Key) => {
    setTabState(k);
    void qc.invalidateQueries({ queryKey: ["demo"] });
  };
  const VERIFY: Verify[] = ["sources", "trust", "decisions"];
  return (
    <div>
      <TryRoleHeader role={t.role} title={t.title} lead={t.lead} real={t.real} sample={t.sample} />

      <div className="mt-4 sm:mt-8 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <AdminNav<Key>
          sections={[
            { label: t.sections.today, items: [{ key: "today", label: t.today, count: null }] },
            {
              label: t.sections.countries,
              items: [{ key: "sources", label: t.verify.sources, count: null }],
            },
            {
              label: t.sections.quality,
              items: [
                { key: "trust", label: t.verify.trust, count: null },
                { key: "decisions", label: t.verify.decisions, count: null },
              ],
            },
            ...SECTIONS.map(([job, items]) => ({
              label: t.sections[job],
              items: items.map((key): { key: Key; label: string; count: null } => ({
                key,
                label: LABELS[key],
                count: null,
              })),
            })),
            {
              label: t.sections.settings,
              items: SETTINGS.map((key) => ({ key, label: s.labels[key], count: null })),
            },
          ]}
          active={tab}
          onSelect={setTab}
          homeLabel={t.home}
          onHome={() => setTab("home")}
          homeHref="/try/admin"
        />
        <div className="min-w-0">
          <div className="mb-5">
            <TrySearch
              admin
              onPick={(h) =>
                setTab(
                  h.kind === "sponsorship" || h.kind === "sponsor" ? "sponsorships" : "payments",
                )
              }
            />
          </div>
          {tab === "home" ? (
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
                        if (k) setTab(k);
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
                    ...VERIFY.map((key) => [key, t.verify[key], t.verifyCards[key]] as const),
                    ...CARDS.map((key) => [key, LABELS[key], t.cards[key] ?? ""] as const),
                  ].map(([key, label, text]) => (
                    <li key={key}>
                      <button
                        type="button"
                        onClick={() => setTab(key)}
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
          ) : tab === "today" ? (
            <TryAdminToday
              openCountry={(code, wt) => {
                setCountry(code);
                setWorkTab(wt);
                setTab("sources");
                window.scrollTo({ top: 0 });
              }}
              openTrust={() => setTab("trust")}
            />
          ) : tab === "sources" ? (
            <TryAdminSources
              country={country}
              setCountry={setCountry}
              tab={workTab}
              setTab={setWorkTab}
            />
          ) : isSettings(tab) ? (
            <Suspense fallback={<PanelSkeleton shape="cards" count={4} />}>
              <TryAdminSettings tab={tab} />
            </Suspense>
          ) : tab === "decisions" ? (
            <TryAdminDecisions />
          ) : tab === "trust" ? (
            <TryAdminTrust
              openCountry={(code) => {
                setCountry(code);
                setTab("sources");
                window.scrollTo({ top: 0 });
              }}
            />
          ) : (
            <>
              <h2 className="text-2xl font-bold">{LABELS[tab]}</h2>
              <Suspense fallback={<PanelSkeleton shape="cards" count={4} />}>
                <RecordsConsole key={tab} kind={tab} sample visitor />
              </Suspense>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
