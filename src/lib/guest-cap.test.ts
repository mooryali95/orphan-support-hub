import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GUEST_CAPS, guestAmountCap } from "./guest-cap";
import { LOCAL_PRESETS } from "./local-presets";

const sql = readFileSync(
  resolve(__dirname, "../../supabase/migrations/20261222120000_guest_cap_per_currency.sql"),
  "utf8",
);

describe("حدّ مبلغ الضيف بكلّ عملة", () => {
  it("يطابق guest_amount_cap(text) في القاعدة", () => {
    const pairs = [...sql.matchAll(/'([A-Z]{3})',(\d+)/g)].map((m) => [m[1], Number(m[2])]);
    expect(Object.fromEntries(pairs)).toEqual(GUEST_CAPS);
    expect(sql).toMatch(/SELECT (\d+)::NUMERIC \$fn\$/);
    const top = Number(/SELECT (\d+)::NUMERIC \$fn\$/.exec(sql)![1]);
    expect(top).toBe(Math.max(...Object.values(GUEST_CAPS)));
  });

  it("الروبية ليست دولاراً، والعملة المجهولة تبقى على 1000", () => {
    expect(guestAmountCap("pkr")).toBeGreaterThan(1000);
    expect(guestAmountCap("USD")).toBe(1000);
    expect(guestAmountCap("ZZZ")).toBe(1000);
  });

  it("كلّ مبلغٍ محليّ مقترح تحت حدّ عملته", () => {
    for (const [cur, set] of Object.entries(LOCAL_PRESETS))
      for (const v of set) expect(v).toBeLessThanOrEqual(guestAmountCap(cur));
  });
});
