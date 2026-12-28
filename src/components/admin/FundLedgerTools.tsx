import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoneyExact } from "@/lib/format";
import {
  exportFundReport,
  getFundReport,
  importFundAllocations,
  type ImportOutcome,
} from "@/lib/fund-allocations.functions";
import { IMPORT_COLUMNS, IMPORT_MAX_BYTES, type ReportRow } from "@/lib/fund-import";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { TableScroll } from "@/components/ui/table-scroll";

/**
 * استيراد التخصيص من كشوف المكاتب وتقريره (20261228121000). يُحمَّل كسولاً في تبويب التحويلات
 * للمشرف وفي «بيانات الدولة» لفريقها: الاستيراد لمن يرفع (مسوّداتٌ يعتمدها مشرفٌ آخر)، والتقرير
 * للمشرف ولمشرف الدولة في دوله. لا اسم طفلٍ ولا صورته هنا؛ ولا جمع ولا تحويل عبر العملات.
 */
const COPY = defineCopy("components/admin/FundLedgerTools", {
  ar: {
    importTitle: "استيراد من كشف المكتب",
    importLead: (cols: string) =>
      `ملفّ CSV بهذه الأعمدة وحدها: ${cols}. المرجع رقم إيصال الضيف (G-…) أو مرجع المصدر كما في قائمة المصادر. تُنشأ مسوّداتٌ يعتمدها مشرفٌ آخر، بالقواعد نفسها: مصدرٌ مدفوع، ونطاقه، وعملته، ولا تجاوز.`,
    country: "رمز الدولة",
    file: "ملفّ الكشف",
    preview: "عاين",
    commit: "أنشئ المسوّدات",
    previewed: (ok: number, all: number) => `${ok} من ${all} صفّاً صالح.`,
    created: (n: number) => `أُنشئت ${n} مسوّدة.`,
    replay: "هذا الملفّ استُورد من قبل؛ لم يُنشأ شيء جديد.",
    row: (n: number) => `الصفّ ${n}`,
    okRow: "صالح",
    reportTitle: "تقرير التخصيص",
    reportLead:
      "لكلّ دولةٍ ومكتبٍ وعملة: المستلَم، والمعتمد، والمسوّدات، وتكاليف التشغيل. كلّ عملةٍ على حدة، بلا تحويلٍ ولا جمع. الخلايا الصغيرة مخفيّة لفريق الدولة.",
    show: "اعرض",
    export: "صدّر CSV",
    hidden: "مخفيّ",
    none: "لا شيء هنا.",
    cols: ["الدولة", "المكتب", "المستلَم", "المعتمد", "مسوّدات", "تكاليف التشغيل"],
    allOffices: "بلا مكتب",
    codes: {
      created: "أُنشئ",
      duplicate: "مكرّر",
      bad_ref: "المرجع غير صالح",
      bad_text: "المكان أو الوصف غير صالح",
      bad_method: "الطريقة غير معروفة",
      bad_amount: "المبلغ غير صالح",
      bad_date: "التاريخ غير صالح",
      bad_row: "عدد الخلايا أكثر من الأعمدة",
      source_unknown: "لا مصدر بهذا المرجع",
      source_ambiguous: "المرجع يطابق أكثر من مصدر؛ استعمل المعرّف كاملاً",
      source_not_live: "المصدر لم يُدفع أو أُلغي أو رُدّ",
      currency_mismatch: "العملة غير عملة المصدر",
      out_of_scope: "خارج نطاق المصدر",
      over_allocated: "يتجاوز المتاح من المصدر",
      source_in_transfer: "الدفعة تُرسل بالتحويل الشهري إلى الجهة الميدانية",
      refund_promised: "وُعد صاحب الدفعة بردّها",
      bad_header: "رأس الملفّ يحمل عموداً غير معروف أو ينقصه عمود",
      empty: "الملفّ فارغ",
      too_large: "الملفّ أكبر من المسموح",
      too_many_rows: "أكثر من 500 صفّ",
      mfa_required: "يلزم التحقّق بعاملين لهذا الإجراء.",
      not_authorised: "ليست لديك صلاحية هذا الإجراء.",
      not_found: "لا تقرير متاحاً لك هنا.",
    } as Record<string, string>,
    generic: "تعذّر الإجراء.",
  },
  en: {
    importTitle: "Import from an office statement",
    importLead: (cols: string) =>
      `A CSV file with these columns only: ${cols}. The reference is a guest receipt number (G-…) or the source reference shown in the sources list. Drafts are created for another admin to approve, under the same rules: a paid source, its scope, its currency and no overrun.`,
    country: "Country code",
    file: "Statement file",
    preview: "Preview",
    commit: "Create drafts",
    previewed: (ok: number, all: number) => `${ok} of ${all} rows are valid.`,
    created: (n: number) => `${n} drafts created.`,
    replay: "This file was imported before; nothing new was created.",
    row: (n: number) => `Row ${n}`,
    okRow: "Valid",
    reportTitle: "Allocation report",
    reportLead:
      "Per country, office and currency: received, approved, drafts and operating costs. Each currency on its own, never converted or summed. Small cells are hidden for country teams.",
    show: "Show",
    export: "Export CSV",
    hidden: "Hidden",
    none: "Nothing here.",
    cols: ["Country", "Office", "Received", "Approved", "Drafts", "Operating costs"],
    allOffices: "No office",
    codes: {
      created: "Created",
      duplicate: "Duplicate",
      bad_ref: "Invalid reference",
      bad_text: "Invalid place or description",
      bad_method: "Unknown method",
      bad_amount: "Invalid amount",
      bad_date: "Invalid date",
      bad_row: "More cells than columns",
      source_unknown: "No source with this reference",
      source_ambiguous: "The reference matches more than one source; use the full id",
      source_not_live: "The source is unpaid, cancelled or refunded",
      currency_mismatch: "Not the source's currency",
      out_of_scope: "Outside the source's scope",
      over_allocated: "Exceeds what the source has left",
      source_in_transfer: "The payment goes in the monthly transfer to the care organisation",
      refund_promised: "A refund of this payment was promised",
      bad_header: "The header has an unknown column or misses one",
      empty: "The file is empty",
      too_large: "The file is too large",
      too_many_rows: "More than 500 rows",
      mfa_required: "This action needs two-factor verification.",
      not_authorised: "You don't have permission for this action.",
      not_found: "No report is available to you here.",
    } as Record<string, string>,
    generic: "The action failed.",
  },
});

export type LedgerTeam = { code: string; role: string }[];

export default function FundLedgerTools({ team }: { team?: LedgerTeam } = {}) {
  const uploadCountries = team?.filter((x) => x.role === "supervisor" || x.role === "data_entry");
  const reportCountries = team?.filter((x) => x.role === "supervisor");
  return (
    <div className="space-y-10" data-fund-ledger-tools>
      {(!team || (uploadCountries?.length ?? 0) > 0) && (
        <ImportPanel countries={uploadCountries?.map((x) => x.code)} />
      )}
      {(!team || (reportCountries?.length ?? 0) > 0) && (
        <ReportPanel countries={reportCountries?.map((x) => x.code)} admin={!team} />
      )}
    </div>
  );
}

function CountryField({
  countries,
  value,
  onChange,
  allowAll = false,
}: {
  countries?: string[] | undefined;
  value: string;
  onChange: (v: string) => void;
  allowAll?: boolean;
}) {
  const t = useCopy(COPY);
  return (
    <label className="block text-small font-semibold">
      {t.country}
      {countries ? (
        <select
          className="mt-1 block min-h-11 w-full rounded-md border border-input bg-background px-3"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {countries.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      ) : (
        <Input
          className="mt-1"
          dir="ltr"
          maxLength={2}
          value={value}
          placeholder={allowAll ? "—" : "LK"}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
      )}
    </label>
  );
}

function ImportPanel({ countries }: { countries?: string[] | undefined }) {
  const t = useCopy(COPY);
  const run = useServerFn(importFundAllocations);
  const [country, setCountry] = useState(countries?.[0] ?? "");
  const [csv, setCsv] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [out, setOut] = useState<ImportOutcome | null>(null);

  const go = async (dry: boolean) => {
    if (!csv || !/^[A-Z]{2}$/.test(country)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await run({ data: { country, csv, dry } });
      if (!res.ok) setError(t.codes[res.error] ?? t.generic);
      else setOut(res.data);
    } catch {
      setError(t.generic);
    } finally {
      setBusy(false);
    }
  };

  const rows = out
    ? [
        ...out.parseErrors.map((e) => ({ row: e.row, code: e.code })),
        ...out.rows.map((r) => ({ row: r.row, code: r.code })),
      ].sort((a, b) => a.row - b.row)
    : [];
  const valid = rows.filter((r) => r.code === "created").length;

  return (
    <section aria-labelledby="fund-import" className="space-y-3" data-fund-import>
      <h2 id="fund-import" className="text-h3 font-bold">
        {t.importTitle}
      </h2>
      <p className="max-w-prose text-body text-muted-foreground">
        {t.importLead(IMPORT_COLUMNS.join(", "))}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <CountryField countries={countries} value={country} onChange={setCountry} />
        <label className="block text-small font-semibold">
          {t.file}
          <input
            type="file"
            accept=".csv,text/csv"
            className="mt-1 block min-h-11 w-full text-small"
            onChange={(e) => {
              const f = e.target.files?.[0];
              setOut(null);
              setError(null);
              if (!f) return setCsv(null);
              if (f.size > IMPORT_MAX_BYTES) {
                setCsv(null);
                return setError(t.codes["too_large"] ?? t.generic);
              }
              void f.text().then(setCsv);
            }}
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy || !csv} onClick={() => void go(true)}>
          {t.preview}
        </Button>
        <Button disabled={busy || !csv || !out?.dry || valid === 0} onClick={() => void go(false)}>
          {t.commit}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-small text-destructive">
          {error}
        </p>
      )}
      {out && (
        <div role="status" className="space-y-2">
          <p className="text-small font-semibold">
            {out.replay
              ? t.replay
              : out.dry
                ? t.previewed(valid, rows.length)
                : t.created(out.created)}
          </p>
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {rows.map((r) => (
              <li
                key={r.row}
                className="flex justify-between gap-2 p-2 text-small"
                data-import-row={r.code}
              >
                <span>{t.row(r.row)}</span>
                <span className={r.code === "created" ? "" : "text-destructive"}>
                  {r.code === "created" && out.dry ? t.okRow : (t.codes[r.code] ?? r.code)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function ReportPanel({ countries, admin }: { countries?: string[] | undefined; admin: boolean }) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const read = useServerFn(getFundReport);
  const exp = useServerFn(exportFundReport);
  const [country, setCountry] = useState(countries?.[0] ?? "");
  const [shown, setShown] = useState<string | null>(countries?.[0] ?? null);
  const [exportError, setExportError] = useState<string | null>(null);
  const scope = shown && /^[A-Z]{2}$/.test(shown) ? shown : null;
  const q = useQuery({
    queryKey: ["fund-report", scope, admin],
    enabled: admin || scope !== null,
    queryFn: () => read({ data: { country: scope } }),
  });
  const items: ReportRow[] = q.data && q.data.ok ? q.data.data.items : [];
  const err =
    q.data && !q.data.ok ? (t.codes[q.data.error] ?? t.generic) : q.isError ? t.generic : null;

  const money = (n: number | null, count: number | null, cur: string) =>
    n === null ? (
      <span className="text-muted-foreground">{t.hidden}</span>
    ) : (
      <>
        {formatMoneyExact(n, cur, locale)}
        <span className="text-caption text-muted-foreground"> ({count ?? 0})</span>
      </>
    );

  const download = async () => {
    setExportError(null);
    try {
      const res = await exp({ data: { country: scope } });
      if (!res.ok) return setExportError(t.codes[res.error] ?? t.generic);
      const url = URL.createObjectURL(new Blob([res.data], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `fund-allocations-${scope ?? "all"}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError(t.generic);
    }
  };

  return (
    <section aria-labelledby="fund-report" className="space-y-3" data-fund-report>
      <h2 id="fund-report" className="text-h3 font-bold">
        {t.reportTitle}
      </h2>
      <p className="max-w-prose text-body text-muted-foreground">{t.reportLead}</p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-40">
          <CountryField
            countries={countries}
            value={country}
            onChange={setCountry}
            allowAll={admin}
          />
        </div>
        <Button variant="outline" onClick={() => setShown(country || null)}>
          {t.show}
        </Button>
        {admin && (
          <Button variant="outline" onClick={() => void download()}>
            {t.export}
          </Button>
        )}
      </div>
      {(err || exportError) && (
        <p role="alert" className="text-small text-destructive">
          {err ?? exportError}
        </p>
      )}
      {!err && q.isSuccess && items.length === 0 && (
        <p className="text-small text-muted-foreground">{t.none}</p>
      )}
      {items.length > 0 && (
        <TableScroll label={t.reportTitle} className="rounded-2xl border border-border">
          <table className="w-full text-small">
            <thead>
              <tr className="text-start">
                {t.cols.map((c) => (
                  <th key={c} scope="col" className="p-2 text-start font-semibold">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {items.map((r) => (
                <tr
                  key={`${r.country}-${r.office ?? ""}-${r.currency}`}
                  className="border-t border-border"
                >
                  <td className="p-2">{r.country}</td>
                  <td className="p-2">{r.office ?? t.allOffices}</td>
                  <td className="p-2">{money(r.received, r.received_count, r.currency)}</td>
                  <td className="p-2">{money(r.approved, r.approved_count, r.currency)}</td>
                  <td className="p-2">{money(r.draft, r.draft_count, r.currency)}</td>
                  <td className="p-2">{money(r.operating, r.operating_count, r.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
    </section>
  );
}
