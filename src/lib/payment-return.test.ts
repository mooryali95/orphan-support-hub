import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PENDING_TTL_MS, POLL_DELAYS_MS, paymentReturnState } from "./payment-return";

describe("paymentReturnState", () => {
  const now = Date.parse("2026-11-27T12:00:00Z");
  const at = (ms: number) => new Date(now - ms).toISOString();

  it("maps stored rows to the four states", () => {
    expect(paymentReturnState({ status: "paid", created_at: at(0) }, now)).toBe("success");
    expect(paymentReturnState({ status: "pending", created_at: at(60_000) }, now)).toBe("pending");
    expect(paymentReturnState({ status: "failed", created_at: at(0) }, now)).toBe("failed");
    expect(paymentReturnState({ status: "refunded", created_at: at(0) }, now)).toBe("failed");
    expect(paymentReturnState(null, now)).toBe("expired");
  });

  it("treats a pending session past its time as expired", () => {
    expect(paymentReturnState({ status: "pending", created_at: at(PENDING_TTL_MS + 1) }, now)).toBe(
      "expired",
    );
  });

  it("says a page we closed ended, and never that a card was declined", () => {
    const failed = (failure_reason: string | null) =>
      paymentReturnState({ status: "failed", created_at: at(0), failure_reason }, now);
    for (const reason of ["sponsorship_cancelled", "child_exit", "amount_changed"])
      expect(failed(reason)).toBe("expired");
    for (const reason of ["child_taken", "replaced", "request_ended", "paid_another_way"])
      expect(failed(reason)).toBe("expired");
    expect(failed("checkout_expired")).toBe("expired");
    expect(failed("card_declined")).toBe("failed");
    expect(failed(null)).toBe("failed");
  });

  it("never says nothing was charged when the money arrived and no sponsorship started", () => {
    // سبقه غيره إلى الطفل: صفّ دفعته معلّقٌ أو فاشلٌ أو مدفوع، والحال واحدة
    for (const status of ["pending", "failed", "paid", "refunded"])
      for (const state of ["checking", "returning", "returned"] as const)
        expect(paymentReturnState({ status, created_at: at(0) }, now, { state })).toBe("arrived");
    expect(
      paymentReturnState({ status: "failed", created_at: at(0) }, now, { state: "taken" }),
    ).toBe("failed");
    const src = readFileSync("src/lib/payment-return.functions.ts", "utf8");
    expect(src).toContain('callRpc<MyRequest[]>(supabase, "my_requests")');
    expect(src).toContain('if (!asked.ok) throw new Error("my_requests")');
  });

  it("polls with bounded backoff", () => {
    expect(POLL_DELAYS_MS.length).toBeLessThanOrEqual(8);
    expect(Math.max(...POLL_DELAYS_MS)).toBeLessThanOrEqual(30_000);
  });
});
