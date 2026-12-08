/**
 * استيراد التخصيص من كشوف المكاتب وتقريره (20261228121000، docs/design/fund-levels.ar.md).
 *
 * الكشف CSV بأعمدةٍ ثابتة لا غيرها (فلا عمود لاسم طفل): المرجع، والمكان، والطريقة، والمبلغ،
 * والعملة، والتاريخ، ومرجع الإثبات، ووصفٌ اختياري. يُفحص هنا بصرامة ثم في القاعدة ثانيةً،
 * والقاعدة وحدها تكتب، عبر مسار التسجيل نفسه.
 */
import { FUND_METHODS, type FundMethod } from "@/lib/fund-levels";

export const IMPORT_COLUMNS = [
  "source_ref",
  "place",
  "method",
  "amount",
  "currency",
  "date",
  "proof_ref",
  "description",
] as const;
const REQUIRED = IMPORT_COLUMNS.filter((c) => c !== "description" && c !== "proof_ref");

export const IMPORT_MAX_ROWS = 500;
export const IMPORT_MAX_BYTES = 256 * 1024;

export type ImportRow = {
  ref: string;
  place: string;
  method: FundMethod;
  amount: string;
  currency: string;
  date: string;
  proof?: string;
  description?: string;
};

export type ParseError = { row: number; code: string };
export type ParseResult =
  { ok: true; rows: ImportRow[]; errors: ParseError[] } | { ok: false; code: string };

/** قسمة سطر CSV مع علامات الاقتباس المزدوجة (RFC 4180). */
export function splitCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    out.push(row);
  }
  return out.filter((r) => r.some((c) => c.trim() !== ""));
}

type Cells = Record<(typeof IMPORT_COLUMNS)[number], string>;

function rowError(r: Cells): string | null {
  if (
    !/^(G-[A-Z0-9-]{3,40}|[0-9A-F]{8}|[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12})$/i.test(
      r.source_ref,
    )
  )
    return "bad_ref";
  if (r.place.length < 2 || r.place.length > 200) return "bad_text";
  if (!(FUND_METHODS as readonly string[]).includes(r.method)) return "bad_method";
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(r.amount) || Number(r.amount) <= 0) return "bad_amount";
  if (!/^[A-Z]{3}$/.test(r.currency)) return "currency_mismatch";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || Number.isNaN(Date.parse(`${r.date}T00:00:00Z`)))
    return "bad_date";
  if (r.proof_ref.length > 200 || r.description.length > 500) return "bad_text";
  return null;
}

/** يفحص الكشف كلّه: رأسٌ بالأعمدة المعروفة وحدها، وكلّ صفٍّ بخطئه إن كان. */
export function parseImportCsv(text: string): ParseResult {
  if (new TextEncoder().encode(text).length > IMPORT_MAX_BYTES)
    return { ok: false, code: "too_large" };
  const lines = splitCsv(text.startsWith("\uFEFF") ? text.slice(1) : text);
  if (lines.length < 2) return { ok: false, code: "empty" };
  const head = (lines[0] ?? []).map((h) => h.trim().toLowerCase());
  if (
    head.some((h) => !(IMPORT_COLUMNS as readonly string[]).includes(h)) ||
    new Set(head).size !== head.length ||
    REQUIRED.some((c) => !head.includes(c))
  )
    return { ok: false, code: "bad_header" };
  const body = lines.slice(1);
  if (body.length > IMPORT_MAX_ROWS) return { ok: false, code: "too_many_rows" };
  const rows: ImportRow[] = [];
  const errors: ParseError[] = [];
  body.forEach((cells, i) => {
    const r = Object.fromEntries(IMPORT_COLUMNS.map((c) => [c, ""])) as Cells;
    head.forEach((h, j) => (r[h as keyof Cells] = (cells[j] ?? "").trim()));
    const n = i + 1;
    const err = cells.length > head.length ? "bad_row" : rowError(r);
    if (err) {
      errors.push({ row: n, code: err });
      return;
    }
    rows.push({
      ref: r.source_ref.toUpperCase(),
      place: r.place,
      method: r.method as FundMethod,
      amount: r.amount,
      currency: r.currency,
      date: r.date,
      ...(r.proof_ref ? { proof: r.proof_ref } : {}),
      ...(r.description ? { description: r.description } : {}),
    });
  });
  return { ok: true, rows, errors };
}

/** صفّ التقرير: لكلّ دولةٍ ومكتبٍ وعملة؛ `null` خليةٌ مخفيّة (1 إلى 4) لفريق الدولة. */
export type ReportRow = {
  country: string;
  office: string | null;
  currency: string;
  received_count: number | null;
  received: number | null;
  approved_count: number | null;
  approved: number | null;
  draft_count: number | null;
  draft: number | null;
  operating_count: number | null;
  operating: number | null;
};

const csvCell = (v: string | number | null) => {
  const s = v === null ? "" : String(v);
  // لا يُفسَّر النصّ صيغةً في جداول البيانات.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** تصدير التقرير: سطرٌ لكلّ عملة، بلا مجموعٍ عبر العملات. */
export function reportToCsv(rows: ReportRow[]): string {
  const cols = [
    "country",
    "office",
    "currency",
    "received_count",
    "received",
    "approved_count",
    "approved",
    "draft_count",
    "draft",
    "operating_count",
    "operating",
  ] as const;
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
}
