import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  profileErrorText,
  SECTION_LABELS,
  type ChildProfile,
  type ProfileItem,
  type ProfileSection,
} from "@/lib/child-profile";
import { getChildProfile, requestChildProfileSection } from "@/lib/child-profile.functions";
import { formatDate } from "@/lib/format";
import { defineCopy, useCopy } from "@/lib/locale";

/**
 * ملفّ الطفل الكامل للمطّلع: ما منحته الإدارة وحده (20261228117000). القاعدة تقرّر وتسجّل كلّ
 * قراءة؛ الصور روابط موقَّعة لعشر دقائق. وما لم يُمنح يُطلب بسبب، والإدارة تحسم.
 */
const COPY = defineCopy("components/child-profile/ChildProfilePage", {
  ar: {
    loading: "يُحمَّل الملف…",
    unavailable: "هذا الملف غير متاح لك.",
    intro: "تعرض هذه الصفحة ما أذنت لك به الندوة من ملفّ الطفل، وكلّ اطّلاعٍ يُسجَّل حمايةً للطفل.",
    nothing: "لم يُمنح لك قسمٌ بعد. يمكنك طلب ما تودّ الاطّلاع عليه.",
    name: "الاسم",
    birth: "تاريخ الميلاد",
    place: "المكان",
    stage: "المرحلة",
    empty: "لا شيء مسجَّل بعد.",
    photoAlt: "صورة من تحديثات الطفل",
    requestTitle: "طلب الاطّلاع على قسم",
    requestHint: "اكتب سبب طلبك (عشرة أحرف على الأقل). تحسم الإدارة الطلب وتُعلمك.",
    section: "القسم",
    reason: "السبب",
    send: "إرسال الطلب",
    sent: "أُرسل طلبك، وستحسمه الإدارة.",
    myRequests: "طلباتي",
    pending: "ينتظر الحسم",
    approved: "مقبول",
    rejected: "مرفوض",
  },
  en: {
    loading: "Loading the profile…",
    unavailable: "This profile is not available to you.",
    intro:
      "This page shows what WAMY has allowed you to see of the child's profile. Every view is logged to protect the child.",
    nothing: "No section has been granted to you yet. You can request what you would like to see.",
    name: "Name",
    birth: "Date of birth",
    place: "Place",
    stage: "Stage",
    empty: "Nothing recorded yet.",
    photoAlt: "A photo from the child's updates",
    requestTitle: "Request access to a section",
    requestHint: "Write your reason (at least ten characters). The admins decide and let you know.",
    section: "Section",
    reason: "Reason",
    send: "Send request",
    sent: "Your request was sent for an admin decision.",
    myRequests: "My requests",
    pending: "Awaiting decision",
    approved: "Approved",
    rejected: "Declined",
  },
});

export function ChildProfilePage({ orphanId }: { orphanId: string }) {
  const c = useCopy(COPY);
  const fetchProfile = useServerFn(getChildProfile);
  const q = useQuery({
    queryKey: ["child-profile", orphanId],
    queryFn: () => fetchProfile({ data: { orphanId } }),
  });
  if (q.isPending) return <p role="status">{c.loading}</p>;
  if (!q.data?.ok) return <p role="status">{c.unavailable}</p>;
  const p = q.data.data;
  return (
    <div className="space-y-6 text-body leading-8">
      <p className="text-muted-foreground">{c.intro}</p>
      {p.granted.length === 0 && <p role="status">{c.nothing}</p>}
      {p.granted.map((s) => (
        <section key={s} className="space-y-2 rounded-3xl border border-border p-4">
          <h2 className="text-h3 font-bold">{SECTION_LABELS[s]}</h2>
          <SectionBody profile={p} section={s} />
        </section>
      ))}
      {p.requestable.length > 0 && <RequestForm orphanId={orphanId} profile={p} />}
      {p.requests.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-h3 font-bold">{c.myRequests}</h2>
          <ul className="space-y-1 text-small">
            {p.requests.map((r) => (
              <li key={r.id}>
                {SECTION_LABELS[r.section]} · {c[r.status]} · {formatDate(r.at)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Items({ items }: { items: ProfileItem[] }) {
  const c = useCopy(COPY);
  if (items.length === 0) return <p className="text-muted-foreground">{c.empty}</p>;
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.id}>
          <span className="block text-caption text-muted-foreground">
            {formatDate(i.date ?? i.at ?? "")}
          </span>
          {i.body ?? i.caption}
        </li>
      ))}
    </ul>
  );
}

function SectionBody({ profile, section }: { profile: ChildProfile; section: ProfileSection }) {
  const c = useCopy(COPY);
  const s = profile.sections;
  if (section === "identity" && s.identity) {
    const id = s.identity;
    return (
      <dl className="grid gap-1 sm:grid-cols-2">
        <div>
          <dt className="inline text-muted-foreground">{c.name}: </dt>
          <dd className="inline">{id.name}</dd>
        </div>
        <div>
          <dt className="inline text-muted-foreground">{c.birth}: </dt>
          <dd className="inline">{id.birth_date ? formatDate(id.birth_date) : "—"}</dd>
        </div>
        <div>
          <dt className="inline text-muted-foreground">{c.place}: </dt>
          <dd className="inline">{[id.city, id.region, id.country].filter(Boolean).join("، ")}</dd>
        </div>
      </dl>
    );
  }
  if (section === "photos" && s.photos) {
    const items = s.photos.items.filter((i) => i.url);
    if (items.length === 0) return <p className="text-muted-foreground">{c.empty}</p>;
    return (
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map((i) => (
          <li key={i.id}>
            {i.kind === "video" ? (
              <video
                controls
                preload="none"
                poster={i.poster_url ?? undefined}
                src={i.url ?? undefined}
                className="w-full rounded-2xl"
              />
            ) : (
              <img
                src={i.url ?? undefined}
                alt={i.caption || c.photoAlt}
                loading="lazy"
                className="w-full rounded-2xl object-cover"
              />
            )}
          </li>
        ))}
      </ul>
    );
  }
  if (section === "education" && s.education) {
    return (
      <>
        {s.education.stage && (
          <p>
            {c.stage}: {s.education.stage}
          </p>
        )}
        <Items items={s.education.items} />
      </>
    );
  }
  const list =
    section === "health_summary"
      ? s.health_summary
      : section === "activities"
        ? s.activities
        : section === "updates"
          ? s.updates
          : undefined;
  return <Items items={list?.items ?? []} />;
}

function RequestForm({ orphanId, profile }: { orphanId: string; profile: ChildProfile }) {
  const c = useCopy(COPY);
  const qc = useQueryClient();
  const send = useServerFn(requestChildProfileSection);
  const open = profile.requestable.filter(
    (s) => !profile.requests.some((r) => r.section === s && r.status === "pending"),
  );
  const [section, setSection] = useState<ProfileSection | "">(open[0] ?? "");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (open.length === 0) return null;
  return (
    <form
      className="space-y-3 rounded-3xl border border-border p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!section) return;
        setBusy(true);
        const r = await send({ data: { orphanId, section, reason: reason.trim() } });
        setBusy(false);
        setMsg(r.ok ? c.sent : profileErrorText(r.error));
        if (r.ok) {
          setReason("");
          void qc.invalidateQueries({ queryKey: ["child-profile", orphanId] });
        }
      }}
    >
      <h2 className="text-h3 font-bold">{c.requestTitle}</h2>
      <p className="text-small text-muted-foreground">{c.requestHint}</p>
      <label className="block">
        <span className="block text-small font-semibold">{c.section}</span>
        <select
          className="h-11 w-full rounded-xl border border-border bg-background px-3 text-small"
          value={section}
          onChange={(e) => setSection(e.target.value as ProfileSection)}
        >
          {open.map((s) => (
            <option key={s} value={s}>
              {SECTION_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="block text-small font-semibold">{c.reason}</span>
        <textarea
          className="min-h-24 w-full rounded-xl border border-border bg-background p-3 text-small"
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <Button type="submit" disabled={busy || reason.trim().length < 10}>
        {c.send}
      </Button>
      {msg && (
        <p role="status" className="text-small">
          {msg}
        </p>
      )}
    </form>
  );
}
