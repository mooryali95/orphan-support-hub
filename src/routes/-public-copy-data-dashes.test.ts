import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { placeLabel } from "@/lib/locale";
import { searchFieldLabel } from "@/components/admin/search/AdminSearch";

const ROOT = join(__dirname, "..", "..");
const DASH = / [—–] /;

// الفهرس يجمع نصوص defineCopy كلّها بالعربية والإنجليزية: لا شرطة نثرية في أيٍّ منهما.
describe("i18n catalog (ar and en) has no prose dashes", () => {
  const cat = JSON.parse(readFileSync(join(ROOT, "src/i18n/catalog.json"), "utf8")) as {
    entries: Record<string, Record<string, unknown>>;
  };
  for (const lang of ["ar", "en"] as const) {
    it(lang, () => {
      const bad = Object.entries(cat.entries)
        .filter(([, e]) => typeof e[lang] === "string" && DASH.test(e[lang] as string))
        .map(([k]) => k);
      expect(bad).toEqual([]);
    });
  }
});

// وحدات البيانات التي تغذّي نصوصاً ظاهرة: يُفحص كل سطرٍ ليس تعليقاً. الشرطة القصيرة
// مسموحة هنا لأنها جزءٌ من عناوين المصادر المنشورة كما هي (UNICEF وNBS).
const EM = / — /;
const DATA = [
  "src/data/wamy-presence.ts",
  "src/data/wamy-network.ts",
  "src/data/vision-demo.ts",
  "src/lib/demo-network.ts",
  "src/lib/try-demo.ts",
  "src/lib/try-admin-overlay.ts",
  "src/lib/office-gap.ts",
  "src/lib/event-labels.ts",
  "src/components/support/MyJourney.tsx",
  "src/components/DemoChildCard.tsx",
  "src/routes/index.tsx",
  "src/routes/__root.tsx",
];

describe("data modules feeding visible strings have no prose dashes", () => {
  // trial files leave with the trial (`npm run trial:remove`), so only present files are read
  for (const f of DATA) {
    it.skipIf(!existsSync(join(ROOT, f)))(f, () => {
      const bad = readFileSync(join(ROOT, f), "utf8")
        .split("\n")
        .filter((l) => !/^\s*(\/\/|\/?\*|\{\/\*)/.test(l))
        .map((l) => l.replace(/\{\/\*.*?\*\/\}/g, "").replace(/\s\/\/.*$/, ""))
        .filter((l) => EM.test(l));
      expect(bad).toEqual([]);
    });
  }
});

// عناوين البرامج المبذورة تظهر في الرئيسية: تُصحَّح بهجرة لا تعيد الشرطة.
describe("seeded program titles", () => {
  it("a migration rewrites dashed program and unit titles", () => {
    const sql = readFileSync(
      join(ROOT, "supabase/migrations/20261210100000_program_titles_no_dashes.sql"),
      "utf8",
    );
    expect(sql).toMatch(/UPDATE public\.programs/);
    expect(sql).toMatch(/UPDATE public\.program_units/);
  });
});

describe("joined place labels", () => {
  it("use a middle dot, not a dash", () => {
    expect(placeLabel("AL", "تيرانا", "ar")).not.toMatch(DASH);
    expect(placeLabel("AL", "Tirana", "en")).toContain(" · ");
  });
});

describe("admin search label is role aware", () => {
  const t = { fieldAll: "Search all files", fieldCountry: "Search your country's files" };
  it("admin searches all files", () => expect(searchFieldLabel(t, "all")).toBe(t.fieldAll));
  it("country staff keep their country", () =>
    expect(searchFieldLabel(t, "country")).toBe(t.fieldCountry));
  it("copy carries both labels in ar and en", () => {
    const src = readFileSync(join(ROOT, "src/components/admin/search/AdminSearch.copy.ts"), "utf8");
    expect(src).toContain('fieldAll: "ابحث في كل الملفات"');
    expect(src).toContain('fieldCountry: "ابحث في ملفات دولتك"');
    expect(src).toContain('fieldAll: "Search all files"');
  });
});

describe("trial pay chip and real directory empty state", () => {
  it.skipIf(!existsSync(join(ROOT, "src/routes/try.pay.tsx")))(
    "/try/pay says sample data, no charge, in both languages",
    () => {
      const src = readFileSync(join(ROOT, "src/routes/try.pay.tsx"), "utf8");
      expect(src).toContain("بلا خصم");
      expect(src).toContain("Sample data, no charge");
    },
  );
  it("/orphans empty state uses a neutral icon and a conditional lead", () => {
    const src = readFileSync(join(ROOT, "src/routes/orphans.index.tsx"), "utf8");
    expect(src).not.toContain("KahataynMark");
    expect(src).toContain("لا يُنشر ملفٌّ قبل أن");
    expect(src).toMatch(/total > 0\s*\?\s*t\.lead\s*:\s*t\.leadEmpty/);
  });
});

// /، /organizations و/try/settings/notifications: نصوص defineCopy ونصّ JSX والوحدات
// التي تغذّيها، والنصّ المخزَّن يمرّ بـ undash قبل العرض فلا تصل شرطةٌ من القاعدة.
describe("routes /, /organizations, /try/settings/notifications have no prose dashes", () => {
  const FILES = [
    "src/routes/index.tsx",
    "src/routes/organizations.tsx",
    "src/routes/try.settings.notifications.tsx",
    "src/components/account/NotificationPrefsBoard.tsx",
    "src/lib/notification-prefs.functions.ts",
  ];
  for (const f of FILES) {
    it.skipIf(!existsSync(join(ROOT, f)))(f, () => {
      // every non-comment line: JSX text and string literals, defineCopy objects included
      const bad = readFileSync(join(ROOT, f), "utf8")
        .split("\n")
        .filter((l) => !/^\s*(\/\/|\/?\*|\{\/\*)/.test(l))
        .map((l) => l.replace(/\{\/\*.*?\*\/\}/g, "").replace(/\s\/\/.*$/, ""))
        .filter((l) => DASH.test(l));
      expect(bad).toEqual([]);
    });
  }
  it("stored names and titles are undashed before rendering", async () => {
    const { undash } = await import("@/lib/format");
    expect(undash("جمعية الرواد — ألبانيا")).toBe("جمعية الرواد · ألبانيا");
    expect(undash("A – B")).toBe("A · B");
    expect(readFileSync(join(ROOT, "src/routes/organizations.tsx"), "utf8")).toContain(
      "undash(org.name)",
    );
    expect(readFileSync(join(ROOT, "src/routes/index.tsx"), "utf8")).toContain(
      "undash(text.title)",
    );
  });
});
