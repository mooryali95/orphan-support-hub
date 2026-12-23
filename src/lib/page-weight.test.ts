import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ما لا يُحمَّل مع الصفحة: كلّ ملفٍّ يصله باب الصفحة باستيرادٍ ثابت ينزل في أوّل زيارة. القياس
 * في scripts/page-budget.mjs وscripts/signed-budget.mjs يقول كم زادت، وهذا يقول ما الذي عاد.
 */
const SRC = resolve(__dirname, "..");

function file(spec: string, from: string): string | null {
  const base = spec.startsWith("@/")
    ? resolve(SRC, spec.slice(2))
    : spec.startsWith(".")
      ? resolve(dirname(from), spec)
      : null;
  if (!base) return null;
  return (
    [base, `${base}.tsx`, `${base}.ts`, `${base}/index.ts`].find(
      (p) => /\.tsx?$/.test(p) && existsSync(p),
    ) ?? null
  );
}

/** الملفّات والحزم التي يجلبها `entry` ثابتاً، بلا `import type` وبلا `import()`. */
function reaches(entry: string): Set<string> {
  const seen = new Set<string>();
  const walk = (path: string) => {
    if (seen.has(path)) return;
    seen.add(path);
    const src = readFileSync(path, "utf8");
    const IMPORTS = /^(?:import|export)\s+(?!type\b)(?:[\w*\s{},$]+?\s+from\s+)?["']([^"']+)["']/gm;
    for (const [, spec] of src.matchAll(IMPORTS)) {
      const next = file(spec!, path);
      if (next) walk(next);
      else seen.add(spec!);
    }
  };
  walk(resolve(SRC, entry));
  return new Set([...seen].map((p) => p.replace(`${SRC}/`, "")));
}

describe("what a first visit does not download", () => {
  it("the shared header opens sign in without carrying the dialog library to every page", () => {
    const got = reaches("components/SiteHeader.tsx");
    // the walk does see the header's own imports
    expect(got).toContain("components/auth/AuthDialog.tsx");
    expect(got).not.toContain("components/auth/AuthSheet.tsx");
    expect(got).not.toContain("components/ui/dialog.tsx");
    expect(got).not.toContain("@radix-ui/react-dialog");
  });

  it("«أثري» carries no menu, no management forms and no closed tool", () => {
    const got = reaches("routes/_authenticated/dashboard.tsx");
    for (const closed of [
      "components/ui/dropdown-menu.tsx",
      "components/ui/dialog.tsx",
      "components/ui/bottom-sheet.tsx",
      "components/sponsorship/ManageSponsorship.tsx",
      "components/sponsorship/SponsorshipControls.tsx",
      "components/matching/SuggestionsPanel.tsx",
      "components/support/MyJourney.tsx",
      "components/support/FollowedChildren.tsx",
      "components/sponsorship/PaymentLookup.tsx",
      "components/sponsorship/SponsorActions.tsx",
    ])
      expect(got, closed).not.toContain(closed);
    expect(got).toContain("components/ModeSwitcher.tsx");
    // the box of what waits for the sponsor comes only with a sponsorship, and carries the light link
    const actions = reaches("components/sponsorship/SponsorActions.tsx");
    expect(actions).toContain("components/sponsorship/ManageSponsorshipLink.tsx");
    expect(actions).not.toContain("components/sponsorship/ManageSponsorship.tsx");
  });

  it("the admin area brings the records console only with its own tabs", () => {
    const got = reaches("routes/_authenticated/admin.tsx");
    expect(got).toContain("components/admin/today/TodayQueue.tsx");
    expect(got).not.toContain("components/admin/console/RecordsConsole.tsx");
  });

  // the trial is deleted whole at launch (`trial:remove`), and its header with it
  it.skipIf(!existsSync(resolve(SRC, "components/try")))(
    "the trial's header opens sign in the same way",
    () => {
      const got = reaches("components/try/TryShell.tsx");
      expect(got).not.toContain("@radix-ui/react-dialog");
      expect(got).toContain("components/auth/AuthDialog.tsx");
    },
  );
});
