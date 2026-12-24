import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { PROFILE_SECTIONS } from "@/lib/child-profile";

const read = (p: string) => readFileSync(p, "utf8");

describe("نطاقات سجلّ الاطّلاع", () => {
  it("لكلّ نطاقٍ تكتبه القاعدة كلمته بالعربية والإنجليزية، فلا يُقرأ رمز", () => {
    const seed = read("supabase/migrations/20260908100000_access_scopes.sql");
    const at = seed.indexOf("INSERT INTO public.access_scopes");
    const base = [...seed.slice(at, seed.indexOf(";", at)).matchAll(/^\s*\('([a-z_]+)', '/gm)].map(
      (m) => m[1]!,
    );
    expect(base).toContain("profile_deep");
    const console_ = read("src/components/admin/console/RecordsConsole.tsx");
    for (const key of [
      ...base,
      "team_file",
      "transfer_slip",
      ...PROFILE_SECTIONS.map((s) => `"profile:${s}"`),
    ])
      expect(console_.split(`      ${key}: "`).length - 1, key).toBeGreaterThanOrEqual(2);
    expect(console_).toContain("c.scope[x] ?? c.scopeOther");
  });
});

describe("صفحة الطفل العامّة", () => {
  it("تقول إنّ له جهةً معتمدة في بلده، ولا تسمّيها ولا تطلب اسمها", () => {
    const load = read("src/lib/orphans.functions.ts");
    const fn = load.slice(
      load.indexOf("export const getPublicOrphan"),
      load.indexOf("export type PlatformStats"),
    );
    expect(fn).not.toContain("care_organizations");
    expect(fn).not.toContain("org_id");
    const page = read("src/routes/orphans.$orphanId.tsx");
    expect(page).toContain("orphan.org_approved && childCountry");
    expect(page).not.toMatch(/data\.org\b|org\.name/);
  });
});
