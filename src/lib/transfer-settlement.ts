/**
 * كشف مزوّد الدفع: ملفّ CSV بسبعة أعمدةٍ لا غيرها، يُقرأ في الخادم قبل أن تُحكم القاعدة على كلّ صفّ.
 * عمودٌ زائد يردّ الملفّ كلّه: قد يحمل اسم كافلٍ أو بريده.
 */
import { splitCsv } from "@/lib/fund-import";

export const SETTLEMENT_COLUMNS = [
  "payment_ref",
  "currency",
  "gross",
  "fee",
  "net",
  "settled_on",
  "payout_ref",
] as const;
export const SETTLEMENT_MAX_ROWS = 500;
export const SETTLEMENT_MAX_BYTES = 256 * 1024;

export type SettlementRow = Record<(typeof SETTLEMENT_COLUMNS)[number], string>;
export type SettlementFile =
  | { ok: true; rows: SettlementRow[]; bad: number[] }
  | { ok: false; code: "bad_file" | "bad_rows" | "bad_columns" | "too_large" };

/**
 * يقسم الملفّ ولا يصلحه: رقمٌ مكتوبٌ «1e3» أو بأرقامٍ غير لاتينية يبقى كما هو فتردّه القاعدة باسمه.
 * `bad` أرقام الصفوف التي عدد خلاياها غير عدد الأعمدة، وتُحذف من الإرسال.
 */
export function parseSettlementCsv(text: string): SettlementFile {
  if (new TextEncoder().encode(text).length > SETTLEMENT_MAX_BYTES)
    return { ok: false, code: "too_large" };
  const lines = splitCsv(text.startsWith("\uFEFF") ? text.slice(1) : text);
  if (lines.length === 0) return { ok: false, code: "bad_file" };
  const head = (lines[0] ?? []).map((h) => h.trim().toLowerCase());
  if (
    head.length !== SETTLEMENT_COLUMNS.length ||
    new Set(head).size !== head.length ||
    head.some((h) => !(SETTLEMENT_COLUMNS as readonly string[]).includes(h))
  )
    return { ok: false, code: "bad_columns" };
  const body = lines.slice(1);
  if (body.length === 0 || body.length > SETTLEMENT_MAX_ROWS)
    return { ok: false, code: "bad_rows" };
  const rows: SettlementRow[] = [];
  const bad: number[] = [];
  body.forEach((cells, i) => {
    if (cells.length !== head.length) bad.push(i + 1);
    const r = Object.fromEntries(SETTLEMENT_COLUMNS.map((c) => [c, ""])) as SettlementRow;
    head.forEach((h, j) => (r[h as keyof SettlementRow] = (cells[j] ?? "").trim()));
    rows.push(r);
  });
  return { ok: true, rows, bad };
}

/** نموذجٌ فارغ يُنزَّل: الأعمدة وحدها، فلا يخترع أحدٌ عموداً. */
export const SETTLEMENT_TEMPLATE = `${SETTLEMENT_COLUMNS.join(",")}\n`;
