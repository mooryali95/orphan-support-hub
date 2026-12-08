import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ENTRY_SECTIONS,
  profileErrorText,
  SECTION_LABELS,
  type EntrySection,
} from "@/lib/child-profile";
import {
  addProfileEntry,
  listProfileEntries,
  settleProfileEntry,
} from "@/lib/child-profile.functions";
import { formatDate } from "@/lib/format";

/**
 * إدخالات الملفّ الكامل (التعليم، الأنشطة، الملخّص الصحّي) يكتبها فريق الدولة
 * (`child_profile_entry_add`، country_can upload). الملخّص الصحّي حرجٌ: ينتظر حسم مشرف الدولة
 * أو الإدارة غير كاتبه (`child_profile_entry_settle`). لا يُعرض شيءٌ منها إلا لمن منحته الإدارة.
 */

const select =
  "h-11 rounded-xl border border-border bg-background px-3 text-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const STATUS_TEXT = { published: "منشور", pending: "ينتظر الحسم", rejected: "مرفوض" } as const;

export default function ChildProfileEntries({ orphanId }: { orphanId: string }) {
  const qc = useQueryClient();
  const fetchList = useServerFn(listProfileEntries);
  const add = useServerFn(addProfileEntry);
  const settle = useServerFn(settleProfileEntry);
  const [section, setSection] = useState<EntrySection>("education");
  const [body, setBody] = useState("");
  const [date, setDate] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const key = ["child-profile-entries", orphanId];
  const q = useQuery({ queryKey: key, queryFn: () => fetchList({ data: { orphanId } }) });
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  if (q.isPending) return <p className="text-muted-foreground">يُحمَّل…</p>;
  if (!q.data?.ok)
    return <p className="text-muted-foreground">{profileErrorText(q.data?.error)}</p>;
  const s = q.data.data;

  return (
    <div className="space-y-3">
      {msg && (
        <p role="status" className="text-caption text-muted-foreground">
          {msg}
        </p>
      )}
      {s.entries.length === 0 ? (
        <p className="text-muted-foreground">لا إدخالات بعد.</p>
      ) : (
        <ul className="space-y-2">
          {s.entries.map((e) => (
            <li key={e.id} className="rounded-2xl border border-border p-3">
              <p className="text-caption text-muted-foreground">
                {SECTION_LABELS[e.section]} · {formatDate(e.date)} · {STATUS_TEXT[e.status]}
                {e.mine && " · كتبتَه أنت"}
              </p>
              {e.body != null && <p className="whitespace-pre-line">{e.body}</p>}
              {e.status === "pending" && s.can_settle && !e.mine && (
                <SettleEntry
                  onSettle={async (approve, note) => {
                    const r = await settle({ data: { entryId: e.id, approve, note } });
                    setMsg(
                      r.ok
                        ? approve
                          ? "نُشر الإدخال."
                          : "رُفض الإدخال."
                        : profileErrorText(r.error),
                    );
                    if (r.ok) void refresh();
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {s.can_write && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-semibold">إدخالٌ جديد</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              aria-label="القسم"
              className={select}
              value={section}
              onChange={(e) => setSection(e.target.value as EntrySection)}
            >
              {ENTRY_SECTIONS.map((x) => (
                <option key={x} value={x}>
                  {SECTION_LABELS[x]}
                </option>
              ))}
            </select>
            <Input
              aria-label="التاريخ (اختياري)"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <Textarea
            aria-label="النصّ"
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          {section === "health_summary" && (
            <p className="text-caption text-muted-foreground">
              ملخّصٌ لا تقرير طبّي. يُنشر بعد أن يحسمه مشرف الدولة أو الإدارة، غيرك.
            </p>
          )}
          <Button
            disabled={body.trim().length === 0}
            onClick={async () => {
              const r = await add({
                data: { orphanId, section, body: body.trim(), date: date || null },
              });
              setMsg(
                r.ok
                  ? r.data.status === "pending"
                    ? "حُفظ وينتظر الحسم."
                    : "نُشر الإدخال."
                  : profileErrorText(r.error),
              );
              if (r.ok) {
                setBody("");
                void refresh();
              }
            }}
          >
            حفظ
          </Button>
        </fieldset>
      )}
    </div>
  );
}

function SettleEntry({
  onSettle,
}: {
  onSettle: (approve: boolean, note: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const ok = note.trim().length >= 3;
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      <Input
        aria-label="ملاحظة الحسم"
        placeholder="ملاحظة الحسم"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Button disabled={!ok} onClick={() => void onSettle(true, note.trim())}>
        نشر
      </Button>
      <Button variant="outline" disabled={!ok} onClick={() => void onSettle(false, note.trim())}>
        رفض
      </Button>
    </div>
  );
}
