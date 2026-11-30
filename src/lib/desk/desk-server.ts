/**
 * جسر مكتب المدخل إلى الخادم: منطقٌ خالص يُختبر وحده.
 *
 * - `toServerDraft` لا يحمل رقم الهوية ولا أي حقلٍ سرّي ولا حقلاً فارغاً؛ والقاعدة
 *   تكرّر القصّ نفسه (`desk_draft_clean`) وتمنع مفاتيح الهوية بقيد الجدول.
 * - `draftItems` يردّ صفوف `desk_draft_list` إلى بنود «أعمالي» بحالة المسودّة.
 * - `mergeHints` يجمع تلميح الخادم (`desk_duplicate_hints` على `golden_canon`)
 *   وتلميح ما في الصفحة، بلا تكرارٍ و«same» أولاً.
 */
import {
  EMPTY_ENTRY,
  type DeskItem,
  type DuplicateHint,
  type FastEntry,
  type FastEntryField,
} from "@/lib/desk/fast-entry";

export const SERVER_DRAFT_FIELDS = [
  "displayName",
  "gender",
  "birthYear",
  "region",
  "wamyRef",
] as const satisfies readonly FastEntryField[];

export type ServerDraftEntry = Partial<Record<(typeof SERVER_DRAFT_FIELDS)[number], string>>;
export type ServerDraft = {
  id: string;
  entry: ServerDraftEntry;
  updated_at: string;
  expires_at: string;
};

export function toServerDraft(entry: FastEntry): ServerDraftEntry {
  const out: ServerDraftEntry = {};
  for (const f of SERVER_DRAFT_FIELDS) {
    const v = entry[f].trim();
    if (v) out[f] = v.slice(0, 80);
  }
  return out;
}

export function fromServerDraft(d: ServerDraft): FastEntry {
  const out: FastEntry = { ...EMPTY_ENTRY };
  for (const f of SERVER_DRAFT_FIELDS) {
    const v = d.entry?.[f];
    if (typeof v === "string") out[f] = v;
  }
  return out;
}

export function draftItems(rows: readonly ServerDraft[], untitled: string): DeskItem[] {
  return rows.map((d) => ({
    id: d.id,
    label: d.entry?.displayName?.trim() || untitled,
    state: "draft",
  }));
}

export type ServerHint = { id: string; code?: string | null; name: string; kind: string };

export function mergeHints(
  server: readonly ServerHint[],
  local: readonly DuplicateHint[],
  limit = 3,
): DuplicateHint[] {
  const seen = new Set<string>();
  const out: DuplicateHint[] = [];
  const fromServer: DuplicateHint[] = server.map((s) => ({
    id: s.id,
    name: s.name,
    kind: s.kind === "same" ? "same" : "near",
  }));
  for (const h of [...fromServer, ...local]) {
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    out.push(h);
  }
  out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "same" ? -1 : 1));
  return out.slice(0, limit);
}
