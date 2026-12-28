import { useQueryClient } from "@tanstack/react-query";
import { createLazyFileRoute } from "@tanstack/react-router";
import { ShieldCheck } from "lucide-react";
import { lazy, Suspense, useState } from "react";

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
  useTryAdminFigures,
} from "@/components/try/TryVerification";
import type { Tab as WorkTab } from "@/components/admin/data/sources/shared";
import type { RecordKind } from "@/lib/admin-console.functions";
import { defineCopy, useCopy } from "@/lib/locale";

// every other tab loads when it opens, so «اليوم» carries only its own queue
const TryAdminSettings = lazy(() =>
  import("@/components/try/TryAdminSettings").then((m) => ({ default: m.TryAdminSettings })),
);
// the start page (cards and overview) loads when chosen; «اليوم» opens first (page budget)
const TryAdminHome = lazy(() =>
  import("@/components/try/TryAdminHome").then((m) => ({ default: m.TryAdminHome })),
);
const RecordsConsole = lazy(() =>
  import("@/components/admin/console/RecordsConsole").then((m) => ({
    default: m.RecordsConsole,
  })),
);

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
    role: "الإدارة",
    title: "لوحة الإدارة",
    lead: "جداول الإدارة نفسها على بياناتٍ نموذجية، وما فعلته في جلستك يظهر فيها مظلَّلاً.",
    sample:
      "ملفّاتٌ نموذجية مستعارة ودولٌ خمس بمنصّات مكاتب تجريبية. كلّ حسمٍ وتوثيقٍ وإلغاءٍ محاكاةٌ في هذه الجلسة وحدها، لا تصل الخادم ولا تمسّ طفلاً أو دفعة.",
    real: "دخولٌ برمز البريد ومصادقة ثنائية، وكلّ إجراءٍ في سجلّ التدقيق",
    home: "ابدأ من هنا",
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
    role: "Administration",
    title: "Administration console",
    lead: "The administration's own tables on sample data, with what you did this session highlighted.",
    sample:
      "Fictional sample files and five countries with demo office platforms. Every settlement, verification and cancellation is simulated in this session only; nothing reaches the server or touches a child or a payment.",
    real: "sign-in with an email code and two-factor authentication, and every action in the audit log",
    home: "Start here",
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
  const figures = useTryAdminFigures(
    () => setTab("today"),
    () => setTab("trust"),
  );
  return (
    <div>
      <TryRoleHeader
        role={t.role}
        title={t.title}
        lead={t.lead}
        real={t.real}
        sample={t.sample}
        icon={<ShieldCheck />}
        figures={figures}
      />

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
            <Suspense fallback={<PanelSkeleton shape="cards" count={4} />}>
              <TryAdminHome labels={LABELS} verify={t.verify} onOpen={(k) => setTab(k)} />
            </Suspense>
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
