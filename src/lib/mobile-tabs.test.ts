import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  ABOVE_TAB_BAR,
  isAdminWorkPath,
  MAX_TABS,
  activeTab,
  primaryRole,
  showsTabBar,
  showsSponsorCta,
  tabsForRoles,
} from "./mobile-tabs";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("mobile tab bar", () => {
  it("gives every role at most five tabs and never links the trial", () => {
    const sets = [
      tabsForRoles([], false),
      tabsForRoles([], true),
      tabsForRoles(["sponsor"], true),
      tabsForRoles(["admin", "sponsor"], true),
      tabsForRoles(["care_org"], true),
      tabsForRoles(["guardian"], true),
    ];
    for (const tabs of sets) {
      expect(tabs.length).toBeLessThanOrEqual(MAX_TABS);
      expect(new Set(tabs.map((t) => t.key)).size).toBe(tabs.length);
      for (const t of tabs) expect(t.to.startsWith("/try")).toBe(false);
    }
  });

  it("keeps general support inside the sponsor journey, not a donor role", () => {
    expect(tabsForRoles(["sponsor"], true).map((t) => t.key)).toContain("support");
    expect(tabsForRoles([], false).map((t) => t.key)).toContain("support");
  });

  it("routes by the highest role", () => {
    expect(primaryRole(["sponsor", "admin"])).toBe("admin");
    expect(primaryRole([])).toBeNull();
    expect(tabsForRoles(["admin"], true)[0]).toEqual({ key: "today", to: "/today" });
    expect(tabsForRoles(["care_org"], true)[0]?.to).toBe("/org");
  });

  it("marks the longest matching tab active and hides on trial and sign in", () => {
    const tabs = tabsForRoles([], false);
    expect(activeTab(tabs, "/")).toBe("home");
    expect(activeTab(tabs, "/orphans/abc")).toBe("children");
    expect(activeTab(tabs, "/hall")).toBeNull();
    expect(showsTabBar("/try/admin")).toBe(false);
    expect(showsTabBar("/auth")).toBe(false);
    // the hall covers the whole screen: a bar behind it would only be reached by Tab, unseen
    expect(showsTabBar("/hall")).toBe(false);
    expect(showsTabBar("/halls")).toBe(true);
    expect(showsTabBar("/tryouts")).toBe(true);
    expect(showsTabBar("/orphans")).toBe(true);
  });

  it("uses 44px targets, safe areas and no motif on phones", () => {
    for (const f of ["components/mobile/MobileTabBar.tsx", "components/mobile/BottomSheet.tsx"]) {
      const src = read(f);
      expect(src).toMatch(/min-h-11|size-11/);
      expect(src).toContain("safe-area-inset-bottom");
      expect(src).not.toMatch(/StrokeRule|stroke-motif|VerifiedSeal|\/try/);
    }
    expect(read("components/mobile/MobileTabBar.tsx")).toContain("md:hidden");
    expect(read("components/mobile/BottomSheet.tsx")).toContain('from "@/components/ui/drawer"');
  });
});

describe("الشريط اللاصق فوق شريط التبويب", () => {
  it("يرتفع بقدر الشريط والمنطقة الآمنة على الهاتف ويعود للأسفل على الكبير", () => {
    expect(ABOVE_TAB_BAR).toContain("bottom-[calc(4rem+env(safe-area-inset-bottom))]");
    expect(ABOVE_TAB_BAR).toContain("md:bottom-0");
  });
  it("صفحة الطفل تستعمله لزرّ الكفالة", () => {
    const src = read("routes/orphans.$orphanId.tsx");
    expect(src).toContain('cn("sticky", ABOVE_TAB_BAR)');
  });
});

describe("isAdminWorkPath", () => {
  it("matches the admin area only", () => {
    expect(isAdminWorkPath("/admin")).toBe(true);
    expect(isAdminWorkPath("/en/admin/x")).toBe(true);
    expect(isAdminWorkPath("/administer")).toBe(false);
    expect(isAdminWorkPath("/try/admin")).toBe(false);
  });
});

describe("showsSponsorCta", () => {
  it("shows on home and the support map only", () => {
    expect(showsSponsorCta("/")).toBe(true);
    expect(showsSponsorCta("/support")).toBe(true);
    expect(showsSponsorCta("/orphans/abc")).toBe(false);
    expect(showsSponsorCta("/admin")).toBe(false);
    expect(showsSponsorCta("/try")).toBe(false);
    expect(showsSponsorCta("/support/thanks")).toBe(false);
  });
});
