import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Sun } from "lucide-react";
import type { ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";

import { DashboardShell } from "@/components/DashboardShell";
import type { BandFigure } from "@/components/kit/RoleBand";
import { SponsorToday } from "@/components/sponsorship/SponsorToday";
import { Button } from "@/components/ui/button";
import { DirIcon } from "@/components/ui/dir-icon";
import { PanelState } from "@/components/ui/panel-state";
import { StateChip } from "@/components/ui/state-chip";
import { pageTitle } from "@/config/brand";
import { getOverviewInbox } from "@/lib/admin-overview.functions";
import { QUEUE_PAGE } from "@/lib/golden-record";
import { getMyCountryAccess } from "@/lib/country-access.functions";
import { listAlerts, listConflicts } from "@/lib/golden-record.functions";
import { defineCopy, useCopy } from "@/lib/locale";
import { listMySponsorships } from "@/lib/sponsorships.functions";
import {
  countriesFor,
  pageCount,
  sponsorToday,
  TODAY_ACTION,
  todayRoleFor,
  type TodayRole,
} from "@/lib/today";

const COPY = defineCopy("routes/today", {
  ar: {
    title: "اليوم",
    role: {
      sponsor: "كافل",
      data_entry: "مدخل بيانات",
      supervisor: "مشرف الدولة",
      admin: "الإدارة",
    },
    running: "كفالات قائمة",
    unpaid: "بانتظار الدفع",
    lead: {
      sponsor: "كيف طفلي؟ ما ينتظرك أوّلاً، ثم كفالاتك.",
      data_entry: "ما الذي ينتظرني؟ عملك في دول فريقك.",
      supervisor: "ما الذي عليّ البتّ فيه؟ ما ينتظر قرارك في دولتك.",
      admin: "أين الخطر؟ صندوق القرارات أولاً.",
    },
    action: {
      data_entry: "افتح مكتب الإدخال",
      supervisor: "ابدأ البتّ",
      admin: "افتح صندوق القرارات",
    },
    countries: "دول فريقك",
    conflicts: "خلافات بانتظار البتّ",
    alerts: "تنبيهات مفتوحة",
    inbox: "قرارات تنتظر",
    atLeast: "على الأقل",
    fourEyes: "ما رفعته أنت يبتّ فيه غيرك، والمديرون غير مستثنين.",
    fourEyesEntry: "لا تعتمد عملك بنفسك: يراجعه مشرفٌ آخر.",
    empty: "لا شيء ينتظرك الآن.",
  },
  en: {
    title: "Today",
    role: {
      sponsor: "Sponsor",
      data_entry: "Data entry",
      supervisor: "Country supervisor",
      admin: "Admin team",
    },
    running: "Running sponsorships",
    unpaid: "Awaiting payment",
    lead: {
      sponsor: "How is my child? What waits for you first, then your sponsorships.",
      data_entry: "What is waiting for me? Your work in your team's countries.",
      supervisor: "What must I decide? Items waiting for your decision.",
      admin: "Where is the risk? The decision inbox first.",
    },
    action: {
      data_entry: "Open the entry desk",
      supervisor: "Start deciding",
      admin: "Open the decision inbox",
    },
    countries: "Your team's countries",
    conflicts: "Conflicts awaiting a decision",
    alerts: "Open alerts",
    inbox: "Decisions waiting",
    atLeast: "at least",
    fourEyes: "What you uploaded is settled by someone else; admins are not exempt.",
    fourEyesEntry: "You never approve your own work: another reviewer does.",
    empty: "Nothing is waiting for you now.",
  },
});

export const Route = createFileRoute("/_authenticated/today")({
  head: () => ({
    meta: [{ title: pageTitle("اليوم", false) }, { name: "robots", content: "noindex" }],
  }),
  component: TodayPage,
});

/** الصفحة برأسها الموحّد: أرقام الدور في الرأس، وما تحته هو العمل نفسه. */
function Frame({
  role,
  figures,
  children,
}: {
  role: TodayRole;
  figures?: BandFigure[] | undefined;
  children: ReactNode;
}) {
  const c = useCopy(COPY);
  return (
    <DashboardShell
      title={c.title}
      description={c.lead[role]}
      band={{ role: c.role[role], icon: <Sun />, figures }}
    >
      <div
        data-density={role === "sponsor" ? undefined : "compact"}
        data-today-role={role}
        className="space-y-5"
      >
        {children}
      </div>
    </DashboardShell>
  );
}

function Primary({ to, label }: { to: (typeof TODAY_ACTION)[TodayRole]; label: string }) {
  return (
    <Button asChild size="lg" className="w-full sm:w-auto">
      <Link to={to} data-today-primary>
        {label}
        <DirIcon sense="forward" className="size-4" />
      </Link>
    </Button>
  );
}

function TodayPage() {
  const c = useCopy(COPY);
  const { roles } = Route.useRouteContext();
  const fetchAccess = useServerFn(getMyCountryAccess);
  const access = useQuery({ queryKey: ["my-country-access"], queryFn: () => fetchAccess() });
  const acc = access.data?.ok ? access.data.data : null;
  const role = todayRoleFor(roles, acc);

  if (access.isPending)
    return (
      <Frame role={role}>
        <PanelState pending shape="cards">
          {null}
        </PanelState>
      </Frame>
    );
  if (role === "data_entry") return <EntryToday countries={countriesFor(acc, role).length} />;
  if (role === "supervisor") return <SupervisorToday countries={countriesFor(acc, role)} />;
  if (role === "admin") return <AdminToday />;
  return <SponsorTodayPage />;
}

/** القراءة نفسها التي يقرؤها `SponsorToday` (المفتاح نفسه)، فلا نداء ثانٍ. */
function SponsorTodayPage() {
  const c = useCopy(COPY);
  const fetchList = useServerFn(listMySponsorships);
  const q = useQuery({ queryKey: ["my-sponsorships"], queryFn: () => fetchList() });
  const known = q.isSuccess && !q.data.error;
  const { running, pending } = sponsorToday(known ? q.data.sponsorships : []);
  // بلا كفالةٍ ولا دفعٍ معلّق لا أرقام: الشاشة تدعوه أن يبدأ، لا تعرض له صفرين.
  const none = known && running.length + pending === 0;
  const figure = (label: string, n: number, dot?: string): BandFigure => ({
    label,
    value: known ? String(n) : null,
    waiting: q.isPending,
    dot,
  });
  return (
    <Frame
      role="sponsor"
      figures={
        none ? undefined : [figure(c.running, running.length), figure(c.unpaid, pending, "bg-gold")]
      }
    >
      <SponsorToday />
    </Frame>
  );
}

function EntryToday({ countries }: { countries: number }) {
  const c = useCopy(COPY);
  return (
    <Frame role="data_entry" figures={[{ label: c.countries, value: String(countries) }]}>
      <Primary to={TODAY_ACTION.data_entry} label={c.action.data_entry} />
      <p className="text-sm text-muted-foreground">{c.fourEyesEntry}</p>
    </Frame>
  );
}

function SupervisorToday({ countries }: { countries: string[] }) {
  const c = useCopy(COPY);
  const fetchConflicts = useServerFn(listConflicts);
  const fetchAlerts = useServerFn(listAlerts);
  const q = useQuery({
    queryKey: ["today-supervisor", countries],
    queryFn: async () => {
      const all = await Promise.all(
        countries.flatMap((country) => [
          fetchConflicts({ data: { country } }),
          fetchAlerts({ data: { country } }),
        ]),
      );
      if (all.some((r) => !r.ok)) return null;
      const len = (i: number) => {
        const r = all[i];
        return r?.ok ? r.data.length : 0;
      };
      let conflicts = 0;
      let alerts = 0;
      let more = false;
      countries.forEach((_, i) => {
        const a = pageCount(len(i * 2), QUEUE_PAGE);
        const b = pageCount(len(i * 2 + 1), QUEUE_PAGE);
        conflicts += a.n;
        alerts += b.n;
        more ||= a.more || b.more;
      });
      return { conflicts, alerts, more };
    },
  });
  const d = q.data;
  // عددٌ بلغ حدّ الصفحة هو «على الأقل»: يُكتب بعلامة + وتقول التسمية ذلك.
  const figure = (label: string, n: number | undefined): BandFigure => ({
    label: d?.more ? `${label} (${c.atLeast})` : label,
    value: n === undefined ? null : `${n}${d?.more ? "+" : ""}`,
    waiting: q.isPending,
  });
  return (
    <Frame
      role="supervisor"
      figures={[
        figure(c.conflicts, d?.conflicts),
        figure(c.alerts, d?.alerts),
        { label: c.countries, value: String(countries.length) },
      ]}
    >
      <PanelState
        pending={q.isPending}
        failed={q.isError || d === null}
        onRetry={() => void q.refetch()}
        shape="cards"
      >
        {d && d.conflicts + d.alerts === 0 && <StateChip tone="success">{c.empty}</StateChip>}
        <Primary to={TODAY_ACTION.supervisor} label={c.action.supervisor} />
        <p className="text-sm text-muted-foreground">{c.fourEyes}</p>
      </PanelState>
    </Frame>
  );
}

function AdminToday() {
  const c = useCopy(COPY);
  const fetchInbox = useServerFn(getOverviewInbox);
  const q = useQuery({ queryKey: ["today-admin-inbox"], queryFn: () => fetchInbox() });
  const items = q.data?.ok ? q.data.items : [];
  return (
    <Frame
      role="admin"
      figures={[
        {
          label: c.inbox,
          value: q.data?.ok ? String(items.length) : null,
          waiting: q.isPending,
          dot: "bg-gold",
        },
      ]}
    >
      <PanelState
        pending={q.isPending}
        failed={q.isError || q.data?.ok === false}
        onRetry={() => void q.refetch()}
        shape="cards"
      >
        {items.length === 0 && <StateChip tone="success">{c.empty}</StateChip>}
        <Primary to={TODAY_ACTION.admin} label={c.action.admin} />
        <p className="text-sm text-muted-foreground">{c.fourEyes}</p>
      </PanelState>
    </Frame>
  );
}
