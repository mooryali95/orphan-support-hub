/**
 * قراءة ملف الرفع (CSV) لمصدرٍ واحد وقالبه ومشكلات أسطره — في وحدتها، فلا تجرّ
 * لوحاتُ «اليوم» والطوابير قارئَ الملفّات وجداول عناوينه (ميزانية الصفحات).
 */
import { normalize } from "@/lib/countries";
import { latinDigits, parseCsv, parseDate, parseGender } from "@/lib/data-entry";
import { FIELD_RULES, fieldsFrom, type SourceRole } from "@/lib/golden-record";

/* ── ملف الرفع ─────────────────────────────────────────────────── */

const REF_HEADERS = ["المعرف", "رقم الملف", "المعرف الخارجي", "external ref", "external_ref", "id"];
const AT_HEADERS = ["تاريخ الرصد", "تاريخ التحديث", "observed at", "observed_at", "updated at"];
const HEADER_INDEX = new Map<string, string>();
for (const h of REF_HEADERS) HEADER_INDEX.set(normalize(h), "external_ref");
for (const h of AT_HEADERS) HEADER_INDEX.set(normalize(h), "observed_at");
for (const r of FIELD_RULES) {
  HEADER_INDEX.set(normalize(r.field), r.field);
  for (const h of r.headers) HEADER_INDEX.set(normalize(h), r.field);
}

export type GoldenRecord = {
  external_ref: string;
  observed_at?: string;
  fields: Record<string, string | boolean>;
};

export type GoldenSheet = {
  records: GoldenRecord[];
  /** أعمدةٌ لم تُعرف، أو حقولٌ لا يرسلها هذا المصدر. */
  ignored: string[];
  /** الحقول التي سيُرسلها الملف. */
  fields: string[];
  /** أسطرٌ بلا معرّف (رقم السطر في الملف، والعناوين سطر 1). */
  missingRef: number[];
  /** أسطرٌ بقيمٍ لا تُقرأ: حقلها ورقم السطر. */
  invalid: Array<{ line: number; field: string }>;
};

function cellValue(field: string, raw: string): string | boolean | null {
  const v = raw.trim();
  if (!v) return null;
  if (field === "birth_date") return parseDate(v);
  if (field === "gender") return parseGender(v);
  if (field === "country") return /^[a-z]{2}$/i.test(v) ? v.toUpperCase() : null;
  if (field === "sponsorship_eligible") {
    const k = normalize(v);
    if (["نعم", "yes", "true", "1"].map(normalize).includes(k)) return true;
    if (["لا", "no", "false", "0"].map(normalize).includes(k)) return false;
    return null;
  }
  if (field === "program_status") {
    const k = normalize(v);
    const map: Record<string, string> = {
      [normalize("نشط")]: "active",
      active: "active",
      [normalize("موقوف")]: "suspended",
      suspended: "suspended",
      [normalize("خرج")]: "exited",
      [normalize("خارج البرنامج")]: "exited",
      exited: "exited",
    };
    return map[k] ?? null;
  }
  return v.slice(0, field === "progress_report" ? 4000 : 200);
}

/** نصّ CSV ← سجلّاتٌ لمصدرٍ واحد. الحقل الذي لا يرسله المصدر يُتجاهل ويُسمّى. */
export function readGoldenSheet(input: string, role: SourceRole): GoldenSheet {
  const [header, ...body] = parseCsv(input);
  const allowed = new Set(fieldsFrom(role).map((r) => r.field));
  const out: GoldenSheet = { records: [], ignored: [], fields: [], missingRef: [], invalid: [] };
  if (!header) return out;
  const cols = header.map((h) => {
    const key = HEADER_INDEX.get(normalize(h)) ?? null;
    if (key === "external_ref" || key === "observed_at") return key;
    if (key && allowed.has(key)) return key;
    if (h) out.ignored.push(h);
    return null;
  });
  out.fields = [
    ...new Set(cols.filter((c): c is string => !!c && c !== "external_ref" && c !== "observed_at")),
  ];
  body.forEach((cells, i) => {
    const line = i + 2;
    const rec: GoldenRecord = { external_ref: "", fields: {} };
    cols.forEach((col, j) => {
      const raw = latinDigits(cells[j] ?? "");
      if (!col || !raw.trim()) return;
      if (col === "external_ref") rec.external_ref ||= raw.trim().slice(0, 120);
      else if (col === "observed_at") {
        const d = parseDate(raw);
        if (d) rec.observed_at = `${d}T00:00:00Z`;
        else out.invalid.push({ line, field: col });
      } else if (rec.fields[col] === undefined) {
        const v = cellValue(col, raw);
        if (v === null) out.invalid.push({ line, field: col });
        else rec.fields[col] = v;
      }
    });
    if (!rec.external_ref) out.missingRef.push(line);
    else if (Object.keys(rec.fields).length > 0) out.records.push(rec);
  });
  return out;
}

/** قالب الرفع لمصدر: معرّفٌ وتاريخ رصد ثم حقوله، بعناوين عربية. */
export function goldenTemplate(role: SourceRole): string {
  const cols = ["المعرف", "تاريخ الرصد", ...fieldsFrom(role).map((r) => r.headers[0] ?? r.field)];
  return `\uFEFF${cols.join(",")}\n`;
}

/** أسطر الملف المرفوع ومشكلاتها، مرتّبةً بالسطر: ما يراه المدخل قبل الإرسال. */
export type RowIssue = { line: number; missingRef: boolean; fields: string[] };
export function rowIssues(sheet: GoldenSheet): RowIssue[] {
  const by = new Map<number, RowIssue>();
  const at = (line: number) => {
    let r = by.get(line);
    if (!r) by.set(line, (r = { line, missingRef: false, fields: [] }));
    return r;
  };
  for (const line of sheet.missingRef) at(line).missingRef = true;
  for (const x of sheet.invalid) at(x.line).fields.push(x.field);
  return [...by.values()].sort((a, b) => a.line - b.line);
}
