import { describe, expect, it, vi } from "vitest";

import { rememberPayerCountryOnAccount } from "./payer-country-account";

describe("rememberPayerCountryOnAccount", () => {
  it("saves an explicit choice only for a signed in sponsor", async () => {
    const save = vi.fn(async () => ({ ok: true }));
    expect(await rememberPayerCountryOnAccount("LK", { signedIn: async () => true, save })).toBe(
      true,
    );
    expect(save).toHaveBeenCalledWith("LK");
  });

  it("sends nothing for a guest", async () => {
    const save = vi.fn();
    expect(await rememberPayerCountryOnAccount("LK", { signedIn: async () => false, save })).toBe(
      false,
    );
    expect(save).not.toHaveBeenCalled();
  });

  it("clears with null and never throws on failure", async () => {
    const save = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(await rememberPayerCountryOnAccount(null, { signedIn: async () => true, save })).toBe(
      false,
    );
    expect(save).toHaveBeenCalledWith(null);
  });
});
