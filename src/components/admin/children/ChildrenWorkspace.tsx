import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useState } from "react";
import { Lock as LockIcon, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChildFileSheet } from "@/components/admin/data/WorkTools";
import { WAMY_PRESENCE } from "@/data/wamy-presence";
import {
  CHILD_LEVELS,
  LEVEL_LABELS,
  VIEWER_KIND_LABELS,
  fieldLocks,
  needsLock,
  type ChildLevel,
} from "@/lib/child-records";
import {
  getChildAccessSummary,
  getChildOverview,
  searchChildren,
} from "@/lib/child-records.functions";
import { setIntakeCountryException } from "@/lib/child-profile.functions";
import { profileErrorText } from "@/lib/child-profile";
import { getChildFile } from "@/lib/golden-record.functions";
import { STATUS_COPY } from "@/components/sponsorship/status-copy";
import { DOC_LABELS, listOrphanDocuments } from "@/lib/intake.functions";
import { formatDate, formatMoney, ORPHAN_STATUS_LABELS } from "@/lib/format";

const SPONSORSHIP_STATUS: Record<string, string> = STATUS_COPY.ar;
const ChildProfileAccess = lazy(() => import("@/components/admin/children/ChildProfileAccess"));
const ChildProfileEntries = lazy(() => import("@/components/admin/children/ChildProfileEntries"));

/**
 * «الأطفال»: مساحةٌ واحدة تجمع البحث وملفّ الطفل. لا كتابة هنا: الإضافة من سجلّ WAMY
 * وطابور الربط («بناء البيانات») أو إدخال الجهة، والتعديل يمرّ بالتقييم ومراجعة شخصٍ ثانٍ.
 */

const select =
  "h-11 rounded-xl border border-border bg-background px-3 text-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="status"
      className="rounded-2xl border border-dashed border-border p-4 text-small text-muted-foreground"
    >
      {children}
    </p>
  );
}

/** دولة فريقٍ ودوره فيها؛ يقصر المنتقي عليها ويُظهر سجلّ الاطّلاع للمشرف وحده. */
export type TeamCountry = { code: string; role: string };

/**
 * بلا `team`: مساحة الإدارة. ومع `team` (بوّابة فريق الدولة): الدول المنتقاة دول الفريق وحدها،
 * بلا «كلّ الدول»، وسجلّ الاطّلاع لمشرف دولة الطفل؛ والقاعدة تحرس كلّ ذلك بـ`country_can`.
 */
export default function ChildrenWorkspace({ team }: { team?: TeamCountry[] } = {}) {
  const run = useServerFn(searchChildren);
  const [q, setQ] = useState("");
  const [country, setCountry] = useState(team?.[0]?.code ?? "");
  const choices = team
    ? WAMY_PRESENCE.filter((c) => team.some((t) => t.code === c.code))
    : WAMY_PRESENCE;
  const supervises = (code: string | null) =>
    !team || team.some((t) => t.code === code && t.role === "supervisor");
  const [status, setStatus] = useState("");
  const [level, setLevel] = useState<"" | ChildLevel>("");
  const [offset, setOffset] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["admin-children", q, country, status, level, offset],
    queryFn: () =>
      run({
        data: {
          q: q.trim() || undefined,
          country: country || null,
          status: status || null,
          level: level || null,
          offset,
        },
      }),
  });
  const res = list.data;

  return (
    <div className="mt-6 space-y-5">
      <section className="rounded-3xl border border-border p-4 text-small leading-7">
        <h2 className="text-title font-bold">كيف يُضاف طفلٌ أو يُعدَّل</h2>
        <ul className="mt-2 list-disc space-y-1 ps-5 text-muted-foreground">
          <li>
            الإضافة من سجلّ WAMY وحده: يُرفع في «بناء البيانات»، وما لا يُطابق ملفّاً ينتظر في طابور
            الربط ليُنشئه مشرفٌ، ولا تُدمج الأسماء تلقائياً.
          </li>
          <li>الجهة الميدانية تقدّم ملفّها من الإدخال، ويراجعه مشرفٌ قبل النشر.</li>
          <li>
            التعديل يمرّ بالتقييم الموحّد: الحقل الحرج يعتمده شخصٌ ثانٍ غير رافعه، ويظهر سبب كلّ
            قفلٍ في ملف الطفل.
          </li>
          <li>التحديثات (صورة، مقطع، ملاحظة) يرفعها فريق الدولة ويعتمدها غير رافعها.</li>
        </ul>
        {!team && (
          <a
            className="mt-2 inline-block font-semibold text-primary underline"
            href="/admin?tab=data"
          >
            إلى بناء البيانات وطابور الربط
          </a>
        )}
      </section>

      {!team && <ProfileAccessSection />}
      {!team && <IntakeExceptionForm />}

      <form
        className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          setOffset(0);
          void list.refetch();
        }}
      >
        <label className="sr-only" htmlFor="children-q">
          ابحث بالرمز أو الاسم
        </label>
        <Input
          id="children-q"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
          placeholder="ابحث بالرمز أو الاسم"
          className="h-11"
        />
        <select
          aria-label="الدولة"
          className={select}
          value={country}
          onChange={(e) => {
            setCountry(e.target.value);
            setOffset(0);
          }}
        >
          {!team && <option value="">كلّ الدول</option>}
          {choices.map((c) => (
            <option key={c.code} value={c.code}>
              {c.nameAr}
            </option>
          ))}
        </select>
        <select
          aria-label="الحالة"
          className={select}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">كلّ الحالات</option>
          {Object.entries(ORPHAN_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label="مستوى التوثيق"
          className={select}
          value={level}
          onChange={(e) => {
            setLevel(e.target.value as "" | ChildLevel);
            setOffset(0);
          }}
        >
          <option value="">كلّ المستويات</option>
          {CHILD_LEVELS.map((l) => (
            <option key={l} value={l}>
              {LEVEL_LABELS[l]}
            </option>
          ))}
        </select>
      </form>

      {list.isPending ? (
        <Note>يُحمَّل…</Note>
      ) : !res?.ok ? (
        <div className="space-y-2">
          <Note>{res?.missing ? "تحتاج القاعدة تحديثاً." : "تعذّرت القراءة."}</Note>
          <Button variant="outline" onClick={() => void list.refetch()}>
            أعد المحاولة
          </Button>
        </div>
      ) : res.data.rows.length === 0 ? (
        <Note>لا ملفّات تطابق البحث.</Note>
      ) : (
        <>
          <p className="text-caption text-muted-foreground">
            {res.data.total.toLocaleString("ar-u-nu-latn")} ملفّاً
          </p>
          <ul className="divide-y divide-border rounded-3xl border border-border">
            {res.data.rows.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(r.id)}
                  aria-expanded={openId === r.id}
                  className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-start hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>
                    <span className="block text-body font-semibold">{r.name}</span>
                    <span className="block text-caption text-muted-foreground">
                      <bdi dir="ltr">{r.code}</bdi> · {r.country ?? "—"} ·{" "}
                      {ORPHAN_STATUS_LABELS[r.status] ?? r.status}
                    </span>
                  </span>
                  <span className="text-caption text-muted-foreground">
                    {LEVEL_LABELS[r.level]} · كفلاء {r.sponsors}
                    {r.open_conflicts > 0 ? ` · خلافات ${r.open_conflicts}` : ""}
                  </span>
                </button>
                {openId === r.id && (
                  <ChildDetail id={r.id} accessLog={supervises(r.country)} admin={!team} />
                )}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - 50))}
            >
              السابق
            </Button>
            <Button
              variant="outline"
              disabled={offset + 50 >= res.data.total}
              onClick={() => setOffset(offset + 50)}
            >
              التالي
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-title font-bold">{title}</h3>
      {children}
    </section>
  );
}

function ChildDetail({ id, accessLog, admin }: { id: string; accessLog: boolean; admin: boolean }) {
  const fetchOverview = useServerFn(getChildOverview);
  const fetchFile = useServerFn(getChildFile);
  const fetchDocs = useServerFn(listOrphanDocuments);
  const [sheet, setSheet] = useState(false);
  const ov = useQuery({
    queryKey: ["child-overview", id],
    queryFn: () => fetchOverview({ data: { id } }),
  });
  const file = useQuery({
    queryKey: ["child-file", id, "workspace"],
    queryFn: () => fetchFile({ data: { id } }),
  });
  const docs = useQuery({
    queryKey: ["child-docs", id],
    queryFn: () => fetchDocs({ data: { orphanId: id } }),
  });

  if (ov.isPending)
    return (
      <div className="px-4 pb-4">
        <Note>يُحمَّل الملف…</Note>
      </div>
    );
  if (!ov.data?.ok)
    return (
      <div className="px-4 pb-4">
        <Note>تعذّرت قراءة الملف أو أنّه خارج نطاقك.</Note>
      </div>
    );
  const o = ov.data.data;
  const active = (o.sponsorships["active"] ?? 0) + (o.sponsorships["paused"] ?? 0);
  const nLock = needsLock(o.status);
  const cur = o.currency ?? "";
  const money = (n: unknown) => (cur ? formatMoney(Number(n ?? 0), cur) : String(Number(n ?? 0)));

  return (
    <div className="space-y-6 border-t border-border bg-muted/20 px-4 py-5 text-small leading-7">
      <Section title="البيانات">
        <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <div>
            <dt className="inline text-muted-foreground">الحالة: </dt>
            <dd className="inline">{ORPHAN_STATUS_LABELS[o.status] ?? o.status}</dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">الجهة: </dt>
            <dd className="inline">{o.org ?? "—"}</dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">الاحتياج الشهري: </dt>
            <dd className="inline">{money(o.need)}</dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground">المموَّل: </dt>
            <dd className="inline">{money(o.funded)}</dd>
          </div>
          {(o.funded_other ?? []).length > 0 && (
            <div className="sm:col-span-2">
              <dt className="inline text-muted-foreground">
                كفالات بعملة أخرى لا تدخل في المموَّل:{" "}
              </dt>
              <dd className="inline">
                {o.funded_other.map((x) => formatMoney(Number(x.amount), x.currency)).join(" · ")}
              </dd>
            </div>
          )}
        </dl>
        <Button variant="outline" onClick={() => setSheet(true)}>
          ملف المصادر وتاريخ الحقول
        </Button>
        <ChildFileSheet id={sheet ? id : null} onClose={() => setSheet(false)} />
      </Section>

      <Section title="الاحتياجات">
        {o.needs.length === 0 ? (
          <p className="text-muted-foreground">لا احتياجات مسجّلة.</p>
        ) : (
          <ul className="space-y-1">
            {o.needs.map((n, i) => (
              <li key={i}>
                {n.title} — {money(n.amount)}
              </li>
            ))}
          </ul>
        )}
        {nLock && <LockLine reason={nLock.reason} approver={nLock.approver} />}
      </Section>

      <Section title="التوثيق والكفالة">
        <p>
          المستوى:{" "}
          {LEVEL_LABELS[(o.verification?.level as ChildLevel) ?? "under_review"] ?? "قيد التحقق"}
          {" · "}
          {o.accepts ? "يقبل كفالةً جديدة" : "لا يقبل كفالةً جديدة الآن"}
          {o.open_conflicts > 0 ? ` · خلافات مفتوحة ${o.open_conflicts}` : ""}
        </p>
        <p>
          الكفالات:{" "}
          {Object.keys(o.sponsorships).length === 0
            ? "لا كفالات"
            : Object.entries(o.sponsorships)
                .map(([k, v]) => `${SPONSORSHIP_STATUS[k] ?? "أخرى"} ${v}`)
                .join(" · ")}
        </p>
      </Section>

      <Section title="الحقول وأقفالها">
        {file.isPending ? (
          <p className="text-muted-foreground">يُحمَّل…</p>
        ) : !file.data?.ok ? (
          <p className="text-muted-foreground">لا ملف مصادر لهذا الطفل بعد، أو هو خارج نطاقك.</p>
        ) : file.data.data.fields.length === 0 ? (
          <p className="text-muted-foreground">لم تصل ملاحظاتٌ من المصادر بعد.</p>
        ) : (
          <ul className="space-y-2">
            {file.data.data.fields.map((f) => {
              const locks = fieldLocks(f, active);
              return (
                <li key={f.field} className="rounded-2xl border border-border p-3">
                  <p className="font-semibold">
                    {f.field}:{" "}
                    <span className="font-normal">{f.value == null ? "—" : String(f.value)}</span>
                  </p>
                  {locks.length === 0 ? (
                    <p className="text-caption text-muted-foreground">
                      يُعدَّل من مصدره المالك ويمرّ بالتقييم.
                    </p>
                  ) : (
                    locks.map((l, i) => (
                      <LockLine key={i} reason={l.reason} approver={l.approver} />
                    ))
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="الوثائق">
        {docs.isPending ? (
          <p className="text-muted-foreground">يُحمَّل…</p>
        ) : !docs.data?.ok ? (
          <p className="text-muted-foreground">الوثائق خلف بوّابة الاطّلاع، وليست ضمن صلاحيتك.</p>
        ) : docs.data.documents.length === 0 ? (
          <p className="text-muted-foreground">لا وثائق.</p>
        ) : (
          <ul className="space-y-1">
            {docs.data.documents.map((d) => (
              <li key={d.id}>
                {DOC_LABELS[d.kind as string] ?? String(d.kind)} —{" "}
                {d.verified ? "موثّقة" : "غير موثّقة"} · {formatDate(d.created_at)}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="خطّ التحديثات">
        {o.updates.length === 0 ? (
          <p className="text-muted-foreground">لا تحديثات.</p>
        ) : (
          <ol className="space-y-1 border-s border-border ps-4">
            {o.updates.map((u) => (
              <li key={u.id}>
                <span className="text-caption text-muted-foreground">
                  {formatDate(u.created_at)} · {u.kind} ·{" "}
                  {u.status === "approved"
                    ? "معتمد"
                    : u.status === "pending"
                      ? "ينتظر الاعتماد"
                      : "مرفوض"}
                </span>
                <span className="block">{u.caption}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="text-caption text-muted-foreground">
          يرفع التحديث فريق الدولة من «بناء البيانات ← التحديثات»، ويعتمده غير رافعه.
        </p>
      </Section>

      {accessLog && <AccessPanel id={id} />}
      <ProfileEntriesSection orphanId={id} />
      {admin && <ProfileAccessSection orphanId={id} />}
    </div>
  );
}

function LockLine({ reason, approver }: { reason: string; approver: string }) {
  return (
    <p className="mt-1 flex gap-2 text-caption">
      <LockIcon className="mt-1 size-4 shrink-0" aria-hidden="true" />
      <span>
        {reason} <span className="text-muted-foreground">من يعتمد: {approver}</span>
      </span>
    </p>
  );
}

function AccessPanel({ id }: { id: string }) {
  const fetchSummary = useServerFn(getChildAccessSummary);
  const q = useQuery({
    queryKey: ["child-access", id],
    queryFn: () => fetchSummary({ data: { id } }),
  });
  return (
    <Section title="من اطّلع على الملف">
      {q.isPending ? (
        <p className="text-muted-foreground">يُحمَّل…</p>
      ) : !q.data?.ok ? (
        <p className="text-muted-foreground">
          {q.data?.error === "mfa_required"
            ? "سجلّ الاطّلاع يحتاج جلسةً بعاملٍ ثانٍ."
            : "سجلّ الاطّلاع لمشرف المنصّة ومشرف الدولة وحدهما."}
        </p>
      ) : (
        <>
          {q.data.data.alert && (
            <p
              role="alert"
              className="flex gap-2 rounded-2xl border border-destructive p-3 text-destructive"
            >
              <TriangleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
              اطّلع {q.data.data.distinct_24h} أشخاصٍ مختلفين خلال 24 ساعة (العتبة{" "}
              {q.data.data.threshold}). راجع السبب.
            </p>
          )}
          <p>
            {q.data.data.total} اطّلاعاً من {q.data.data.distinct_viewers} شخصاً.{" "}
            {Object.entries(q.data.data.by_kind)
              .map(([k, v]) => `${VIEWER_KIND_LABELS[k] ?? k}: ${v.views} (${v.viewers})`)
              .join(" · ")}
          </p>
          <ul className="space-y-1">
            {q.data.data.recent.map((r, i) => (
              <li key={i} className="text-caption">
                <bdi dir="ltr">{r.viewer ?? "—"}</bdi> · {VIEWER_KIND_LABELS[r.kind] ?? r.kind} ·{" "}
                {formatDate(r.at)}
              </li>
            ))}
          </ul>
          <p className="text-caption text-muted-foreground">
            سطرٌ لكلّ شخصٍ في الساعة، ويُمحى بعد 24 شهراً.
          </p>
        </>
      )}
    </Section>
  );
}

/** إدخالات الملفّ الكامل لفريق الدولة والإدارة: تُحمَّل عند الفتح وحده. */
function ProfileEntriesSection({ orphanId }: { orphanId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Section title="التعليم والأنشطة والملخّص الصحّي">
      <p className="text-muted-foreground">
        إدخالاتٌ للملفّ الكامل، لا يراها كافلٌ إلا بمنحٍ من الإدارة.
      </p>
      {open ? (
        <Suspense fallback={<p className="text-muted-foreground">يُحمَّل…</p>}>
          <ChildProfileEntries orphanId={orphanId} />
        </Suspense>
      ) : (
        <Button variant="outline" className="mt-2" onClick={() => setOpen(true)}>
          فتح الإدخالات
        </Button>
      )}
    </Section>
  );
}

/** إفصاح الملفّ الكامل: يُحمَّل عند الفتح وحده، وللإدارة وحدها (aal2 في الخادم والقاعدة). */
function ProfileAccessSection({ orphanId }: { orphanId?: string | undefined }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-3xl border border-border p-4 text-small leading-7">
      <h3 className="text-title font-bold">
        {orphanId ? "من يرى الملفّ الكامل" : "إفصاح ملفّ الطفل: الطلبات والمنح والوسوم"}
      </h3>
      <p className="text-muted-foreground">
        المنع هو الأصل: لا يرى أحدٌ قسماً من الملفّ إلا بمنحٍ من الإدارة بسبب، ويُسحب متى شئتم.
      </p>
      {open ? (
        <Suspense fallback={<p className="text-muted-foreground">يُحمَّل…</p>}>
          <ChildProfileAccess orphanId={orphanId} />
        </Suspense>
      ) : (
        <Button variant="outline" className="mt-2" onClick={() => setOpen(true)}>
          فتح
        </Button>
      )}
    </section>
  );
}

/**
 * الطفل وجهته في دولةٍ واحدة (20261228120000)؛ الاستثناء جهةٌ ودولة بسببٍ مكتوب، يسجّله مشرف
 * بجلسة aal2 ويُدقَّق، ويُرفع بسبب.
 */
function IntakeExceptionForm() {
  const setFn = useServerFn(setIntakeCountryException);
  const [org, setOrg] = useState("");
  const [country, setCountry] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const ok =
    /^[0-9a-f-]{36}$/i.test(org.trim()) && /^[A-Z]{2}$/.test(country) && reason.trim().length >= 10;
  const send = async (on: boolean) => {
    const r = await setFn({ data: { orgId: org.trim(), country, on, reason: reason.trim() } });
    setMsg(
      r.ok
        ? r.data.changed
          ? on
            ? "سُجِّل الاستثناء."
            : "رُفع الاستثناء."
          : "لا تغيير."
        : r.error === "same_country"
          ? "هذه دولة الجهة نفسها."
          : profileErrorText(r.error),
    );
  };
  return (
    <section className="rounded-3xl border border-border p-4 text-small leading-7">
      <h3 className="text-title font-bold">استثناء دولة الإدخال</h3>
      <p className="text-muted-foreground">
        تسجّل الجهة أطفال دولتها وحدها. لجهةٍ تكفل أطفالاً من دولةٍ أخرى استثناءٌ بسببٍ مكتوب.
      </p>
      <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_6rem]">
        <Input
          aria-label="معرّف الجهة"
          dir="ltr"
          placeholder="org id"
          value={org}
          onChange={(e) => setOrg(e.target.value)}
        />
        <Input
          aria-label="رمز دولة الطفل"
          dir="ltr"
          maxLength={2}
          placeholder="XK"
          value={country}
          onChange={(e) => setCountry(e.target.value.toUpperCase())}
        />
      </div>
      <Input
        className="mt-2"
        aria-label="السبب (عشرة أحرف على الأقل)"
        placeholder="السبب"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button disabled={!ok} onClick={() => void send(true)}>
          تسجيل الاستثناء
        </Button>
        <Button variant="outline" disabled={!ok} onClick={() => void send(false)}>
          رفعه
        </Button>
      </div>
      {msg && (
        <p role="status" className="mt-2 text-caption text-muted-foreground">
          {msg}
        </p>
      )}
    </section>
  );
}
