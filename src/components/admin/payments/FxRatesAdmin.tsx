import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StateChip } from "@/components/ui/state-chip";
import { splitFxRates } from "@/lib/admin-ops";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { formatDate, isolate, riyadhToday } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { getFxAdmin, setFxMaxAge, setFxRate, type AdminFxOverview } from "@/lib/fx.functions";
import { TableScroll } from "@/components/ui/table-scroll";

const COPY = defineCopy("components/admin/payments/FxRatesAdmin", {
  ar: {
    title: "أسعار الصرف لعرض المبلغ بعملة بلد الكافل",
    lead: "يرى الكافل المبلغ بعملة بلده تقريباً حين تحصّل الطريقة بعملةٍ أخرى. سعرٌ أقدم من العمر الأقصى أو غائب لا يُعرض به مقابل، ويُعرض الخصم بعملة التحصيل وحده. وبه يُراجع أيضاً ما يصل الجهات الميدانية بعملتها، فلا يكتبه من له يدٌ في التحويل.",
    maxAge: "العمر الأقصى للسعر بالأيام",
    saveAge: "حفظ العمر",
    pair: "الزوج",
    rate: "السعر",
    asOf: "تاريخ السعر",
    source: "المصدر",
    updated: "حُدّث",
    fresh: "صالح للعرض",
    stale: "قديم، لا يُعرض",
    none: "لا أسعار صرفٍ بعد.",
    noneNext:
      "حتى يُضاف سعرٌ يرى الكافل الخصم بعملة التحصيل وحدها. أضف سعراً لكلّ عملة طريقٍ تختلف عن عملة بلد الكافل، من مصدرٍ معلن، بالنموذج أدناه.",
    add: "سعرٌ جديد",
    base: "من عملة",
    quote: "إلى عملة",
    sourceHint: "مثال: نشرة البنك المركزي",
    save: "حفظ السعر",
    done: "حُفظ وسُجّل في التدقيق.",
    failed: "تعذّر الحفظ.",
    readOnly: "العرض للقراءة فقط.",
    seedTitle: "صفوف مثالٍ زرعتها الهجرات، ليست أسعاراً حقيقية",
    seedNote:
      "لا تُحسب في الجاهزية ولا تُغني عن سعرٍ من مصدرٍ معلن. أضف سعراً حقيقياً للزوج نفسه فيحلّ محلّها.",
    seedChip: "مثال مزروع",
  },
  en: {
    title: "Exchange rates for showing amounts in the supporter's currency",
    lead: "Supporters see an approximate amount in their own currency when a method charges in another. A rate older than the maximum age, or missing, is not used: only the charge currency is shown. The same rate checks what field organizations receive in their currency, so nobody with a part in a transfer should write it.",
    maxAge: "Maximum rate age in days",
    saveAge: "Save age",
    pair: "Pair",
    rate: "Rate",
    asOf: "Rate date",
    source: "Source",
    updated: "Updated",
    fresh: "Shown",
    stale: "Too old, hidden",
    none: "No exchange rates yet.",
    noneNext:
      "Until a rate is added, supporters see only the charge currency. Add a rate from a published source for each route currency that differs from the supporter's, using the form below.",
    add: "New rate",
    base: "From currency",
    quote: "To currency",
    sourceHint: "For example: central bank bulletin",
    save: "Save rate",
    done: "Saved and audited.",
    failed: "Could not save.",
    readOnly: "Read only.",
    seedTitle: "Example rows seeded by migrations, not real rates",
    seedNote:
      "They do not count toward readiness and do not replace a rate from a published source. Add a real rate for the same pair to supersede one.",
    seedChip: "Seeded example",
  },
});

type Res<T> = { ok: true; data: T } | { ok: false; error: string };

/** لوحة أسعار الصرف داخل تبويب توجيه الدفع: الكتابة للمشرف عبر القاعدة مع التدقيق. */
export default function FxRatesAdmin() {
  const t = useCopy(COPY);
  const locale = useLocale();
  const qc = useQueryClient();
  const key = useDataKey(["fx-admin"]);
  const fetchAdmin = useDataFn("payments.fx.admin", getFxAdmin);
  const saveRate = useDataFn("payments.fx.set", setFxRate);
  const saveAge = useDataFn("payments.fx.maxAge", setFxMaxAge);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: key,
    queryFn: () => fetchAdmin() as Promise<Res<AdminFxOverview>>,
  });
  const overview = data && data.ok ? data.data : null;
  const today = riyadhToday();
  const [form, setForm] = useState({ base: "USD", quote: "", rate: "", asOf: today, source: "" });
  const [age, setAge] = useState<string | null>(null);

  async function run(p: Promise<Res<unknown>>) {
    try {
      const res = await p;
      if (!res.ok) {
        toast.error(res.error === "sample_read_only" ? t.readOnly : t.failed);
        return false;
      }
      toast.success(t.done);
      await qc.invalidateQueries({ queryKey: key });
      return true;
    } catch {
      toast.error(t.failed);
      return false;
    }
  }

  const up = (v: string) =>
    v
      .toUpperCase()
      .replace(/[^A-Z]/g, "")
      .slice(0, 3);

  return (
    <section className="space-y-4" data-fx-rates>
      <header>
        <h3 className="text-base font-bold">{t.title}</h3>
        <p className="text-muted-foreground mt-1 max-w-prose text-sm leading-6">{t.lead}</p>
      </header>
      <PanelState
        pending={isPending}
        failed={isError || (data ? !data.ok : false)}
        onRetry={() => void refetch()}
        empty={false}
        emptyTitle=""
        emptyNext=""
      >
        {null}
      </PanelState>
      {overview && (
        <>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const days = Number(age ?? overview.max_age_days);
              void run(saveAge({ data: { days } }) as Promise<Res<unknown>>);
            }}
          >
            <label className="text-sm">
              <span className="text-muted-foreground mb-1 block text-xs">{t.maxAge}</span>
              <Input
                type="number"
                min={1}
                max={90}
                className="w-28"
                value={age ?? String(overview.max_age_days)}
                onChange={(e) => setAge(e.target.value)}
              />
            </label>
            <Button type="submit" variant="outline" className="min-h-11">
              {t.saveAge}
            </Button>
          </form>

          {splitFxRates(overview.rates).real.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border p-4" data-fx-empty>
              <p className="text-sm font-bold">{t.none}</p>
              <p className="text-muted-foreground mt-1 max-w-prose text-sm leading-6">
                {t.noneNext}
              </p>
            </div>
          ) : (
            <TableScroll label={t.title}>
              <table className="w-full text-sm">
                <thead className="text-muted-foreground text-xs">
                  <tr>
                    <th className="p-2 text-start font-normal">{t.pair}</th>
                    <th className="p-2 text-start font-normal">{t.rate}</th>
                    <th className="p-2 text-start font-normal">{t.asOf}</th>
                    <th className="p-2 text-start font-normal">{t.source}</th>
                    <th className="p-2 text-start font-normal">{t.updated}</th>
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {splitFxRates(overview.rates).real.map((r) => (
                    <tr key={`${r.base}${r.quote}`} className="border-border border-t">
                      <td className="p-2 font-bold" dir="ltr">
                        {r.base}/{r.quote}
                      </td>
                      <td className="p-2 tabular-nums" dir="ltr">
                        {Number(r.rate)}
                      </td>
                      <td className="p-2">{formatDate(r.as_of, locale)}</td>
                      <td className="p-2">{r.source}</td>
                      <td className="p-2">
                        {formatDate(r.updated_at, locale)}
                        {r.writer && <span className="block text-xs">{isolate(r.writer)}</span>}
                      </td>
                      <td className="p-2">
                        <StateChip tone={r.fresh ? "success" : "warning"}>
                          {r.fresh ? t.fresh : t.stale}
                        </StateChip>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          )}

          {splitFxRates(overview.rates).seed.length > 0 && (
            <div className="border-border bg-muted/40 rounded-2xl border p-3 text-sm" data-fx-seed>
              <p className="font-bold">{t.seedTitle}</p>
              <p className="text-muted-foreground mt-1 max-w-prose leading-6">{t.seedNote}</p>
              <ul className="mt-2 space-y-1">
                {splitFxRates(overview.rates).seed.map((r) => (
                  <li key={`${r.base}${r.quote}`} className="flex flex-wrap items-center gap-2">
                    <span dir="ltr" className="font-bold">
                      {r.base}/{r.quote} {Number(r.rate)}
                    </span>
                    <span className="text-muted-foreground">{formatDate(r.as_of, locale)}</span>
                    <StateChip tone="neutral">{t.seedChip}</StateChip>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-sm font-bold">{t.add}</p>
          <form
            className="grid gap-2 sm:grid-cols-3 sm:items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await run(
                saveRate({
                  data: {
                    base: form.base,
                    quote: form.quote,
                    rate: Number(form.rate),
                    asOf: form.asOf,
                    source: form.source,
                  },
                }) as Promise<Res<unknown>>,
              );
              if (ok) setForm((f) => ({ ...f, rate: "", source: "" }));
            }}
          >
            <label className="text-sm">
              <span className="text-muted-foreground mb-1 block text-xs">{t.base}</span>
              <Input
                dir="ltr"
                required
                value={form.base}
                onChange={(e) => setForm({ ...form, base: up(e.target.value) })}
              />
            </label>
            <label className="text-sm">
              <span className="text-muted-foreground mb-1 block text-xs">{t.quote}</span>
              <Input
                dir="ltr"
                required
                value={form.quote}
                onChange={(e) => setForm({ ...form, quote: up(e.target.value) })}
              />
            </label>
            <label className="text-sm">
              <span className="text-muted-foreground mb-1 block text-xs">{t.rate}</span>
              <Input
                dir="ltr"
                required
                inputMode="decimal"
                value={form.rate}
                onChange={(e) => setForm({ ...form, rate: e.target.value })}
              />
            </label>
            <label className="text-sm">
              <span className="text-muted-foreground mb-1 block text-xs">{t.asOf}</span>
              <Input
                type="date"
                required
                max={today}
                value={form.asOf}
                onChange={(e) => setForm({ ...form, asOf: e.target.value })}
              />
            </label>
            <label className="text-sm">
              <span className="text-muted-foreground mb-1 block text-xs">{t.source}</span>
              <Input
                required
                placeholder={t.sourceHint}
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
              />
            </label>
            <Button type="submit" className="min-h-11">
              {t.save}
            </Button>
          </form>
        </>
      )}
    </section>
  );
}
