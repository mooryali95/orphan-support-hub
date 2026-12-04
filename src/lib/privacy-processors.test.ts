import { describe, expect, it } from "vitest";
import { PROCESSORS } from "./privacy-processors";
import { privacyContact } from "@/config/brand";

describe("privacy notice", () => {
  it("lists every processor the code uses, in both languages", () => {
    expect(PROCESSORS.map((p) => p.key)).toEqual([
      "hosting",
      "payment",
      "email",
      "ai",
      "captcha",
      "sso",
    ]);
    for (const p of PROCESSORS) {
      expect(p.ar.name && p.ar.role && p.en.name && p.en.role).toBeTruthy();
      // no dashes in Arabic copy
      expect(`${p.ar.name}${p.ar.role}`).not.toMatch(/[–—-]/);
    }
  });
  it("privacy contact stays empty until legal supplies it", () => {
    expect(privacyContact("")).toBeNull();
    expect(privacyContact("  ")).toBeNull();
    expect(privacyContact("x@y.org")).toBe("x@y.org");
  });
});
