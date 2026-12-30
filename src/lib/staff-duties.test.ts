import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { DUTY_CODES_COPY, dutyText } from "@/components/staff/duty-codes";
import {
  accountantCsv,
  batchOf,
  DUTY_CODES,
  monthsBack,
  type PaymentRow,
} from "@/lib/staff-duties";

const SQL = readFileSync("supabase/migrations/20261230500000_staff_duties.sql", "utf8");

describe("رموز الدورين", () => {
  it("كلّ رمزٍ تعيده الهجرة له جملتان باللغتين", () => {
    const found = new Set([...SQL.matchAll(/transfer_no\('([a-z_]+)'/g)].map((m) => m[1] ?? ""));
    for (const fn of ["staff_duty_code", "staff_duty_block"]) {
      const at = SQL.indexOf(`FUNCTION public.${fn}(`);
      for (const m of SQL.slice(at, SQL.indexOf("$$;", at)).matchAll(/THEN '([a-z_]+)'/g))
        found.add(m[1] ?? "");
    }
    expect(found.size).toBeGreaterThan(18);
    for (const code of found) expect(DUTY_CODES, code).toContain(code);
    for (const l of ["ar", "en"] as const)
      expect(Object.keys(DUTY_CODES_COPY[l].codes).sort()).toEqual([...DUTY_CODES].sort());
  });

  it("رمزٌ لا نعرفه يُقال «تعذّر» ولا يُعرض", () => {
    for (const odd of ["weird_code", "toString", "__proto__"])
      expect(dutyText(DUTY_CODES_COPY.ar, odd)).toBe(DUTY_CODES_COPY.ar.codes.failed);
  });

  it("رفض الاسترداد لا يقول للمحاسب شيئاً عن طفلٍ أو كافل", () => {
    expect(DUTY_CODES_COPY.ar.codes.own_payment).not.toMatch(/كافل|طفل/);
  });
});

const row: PaymentRow = {
  ref: "INV-1",
  provider_ref: "=cmd()",
  file: "F-0A1B2C3D4E",
  country: "LK",
  month: "2026-11",
  paid_on: "2026-11-04",
  currency: "USD",
  paid: 50,
  refunded: 0,
  fee: 2,
  net: 48,
  settled_on: "2026-11-09",
  payout_ref: "PO-9",
  batch_no: null,
  sent: null,
  bank_ref: null,
  transferred_on: null,
};

describe("ملفّ المدفوعات", () => {
  const head = Object.fromEntries(Object.keys(row).map((k) => [k, `h-${k}`])) as Record<
    keyof PaymentRow,
    string
  >;
  it("عناوينه بلغة القارئ، ولا صيغة تُنفَّذ", () => {
    const [first, second] = accountantCsv([row], head).replace("\uFEFF", "").split("\r\n");
    expect(first).toBe(Object.values(head).join(","));
    expect(second).toContain("INV-1,'=cmd(),F-0A1B2C3D4E");
  });
  it("عمودٌ زاده الخادم لا يصل الملفّ", () => {
    const csv = accountantCsv([{ ...row, child_name: "أمينة" } as PaymentRow], head);
    expect(csv).not.toContain("أمينة");
  });
});

describe("الشهور والدفعة المفتوحة", () => {
  it("اثنا عشر شهراً من الحاليّ إلى الوراء، عبر السنة", () => {
    const m = monthsBack("2026-02-28");
    expect(m).toHaveLength(12);
    expect(m.slice(0, 3)).toEqual(["2026-02", "2026-01", "2025-12"]);
  });
  it("الدفعة المفتوحة لجهةٍ وعملة: لا المسجّلة ولا دفعة عملةٍ أخرى", () => {
    const b = (id: string, currency: string, status: string) =>
      ({ id, org_id: "o", currency, status }) as never;
    const list = [b("1", "USD", "recorded"), b("2", "EUR", "draft"), b("3", "USD", "submitted")];
    expect(batchOf(list, "o", "USD")?.id).toBe("3");
    expect(batchOf(list, "x", "USD")).toBeUndefined();
  });
});
