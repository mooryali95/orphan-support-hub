import { describe, expect, it } from "vitest";

import { gaveByCurrency, renderMonthlyDigest, renderNotificationEmail } from "./templates";
import { BRAND } from "@/config/brand";

const base = {
  to: "sponsor@example.test",
  kind: "report_published",
  title: "تقرير جديد",
  body: "صدر تقرير الأثر لفترة 2026-03.",
  link: "/dashboard",
  baseUrl: "https://ioco.app",
};

describe("renderNotificationEmail", () => {
  it("يبني الرابط المطلق من الرابط النسبي", () => {
    const mail = renderNotificationEmail(base);
    expect(mail.html).toContain("https://ioco.app/dashboard");
    expect(mail.text).toContain("https://ioco.app/dashboard");
  });

  // شرطة مائلة زائدة في الأصل تُنتج «//dashboard».
  it("لا يُكرّر الشرطة عند تركيب الرابط", () => {
    const mail = renderNotificationEmail({ ...base, baseUrl: "https://ioco.app/" });
    expect(mail.html).not.toContain("app//dashboard");
  });

  it("يُخرج نصّاً عادياً إلى جانب HTML", () => {
    const mail = renderNotificationEmail(base);
    // بعض العملاء لا يعرض HTML، وبعض المستخدمين يمنعه.
    expect(mail.text.length).toBeGreaterThan(10);
    expect(mail.text).not.toContain("<");
  });

  // الاتجاه لا يُورَّث إلى الجداول في بعض العملاء، فيُصرَّح عليها أيضاً.
  it("يُصرّح بالاتجاه على الجسم والجداول معاً", () => {
    const mail = renderNotificationEmail(base);
    expect(mail.html).toContain('<body dir="rtl"');
    expect(mail.html).toContain('<table dir="rtl"');
  });

  // Gmail يُسقط <style> في بعض السياقات، فالأنماط على العناصر نفسها.
  it("لا يعتمد على صفحة أنماط ولا على صور خارجية", () => {
    const mail = renderNotificationEmail(base);
    expect(mail.html).not.toContain("<style");
    expect(mail.html).not.toContain("<img");
  });

  it("يهرّب HTML الوارد في العنوان والنصّ", () => {
    const mail = renderNotificationEmail({
      ...base,
      title: 'تقرير <script>alert("x")</script>',
      body: "نصّ فيه <b>وسم</b> & رمز",
    });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;script&gt;");
    expect(mail.html).toContain("&amp;");
  });

  it("يعمل بلا رابط فلا يظهر زرّ مكسور", () => {
    const mail = renderNotificationEmail({ ...base, link: null, body: null });
    expect(mail.html).not.toContain('href="null"');
    expect(mail.html).not.toContain("undefined");
    expect(mail.subject).toContain(`${BRAND.name}`);
  });

  // قالبٌ نصّي بلا «$» يطبع اسم المتغيّر حرفياً في كل رسالة.
  it("يطبع اسم المنصّة لا اسم المتغيّر", () => {
    const mail = renderNotificationEmail(base);
    expect(mail.html).toContain(BRAND.name);
    expect(mail.html).not.toMatch(/\{BRAND\./);
  });

  // whose platform this is: stated in every notification, in both parts of the message
  it("يحمل سطر صاحب المنصّة في الرسالة ونصّها", () => {
    const mail = renderNotificationEmail(base);
    expect(mail.html).toContain(BRAND.ownerLine);
    expect(mail.text).toContain(BRAND.ownerLine);
  });

  // الدفعة المتعثّرة: أين تُغيَّر البطاقة ومن يراها، بلا وعدٍ بمحاولةٍ أو رسالةٍ لاحقة.
  it("يضيف سطر سياق حسب نوع الحدث، ولا يعد برسالةٍ ولا تقرير", () => {
    const line = "تغيير البطاقة يتم في صفحة مزوّد الدفع الآمنة، ولا نرى رقمها.";
    const failed = renderNotificationEmail({ ...base, kind: "payment_failed" });
    expect(failed.html).toContain(line);
    expect(failed.html).not.toMatch(/لا إجراء مطلوب منك|سنُعلمك/);
    expect(renderNotificationEmail({ ...base, kind: "other" }).html).not.toContain(line);
    for (const kind of ["sponsorship_started", "pledge_preparing"])
      expect(renderNotificationEmail({ ...base, kind }).html).not.toMatch(/ستصلك|تصلك|الدورية/);
  });

  it("يختار نصّ الزرّ حسب نوع الحدث", () => {
    expect(renderNotificationEmail(base).html).toContain("اقرأ التقرير");
    expect(renderNotificationEmail({ ...base, kind: "welcome" }).html).toContain("تصفّح الملفات");
  });
});

describe("ملخّص آخر ثلاثين يوماً", () => {
  const zero = {
    gave: [],
    delivered_months: 0,
    reports: 0,
    units: 0,
    traits: 0,
    pledges_delivered: 0,
  };
  it("لا تكتب سطراً قيمته صفر", () => {
    const m = renderMonthlyDigest("a@b.c", { ...zero, reports: 2 }, "https://x.test");
    expect(m.text).toContain("تقريران");
    expect(m.text).not.toContain("جلسة");
    expect(m.html).toContain("https://x.test/dashboard");
  });
  it("المدّة الهادئة تقول ذلك ولا تُرسل أصفاراً", () => {
    const m = renderMonthlyDigest("a@b.c", zero, "https://x.test");
    expect(m.text).toContain("لم يُسجَّل جديد في هذه المدّة. ما يُسجَّل تجده في أثري.");
    expect(m.text).not.toMatch(/سنكتب|نكتب لك/);
  });
  it("تجمع بقواعد العربية ولا تفترض جنس القارئ", () => {
    const m = renderMonthlyDigest(
      "a@b.c",
      { ...zero, gave: [{ amount: 40, currency: "EUR" }], units: 3, delivered_months: 1 },
      "https://x.test",
    );
    expect(m.text).toContain("3 جلسات");
    expect(m.text).toContain("مرّةً واحدة");
    expect(m.text).not.toMatch(/دعمتَ|تبرّع/);
  });
  it("كلّ عملةٍ وحدها وبعد ما رُدّ: دولارٌ لا يُكتب يورو، ولا يُجمعان", () => {
    const gave = gaveByCurrency([
      { amount: 50, refunded_amount: 0, currency: "USD" },
      { amount: "30", refunded_amount: "10", currency: "USD" },
      { amount: 20, refunded_amount: null, currency: "EUR" },
      { amount: 15, refunded_amount: 15, currency: "SAR" },
    ]);
    expect(gave).toEqual([
      { currency: "USD", amount: 70 },
      { currency: "EUR", amount: 20 },
    ]);
    for (const [locale, amounts] of [
      ["ar", ["70.00 $", "20.00 €"]],
      ["en", ["$70.00", "€20.00"]],
    ] as const) {
      const m = renderMonthlyDigest("", { ...zero, gave }, "", locale);
      const text = m.text.replace(/[\u200e\u200f\u2068\u2069]/g, "").replace(/\u00a0/g, " ");
      for (const a of amounts) expect(text).toContain(a);
      expect(text).not.toContain("90");
    }
  });
  it("بلغة القارئ، وتقول إنّها تُعرض ولا تُرسل", () => {
    const ar = renderMonthlyDigest("", zero, "").html;
    expect(ar).toContain('<html lang="ar" dir="rtl">');
    expect(ar).toContain("ولا يُرسل بالبريد");
    expect(ar).not.toMatch(/وصلتك هذه الرسالة|رسالة الشهر/);
    const en = renderMonthlyDigest("", { ...zero, reports: 1, delivered_months: 2 }, "", "en").html;
    expect(en).toContain('<html lang="en" dir="ltr">');
    expect(en).toContain("One report was published about your sponsorship.");
    expect(en).toContain("Sponsorship reached the child 2 times, with a document.");
    expect(en).toContain("It is not sent by email.");
    expect(en.replace(/<[^>]*>/g, "")).not.toMatch(/[\u0600-\u06ff]/);
  });
});
