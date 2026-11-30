import { describe, expect, it } from "vitest";
import { localCountryName } from "@/lib/countries";

describe("country heading follows the locale", () => {
  it("English heading carries no Arabic script", () => {
    const n = localCountryName("LK", "سريلانكا", "en");
    expect(n).not.toMatch(/[؀-ۿ]/);
    expect(n).toBe("Sri Lanka");
  });
  it("Arabic keeps the stored name", () => {
    expect(localCountryName("LK", "سريلانكا", "ar")).toBe("سريلانكا");
  });
});
