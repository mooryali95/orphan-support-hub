import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DemoCode } from "@/components/DemoCode";
import { TrustLine } from "@/components/brand/TrustLine";
import { VerifiedSeal } from "@/components/brand/VerifiedSeal";
import { SampleJourneyPreview } from "@/components/home/SampleJourneyPreview";
import { DEMO_CODE_RE, displayCode } from "@/lib/demo-label";
import { isSampleId } from "@/lib/sample-id";

const text = (html: string) => html.replace(/<[^>]*>/g, " ");

describe("demo honesty guard", () => {
  it("labels each code kind in both languages", () => {
    expect(displayCode("DEMO-TD-01", "ar", "file")).toBe("ملف نموذجي");
    expect(displayCode("DEMO-R-01", "ar", "receipt")).toBe("إيصال نموذجي");
    expect(displayCode("DEMO-INV-2026-0001", "ar", "invoice")).toBe("فاتورة نموذجية");
    expect(displayCode("DEMO-R-01", "en", "receipt")).toBe("Sample receipt");
    expect(displayCode("DEMO-INV-1", "en", "invoice")).toBe("Sample invoice");
    expect(displayCode("INV-2026-7", "en", "invoice")).toBe("INV-2026-7");
  });

  it("recognises every sample id form", () => {
    for (const id of ["DEMO-TD-01", "DEMO-TRY-LK", "try-01", "try-lk"]) {
      expect(isSampleId(id)).toBe(true);
    }
    expect(isSampleId("LK-0042")).toBe(false);
    expect(isSampleId("3f2a9c4e-1111-4222-8333-944455556666")).toBe(false);
  });

  it("SampleJourneyPreview renders no raw sample code", () => {
    const html = renderToStaticMarkup(createElement(SampleJourneyPreview));
    expect(text(html)).not.toMatch(DEMO_CODE_RE);
    expect(html).toMatch(/<bdi dir="auto"/);
  });

  it("receipt and invoice cells render no raw sample code", () => {
    for (const kind of ["file", "receipt", "invoice"] as const) {
      for (const code of ["DEMO-INV-202601-ab12", "DEMO-LK-101", "DEMO-PLG-1"]) {
        const html = renderToStaticMarkup(createElement(DemoCode, { code, kind }));
        expect(text(html)).not.toMatch(DEMO_CODE_RE);
      }
    }
  });

  it("the seal is never shown on a sample or empty record", () => {
    for (const subject of ["DEMO-TD-01", "DEMO-TRY-LK", "try-01", "", null]) {
      expect(renderToStaticMarkup(createElement(VerifiedSeal, { subject }))).toBe("");
    }
    expect(renderToStaticMarkup(createElement(VerifiedSeal, { subject: "LK-0042" }))).toMatch(
      /data-verified-seal/,
    );
  });

  it("no seal sits under an element marked as sample or on a trial link", () => {
    // the markup of a sample preview, and the trust line beside the home trial link
    const samples = [
      renderToStaticMarkup(createElement(SampleJourneyPreview)),
      renderToStaticMarkup(
        createElement("a", { href: "/try" }, createElement(TrustLine, { seal: false })),
      ),
    ];
    for (const html of samples) expect(html).not.toMatch(/data-verified-seal/);
    const home = readFileSync("src/routes/index.tsx", "utf8");
    expect(home).toMatch(/<TrustLine\s+seal=\{!\(isTrial\(\) \|\| showTrialLink\(\)\)\}/);
    // the trial child header and the story show the badge, which turns into the sample chip
    const badge = readFileSync("src/components/orphans/VerificationBadge.tsx", "utf8");
    expect(badge).toMatch(/if \(demo \|\| isSampleId\(orphanId\)\)/);
    const seal = readFileSync("src/components/brand/VerifiedSeal.tsx", "utf8");
    expect(seal).toMatch(/if \(demo\) return null;/);
  });
});
