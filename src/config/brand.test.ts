import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import raw from "./brand.json";
import { BRAND, pageTitle } from "./brand";

/** كل ملفّات الكود تحت src، عدا مجلّد الإعداد نفسه والمولَّد آلياً. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return path.endsWith("config") ? [] : sources(path);
    return /\.(ts|tsx)$/.test(entry) && !entry.endsWith(".gen.ts") ? [path] : [];
  });
}

/** الشروح تذكر الاسم بحرّية؛ المقصود ما يُعرض أو يُرسَل. */
function codeOnly(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
}

describe("اسم المنصّة — مصدرٌ واحد", () => {
  it("لا يُكتب الاسم حرفياً خارج src/config", () => {
    const offenders = sources("src").filter((file) =>
      codeOnly(readFileSync(file, "utf8")).includes(raw.name),
    );
    expect(offenders).toEqual([]);
  });

  it("الوصف والعناوين تُبنى من الاسم", () => {
    expect(BRAND.description).toContain(raw.name);
    expect(BRAND.description).not.toContain("{name}");
    expect(pageTitle("الدليل")).toBe(`الدليل · ${raw.name} · ${raw.slogan}`);
    expect(pageTitle("الدليل", false)).toBe(`الدليل · ${raw.name}`);
  });
});

describe("ألوان الهوية — مصدرٌ واحد", () => {
  const brandHex = new Set(
    [...Object.values(raw.colors.light), ...Object.values(raw.colors.dark)]
      .filter((v) => v.startsWith("#"))
      .map((v) => v.toUpperCase())
      // الأبيض والأسود ليسا هويّة.
      .filter((v) => v !== "#FFFFFF" && v !== "#000000"),
  );

  it("لا يُكتب لونٌ من الهوية حرفياً خارج src/config", () => {
    const offenders = sources("src").filter((file) =>
      (codeOnly(readFileSync(file, "utf8")).match(/#[0-9a-fA-F]{6}\b/g) ?? []).some((hex) =>
        brandHex.has(hex.toUpperCase()),
      ),
    );
    expect(offenders).toEqual([]);
  });

  it("لا لون صريح في styles.css — الألوان تأتي من brand.json", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css.match(/#[0-9a-fA-F]{3,8}\b|oklch\(\s*[\d.]/g) ?? []).toEqual([]);
  });

  it("الوضعان يعرّفان المفاتيح نفسها", () => {
    expect(Object.keys(raw.colors.dark).sort()).toEqual(Object.keys(raw.colors.light).sort());
  });
});

describe("هوية الندوة — مصدرٌ واحد وحرّاس (docs/design/wamy-identity.ar.md)", () => {
  it("الأسطر اللاتينية في brandFor هي حقول brand.json نفسها", async () => {
    const { brandFor } = await import("./brand");
    const en = brandFor("en");
    expect(en.ownerLockup).toBe(raw.owner.lockupLatin);
    expect(en.ownerLockupShort).toBe(raw.owner.lockupShortLatin);
    expect(en.ownerName).toBe(raw.owner.nameLatin);
    const ar = brandFor("ar");
    expect(ar.ownerLockupPrefix).toBe(raw.owner.lockupPrefix);
    expect(raw.owner.lockup.startsWith(raw.owner.lockupPrefix)).toBe(true);
    expect(en.ownerLockup.startsWith(en.ownerLockupPrefix)).toBe(true);
  });

  it("سطر الثقة يحمل رقم الإيصال، وسطر التقارير يحمل البلد، بالعربية والإنجليزية", async () => {
    const { brandFor } = await import("./brand");
    for (const l of ["ar", "en"]) {
      const b = brandFor(l);
      expect(b.ownerTrustLine("G-123")).toContain("G-123");
      expect(b.ownerReportLine("سريلانكا")).toContain("سريلانكا");
      expect(b.ownerTrustLine("G-1")).not.toContain("{");
    }
  });

  it("لا عبارة اعتمادٍ أو إشرافٍ أو شراكةٍ أو تدقيقٍ في نصوص المالك", async () => {
    const { brandFor } = await import("./brand");
    const banned = /معتمد|بإشراف|إشراف|مدقَّق|مدقق|شريك|accredit|supervis|partner|audited by WAMY/i;
    for (const l of ["ar", "en"]) {
      const b = brandFor(l);
      for (const v of [
        b.ownerLockup,
        b.ownerLockupShort,
        b.ownerLockupPrefix,
        b.ownerPayLine,
        b.ownerTrustLine("G-1"),
        b.ownerReportLine("X"),
        b.ownerTrialNote,
      ])
        expect(v).not.toMatch(banned);
    }
  });

  it("رابط الندوة فارغٌ حتى تزوّدنا به، ولا يُقبل إلا https", async () => {
    const { ownerUrl } = await import("./brand");
    expect(ownerUrl("")).toBeNull();
    expect(ownerUrl("http://x.org")).toBeNull();
    expect(ownerUrl("https://wamy.example")).toBe("https://wamy.example");
  });

  it("لا يُكتب اسم المالك الكامل خارج src/config", () => {
    const names = [raw.owner.name, raw.owner.nameLatin];
    const offenders = sources("src").filter(
      (file) =>
        !/\.test\.tsx?$/.test(file) &&
        names.some((n) => codeOnly(readFileSync(file, "utf8")).includes(n)),
    );
    expect(offenders).toEqual([]);
  });

  it("لا يُشار إلى شعار الندوة إلا في OwnerLockup", () => {
    const offenders = sources("src").filter(
      (file) =>
        !/\.test\.tsx?$/.test(file) &&
        !file.endsWith(join("brand", "OwnerLockup.tsx")) &&
        readFileSync(file, "utf8").includes("wamy-logo"),
    );
    expect(offenders).toEqual([]);
  });

  it("لا كحلي ولا سماوي في styles.css ولا في مكوّنات الهوية", () => {
    const files = [
      "src/styles.css",
      ...readdirSync("src/components/brand").map((f) => join("src/components/brand", f)),
    ].filter((f) => !f.endsWith(".test.ts"));
    for (const f of files) {
      const text = codeOnly(readFileSync(f, "utf8"));
      expect(text, f).not.toMatch(
        /\b(navy|sky)\b|--wamy|(?:bg|text|border|from|to)-(?:sky|blue|indigo)-/,
      );
    }
  });
});
