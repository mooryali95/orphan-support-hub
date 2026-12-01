import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DemoCode } from "@/components/DemoCode";
import { TrustLine } from "@/components/brand/TrustLine";
import { VerifiedSeal } from "@/components/brand/VerifiedSeal";
import { SampleJourneyPreview } from "@/components/home/SampleJourneyPreview";
import { ImpactMoment } from "@/components/impact/ImpactMoment";
import { CelebrateMark } from "@/components/kit/Celebrate";
import { MomentCard } from "@/components/kit/MomentCard";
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

  it("no open ring with a tick decorates a sample moment", () => {
    // a ring (rounded-full with a border) or a tick path beside it reads as the verification seal
    const ringOrTick = /mo-seal\b|rounded-full[^"]*\bborder-(?:\[|\d|primary)|d="M1[45] 25l/;
    const sampleMoment = { sponsorshipId: "gift-sample", child: "Sample", month: "2026-11" };
    const html = [
      renderToStaticMarkup(createElement(CelebrateMark)),
      renderToStaticMarkup(createElement(CelebrateMark, { grand: true })),
      renderToStaticMarkup(
        createElement(ImpactMoment, {
          sample: true,
          moments: [{ key: "delivered", child: "Sample", month: "2026-11" }],
        }),
      ),
      ...(["first_sponsorship", "monthly_letter", "anniversary"] as const).map((kind) =>
        renderToStaticMarkup(
          createElement(MomentCard, { sample: true, moment: { ...sampleMoment, kind } }),
        ),
      ),
    ];
    for (const h of html) {
      expect(h).not.toMatch(ringOrTick);
      expect(h).not.toMatch(/data-verified-seal/);
      expect(text(h)).not.toMatch(/موثّق|documented/);
    }
  });

  it("trial sample copy never claims a sample record was verified", () => {
    // verification wording on a sample record reads as a real check; trial copy says simulated or sample
    const banned =
      /سُلّم موثّقاً|Verified by two sources|verified, so you see what reassures|«موثّق من مصدرين»|ملفّات موثّقة كاملاً|fully verified|تسليماتٌ موثّقة|بملفٍّ موثّق|with a verified file|Documented deliveries/;
    const trialSources = [
      "src/components/try/story/TryStory.tsx",
      "src/components/try/TryCycleTasks.tsx",
      "src/components/try/TryImpactKinds.tsx",
      "src/routes/try.decider.lazy.tsx",
      "src/lib/hall/trial.ts",
    ];
    // the trial files leave with the trial (`npm run trial:remove`); what remains is still checked
    for (const f of trialSources.filter((f) => existsSync(f)))
      expect(readFileSync(f, "utf8")).not.toMatch(banned);
    // shared screens switch to their sample wording in the trial
    for (const [f, key] of [
      ["src/components/donor/DonorReport.tsx", "demo ? c.deliveredSample"],
      ["src/components/donor/DonorReport.tsx", "demo ? c.documentedSample"],
      ["src/components/donor/DonorBoard.tsx", "demo ? c.deliveredSample"],
      ["src/components/sponsorship/SponsorshipJourney.tsx", "demo ? c.verifyOpenSample"],
    ] as const) {
      expect(readFileSync(f, "utf8")).toContain(key);
    }
    const sample = renderToStaticMarkup(
      createElement(ImpactMoment, {
        sample: true,
        moments: [{ key: "delivered", child: "Sample", month: "2026-11" }],
      }),
    );
    expect(text(sample)).not.toMatch(/موثّق|تحقّق|verified/i);
  });

  it("the impact constellation has no disc in a ring and no ring progress", () => {
    // a filled disc inside a ring, or a ring of progress around one, reads as the verification seal
    const hero = readFileSync("src/components/impact/MyImpactHero.tsx", "utf8");
    expect(hero).not.toMatch(/<circle/);
    expect(hero).not.toMatch(/impact-pulse/);
  });
});
