import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { addGift, loadGifts, tryChild } from "@/lib/try-demo";
import { tryDedications } from "@/lib/try-gift-dedication";
import { tryPaymentReturn } from "@/lib/try-payment-return";
import { addPledge, loadPledges } from "@/lib/try-support";
import { Route as Pay } from "@/routes/try.pay";

const SRC = join(__dirname, "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const countryOf = (id: string) => tryChild(id)!.co;
const mem = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
};

describe("«عمّن هذا العطاء؟» في التجربة", () => {
  it("no route reads or writes `for` in the address bar", () => {
    const search = Pay.options.validateSearch as (raw: Record<string, unknown>) => object;
    expect(search({ child: "try-01", amount: 30, for: "mother", dedication: "mother" })).toEqual({
      child: "try-01",
      amount: 30,
      cadence: "monthly",
    });
    const files = [...walk(join(SRC, "routes")), ...walk(join(SRC, "components/try"))].filter(
      (f) => /\.tsx?$/.test(f) && !/\.test\./.test(f),
    );
    expect(files.length).toBeGreaterThan(50);
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/\bfor\??:\s*(?:string|z\.|cleanDed|dedication)/);
      expect(src, f).not.toMatch(/\[["']for["']\]|[?&]for=/);
      // whatever is chosen never sits inside a `search` object
      for (const [block] of src.matchAll(/search[=:]\s*\{+[^}]*\}/g))
        expect(block, f).not.toMatch(/dedication/i);
    }
  });

  it("asks with the real component on both trial forms, with no text to type", () => {
    for (const p of ["routes/try.$childId.tsx", "components/try/TrySupportSheet.tsx"]) {
      const src = read(p);
      expect(src.match(/<DedicationSlot/g), p).toHaveLength(1);
      expect(src, p).not.toContain("try-dedication");
      expect(src, p).not.toMatch(/صدق[ةه].{0,4} جاري|ongoing charity/i);
    }
  });

  it("the share card carries nothing about it", () => {
    expect(read("components/try/TryShareCard.tsx")).not.toMatch(/dedication|عن والد|behalf/i);
    expect(read("routes/try.impact.tsx")).toContain("<TryShareCard />");
  });

  it("the return page and «أثري» read the relation of that gift", () => {
    const s = mem();
    addGift({ childId: "try-02", amount: 30, cadence: "monthly" }, s);
    const g = addGift(
      { childId: "try-01", amount: 80, cadence: "monthly", dedication: "father" },
      s,
      new Date(Date.now() + 5),
    );
    expect(tryPaymentReturn("try-01", "ar", loadGifts(s)).dedication).toBe("father");
    expect(tryPaymentReturn("try-02", "ar", loadGifts(s)).dedication).toBeNull();
    expect(tryDedications(loadGifts(s))).toEqual({
      sponsorships: [{ id: g.id, relation: "father" }],
      pledges: [],
    });
  });

  it("a pledge keeps a known relation and drops anything typed", () => {
    const s = mem();
    const pledge = {
      kind: "in_kind" as const,
      scope: "orphan" as const,
      target: "try-01",
      co: countryOf("try-01"),
      amount: 50,
      currency: "USD",
    };
    addPledge({ ...pledge, dedication: "mother" }, s);
    addPledge({ ...pledge, dedication: "والدتي فاطمة" as never }, s);
    expect(loadPledges(s).map((p) => p.dedication)).toEqual([undefined, "mother"]);
  });
});
