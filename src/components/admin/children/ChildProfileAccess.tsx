import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  cleanTags,
  DISCLOSURE_LEVELS,
  LEVEL_TEXT,
  PROFILE_SECTIONS,
  profileErrorText,
  SECTION_LABELS,
  TRUSTED_TAG,
  type DisclosureLevel,
  type ProfileSection,
} from "@/lib/child-profile";
import {
  decideChildProfileRequest,
  getChildProfileAdmin,
  getPhotoProposals,
  grantChildProfileSection,
  renewChildProfileGrant,
  revokeChildProfileGrant,
  settlePhotoProposal,
  setProfileSectionLevel,
  setViewerTag,
} from "@/lib/child-profile.functions";
import { formatDate } from "@/lib/format";

/**
 * إفصاح ملفّ الطفل (20261228117000): مع `orphanId` لوحةُ طفلٍ واحد (طلباته ومنحه ومنحٌ جديد)،
 * وبدونه لوحة الإدارة العامّة (مستويات الأقسام، ووسوم المطّلعين، والطلبات والمنح بالتصفية).
 * كلّ فعلٍ بجلسة aal2 وبسبب، والقاعدة تحرس ذلك وتسجّله.
 */

const select =
  "h-11 rounded-xl border border-border bg-background px-3 text-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Msg({ text }: { text: string | null }) {
  return text ? (
    <p role="status" className="text-caption text-muted-foreground">
      {text}
    </p>
  ) : null;
}

function toIso(date: string): string | null {
  return date ? new Date(`${date}T23:59:59Z`).toISOString() : null;
}

export default function ChildProfileAccess({ orphanId }: { orphanId?: string | undefined }) {
  const qc = useQueryClient();
  const fetchState = useServerFn(getChildProfileAdmin);
  const decide = useServerFn(decideChildProfileRequest);
  const grant = useServerFn(grantChildProfileSection);
  const revoke = useServerFn(revokeChildProfileGrant);
  const tagFn = useServerFn(setViewerTag);
  const levelFn = useServerFn(setProfileSectionLevel);
  const fetchProposals = useServerFn(getPhotoProposals);
  const settle = useServerFn(settlePhotoProposal);
  const renew = useServerFn(renewChildProfileGrant);

  const [tag, setTag] = useState("");
  const [viewerTag, setViewerTagFilter] = useState("");
  const [status, setStatus] = useState<"pending" | "approved" | "rejected" | "">("pending");
  const [inactive, setInactive] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const key = ["child-profile-admin", orphanId ?? null, tag, viewerTag, status, inactive];
  const state = useQuery({
    queryKey: key,
    queryFn: () =>
      fetchState({
        data: {
          orphanId: orphanId ?? null,
          tag: tag.trim().toLowerCase() || null,
          viewerTag: viewerTag.trim().toLowerCase() || null,
          status: status || null,
          includeInactive: inactive,
        },
      }),
  });
  const proposals = useQuery({
    queryKey: ["child-profile-admin", "proposals", orphanId ?? null],
    queryFn: () => fetchProposals({ data: { orphanId: orphanId ?? null } }),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["child-profile-admin"] });
  const done = (r: { ok: boolean; error?: string }, ok: string) => {
    setMsg(r.ok ? ok : profileErrorText(r.error));
    if (r.ok) void refresh();
  };

  if (state.isPending) return <Msg text="يُحمَّل…" />;
  if (!state.data?.ok) return <Msg text={profileErrorText(state.data?.error)} />;
  const s = state.data.data;

  return (
    <div className="space-y-4">
      <Msg text={msg} />

      {!orphanId && (
        <>
          <fieldset className="space-y-2">
            <legend className="font-semibold">مستوى إفصاح كلّ قسم</legend>
            <ul className="space-y-2">
              {s.sections.map((sec) => (
                <LevelRow
                  key={sec.section}
                  section={sec.section}
                  level={sec.level}
                  onSave={async (level, reason) =>
                    done(
                      await levelFn({ data: { section: sec.section, level, reason } }),
                      "حُفظ المستوى.",
                    )
                  }
                />
              ))}
            </ul>
          </fieldset>
          <TagForm
            onSave={async (email, t, on, reason) =>
              done(
                await tagFn({ data: { viewerEmail: email, tag: t, on, reason } }),
                on ? "وُسم المطّلع." : "أُزيل الوسم.",
              )
            }
          />
          <div className="grid gap-2 sm:grid-cols-4">
            <Input
              aria-label="وسم المنح"
              placeholder="وسم المنح (مثل request)"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
            />
            <Input
              aria-label="وسم المطّلع"
              placeholder={`وسم المطّلع (مثل ${TRUSTED_TAG})`}
              value={viewerTag}
              onChange={(e) => setViewerTagFilter(e.target.value)}
            />
            <select
              aria-label="حالة الطلب"
              className={select}
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
            >
              <option value="pending">طلباتٌ تنتظر</option>
              <option value="approved">مقبولة</option>
              <option value="rejected">مرفوضة</option>
              <option value="">كلّ الطلبات</option>
            </select>
            <label className="flex items-center gap-2 text-small">
              <input
                type="checkbox"
                checked={inactive}
                onChange={(e) => setInactive(e.target.checked)}
              />
              المنح المنتهية والمسحوبة أيضاً
            </label>
          </div>
        </>
      )}

      <section className="space-y-2">
        <h4 className="font-semibold">منح صورٍ ينتظر مشرفاً ثانياً</h4>
        <p className="text-caption text-muted-foreground">
          الصور بعينين: مشرفٌ يقترح وآخر يعتمد، وبعد موافقة الوليّ الموثَّقة لهذا الطفل وحده.
        </p>
        {!proposals.data?.ok ? (
          <p className="text-muted-foreground">
            {proposals.isPending ? "يُحمَّل…" : profileErrorText(proposals.data?.error)}
          </p>
        ) : proposals.data.data.proposals.length === 0 ? (
          <p className="text-muted-foreground">لا اقتراحات.</p>
        ) : (
          <ul className="space-y-2">
            {proposals.data.data.proposals.map((p) => (
              <li key={p.id} className="rounded-2xl border border-border p-3">
                <p>
                  {p.code} · <bdi dir="ltr">{p.viewer ?? "—"}</bdi> · حتى {formatDate(p.expires_at)}
                  {p.request_id && " · من طلب"}
                </p>
                <p className="text-muted-foreground">{p.reason}</p>
                {!p.consent && (
                  <p className="text-caption">لا موافقة وليٍّ موثَّقة الآن؛ لا يُعتمد.</p>
                )}
                {p.mine ? (
                  <p className="text-caption">اقترحتَه أنت؛ يعتمده مشرفٌ آخر.</p>
                ) : (
                  <SettleForm
                    canApprove={p.consent}
                    onSettle={async (approve, why) =>
                      done(
                        await settle({ data: { proposalId: p.id, approve, reason: why } }),
                        approve ? "اعتُمد منح الصور." : "رُفض الاقتراح.",
                      )
                    }
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h4 className="font-semibold">طلبات الاطّلاع</h4>
        {s.requests.length === 0 ? (
          <p className="text-muted-foreground">لا طلبات.</p>
        ) : (
          <ul className="space-y-2">
            {s.requests.map((r) => (
              <li key={r.id} className="rounded-2xl border border-border p-3">
                <p>
                  {r.code} · {SECTION_LABELS[r.section]} · <bdi dir="ltr">{r.requester ?? "—"}</bdi>
                  {r.requester_tags.length > 0 && ` · ${r.requester_tags.join("، ")}`} ·{" "}
                  {formatDate(r.created_at)}
                </p>
                <p className="text-muted-foreground">{r.reason}</p>
                {r.status === "pending" ? (
                  <DecideForm
                    onDecide={async (approve, note, expires, t) =>
                      done(
                        await decide({
                          data: { requestId: r.id, approve, note, expiresAt: expires, tags: t },
                        }),
                        approve
                          ? r.section === "photos"
                            ? "اقتُرح منح الصور؛ يعتمده مشرفٌ آخر."
                            : "قُبل الطلب ومُنح القسم."
                          : "رُفض الطلب.",
                      )
                    }
                  />
                ) : (
                  <p className="text-caption">
                    {r.status === "approved" ? "مقبول" : "مرفوض"} · {r.decision_note}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h4 className="font-semibold">المنح</h4>
        {s.grants.length === 0 ? (
          <p className="text-muted-foreground">لا منح. المنع هو الأصل.</p>
        ) : (
          <ul className="space-y-2">
            {s.grants.map((g) => (
              <li key={g.id} className="rounded-2xl border border-border p-3">
                <p>
                  {g.code} · {SECTION_LABELS[g.section]} · <bdi dir="ltr">{g.viewer ?? "—"}</bdi>
                  {g.viewer_tags.length > 0 && ` · ${g.viewer_tags.join("، ")}`}
                </p>
                <p className="text-caption text-muted-foreground">
                  {g.reason} · منذ {formatDate(g.granted_at)}
                  {g.expires_at ? ` · حتى ${formatDate(g.expires_at)}` : " · بلا انتهاء"}{" "}
                  {g.tags.length > 0 && ` · وسوم: ${g.tags.join("، ")}`}
                  {g.request_id && " · من طلب"}
                  {!g.active && " · غير سارٍ"}
                </p>
                {g.revoked_at == null && (
                  <>
                    <RenewForm
                      onRenew={async (until, reason) =>
                        done(
                          await renew({ data: { grantId: g.id, until, reason } }),
                          "جُدِّد المنح.",
                        )
                      }
                    />
                    <RevokeForm
                      onRevoke={async (reason) =>
                        done(await revoke({ data: { grantId: g.id, reason } }), "سُحب المنح.")
                      }
                    />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {orphanId && (
        <GrantForm
          onGrant={async (email, section, expires, reason, t) =>
            done(
              await grant({
                data: {
                  orphanId,
                  viewerEmail: email,
                  section,
                  expiresAt: expires,
                  reason,
                  tags: t,
                },
              }),
              section === "photos" ? "اقتُرح منح الصور؛ يعتمده مشرفٌ آخر." : "مُنح القسم.",
            )
          }
        />
      )}
    </div>
  );
}

function LevelRow({
  section,
  level,
  onSave,
}: {
  section: ProfileSection;
  level: DisclosureLevel;
  onSave: (level: DisclosureLevel, reason: string) => Promise<void>;
}) {
  const [next, setNext] = useState<DisclosureLevel>(level);
  const [reason, setReason] = useState("");
  return (
    <li className="grid gap-2 sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)_auto]">
      <span className="self-center font-semibold">{SECTION_LABELS[section]}</span>
      <select
        aria-label={`مستوى ${SECTION_LABELS[section]}`}
        className={select}
        value={next}
        onChange={(e) => setNext(e.target.value as DisclosureLevel)}
      >
        {DISCLOSURE_LEVELS.map((l) => (
          <option key={l} value={l}>
            {LEVEL_TEXT[l]}
          </option>
        ))}
      </select>
      <Input
        aria-label="السبب"
        placeholder="السبب"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button
        variant="outline"
        disabled={next === level || reason.trim().length < 3}
        onClick={() => void onSave(next, reason.trim())}
      >
        حفظ
      </Button>
    </li>
  );
}

function TagForm({
  onSave,
}: {
  onSave: (email: string, tag: string, on: boolean, reason: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [tag, setTag] = useState(TRUSTED_TAG);
  const [reason, setReason] = useState("");
  const ok = email.includes("@") && /^[a-z0-9_]{2,40}$/.test(tag) && reason.trim().length >= 3;
  return (
    <fieldset className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_minmax(0,1fr)_auto_auto]">
      <legend className="mb-1 font-semibold">وسم مطّلع (مثل «موثوق لدى الندوة»)</legend>
      <Input
        aria-label="بريد المطّلع"
        type="email"
        dir="ltr"
        placeholder="email@example.org"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Input
        aria-label="الوسم"
        dir="ltr"
        value={tag}
        onChange={(e) => setTag(e.target.value.toLowerCase())}
      />
      <Input
        aria-label="السبب"
        placeholder="السبب"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button disabled={!ok} onClick={() => void onSave(email.trim(), tag, true, reason.trim())}>
        وسم
      </Button>
      <Button
        variant="outline"
        disabled={!ok}
        onClick={() => void onSave(email.trim(), tag, false, reason.trim())}
      >
        إزالة
      </Button>
    </fieldset>
  );
}

function DecideForm({
  onDecide,
}: {
  onDecide: (
    approve: boolean,
    note: string,
    expires: string | null,
    tags: string[],
  ) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [expires, setExpires] = useState("");
  const [tags, setTags] = useState("");
  const ok = note.trim().length >= 3;
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_10rem_auto_auto]">
      <Input
        aria-label="ملاحظة الحسم"
        placeholder="ملاحظة الحسم"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Input
        aria-label="ينتهي في (اختياري، الافتراضي سنة)"
        type="date"
        value={expires}
        onChange={(e) => setExpires(e.target.value)}
      />
      <Input
        aria-label="وسوم إضافية"
        dir="ltr"
        placeholder="tags"
        value={tags}
        onChange={(e) => setTags(e.target.value)}
      />
      <Button
        disabled={!ok}
        onClick={() => void onDecide(true, note.trim(), toIso(expires), cleanTags(tags))}
      >
        قبول
      </Button>
      <Button
        variant="outline"
        disabled={!ok}
        onClick={() => void onDecide(false, note.trim(), null, [])}
      >
        رفض
      </Button>
    </div>
  );
}

function SettleForm({
  canApprove,
  onSettle,
}: {
  canApprove: boolean;
  onSettle: (approve: boolean, reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const ok = reason.trim().length >= 3;
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <Input
        aria-label="سبب الاعتماد أو الرفض"
        placeholder="السبب"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button disabled={!ok || !canApprove} onClick={() => void onSettle(true, reason.trim())}>
        اعتماد
      </Button>
      <Button variant="outline" disabled={!ok} onClick={() => void onSettle(false, reason.trim())}>
        رفض
      </Button>
    </div>
  );
}

function RenewForm({
  onRenew,
}: {
  onRenew: (until: string | null, reason: string) => Promise<void>;
}) {
  const [until, setUntil] = useState("");
  const [reason, setReason] = useState("");
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
      <Input
        aria-label="يُجدَّد حتى (اختياري، الافتراضي سنة)"
        type="date"
        value={until}
        onChange={(e) => setUntil(e.target.value)}
      />
      <Input
        aria-label="سبب التجديد"
        placeholder="سبب التجديد"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button
        variant="outline"
        disabled={reason.trim().length < 3}
        onClick={() => void onRenew(toIso(until), reason.trim())}
      >
        تجديد
      </Button>
    </div>
  );
}

function RevokeForm({ onRevoke }: { onRevoke: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  return (
    <div className="mt-2 flex gap-2">
      <Input
        aria-label="سبب السحب"
        placeholder="سبب السحب"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button
        variant="outline"
        disabled={reason.trim().length < 3}
        onClick={() => void onRevoke(reason.trim())}
      >
        سحب
      </Button>
    </div>
  );
}

function GrantForm({
  onGrant,
}: {
  onGrant: (
    email: string,
    section: ProfileSection,
    expires: string | null,
    reason: string,
    tags: string[],
  ) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [section, setSection] = useState<ProfileSection>("identity");
  const [expires, setExpires] = useState("");
  const [reason, setReason] = useState("");
  const [tags, setTags] = useState("");
  const ok = email.includes("@") && reason.trim().length >= 3;
  return (
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="mb-1 font-semibold">منح قسمٍ لمطّلع</legend>
      <Input
        aria-label="بريد المطّلع"
        type="email"
        dir="ltr"
        placeholder="email@example.org"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <select
        aria-label="القسم"
        className={select}
        value={section}
        onChange={(e) => setSection(e.target.value as ProfileSection)}
      >
        {PROFILE_SECTIONS.map((p) => (
          <option key={p} value={p}>
            {SECTION_LABELS[p]}
          </option>
        ))}
      </select>
      <Input
        aria-label="ينتهي في (اختياري، الافتراضي سنة)"
        type="date"
        value={expires}
        onChange={(e) => setExpires(e.target.value)}
      />
      <Input
        aria-label="وسوم"
        dir="ltr"
        placeholder="tags"
        value={tags}
        onChange={(e) => setTags(e.target.value)}
      />
      <Input
        aria-label="السبب"
        placeholder="السبب"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button
        disabled={!ok}
        onClick={() =>
          void onGrant(email.trim(), section, toIso(expires), reason.trim(), cleanTags(tags))
        }
      >
        منح
      </Button>
    </fieldset>
  );
}
