import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { DirIcon } from "@/components/ui/dir-icon";
import { Money } from "@/components/ui/money";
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
    lead: {
      sponsor: "كيف طفلي؟ كفالاتك ودعمك العام في موضعٍ واحد.",
      data_entry: "ما الذي ينتظرني؟ عملك في دول فريقك.",
      supervisor: "ما الذي عليّ البتّ فيه؟ ما ينتظر قرارك في دولتك.",
      admin: "أين الخطر؟ صندوق القرارات أولاً.",
    },
    action: {
      pay: "أكمل الدفع المعلّق",
      child: "اطمئنّ على طفلك",
      start: "ابدأ كفالتك",
      data_entry: "افتح مكتب الإدخال",
      supervisor: "ابدأ البتّ",
      admin: "افتح صندوق القرارات",
    },
    active: "كفالات نشطة",
    pending: "بانتظار الدفع",
    monthly: "التزامك الشهري",
    general: "أو ادعم برنامجاً عاماً دون طفلٍ بعينه",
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
    lead: {
      sponsor: "How is my child? Your sponsorships and general support in one place.",
      data_entry: "What is waiting for me? Your work in your team's countries.",
      supervisor: "What must I decide? Items waiting for your decision.",
      admin: "Where is the risk? The decision inbox first.",
    },
    action: {
      pay: "Complete the pending payment",
      child: "Check on your child",
      start: "Start a sponsorship",
      data_entry: "Open the entry desk",
      supervisor: "Start deciding",
      admin: "Open the decision inbox",
    },
    active: "Active sponsorships",
    pending: "Awaiting payment",
    monthly: "Your monthly commitment",
    general: "Or support a general programme without a specific child",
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

type Tile = { label: string; n: number; more?: boolean };

function Tiles({ tiles }: { tiles: Tile[] }) {
  const c = useCopy(COPY);
  return (
    <dl className="grid gap-3 sm:grid-cols-3">
      {tiles.map((t) => (
        <div key={t.label} className="rounded-2xl border border-border bg-card p-4">
          <dt className="text-sm text-muted-foreground">{t.label}</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums">
            {t.n}
            {t.more && <span className="ms-2 text-xs font-normal">{c.atLeast}</span>}
          </dd>
        </div>
      ))}
    </dl>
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
  const staff = role !== "sponsor";

  return (
    <DashboardShell title={c.title} description={c.lead[role]}>
      <div
        data-density={staff ? "compact" : undefined}
        data-today-role={role}
        className="space-y-5"
      >
        <PanelState pending={access.isPending} shape="cards">
          {role === "sponsor" && <SponsorToday />}
          {role === "data_entry" && <EntryToday countries={countriesFor(acc, role).length} />}
          {role === "supervisor" && <SupervisorToday countries={countriesFor(acc, role)} />}
          {role === "admin" && <AdminToday />}
        </PanelState>
      </div>
    </DashboardShell>
  );
}

function SponsorToday() {
  const c = useCopy(COPY);
  const fetchList = useServerFn(listMySponsorships);
  const q = useQuery({ queryKey: ["my-sponsorships"], queryFn: () => fetchList() });
  const rows = q.data?.sponsorships ?? [];
  const s = sponsorToday(rows);
  const monthly = new Map<string, number>();
  for (const r of rows)
    if (r.status === "active" && !r.cancel_effective_at && r.type === "monthly")
      monthly.set(r.currency, (monthly.get(r.currency) ?? 0) + Number(r.amount));
  return (
    <PanelState
      pending={q.isPending}
      failed={q.isError || Boolean(q.data?.error)}
      onRetry={() => void q.refetch()}
      shape="cards"
    >
      <Tiles
        tiles={[
          { label: c.active, n: s.active },
          { label: c.pending, n: s.pending },
        ]}
      />
      {monthly.size > 0 && (
        <p className="text-sm">
          {c.monthly}:{" "}
          {[...monthly].map(([cur, amt]) => (
            <Money key={cur} amount={amt} currency={cur} className="ms-1 font-bold" />
          ))}
        </p>
      )}
      <Primary to={TODAY_ACTION.sponsor} label={c.action[s.next]} />
      <p className="text-sm">
        <Link
          to="/support"
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          {c.general}
        </Link>
      </p>
    </PanelState>
  );
}

function EntryToday({ countries }: { countries: number }) {
  const c = useCopy(COPY);
  return (
    <>
      <Tiles tiles={[{ label: c.countries, n: countries }]} />
      <Primary to={TODAY_ACTION.data_entry} label={c.action.data_entry} />
      <p className="text-sm text-muted-foreground">{c.fourEyesEntry}</p>
    </>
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
  return (
    <PanelState
      pending={q.isPending}
      failed={q.isError || d === null}
      onRetry={() => void q.refetch()}
      shape="cards"
    >
      <Tiles
        tiles={[
          { label: c.countries, n: countries.length },
          { label: c.conflicts, n: d?.conflicts ?? 0, more: d?.more ?? false },
          { label: c.alerts, n: d?.alerts ?? 0, more: d?.more ?? false },
        ]}
      />
      {d && d.conflicts + d.alerts === 0 && <StateChip tone="success">{c.empty}</StateChip>}
      <Primary to={TODAY_ACTION.supervisor} label={c.action.supervisor} />
      <p className="text-sm text-muted-foreground">{c.fourEyes}</p>
    </PanelState>
  );
}

function AdminToday() {
  const c = useCopy(COPY);
  const fetchInbox = useServerFn(getOverviewInbox);
  const q = useQuery({ queryKey: ["today-admin-inbox"], queryFn: () => fetchInbox() });
  const items = q.data?.ok ? q.data.items : [];
  return (
    <PanelState
      pending={q.isPending}
      failed={q.isError || q.data?.ok === false}
      onRetry={() => void q.refetch()}
      shape="cards"
    >
      <Tiles tiles={[{ label: c.inbox, n: items.length }]} />
      {items.length === 0 && <StateChip tone="success">{c.empty}</StateChip>}
      <Primary to={TODAY_ACTION.admin} label={c.action.admin} />
      <p className="text-sm text-muted-foreground">{c.fourEyes}</p>
    </PanelState>
  );
}
