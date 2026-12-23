import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { GuestReviewItem } from "@/lib/guest-review.functions";

import { COPY, guestExtraCharges, guestReviewSummary } from "./GuestReviewPanel";

const row: GuestReviewItem = {
  id: "g1",
  status: "needs_review",
  review_reason: "charge_before_claim",
  amount: 50,
  currency: "USD",
  paid_amount: 50,
  paid_currency: "USD",
  refunded_amount: 0,
  receipt_no: "G-202612-ABCDEF12",
  provider: "creem",
  provider_payment_id: "tran_1",
  paid_at: "2026-11-24T05:37:02Z",
  updated_at: "2026-12-23T05:37:02Z",
  country: "SN",
  claimed: false,
  email_hint: "d•••@example.test",
  extra_charges: [
    {
      provider: "creem",
      provider_payment_id: "tran_2",
      amount: 50,
      currency: "USD",
      charged_at: "2026-12-22T17:37:02Z",
    },
  ],
};

describe("طابور الدعم بلا حساب", () => {
  it.each(["ar", "en"] as const)(
    "الخصم الزائد يُسمّى بمرجعه، والدفعة الأولى يُقال إنها تبقى (%s)",
    (lang) => {
      const t = COPY[lang] as typeof COPY.ar;
      const [line] = guestExtraCharges(row, t);
      expect(line).toContain("creem tran_2");
      expect(line).not.toContain("tran_1");
      expect(guestReviewSummary(row, t)).toContain(t.first("creem tran_1"));
      // بلا خصمٍ زائد يبقى المرجع كما كان.
      const plain = { ...row, extra_charges: [] };
      expect(guestExtraCharges(plain, t)).toEqual([]);
      expect(guestReviewSummary(plain, t)).toContain("creem tran_1");
      expect(guestReviewSummary(plain, t)).not.toContain(t.first(""));
    },
  );

  it("كلّ سببٍ تكتبه القاعدة له كلامٌ باللغتين", () => {
    const dir = join(process.cwd(), "supabase/migrations");
    const sql = readdirSync(dir)
      .filter((f) => /guest|payment_truth/.test(f))
      .map((f) => readFileSync(join(dir, f), "utf8"))
      .join("\n");
    const written = new Set(
      [
        ...sql.matchAll(
          /'((?:amount|currency|provider|checkout)_mismatch|child_taken|child_flagged|email_reservation_limit|past_due_before_claim|charge_(?:before|after)_claim)'/g,
        ),
      ].map((m) => m[1]!),
    );
    expect(written.size).toBe(10);
    for (const code of [
      ...written,
      "first_payment_refunded_after_claim",
      "first_payment_disputed_after_claim",
    ]) {
      expect(COPY.ar.reason[code], code).toBeTruthy();
      expect(COPY.en.reason[code], code).toBeTruthy();
    }
    for (const v of Object.values(COPY.ar.reason)) expect(v).not.toMatch(/[-–—]/);
  });
});
