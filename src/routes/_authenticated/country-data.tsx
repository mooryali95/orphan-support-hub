import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useState } from "react";
import { ClipboardCheck, Copy } from "lucide-react";
import { toast } from "sonner";

import { DashboardShell } from "@/components/DashboardShell";
import { DataEntryDesk } from "@/components/desk/DataEntryDesk";
import { draftItems, fromServerDraft, mergeHints, toServerDraft } from "@/lib/desk/desk-server";
import {
  deleteDeskDraft,
  deskDuplicateHints,
  listDeskDrafts,
  saveDeskDraftServer,
} from "@/lib/desk/desk.functions";
import { CountryWorkspace } from "@/components/admin/countries/CountryWorkspace";
import { Busy, Failed, NeedsUpdate } from "@/components/admin/data/shared";
import { ChildFileSheet } from "@/components/admin/data/WorkTools";
import { AdminSearch } from "@/components/admin/search/AdminSearch";
import { type Tab as WorkTab } from "@/components/admin/data/sources/shared";
import { useCountryFigures } from "@/components/admin/today/CountryTodayStrip";
import { TodayQueue } from "@/components/admin/today/TodayQueue";
import { useUrlFilters } from "@/components/admin/today/useUrlFilters";
import { Button } from "@/components/ui/button";
import {
  TransferTurnsDoor,
  useTransferTurns,
} from "@/components/admin/transfers/TransferTurnsDoor";
import { pageTitle } from "@/config/brand";
import { useAuth } from "@/hooks/useAuth";
import { getMyCountryAccess } from "@/lib/country-access.functions";
import { defineCopy, useCopy } from "@/lib/locale";

// «الأطفال» للقراءة فقط بنطاق دول الفريق؛ تُحمَّل عند فتحها وحدها.
const ChildrenWorkspace = lazy(() => import("@/components/admin/children/ChildrenWorkspace"));
// التحويلات: غلافٌ خفيف يعرف هل تنتظر القارئ خطوة، والشاشة نفسها حين تُفتح.
const TeamTransfers = lazy(() => import("@/components/admin/transfers/TeamTransfers"));
const FundLedgerTools = lazy(() => import("@/components/admin/FundLedgerTools"));

const COPY = defineCopy("routes/country-data", {
  ar: {
    title: "بيانات الدولة",
    role: "فريق الدولة",
    lead: "صحة بيانات دولتك، والرفع من المصادر، والتنبيهات والتعارضات وطابور الربط، بحسب دورك في فريقها.",
    none: "حسابك ليس في فريق أي دولة بعد. يضيفك مشرف الدولة أو الإدارة من «فريق الدولة».",
    roles: [
      ["المشرف", "يحسم التنبيهات والتعارضات ويدير فريق دولته"],
      ["مدخل البيانات", "يرفع ملفّات الدولة من مصادرها، ولا يحسم ما رفعه"],
      ["المطّلع", "يرى صحة البيانات وبنودها دون أن يغيّر شيئاً"],
    ] as Array<[string, string]>,
    yourEmail: "أرسل هذا البريد إلى مشرف دولتك ليضيفك:",
    copy: "انسخ بريدي",
    copied: "نُسخ البريد",
    all: "كل البنود بحسب الدولة",
    allNote:
      "«اليوم» أعلاه تجمع ما ينتظرك من هذه البنود نفسها؛ وهنا ألسنتها كاملةً لكل دولة، مع الرفع والربط.",
    untitled: "مسودّة بلا اسم",
    discardFailed: "لم تُحذف المسودّة. أعد المحاولة.",
    children: "الأطفال",
    funds: "تخصيص الدعم",
    fundsNote:
      "استورد كشف المكتب مسوّداتٍ يعتمدها مشرفٌ آخر، واقرأ تقرير التخصيص لدولتك لكلّ مكتبٍ وعملة.",
    childrenNote:
      "ملفّات أطفال دولتك للقراءة فقط. الإضافة والتعديل من مساراتهما الآمنة، وسبب كلّ قفلٍ في الملف. يُسجَّل كلّ اطّلاعٍ على ملف الطفل.",
  },
  en: {
    title: "Country data",
    role: "Country team",
    lead: "Your country's data health, source uploads, alerts, conflicts and link queue, according to your role on its team.",
    none: "Your account isn't on any country team yet. The country supervisor or the admin team adds you under Country team.",
    roles: [
      ["Supervisor", "Settles alerts and conflicts and manages the country team"],
      ["Data entry", "Uploads the country's files from their sources, and never settles their own"],
      ["Viewer", "Sees data health and items without changing anything"],
    ] as Array<[string, string]>,
    yourEmail: "Send this email to your country supervisor so they can add you:",
    copy: "Copy my email",
    copied: "Email copied",
    all: "All items by country",
    allNote:
      "Today, above, gathers what is waiting for you from these same items; here are their full tabs for each country, with uploads and linking.",
    untitled: "Untitled draft",
    discardFailed: "The draft was not deleted. Try again.",
    children: "Children",
    funds: "Support allocations",
    fundsNote:
      "Import an office statement as drafts for another admin to approve, and read your country's allocation report per office and currency.",
    childrenNote:
      "Your country's child files, read only. Adding and editing go through their safe paths, and each lock says why. Every view of a child file is logged.",
  },
});

export const Route = createFileRoute("/_authenticated/country-data")({
  head: () => ({
    meta: [{ title: pageTitle("بيانات الدولة", false) }, { name: "robots", content: "noindex" }],
  }),
  component: CountryDataPage,
});

/**
 * بوّابة فريق الدولة: مشرفوها ومدخلو بياناتها ومطّلعوها. الخانة نفسها التي تراها
 * الإدارة في «مصادر التحقق»، مقصورةً على دولهم؛ والقاعدة تحرس كل باب (`country_can`).
 */
function CountryDataPage() {
  const c = useCopy(COPY);
  const fetchAccess = useServerFn(getMyCountryAccess);
  const access = useQuery({ queryKey: ["my-country-access"], queryFn: () => fetchAccess() });
  const [country, setCountry] = useState("");
  const [tab, setTab] = useState<WorkTab | undefined>(undefined);
  const [fileId, setFileId] = useState<string | null>(null);
  // the country tabs show the same items as Today: they stay folded until asked for
  const [allOpen, setAllOpen] = useState(false);
  const [childrenOpen, setChildrenOpen] = useState(false);
  const [fundOpen, setFundOpen] = useState(false);
  const [filters, setFilters] = useUrlFilters();
  const res = access.data;
  // من ليس في فريقٍ لا رأس أرقامٍ له: لا يُعدّ له شيء.
  const team = res?.ok && (res.data.admin || res.data.countries.length > 0) ? res.data : null;
  const figures = useCountryFigures({ access: team, onFilter: setFilters });
  const turns = useTransferTurns();
  // كلّ ضغطةٍ على الباب طلب: القسم نفسه يفتح ويأتي إليه القارئ، ولو ضُغط قبل أن يصل كوده.
  const [toTransfers, setToTransfers] = useState(0);

  return (
    <DashboardShell
      title={c.title}
      description={c.lead}
      band={{
        role: c.role,
        icon: <ClipboardCheck />,
        figures: team || access.isPending ? figures : undefined,
      }}
    >
      {access.isPending ? (
        <Busy />
      ) : !res?.ok ? (
        res?.missing ? (
          <NeedsUpdate />
        ) : (
          <Failed onRetry={() => void access.refetch()} />
        )
      ) : !res.data.admin && res.data.countries.length === 0 ? (
        <NoTeam />
      ) : (
        // «اليوم» بنطاق دول الفريق، ثم درج الدولة نفسه الذي تفتحه الإدارة.
        <div className="space-y-12">
          {res.data.countries.some((x) => x.role !== "viewer") && (
            <TransferTurnsDoor count={turns.count} onOpen={() => setToTransfers((n) => n + 1)} />
          )}
          {/* البحث بنطاق دول الفريق: أطفالها وحدهم (`admin_search` يحرس بـcountry_can). */}
          {res.data.countries
            .filter((x) => x.role === "data_entry")
            .map((x) => (
              <EntryDesk key={x.code} country={x.code} />
            ))}
          <AdminSearch
            scope={res.data.admin ? "all" : "country"}
            onPick={(h) => h.kind === "child" && setFileId(h.item.id)}
          />
          <ChildFileSheet id={fileId} onClose={() => setFileId(null)} />
          <TodayQueue
            access={res.data}
            scope={res.data.admin ? "admin" : "country"}
            filters={filters}
            setFilters={setFilters}
            aboveWaiting={turns.waiting}
            onOpenCountry={(code, t) => {
              setCountry(code);
              setTab(t);
              setAllOpen(true);
              requestAnimationFrame(() =>
                document
                  .getElementById("country-work-title")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" }),
              );
            }}
          />
          {res.data.countries.length > 0 && (
            <details
              open={childrenOpen}
              onToggle={(e) => setChildrenOpen(e.currentTarget.open)}
              className="rounded-2xl border border-border"
            >
              <summary className="flex min-h-11 cursor-pointer items-center px-4 py-3 font-bold">
                {c.children}
              </summary>
              <div className="border-t border-border p-4">
                <p className="text-small leading-7 text-muted-foreground">{c.childrenNote}</p>
                {childrenOpen && (
                  <Suspense fallback={<Busy />}>
                    <ChildrenWorkspace
                      team={res.data.countries.map((x) => ({ code: x.code, role: x.role }))}
                    />
                  </Suspense>
                )}
              </div>
            </details>
          )}
          {res.data.countries.some((x) => x.role !== "viewer") && (
            <Suspense fallback={<div className="min-h-12 rounded-2xl border border-border" />}>
              <TeamTransfers
                asked={toTransfers}
                team={res.data.countries
                  .filter((x) => x.role !== "viewer")
                  .map((x) => ({ code: x.code, role: x.role }))}
              />
            </Suspense>
          )}
          {res.data.countries.some((x) => x.role !== "viewer") && (
            <details
              open={fundOpen}
              onToggle={(e) => setFundOpen(e.currentTarget.open)}
              className="rounded-2xl border border-border"
            >
              <summary className="flex min-h-11 cursor-pointer items-center px-4 py-3 font-bold">
                {c.funds}
              </summary>
              <div className="space-y-4 border-t border-border p-4">
                <p className="text-small leading-7 text-muted-foreground">{c.fundsNote}</p>
                {fundOpen && (
                  <Suspense fallback={<Busy />}>
                    <FundLedgerTools
                      team={res.data.countries.map((x) => ({ code: x.code, role: x.role }))}
                    />
                  </Suspense>
                )}
              </div>
            </details>
          )}
          <details
            open={allOpen}
            onToggle={(e) => setAllOpen(e.currentTarget.open)}
            className="group rounded-2xl border border-border"
          >
            <summary className="flex min-h-11 cursor-pointer items-center px-4 py-3 font-bold">
              {c.all}
            </summary>
            <div className="space-y-4 border-t border-border p-4">
              <p className="text-sm leading-7 text-muted-foreground">{c.allNote}</p>
              {allOpen && (
                <CountryWorkspace
                  scope="country"
                  access={res.data}
                  country={country}
                  setCountry={setCountry}
                  tab={tab}
                  setTab={setTab}
                />
              )}
            </div>
          </details>
        </div>
      )}
    </DashboardShell>
  );
}

/** بلا فريق: ما الأدوار، ومن يضيفك، وبريدك أنت وحده لتنسخه (لا بريدَ غيرك). */
function NoTeam() {
  const c = useCopy(COPY);
  const email = useAuth().user?.email ?? null;
  return (
    <section
      aria-labelledby="no-team-title"
      className="rounded-2xl border border-dashed border-border p-6 text-sm sm:p-8"
    >
      <h2 id="no-team-title" className="text-base font-bold">
        {c.none}
      </h2>
      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        {c.roles.map(([role, text]) => (
          <div key={role} className="rounded-xl bg-secondary/40 p-3">
            <dt className="font-bold">{role}</dt>
            <dd className="mt-1 text-muted-foreground leading-6">{text}</dd>
          </div>
        ))}
      </dl>
      {email && (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <p className="text-muted-foreground">{c.yourEmail}</p>
          <bdi dir="ltr" className="font-mono">
            {email}
          </bdi>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() =>
              void navigator.clipboard?.writeText(email).then(() => toast.success(c.copied))
            }
          >
            <Copy className="size-4" aria-hidden="true" />
            {c.copy}
          </Button>
        </div>
      )}
    </section>
  );
}

/**
 * مكتب المدخل لدولةٍ واحدة: المسودّات على الخادم (`desk_draft_*`، كلها بفحص
 * `country_can`) بلا رقم الهوية، وتلميح التكرار على `golden_canon` لسجلات الدولة.
 * المسودّة لا تُعتمد هنا: الرفع يمرّ بالمسار القائم ويحسمه مراجعٌ غير رافعه.
 */
function EntryDesk({ country }: { country: string }) {
  const c = useCopy(COPY);
  const userId = useAuth().user?.id ?? "";
  const list = useServerFn(listDeskDrafts);
  const save = useServerFn(saveDeskDraftServer);
  const remove = useServerFn(deleteDeskDraft);
  const hints = useServerFn(deskDuplicateHints);
  const drafts = useQuery({
    queryKey: ["desk-drafts", country],
    queryFn: () => list({ data: { country } }),
    enabled: Boolean(userId),
  });
  if (!userId) return null;
  const res = drafts.data;
  const rows = res?.ok ? res.data : [];
  return (
    <DataEntryDesk
      userId={userId}
      country={country}
      items={draftItems(rows, c.untitled)}
      known={[]}
      pending={drafts.isPending}
      failed={drafts.isError || (res ? !res.ok : false)}
      onRetry={() => void drafts.refetch()}
      onSave={async (e, id) => {
        const r = await save({ data: { country, id, entry: toServerDraft(e) } });
        if (r.ok) void drafts.refetch();
        return r.ok;
      }}
      onCheckName={async (name) => {
        const r = await hints({ data: { country, name } });
        return r.ok ? mergeHints(r.data, []) : [];
      }}
      onResume={(id) => {
        const d = rows.find((x) => x.id === id);
        return d ? fromServerDraft(d) : null;
      }}
      onDiscard={(id) =>
        void remove({ data: { country, id } }).then((r) => {
          if (r.ok) void drafts.refetch();
          else toast.error(c.discardFailed);
        })
      }
    />
  );
}
