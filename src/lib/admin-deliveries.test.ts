import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { DELIVERY_OVERDUE_DAYS } from "@/lib/admin-deliveries";

const read = (p: string) => readFileSync(p, "utf8");
/** ملفّات العرض تُحذف معه يوم الإطلاق (`trial:remove`)، فلا يُطلب منها شيءٌ بعده. */
const TRIAL = existsSync("src/components/try/TryShell.tsx");

describe("the old delivery confirmation path is gone", () => {
  it("keeps no screen, port or call of the removed functions", () => {
    expect(existsSync("src/components/admin/PendingDeliveries.tsx")).toBe(false);
    for (const p of [
      "src/routes/_authenticated/admin.tsx",
      "src/components/org/OrgInbox.tsx",
      "src/lib/ledger.functions.ts",
      "src/lib/admin-deliveries.functions.ts",
      ...(TRIAL ? ["src/lib/try-org.ts"] : []),
      "src/integrations/supabase/types.ts",
    ]) {
      expect(read(p), p).not.toMatch(
        /confirm_disbursement_delivery|org_pending_deliveries|admin_pending_deliveries|confirmDelivery|PendingDeliver/,
      );
    }
  });
});

describe("overdue transfers (O2) and owner summary (O1)", () => {
  const first = read("supabase/migrations/20261228112000_overdue_deliveries_owner_summary.sql");
  const sql = read("supabase/migrations/20261230201000_transfer_readers.sql");
  const route = read("src/routes/_authenticated/admin.tsx");
  const fns = read("src/lib/admin-deliveries.functions.ts");
  it("mirrors the SQL threshold", () => {
    expect(first).toMatch(
      new RegExp(`delivery_overdue_days\\(\\)[\\s\\S]*?SELECT ${DELIVERY_OVERDUE_DAYS} `),
    );
  });
  it("alerts once per transfer through notify(), never a new notifications writer", () => {
    expect(sql).toMatch(/PERFORM public\.notify\([\s\S]*?'transfer_batch_overdue'/);
    expect(sql).not.toMatch(/INSERT INTO public\.notifications/);
  });
  it("loads the owner summary lazily and checks is_admin and aal2 first", () => {
    expect(route).toMatch(/lazy\(\(\) => import\("@\/components\/admin\/OwnerWeeklySummary"\)\)/);
    expect(route).not.toMatch(/^import .*OwnerWeeklySummary/m);
    const at = fns.indexOf("getOwnerWeeklySummary");
    expect(fns.indexOf('rpc("is_admin")')).toBeGreaterThan(-1);
    expect(fns.indexOf("sessionIsStrong(context.claims)", at)).toBeLessThan(
      fns.indexOf('"admin_weekly_summary"'),
    );
  });
});
