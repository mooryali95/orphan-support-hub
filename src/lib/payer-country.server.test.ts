import { describe, expect, it, vi } from "vitest";

import { accountPayerCountry, bearerToken } from "./payer-country.server";
import { resolvePayerCountry } from "./payer-country";

const headers = (auth?: string) => new Headers(auth ? { authorization: auth } : {});
const JWT = "a.b.c";

describe("accountPayerCountry", () => {
  it("reads nothing without a bearer session", async () => {
    const read = vi.fn();
    expect(await accountPayerCountry(headers(), read)).toBeNull();
    expect(await accountPayerCountry(headers("Basic x"), read)).toBeNull();
    expect(await accountPayerCountry(headers("Bearer notajwt"), read)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it("returns the saved account country with the caller's own token", async () => {
    const read = vi.fn(async () => "lk");
    expect(await accountPayerCountry(headers(`Bearer ${JWT}`), read)).toBe("LK");
    expect(read).toHaveBeenCalledWith(JWT);
    expect(bearerToken(headers(`Bearer ${JWT}`))).toBe(JWT);
  });

  it("falls through on an error or an empty value, never blocking", async () => {
    expect(await accountPayerCountry(headers(`Bearer ${JWT}`), async () => null)).toBeNull();
    expect(
      await accountPayerCountry(headers(`Bearer ${JWT}`), async () => {
        throw new Error("down");
      }),
    ).toBeNull();
  });

  it("feeds the account step, after stored and before edge", async () => {
    const account = await accountPayerCountry(headers(`Bearer ${JWT}`), async () => "PK");
    expect(resolvePayerCountry({ stored: null, account, edge: "SA" })).toEqual({
      code: "PK",
      source: "account",
    });
    expect(resolvePayerCountry({ stored: "LK", account, edge: "SA" }).source).toBe("stored");
  });
});
