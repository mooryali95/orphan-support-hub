import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  BATCHES,
  batchTotal,
  batchWaits,
  CHILD_CARDS,
  currencyLines,
  differenceOf,
  isOverdue,
  NO_ACCOUNTS,
  NO_PROTECTION,
  PAYMENTS,
  paymentsCsv,
  protectionStep,
  REPORTS,
  settlePayment,
  sortReports,
  stageOf,
} from "@/lib/try-new-roles";

const AT = "2026-12-29T10:00:00Z";
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("safeguarding officer sample", () => {
  const fresh = REPORTS.find((r) => r.stage === "new" && r.hours > 0)!;

  it("puts the overdue report first and the closed one last", () => {
    expect(sortReports(NO_PROTECTION)[0]).toBe(fresh);
    const s = { ...NO_PROTECTION, stages: { [fresh.ref]: "closed" as const } };
    expect(sortReports(s).at(-1)).toBe(fresh);
  });

  it("never closes a report that was not escalated", () => {
    let s = protectionStep(NO_PROTECTION, "close", fresh.ref, AT);
    expect(s).toBe(NO_PROTECTION);
    s = protectionStep(s, "follow", fresh.ref, AT);
    expect(isOverdue(s, fresh)).toBe(false);
    expect(protectionStep(s, "close", fresh.ref, AT)).toBe(s);
    s = protectionStep(protectionStep(s, "escalate", fresh.ref, AT), "close", fresh.ref, AT);
    expect(stageOf(s, fresh)).toBe("closed");
    expect(s.log.map((l) => l.step)).toEqual(["close", "escalate", "follow"]);
  });

  it("freezes and unfreezes one file, and logs both", () => {
    let s = protectionStep(NO_PROTECTION, "freeze", "SN-0142", AT);
    expect(s.frozen["SN-0142"]).toBe(true);
    s = protectionStep(s, "unfreeze", "SN-0142", AT);
    expect(s.frozen["SN-0142"]).toBe(false);
    expect(s.log).toHaveLength(2);
  });

  it("the screen shows no money", () => {
    expect(src("routes/try.protection.lazy.tsx")).not.toMatch(/formatMoney|PAYMENTS|currency/);
  });
});

describe("accountant sample", () => {
  it("matches equal payments only; a gap is recorded as a difference", () => {
    const gap = PAYMENTS.filter((p) => differenceOf(p) !== 0);
    expect(gap.map((p) => differenceOf(p))).toEqual([2]);
    let s = NO_ACCOUNTS;
    for (const p of PAYMENTS) s = settlePayment(s, p);
    expect(s.payments[gap[0]!.ref]).toBe("difference");
    expect(Object.values(s.payments).filter((v) => v === "matched")).toHaveLength(3);
  });

  it("leaves held lines out of the batch total", () => {
    expect(batchTotal(BATCHES[0]!)).toBe(120.75);
    expect(BATCHES.filter((b) => batchWaits(NO_ACCOUNTS, b))).toHaveLength(1);
  });

  it("keeps each currency apart", () => {
    expect(currencyLines()).toEqual([
      { currency: "USD", paid: 175, fee: 6, arrived: 167 },
      { currency: "EUR", paid: 40, fee: 1.46, arrived: 38.54 },
    ]);
  });

  it("shows no child name, no reason for a hold and no approve step", () => {
    const page = src("routes/try.accountant.lazy.tsx");
    expect(page).not.toMatch(/CHILD_CARDS|REPORTS|TRY_CHILDREN|[Ss]afeguarding|حماية|بلاغ/);
    expect(page).not.toMatch(/approveBatch|t\.approve\b/);
    const csv = paymentsCsv(["a"]);
    for (const c of CHILD_CARDS) {
      expect(csv).not.toContain(c.name.ar);
      expect(csv).not.toContain(c.name.en);
    }
  });
});
