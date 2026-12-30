import { lazy, Suspense, useState, type ReactNode } from "react";

import { useHydrated } from "@/hooks/useHydrated";

import { Busy } from "@/components/admin/data/shared";
import { AdminSearch } from "@/components/admin/search/AdminSearch";
import type { SearchHit } from "@/lib/admin-tools";
import type { Tab as WorkTab } from "@/components/admin/data/sources/shared";
import { TodayQueue, type WorkTab as TodayTab } from "@/components/admin/today/TodayQueue";
import { useUrlFilters } from "@/components/admin/today/useUrlFilters";
import { TODAY_COPY } from "@/components/admin/today/copy";
import { NO_FILTERS } from "@/components/admin/today/queue";
import { todayBandFigures, useTodayTiles } from "@/components/admin/today/TodayTiles";
import { useToday } from "@/components/admin/today/useToday";
import type { BandFigure } from "@/components/kit/RoleBand";
import { useCopy } from "@/lib/locale";
import { useDemo } from "@/lib/demo-mode";
import { setVerificationActor } from "@/lib/try-verification";
import { registerTodayDemos } from "@/lib/try-today";

registerTodayDemos();

// مركز الثقة نفسه في الإدارة، يُحمَّل حين يُفتح لسانه.
const TrustCenter = lazy(() => import("@/components/admin/trust/TrustCenter"));
// each panel loads when its tab or its place on the page needs it (page budget, PERF-TRY)
const CountryWorkspace = lazy(() =>
  import("@/components/admin/countries/CountryWorkspace").then((m) => ({
    default: m.CountryWorkspace,
  })),
);
const ChildFileSheet = lazy(() =>
  import("@/components/admin/data/WorkTools").then((m) => ({ default: m.ChildFileSheet })),
);
const DecisionTimeline = lazy(() =>
  import("@/components/admin/decisions/DecisionTimeline").then((m) => ({
    default: m.DecisionTimeline,
  })),
);
// فريق الدولة وأدواره في TryCountryTeam.tsx: لوحة الإدارة لا تحمّلها (ميزانية الصفحات).
export { CountryWorkspace };
const AuditLogViewer = lazy(() =>
  import("@/components/admin/governance/AuditLogViewer").then((m) => ({
    default: m.AuditLogViewer,
  })),
);

/** لا تُعرض اللوحة قبل أن تدخل الجلسة وضع التجربة، فلا يُطلب الخادم ولو مرّة. */
export function DemoOnly({ children }: { children: ReactNode }) {
  // one stable fallback: the same `Busy` on the server, during hydration and before demo mode is read
  const hydrated = useHydrated();
  const demo = useDemo();
  return hydrated && demo ? <>{children}</> : <Busy />;
}

/**
 * أرقام رأس لوحة الإدارة في العرض: مؤشّرات «اليوم» نفسها، ولا يُطلب شيء قبل أن تدخل الجلسة
 * وضع التجربة. الضغط على رقمٍ يفتح «اليوم» مرشَّحاً به.
 */
export function useTryAdminFigures(openToday: () => void, openTrust: () => void): BandFigure[] {
  const t = useCopy(TODAY_COPY);
  const hydrated = useHydrated();
  const demo = useDemo();
  const on = hydrated && demo;
  const [, setFilters] = useUrlFilters();
  const today = useToday(setVerificationActor(null), on);
  const tiles = useTodayTiles({
    items: today.items,
    unread: !on || today.pending ? "pending" : today.failed ? "failed" : null,
    onFilter: (patch) => {
      openToday();
      setFilters({ ...NO_FILTERS, ...patch });
    },
    onOpenTrust: openTrust,
    enabled: on,
  });
  return todayBandFigures(tiles, t.tiles.sample);
}

/** «اليوم» بعين الإدارة: الصندوق وطوابير الدول الخمس، وما رفعه الزائر ينتظر غيره. */
export function TryAdminToday({
  openCountry,
  openTrust,
}: {
  openCountry: (code: string, tab: TodayTab) => void;
  openTrust: () => void;
}) {
  const access = setVerificationActor(null);
  const [filters, setFilters] = useUrlFilters();
  return (
    <DemoOnly>
      <TodayQueue
        access={access}
        scope="admin"
        queueFirstOnPhone
        tilesInHeader
        filters={filters}
        setFilters={setFilters}
        onOpenCountry={openCountry}
        onOpenTrust={openTrust}
      />
    </DemoOnly>
  );
}

/** درج الدول بعين الإدارة: الدول الخمس، والحسم، والرفع، ووضع المكتب، والفرق. */
export function TryAdminSources({
  country,
  setCountry,
  tab,
  setTab,
}: {
  country: string;
  setCountry: (code: string) => void;
  tab?: WorkTab | undefined;
  setTab?: ((t: WorkTab) => void) | undefined;
}) {
  const access = setVerificationActor(null);
  return (
    <DemoOnly>
      <Suspense fallback={<Busy />}>
        <CountryWorkspace
          scope="admin"
          access={access}
          country={country}
          setCountry={setCountry}
          tab={tab}
          setTab={setTab}
        />
      </Suspense>
    </DemoOnly>
  );
}

/** «مركز الثقة» على الحالة نفسها؛ روابط الدول تفتح «مصادر التحقق» في العرض. */
export function TryAdminTrust({ openCountry }: { openCountry: (code: string) => void }) {
  setVerificationActor(null);
  return (
    <DemoOnly>
      <Suspense fallback={<Busy />}>
        <TrustCenter openCountry={openCountry} />
      </Suspense>
    </DemoOnly>
  );
}

/** سجلّ القرارات جملاً على العيّنة: ما حسمه الزائر يظهر فيه فوراً. */
export function TryAdminDecisions() {
  setVerificationActor(null);
  return (
    <DemoOnly>
      <Suspense fallback={<Busy />}>
        <DecisionTimeline />
        <AuditLogViewer />
      </Suspense>
    </DemoOnly>
  );
}

/** البحث الموحّد على العيّنة؛ الطفل يُفتح في ملفّه، والباقي يُسلَّم للمضيف. */
export function TrySearch({
  admin = false,
  onPick,
}: {
  admin?: boolean;
  onPick?: (hit: SearchHit) => void;
}) {
  if (admin) setVerificationActor(null);
  const [fileId, setFileId] = useState<string | null>(null);
  return (
    <DemoOnly>
      <AdminSearch
        scope={admin ? "all" : "country"}
        onPick={(h) => (h.kind === "child" ? setFileId(h.item.id) : onPick?.(h))}
      />
      {fileId && (
        <Suspense fallback={null}>
          <ChildFileSheet id={fileId} onClose={() => setFileId(null)} />
        </Suspense>
      )}
    </DemoOnly>
  );
}
