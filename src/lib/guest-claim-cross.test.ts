import { describe, expect, it } from "vitest";
import { beginCrossProof, confirmCrossClaim, type CrossDeps } from "./guest-claim-flow";

const HASH = "a".repeat(64);

function deps(begin: unknown, sendError: string | null = null) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const sent: string[] = [];
  const d: CrossDeps = {
    rpc: async (fn, args) => {
      calls.push({ fn, args });
      return { data: fn === "guest_claim_proof_begin" ? begin : true, error: null };
    },
    sendCode: async (email, pin) => {
      sent.push(`${email}:${pin}`);
      return { error: sendError };
    },
  };
  return { d, calls, sent };
}

const OK = {
  code: "ok",
  email: "work@example.test",
  pin: "123456",
  proof_id: "p-1",
  email_hint: "w•••@example.test",
  account_hint: "h•••@example.test",
};

describe("beginCrossProof", () => {
  it("sends the code to the payer email and returns hints only", async () => {
    const { d, sent } = deps(OK);
    const res = await beginCrossProof(d, HASH, "u-1");
    expect(res).toEqual({
      ok: true,
      emailHint: "w•••@example.test",
      accountHint: "h•••@example.test",
    });
    expect(sent).toEqual(["work@example.test:123456"]);
    expect(JSON.stringify(res)).not.toContain("123456");
  });

  it("refunds the quota when the send fails", async () => {
    const { d, calls } = deps(OK, "boom");
    expect(await beginCrossProof(d, HASH, "u-1")).toEqual({ ok: false, code: "send_failed" });
    expect(calls.map((c) => c.fn)).toEqual([
      "guest_claim_proof_begin",
      "guest_claim_proof_send_failed",
    ]);
    expect(calls[1]!.args).toEqual({ _proof: "p-1" });
  });

  it.each(["elevated_account", "same_email", "account_limited", "rate_limited", "used"])(
    "passes %s through without sending",
    async (code) => {
      const { d, sent } = deps({ code });
      expect(await beginCrossProof(d, HASH, "u-1")).toEqual({ ok: false, code });
      expect(sent).toEqual([]);
    },
  );
});

describe("confirmCrossClaim", () => {
  it("refuses without consent or a well-formed code, before any call", async () => {
    let called = 0;
    const rpc = async () => {
      called += 1;
      return { data: null, error: null };
    };
    expect(await confirmCrossClaim(rpc, HASH, "123456", false)).toEqual({
      ok: false,
      code: "consent_required",
    });
    expect(await confirmCrossClaim(rpc, HASH, "12a456", true)).toEqual({
      ok: false,
      code: "bad_format",
    });
    expect(called).toBe(0);
  });

  it("returns the database verdict", async () => {
    const rpc = async (_fn: string, args: Record<string, unknown>) => ({
      data:
        args["_code"] === "123456"
          ? { ok: true, code: "claimed", receipt_no: "R-1" }
          : { ok: false, code: "bad_code" },
      error: null,
    });
    expect(await confirmCrossClaim(rpc, HASH, "123456", true)).toEqual({
      ok: true,
      code: "claimed",
      receiptNo: "R-1",
    });
    expect(await confirmCrossClaim(rpc, HASH, "654321", true)).toEqual({
      ok: false,
      code: "bad_code",
    });
  });
});

describe("cross claim hardening", () => {
  it("never sends a browser-chosen ip hash and passes mfa_required through", async () => {
    const seen: Record<string, unknown>[] = [];
    const r = await confirmCrossClaim(
      async (_fn, args) => {
        seen.push(args);
        return { data: { ok: false, code: "mfa_required" }, error: null };
      },
      HASH,
      "123456",
      true,
    );
    expect(r).toEqual({ ok: false, code: "mfa_required" });
    expect(Object.keys(seen[0] ?? {}).sort()).toEqual(["_code", "_consent", "_token_hash"]);
  });

  it("has a message for mfa_required", async () => {
    const { claimMessage } = await import("./guest-checkout.functions");
    expect(claimMessage("mfa_required")).toContain("التحقّق الثنائي");
    expect(claimMessage("failed")).toBe("تعذّر الربط. حاول لاحقاً.");
  });
});
