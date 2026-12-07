import { statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PROFILE_PDFS, profilePdfFor } from "./profile-pdf";

const fileOf = (href: string) => resolve(__dirname, "../../public", href.replace(/^\//, ""));

describe("profile PDF per locale", () => {
  it("links the Arabic edition for Arabic and the English edition otherwise", () => {
    expect(profilePdfFor("ar").href).toBe("/brand/kahatayn-profile.pdf");
    expect(profilePdfFor("en").href).toBe("/brand/kahatayn-profile.en.pdf");
    expect(profilePdfFor("fr")).toBe(PROFILE_PDFS.en);
  });

  it.each(Object.entries(PROFILE_PDFS))(
    "%s label matches the published file and stays under 2MB",
    (_, p) => {
      const bytes = statSync(fileOf(p.href)).size;
      expect(p.kb).toBe(Math.round(bytes / 1024));
      expect(bytes).toBeLessThan(2 * 1024 * 1024);
    },
  );
});
