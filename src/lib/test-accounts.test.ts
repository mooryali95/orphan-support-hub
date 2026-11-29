import { describe, expect, it } from "vitest";
import {
  requireTestAccountAdmin,
  requireDeletableTestAccount,
  testAccountInput,
} from "./test-accounts";

const target = {
  actorId: "admin-id",
  targetId: "test-id",
  registered: true,
  marked: true,
  roles: ["sponsor"],
  email: "test@example.com",
  confirmation: "test@example.com",
};

describe("admin test accounts safety", () => {
  it("only a verified administrator is authorized", () => {
    expect(() => requireTestAccountAdmin(false, null)).toThrow();
    expect(() => requireTestAccountAdmin(null, null)).toThrow();
    expect(() => requireTestAccountAdmin(true, new Error("unavailable"))).toThrow();
    expect(() => requireTestAccountAdmin(true, null)).not.toThrow();
  });
  it("real accounts cannot be deleted", () => {
    expect(() => requireDeletableTestAccount({ ...target, registered: false })).toThrow();
    expect(() => requireDeletableTestAccount({ ...target, marked: false })).toThrow();
  });
  it("administrative and field roles cannot be deleted", () => {
    for (const role of ["admin", "care_org", "guardian"])
      expect(() => requireDeletableTestAccount({ ...target, roles: ["sponsor", role] })).toThrow();
  });
  it("the caller cannot delete their own account", () => {
    expect(() => requireDeletableTestAccount({ ...target, targetId: target.actorId })).toThrow();
  });
  it("deletion requires the matching email", () => {
    expect(() =>
      requireDeletableTestAccount({ ...target, confirmation: "other@example.com" }),
    ).toThrow();
    expect(() => requireDeletableTestAccount(target)).not.toThrow();
  });
  it("creation accepts identity only, never a privileged role or service key", () => {
    expect(
      testAccountInput.parse({
        email: "TEST@example.com",
        fullName: "Test user",
        role: "admin",
        serviceKey: "ignored",
      }),
    ).toEqual({ email: "test@example.com", fullName: "Test user" });
  });
});
