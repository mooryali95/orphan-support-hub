/**
 * مستويات الصندوق في التجربة: مكتبٌ عيّنة لاختيار «مكتب الندوة» (تمرّره ورقة التجربة)، و«أين ذهب دعمك» عيّنةً من
 * تعهّدات الزائر نفسها (`impact.fundAllocations`). كلّ ما هنا موسومٌ «عيّنة» في الواجهة،
 * ويُسجَّل في منفذ البيانات؛ الكود الحقيقي لا يستورد هذه الوحدة.
 */
import { registerDemo } from "@/lib/data-port";
import { countryName } from "@/lib/countries";
import type { FundAllocation, FundLevel, FundMethod } from "@/lib/fund-levels";
import { loadPledges, type TryPledge } from "@/lib/try-support";

/** sample office of the trial: a name only, never a real WAMY office */
export const tryFundOffice = (co: string) => ({
  id: `try-office-${co}`,
  name: `مكتب الندوة في ${countryName(co, "ar")}`,
});

const METHOD: Record<string, FundMethod> = {
  qualification: "training",
  in_kind: "in_kind",
};

/**
 * one sample allocation per trial pledge (the newest five), in the pledge's own currency and
 * country, at most half its amount, plus a labelled operating-costs line for the first: never a
 * sum and never a conversion. Like the live view, no free-text description and the place is the
 * record's (office, else country), never a statement's free text
 */
export function sampleAllocations(pledges: readonly TryPledge[]): FundAllocation[] {
  return pledges.slice(0, 5).flatMap((p, i) => {
    const base = {
      source_kind: "pledge" as const,
      support_kind: p.kind,
      level: (p.level ?? (p.scope === "orphan" ? "child" : p.scope)) as FundLevel,
      country: p.co,
      region: null,
      office: p.level === "office" ? (p.office ?? null) : null,
      currency: p.currency,
      spent_on: p.at.slice(0, 10),
    };
    const rows: FundAllocation[] = [
      {
        ...base,
        id: `try-alloc-${p.id}`,
        place: base.office ?? countryName(p.co, "ar"),
        method: METHOD[p.kind] ?? "other",
        amount: Math.max(1, Math.round(p.amount / 2)),
      },
    ];
    if (i === 0)
      rows.push({
        ...base,
        id: `try-alloc-${p.id}-ops`,
        place: countryName(p.co, "ar"),
        method: "operating_costs",
        amount: Math.max(1, Math.round(p.amount / 20)),
      });
    return rows;
  });
}

let registered = false;
export function registerFundDemos(load: () => TryPledge[] = () => loadPledges()) {
  if (registered) return;
  registered = true;
  registerDemo("impact.fundAllocations", async () => ({
    ok: true as const,
    items: sampleAllocations(load()),
  }));
}
