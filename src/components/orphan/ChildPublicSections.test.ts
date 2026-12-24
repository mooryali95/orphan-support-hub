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
    expect(bar(true)).not.toMatch(/لا يُنشر ملفّ?|<svg/);
    expect(bar(false)).toContain("لا يُنشر ملفّ قبل أن تعتمده الإدارة، وحال التحقّق منه في صفحته");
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

  it("the bar leaves once the form is on the screen: it never throws the reader back from paying (S7)", async () => {
    const { act, create } = await import("react-test-renderer");
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("window", {
      location: { pathname: "/", search: "" },
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    let seen!: (
      entries: { isIntersecting: boolean; boundingClientRect: { top: number } }[],
    ) => void;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: typeof seen) {
          seen = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "sponsor-form" ? {} : null),
    });
    let page!: import("react-test-renderer").ReactTestRenderer;
    await act(async () => {
      page = create(
        createElement(SponsorCtaPanel, {
          label: "Sponsor Amina",
          verifying: false,
          verifyingText: "",
          similarLabel: "",
          hasSimilar: false,
          subject: ID,
        }),
      );
    });
    expect(page.toJSON()).not.toBeNull();
    const at = (isIntersecting: boolean, top: number) =>
      act(async () => seen([{ isIntersecting, boundingClientRect: { top } }]));
    await at(true, 300);
    expect(page.toJSON()).toBeNull();
    // the pay button is far down the same form: its top has left the screen, and the bar stays away
    await at(false, -900);
    expect(page.toJSON()).toBeNull();
    await at(false, 900);
    expect(page.toJSON()).not.toBeNull();
    vi.unstubAllGlobals();
  });
});
