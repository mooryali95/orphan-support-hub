import { existsSync, readFileSync } from "node:fs";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// the badge reads public_verification over the network; here it only proves it is placed
vi.mock("@/components/orphans/VerificationBadge", () => ({
  VerificationBadge: ({ orphanId }: { orphanId: string }) =>
    createElement("span", { "data-badge": orphanId }),
}));

const { ChildPublicHeader, SponsorCtaPanel } = await import("./ChildPublicSections");

const ID = "33333333-3333-4333-8333-333333333333";

describe("ChildPublicSections", () => {
  it("renders one h1 with the name, the verification badge and the public meta", () => {
    const html = renderToStaticMarkup(
      createElement(ChildPublicHeader, {
        orphanId: ID,
        name: "Amina",
        code: "K-0001",
        meta: ["Girl", false, "Grade 4"],
      }),
    );
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain(">Amina</h1>");
    expect(html).toContain(`data-badge="${ID}"`);
    expect(html).toContain("Grade 4");
    expect(html).not.toMatch(/<img/);
  });

  it("offers a 44px sponsor CTA with its label", () => {
    const html = renderToStaticMarkup(
      createElement(SponsorCtaPanel, {
        label: "Sponsor Amina",
        verifying: false,
        verifyingText: "Under verification",
        similarLabel: "Ready children",
        hasSimilar: false,
      }),
    );
    const cta = html.match(/<a[^>]*href="#sponsor-form"[^>]*>/)?.[0] ?? "";
    expect(cta).toMatch(/\bh-11\b/);
    expect(html).toContain("Sponsor Amina");
  });

  it("a file still under review says what that means, never a promise its own badge denies", () => {
    const bar = (pendingFile: boolean) =>
      renderToStaticMarkup(
        createElement(SponsorCtaPanel, {
          label: "Sponsor Amina",
          verifying: false,
          verifyingText: "Under verification",
          pendingFile,
          similarLabel: "Ready children",
          hasSimilar: false,
          subject: ID,
        }),
      );
    expect(bar(true)).toContain("لم تكتمل مراجعة بيانات الملف ومطابقتها بعد");
    expect(bar(true)).not.toMatch(/لا يُنشر ملف|<svg/);
    expect(bar(false)).toContain("لا يُنشر ملف قبل أن يتحقّق منه مكتب الندوة");
  });

  it("both child pages hand the bar the file's public level", () => {
    // the trial is deleted whole at launch (`trial:remove`), and its child page with it
    const trial = existsSync("src/components/try") ? ["src/routes/try.$childId.tsx"] : [];
    for (const p of ["src/routes/orphans.$orphanId.tsx", ...trial])
      expect(readFileSync(p, "utf8"), p).toContain(
        'pendingFile={verification?.level === "under_review"}',
      );
  });

  it("the level is explained in the same words on the badge and on the sponsorship page", () => {
    // held files and files whose matching is not finished share this level: only this is true of both
    for (const p of [
      "src/components/orphans/VerificationBadge.tsx",
      "src/components/sponsorship/SponsorshipChildPage.tsx",
    ]) {
      const s = readFileSync(p, "utf8");
      expect(s, p).toContain("لم تكتمل مراجعة بيانات الملف ومطابقتها بعد.");
      expect(s, p).toMatch(/review and matching of (this|the) file's details is not complete yet/);
      expect(s, p).not.toMatch(/قبل (استقبال|أن يستقبل) كفال/);
    }
  });

  it("never offers a failing sponsor button while verifying", () => {
    const html = renderToStaticMarkup(
      createElement(SponsorCtaPanel, {
        label: "Sponsor Amina",
        verifying: true,
        verifyingText: "Under verification",
        similarLabel: "Ready children",
        hasSimilar: true,
      }),
    );
    expect(html).not.toContain("Sponsor Amina");
    expect(html).toContain("Ready children");
  });
});
