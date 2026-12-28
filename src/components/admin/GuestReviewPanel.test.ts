import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { GuestReviewItem } from "@/lib/guest-review.functions";

vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));

const { COPY, Decide, guestExtraCharges, guestReviewSummary } = await import("./GuestReviewPanel");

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

it("زرّ الإقرار المعطّل يقول ما ينقصه: ملاحظةٌ بما فُعل", () => {
  const html = renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(Decide, { item: row, onDone: () => {} }),
    ),
  );
  expect(html).toMatch(/<button[^>]*disabled/);
  expect(html).toContain(COPY.ar.noteHint);
  expect(html).toContain('aria-describedby="guest-note-hint-g1"');
});

it("منازعةٌ لم تُحسم تُغلق بحكمٍ فيها، كسباً أو خسارة، لا بإقرار", () => {
  const html = (status: string) =>
    renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(Decide, { item: { ...row, status }, onDone: () => {} }),
      ),
    );
  expect(html("disputed")).toContain(COPY.ar.disputeWon);
  expect(html("disputed")).toContain(COPY.ar.disputeLost);
  expect(html("disputed")).not.toContain(COPY.ar.acknowledge);
  expect(html("refunded")).toContain(COPY.ar.acknowledge);
  expect(html("refunded")).not.toContain(COPY.ar.disputeLost);
});

describe("طابور الدعم بلا حساب", () => {
  it.each(["ar", "en"] as const)(
    "الخصم الزائد يُسمّى بمرجعه، والدفعة الأولى يُقال إنها تبقى (%s)",
    (lang) => {
      const t = COPY[lang] as typeof COPY.ar;
      const [line] = guestExtraCharges(row, t, lang);
      expect(line).toContain("creem tran_2");
      expect(line).not.toContain("tran_1");
      expect(guestReviewSummary(row, t, lang)).toContain(t.first("creem tran_1"));
      // بلا خصمٍ زائد يبقى المرجع كما كان.
      const plain = { ...row, extra_charges: [] };
      expect(guestExtraCharges(plain, t, lang)).toEqual([]);
      expect(guestReviewSummary(plain, t, lang)).toContain("creem tran_1");
      expect(guestReviewSummary(plain, t, lang)).not.toContain(t.first(""));
    },
  );

  it.each(["ar", "en"] as const)(
    "شهرٌ أوّل رُدّ أو نوزع بعد الربط: يُقال أبقيت الكفالة أم انتهت (%s)",
    (lang) => {
      const t = COPY[lang] as typeof COPY.ar;
      const said = (over: Partial<GuestReviewItem>) =>
        guestReviewSummary({ ...row, extra_charges: [], ...over }, t, lang);
      for (const reason of [
        "first_payment_refunded_after_claim",
        "first_payment_disputed_after_claim",
      ]) {
        expect(said({ review_reason: reason, sponsorship_continues: true })).toContain(t.continues);
        expect(said({ review_reason: reason, sponsorship_continues: false })).toContain(t.ended);
        expect(said({ review_reason: reason, sponsorship_continues: false })).not.toContain(
          t.continues,
        );
      }
      expect(said({ sponsorship_continues: false })).not.toContain(t.ended);
    },
  );

  it.each([
    ["ar", "السنغال", "12.35"],
    ["en", "Senegal", "$12.35"],
  ] as const)("الدولة باسمها والمبلغ بسنتاته ولغة القارئ (%s)", (lang, country, back) => {
    const t = COPY[lang] as typeof COPY.ar;
    const line = guestReviewSummary({ ...row, refunded_amount: 12.35 }, t, lang);
    expect(line).toContain(country);
    expect(line.split(" · ")).not.toContain("SN");
    expect(line).toContain(back);
  });

  it("كلّ سببٍ تكتبه القاعدة له كلامٌ باللغتين", () => {
    const dir = join(process.cwd(), "supabase/migrations");
    const sql = readdirSync(dir)
      .filter((f) => /guest|payment_truth|one_funder/.test(f))
      .map((f) => readFileSync(join(dir, f), "utf8"))
      .join("\n");
    const written = new Set(
      [
        ...sql.matchAll(
          /'((?:amount|currency|provider|checkout)_mismatch|child_taken|paid_twice|child_flagged|email_reservation_limit|past_due_before_claim|charge_(?:before|after)_claim)'/g,
        ),
      ].map((m) => m[1]!),
    );
    expect(written.size).toBe(11);
    for (const code of [
      ...written,
      "first_payment_refunded_after_claim",
      "first_payment_disputed_after_claim",
    ]) {
      expect(COPY.ar.reason[code], code).toBeTruthy();
      expect(COPY.en.reason[code], code).toBeTruthy();
    }
    for (const v of Object.values(COPY.ar.reason)) expect(v).not.toMatch(/[-–—]/);
    // القائمة التي يقابلها فحص القاعدة بما تكتبه دوالّها الحاليّة: سببٌ جديد يسقط هناك أوّلاً، ثم هنا حتى يُكتب كلامه.
    const suite = readFileSync("supabase/tests/guest-checkout-verification.sql", "utf8");
    const known = /_known TEXT\[\] := ARRAY\[([^\]]+)\]/.exec(suite)![1]!;
    const codes = [...known.matchAll(/'(\w+)'/g)].map((m) => m[1]!).sort();
    expect(Object.keys(COPY.ar.reason).sort()).toEqual(codes);
    expect(Object.keys(COPY.en.reason).sort()).toEqual(codes);
  });
});
