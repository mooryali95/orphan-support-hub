import { describe, expect, it } from "vitest";

import { mfaGateState, type MfaClient } from "./admin-mfa";

/** خادم المصادقة كما هو: اسم العامل فريدٌ لكلّ حساب، والمعلّق يُحذف قبل تسجيلٍ جديد. */
function server(level = "aal1", factors: { id: string; status: string; name: string }[] = []) {
  let n = 0;
  const tick = () => new Promise((r) => setTimeout(r, 1));
  const mfa: MfaClient = {
    async getAuthenticatorAssuranceLevel() {
      await tick();
      return { data: { currentLevel: level }, error: null };
    },
    async listFactors() {
      await tick();
      return { data: { all: [...factors], totp: factors.filter((f) => f.status === "verified") } };
    },
    async unenroll({ factorId }) {
      await tick();
      factors.splice(0, factors.length, ...factors.filter((f) => f.id !== factorId));
    },
    async enroll({ friendlyName }) {
      await tick();
      if (factors.some((f) => f.name === friendlyName))
        return { data: null, error: { message: `A factor with the friendly name exists` } };
      const id = `f${++n}`;
      factors.push({ id, status: "unverified", name: friendlyName });
      return { data: { id, totp: { qr_code: "qr", secret: `S${n}` } }, error: null };
    },
  };
  return { mfa, factors };
}

describe("mfaGateState", () => {
  it("gives one factor to a gate that is mounted twice at once", async () => {
    const { mfa, factors } = server();
    const both = await Promise.all([mfaGateState(mfa, "الإدارة"), mfaGateState(mfa, "الإدارة")]);
    expect(both.map((s) => s.kind)).toEqual(["enroll", "enroll"]);
    expect(both[0]).toEqual(both[1]);
    expect(factors).toHaveLength(1);
  });

  it("replaces a factor left unfinished by an earlier visit", async () => {
    const { mfa, factors } = server("aal1", [{ id: "old", status: "unverified", name: "الإدارة" }]);
    expect(await mfaGateState(mfa, "الإدارة")).toMatchObject({ kind: "enroll", factorId: "f1" });
    expect(factors.map((f) => f.id)).toEqual(["f1"]);
  });

  it("asks for the code of a verified factor and lets a strong session through", async () => {
    const kept = [{ id: "mine", status: "verified", name: "الإدارة" }];
    expect(await mfaGateState(server("aal1", kept).mfa, "الإدارة")).toEqual({
      kind: "verify",
      factorId: "mine",
    });
    expect(await mfaGateState(server("aal2", kept).mfa, "الإدارة")).toEqual({ kind: "ok" });
  });
});
