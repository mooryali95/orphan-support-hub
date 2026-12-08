/**
 * مكتب المدخل «أعمالي» والإدخال السريع: منطقٌ خالص بلا واجهة، فيُختبر وحده.
 *
 * - `canon` نسخة المتصفّح من `golden_canon` في القاعدة: تلميح «يطابق بعد التوحيد»
 *   يُحسب على النصّ الموحّد نفسه، فلا تصير صور الحرف فرقاً ولا تكراراً خفياً.
 * - المسودّة تُحفظ بلا حقولها السرّية (`CONFIDENTIAL_FIELDS`) ولمدّةٍ محدودة.
 * - حالات «أعمالي» أربع، ولا زرّ اعتماد للمدخل: من رفع لا يحسم ما رفعه.
 */
import { z } from "zod";

import { CONFIDENTIAL_FIELDS, DRAFT_TTL_MS } from "@/components/intake/intake-draft";

// الأرقام الهندية العربية داخل نطاق التشكيل فتُحذف هنا كما في القاعدة؛ والفارسية تُردّ لاتينية.
const MARKS = /[\u064B-\u0670\u0640\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
const FROM =
  "أإآٱةىیکؤئ\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9аеорсухіјАЕОРСУХІЈ";
const TO = "ااااهييكوي0123456789aeopcyxijAEOPCYXIJ";
const MAP = new Map([...FROM].map((ch, i) => [ch, TO[i] as string]));

/** مرآة `golden_canon`: التشكيل والمحارف الخفية تُحذف، وصور الحروف تُردّ لأصلها. */
export function canon(text: string | null | undefined): string | null {
  const stripped = (text ?? "").replace(MARKS, "");
  const mapped = [...stripped].map((ch) => MAP.get(ch) ?? ch).join("");
  const out = mapped.toLowerCase().replace(/\s+/g, " ").trim();
  return out === "" ? null : out;
}

/** مرآة `golden_distance`: مسافة التعديل حتى 120 حرفاً، وأطول من ذلك -1. */
export function distance(a: string, b: string): number {
  if (a.length > 120 || b.length > 120) return -1;
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      cur.push(
        Math.min((cur[j - 1] as number) + 1, (prev[j] as number) + 1, (prev[j - 1] as number) + c),
      );
    }
    prev = cur;
  }
  return prev[b.length] as number;
}

export type KnownRecord = { id: string; name: string };
export type DuplicateHint = { id: string; name: string; kind: "same" | "near" };

/**
 * تلميحات التكرار عند مغادرة حقل الاسم: «same» يطابق بعد التوحيد، و«near» على بُعد
 * حرفٍ أو حرفين. تلميحٌ لا دمج: الربط قرار الإدارة في `source_link_queue`.
 */
export function duplicateHints(
  name: string,
  known: readonly KnownRecord[],
  limit = 3,
): DuplicateHint[] {
  const c = canon(name);
  if (!c || c.length < 3) return [];
  const out: DuplicateHint[] = [];
  for (const k of known) {
    const kc = canon(k.name);
    if (!kc) continue;
    if (kc === c) out.push({ id: k.id, name: k.name, kind: "same" });
    else {
      const d = distance(c, kc);
      if (d > 0 && d <= (c.length >= 8 ? 2 : 1)) out.push({ id: k.id, name: k.name, kind: "near" });
    }
  }
  out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "same" ? -1 : 1));
  return out.slice(0, limit);
}

/** حقول الإدخال السريع: ما يراه الكافل على البطاقة وما يربط السجل بمصدره. */
export const fastEntrySchema = /* @__PURE__ */ z.object({
  displayName: z.string().trim().min(2, "name").max(80, "nameLong"),
  gender: z.enum(["male", "female"], { message: "gender" }),
  birthYear: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "year")
    .refine((v) => Number(v) >= 2000 && Number(v) <= new Date().getUTCFullYear(), "year"),
  region: z.string().trim().min(2, "region").max(80, "region"),
  wamyRef: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{3,32}$/, "ref"),
  nationalId: z.string().trim().max(32, "id"),
});

export type FastEntry = {
  displayName: string;
  gender: string;
  birthYear: string;
  region: string;
  wamyRef: string;
  nationalId: string;
};
export type FastEntryField = keyof FastEntry;
export type FastEntryErrors = Partial<Record<FastEntryField, string>>;

export const EMPTY_ENTRY: FastEntry = {
  displayName: "",
  gender: "",
  birthYear: "",
  region: "",
  wamyRef: "",
  nationalId: "",
};

export function allErrors(entry: FastEntry): FastEntryErrors {
  const r = fastEntrySchema.safeParse(entry);
  if (r.success) return {};
  const out: FastEntryErrors = {};
  for (const i of r.error.issues) {
    const f = i.path[0] as FastEntryField;
    if (!out[f]) out[f] = i.message;
  }
  return out;
}

/** تحقّق حقلٍ واحد عند مغادرته: رمز الخطأ أو لا شيء. */
export const fieldError = (entry: FastEntry, field: FastEntryField) => allErrors(entry)[field];

/** «احفظ وانتقل للتالي»: المنطقة تُحمل، والهوية والاسم لا يُحملان أبداً. */
export const CARRY_FIELDS = ["region"] as const satisfies readonly FastEntryField[];

export function nextEntry(prev: FastEntry): FastEntry {
  const out: FastEntry = { ...EMPTY_ENTRY };
  for (const f of CARRY_FIELDS) out[f] = prev[f];
  return out;
}

/** حقول الإدخال السريع التي لا تُكتب في المتصفّح: رقم الهوية مع حقول النموذج السرّية. */
const SECRET = new Set<string>([...CONFIDENTIAL_FIELDS, "nationalId"]);
export const DESK_PREFIX = "ioco:desk-draft";
export const deskKey = (userId: string, country: string) => `${DESK_PREFIX}:${userId}:${country}`;

type Storageish = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** حفظ المسودّة تلقائياً بلا الحقول السرّية. */
export function saveDeskDraft(
  storage: Storageish,
  key: string,
  entry: FastEntry,
  now = Date.now(),
): void {
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(entry)) if (!SECRET.has(k)) safe[k] = v;
  try {
    storage.setItem(key, JSON.stringify({ savedAt: now, entry: safe }));
  } catch {
    // تخزين محجوب: يبقى العمل في ذاكرة الصفحة.
  }
}

export function loadDeskDraft(
  storage: Storageish,
  key: string,
  now = Date.now(),
): { entry: FastEntry; expiresAt: number } | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const p = JSON.parse(raw) as { savedAt?: unknown; entry?: unknown };
    const savedAt = typeof p.savedAt === "number" ? p.savedAt : 0;
    if (now - savedAt > DRAFT_TTL_MS || !p.entry || typeof p.entry !== "object") {
      storage.removeItem(key);
      return null;
    }
    const entry: FastEntry = { ...EMPTY_ENTRY };
    for (const [k, v] of Object.entries(p.entry as Record<string, unknown>)) {
      if (k in entry && !SECRET.has(k) && typeof v === "string") entry[k as FastEntryField] = v;
    }
    return { entry, expiresAt: savedAt + DRAFT_TTL_MS };
  } catch {
    return null;
  }
}

export function clearDeskDraft(storage: Storageish, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // لا شيء
  }
}

/** حالات «أعمالي» الأربع. */
export type DeskState = "draft" | "awaiting" | "approved" | "returned";
export type DeskItem = {
  id: string;
  label: string;
  state: DeskState;
  /** ملاحظة المراجع والحقل الذي يعود إليه العنصر المعاد */
  note?: string | null;
  field?: FastEntryField | null;
};

/** المعاد أولاً لأنه ينتظر المدخل، ثم المسودّات، ثم ما عند غيره. */
export const DESK_ORDER: readonly DeskState[] = ["returned", "draft", "awaiting", "approved"];

/** يردّ حالة البند في القاعدة إلى حالة المكتب؛ المعلّق ينتظر مراجعاً غير رافعه. */
export function deskStateOf(status: string): DeskState {
  if (status === "approved" || status === "applied" || status === "resolved") return "approved";
  if (status === "rejected" || status === "returned") return "returned";
  if (status === "draft") return "draft";
  return "awaiting";
}

export function groupDesk(items: readonly DeskItem[]): Record<DeskState, DeskItem[]> {
  const out: Record<DeskState, DeskItem[]> = {
    draft: [],
    awaiting: [],
    approved: [],
    returned: [],
  };
  for (const i of items) out[i.state].push(i);
  return out;
}

/** هل يحسم هذا المستخدم البند؟ أبداً لما رفعه بنفسه، والإدارة ليست مستثناة. */
export const canSettle = (uploaderId: string | null, userId: string) =>
  uploaderId !== null && uploaderId !== userId;
