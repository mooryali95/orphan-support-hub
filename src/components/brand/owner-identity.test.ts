import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { brandFor } from "@/config/brand";

/** هوية الندوة في الحقيقي والتجربة (docs/design/wamy-identity.ar.md). */
const read = (p: string) => readFileSync(p, "utf8");
const TRIAL = existsSync("src/components/try/TryShell.tsx");

describe("هوية الندوة: المواضع الثابتة ولحظات الثقة", () => {
  const lockup = read("src/components/brand/OwnerLockup.tsx");

  it("لا مقاس تحت 13px ولا عرضاً اعتباطياً في OwnerLockup", () => {
    expect(lockup).not.toMatch(/\btext-xs\b|text-\[|max-w-\[/);
  });

  it("اللوح يحمل owner-plate (أبيض في كل مظهر) وdata-owner-plate لفحص e2e-a11y", () => {
    expect(lockup).toContain('"owner-plate inline-flex');
    expect(lockup).toContain("data-owner-plate");
    const css = read("src/styles.css");
    expect(css).toMatch(/\.owner-plate \{\s*forced-color-adjust: none;\s*background-color: white;/);
    expect(css).toMatch(
      /@media \(forced-colors: active\) \{\s*\.owner-plate \{\s*outline: 1px solid CanvasText;/,
    );
    expect(read("scripts/e2e-a11y.mjs")).toContain("[data-owner-plate]");
  });

  it("شريط التزكية بعد البطل في الرئيسية و/how-it-works و/support", () => {
    for (const f of [
      "src/routes/index.tsx",
      "src/routes/how-it-works.tsx",
      "src/routes/support.tsx",
    ])
      expect(read(f), f).toContain("<OwnerEndorsementBand");
  });

  it("التذييل يوقّع بـOwnerFooterSignature", () => {
    expect(read("src/components/SiteFooter.tsx")).toContain("sampleChip={trialSlots?.markChip}");
  });

  it("سطر الثقة في صفحة الشكر لا يظهر إلا حين يقول thanksHeadline «paid»", () => {
    const t = read("src/routes/support_.thanks.tsx");
    expect(t).toContain("<OwnerLetterhead");
    expect(t).toMatch(
      /headline === "paid" && receipt\?\.receipt_no\s*\?\s*brandFor\(locale\)\.ownerTrustLine/,
    );
  });

  it("والدعاء في صفحة الشكر مرّةٌ واحدة: حين يحمله سطر الندوة يخلو منه العنوان", () => {
    const t = read("src/routes/support_.thanks.tsx");
    expect(t).toContain("paid: trust ? t.received : t.thanks,");
    expect(t).toContain("<OwnerLetterhead trust={trust}>");
    const copy = JSON.parse(read("src/i18n/catalog.json")).entries as Record<
      string,
      { ar: string; en: string }
    >;
    const blessings = (s: string) => s.match(/جزاك الله|May God reward/g)?.length ?? 0;
    const title = copy["routes/support.thanks.received"]!;
    for (const locale of ["ar", "en"] as const)
      expect(blessings(`${title[locale]} ${brandFor(locale).ownerTrustLine("G-1")}`), locale).toBe(
        1,
      );
  });

  it("سطر الدفع في PayRoutePanel يُطفأ بـownerLine وفي كل جلسة تجربة (useDemo)", () => {
    const p = read("src/components/payments/PayRoutePanel.tsx");
    expect(p).toContain("const payLine = ownerLine && !demo;");
    expect(p).toContain("const demo = useDemo();");
    expect(p).toMatch(/\{payLine && \(\s*<p[^>]*data-owner-pay-line/);
  });

  // ملفّات التجربة تُحذف بـtrial:remove، فيُتخطّى فحصها حين تغيب.
  it.skipIf(!TRIAL)("سطر الدفع لا يظهر في التجربة", () => {
    expect(read("src/components/try/TrySupportSheet.tsx")).toMatch(
      /<PayRoutePanel\s+ownerLine=\{false\}/,
    );
  });

  it("سطر «أثري»: تقارير مكاتب الندوة، وفي العيّنة «مثالٌ على ما سيعرضه مكتب الندوة»", () => {
    const s = read("src/components/impact/ConstellationSlot.tsx");
    expect(s).toContain("b.ownerReportLine(");
    expect(s).toMatch(/sample\s*\?\s*b\.ownerTrialNote/);
  });

  it("الرأس يضع رقاقة العيّنة بجوار علامة المنصّة فقط، لا بجوار لوح الندوة", () => {
    const chip = lockup.indexOf('kind === "sample" && sampleChip');
    expect(read("src/components/SiteHeader.tsx")).toContain("sampleChip={trial?.markChip}");
    expect(chip).toBeGreaterThan(lockup.indexOf("<KahataynMark"));
  });

  it.skipIf(!TRIAL)(
    "التجربة تملأ منفذَي ownerNote وmarkChip، والإيصال التجريبي يقول إنه لم يُحصَّل شيء",
    () => {
      const shell = read("src/components/try/TryShell.tsx");
      expect(shell).toContain("ownerNote: <TryOwnerNote />");
      expect(shell).toContain("markChip: <TrySampleChip />");
      const note = read("src/components/try/TryOwnerNote.tsx");
      expect(note).toContain('"تجربة بأمثلة متخيَّلة: الأطفال والمبالغ والتقارير ليست حقيقية"');
      expect(note).toContain('"إيصال تجريبي، لم يُحصَّل أي مبلغ"');
      expect(read("src/routes/try.pay_.return.tsx")).toContain("<TryReceiptNote");
      // the banner says only that the trial is imagined; the office line lives in «أثري»
      expect(note).not.toContain("ownerTrialNote");
      // on phones the trial and real headers show the Kahatayn mark (h-6) beside the owner's name
      expect(lockup).toContain('sm ? "h-6 sm:h-7" : "h-7 sm:h-8"');
      expect(lockup).not.toContain('"h-7 max-sm:hidden"');
    },
  );
});
