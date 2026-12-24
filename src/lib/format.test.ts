import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import {
  ageFromBirthDate,
  formatDate,
  formatMoney,
  formatMoneyExact,
  formatMoneyPaid,
  formatMoneyTotals,
  fundingPercent,
  moneyMonth,
  moneyScale,
  riyadhToday,
  totalsByCurrency,
} from "./format";

/** الأرقام الهندية العربية ٠-٩ — ما يجب ألّا يظهر في واجهة يُقرأ منها المال. */
const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/;

describe("fundingPercent", () => {
  it("يحسب نسبة التغطية", () => {
    expect(fundingPercent(200, 50)).toBe(25);
  });

  // الاحتياج صفر يعني قسمة على صفر — والصفر قيمة افتراضية في المخطّط
  it("يعيد صفراً حين لا احتياج معرّفاً بدل NaN أو Infinity", () => {
    expect(fundingPercent(0, 100)).toBe(0);
  });

  // التمويل الزائد وارد: لا شيء يمنع كافلين من تجاوز الاحتياج (M5)
  it("يحدّ السقف عند 100 مهما زاد التمويل", () => {
    expect(fundingPercent(100, 250)).toBe(100);
  });

  it("يقبل النصوص كما تصل من postgres numeric", () => {
    expect(fundingPercent("120.00", "60.00")).toBe(50);
  });
});

describe("ageFromBirthDate", () => {
  it("يعيد null حين لا تاريخ", () => {
    expect(ageFromBirthDate(null)).toBeNull();
    expect(ageFromBirthDate(undefined)).toBeNull();
  });

  it("يعيد null لتاريخ غير صالح بدل NaN معروضاً للكافل", () => {
    expect(ageFromBirthDate("ليس تاريخاً")).toBeNull();
  });

  it("يحسب عمراً موجباً لتاريخ ماضٍ", () => {
    const age = ageFromBirthDate("2015-01-01");
    expect(age).not.toBeNull();
    expect(age!).toBeGreaterThan(0);
  });
});

describe("formatDate", () => {
  it("يعيد شرطة للقيم الفارغة أو غير الصالحة", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("")).toBe("—");
    expect(formatDate("nope")).toBe("—");
  });

  // دُفع 31 ديسمبر 21:30 بتوقيت غرينتش: يومه في الرياض أوّل يناير، على كلّ جهازٍ وعلى الخادم.
  it("يوم المال يوم الرياض، لا يوم الجهاز", () => {
    const late = "2026-12-31T21:30:00Z";
    const was = process.env["TZ"];
    try {
      for (const tz of ["UTC", "America/Los_Angeles", "Asia/Jakarta", "Pacific/Kiritimati"]) {
        process.env["TZ"] = tz;
        expect(formatDate(late), tz).toContain("2027");
        expect(formatDate(late, "en"), tz).toContain("Jan 1, 2027");
        expect(formatDate(late, "en", "long"), tz).toContain("January 1, 2027");
        expect(formatDate(late, "en", "day"), tz).toContain("January 1");
        expect(formatDate(late, "ar", "day"), tz).toContain("1 يناير");
        // يومٌ بلا ساعة يبقى يومه
        expect(formatDate("2026-12-31", "en"), tz).toContain("Dec 31, 2026");
        expect(riyadhToday(new Date(late)), tz).toBe("2027-01-01");
        expect(moneyMonth(late), tz).toBe("2027-01");
        expect(moneyMonth("2026-12"), tz).toBe("2026-12");
      }
    } finally {
      if (was === undefined) delete process.env["TZ"];
      else process.env["TZ"] = was;
    }
  });

  // شاشات التحويل وشاشات الكافل تكتب أيّامها بهذا وحده: كاتبٌ آخر يعيد يوم المتصفّح.
  it("لا كاتب أيّامٍ ثانياً في شاشات التحويل والكافل", () => {
    const screens = [
      "src/components/admin/transfers",
      "src/components/org/transfers",
      "src/components/impact",
      "src/components/sponsorship",
      "src/components/account",
      "src/routes/_authenticated",
    ].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: "utf8" })
        .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."))
        .map((f) => `${dir}/${f}`),
    );
    const own = [
      ...screens,
      "src/routes/support_.thanks.tsx",
      "src/components/admin/TransferReconcile.tsx",
    ].filter((f) => {
      const text = readFileSync(f, "utf8");
      const days = /toLocaleDateString|dateStyle|getFullYear|getUTCFullYear|toISOString\(\)\.slice/;
      const loose = text.split("DateTimeFormat(").slice(1);
      return days.test(text) || loose.some((t) => !t.slice(0, 160).includes("timeZone"));
    });
    expect(own).toEqual([]);
  });
});

describe("formatMoney", () => {
  it("يكتب الدولار برمزه وحده", () => {
    expect(formatMoney(80, "USD")).toContain("80");
    expect(formatMoney(80, "USD")).toMatch(/\$/);
    // لا «US$»: تنقلبها خوارزمية الاتجاه إلى «$US» في السطر العربي.
    expect(formatMoney(80, "USD")).not.toContain("US$");
  });

  it("يكتب كل مبلغٍ بعملته", () => {
    expect(formatMoney(40, "EUR")).toContain("€");
  });

  it("يعيد صفراً للقيم الفارغة بدل NaN معروضاً للكافل", () => {
    expect(formatMoney(null, "EUR")).toContain("0");
    expect(formatMoney(undefined, "EUR")).toContain("0");
  });

  it("يقبل النصوص كما تصل من postgres numeric", () => {
    expect(formatMoney("150.00", "EUR")).toContain("150");
  });

  // العقد الذي يحرسه هذا الاختبار: أرقام لاتينية دائماً. لو بُدِّلت اللغة إلى
  // «ar-SA» أو «ar-EG» — وهو تغيير يبدو أصحّ لجمهور عربي — لانقلبت الأرقام
  // هندية، فاختلف المبلغ بين جهاز وآخر وانهار اصطفاف `tabular-nums`.
  it("يثبّت الأرقام على اللاتينية في المال والتاريخ معاً", () => {
    expect(formatMoney(1250, "EUR")).not.toMatch(ARABIC_INDIC);
    expect(formatDate("2026-01-15")).not.toMatch(ARABIC_INDIC);
  });
});

// UI-01 / UX-07: €40 + €60 كانت تُكتب «$ 100»، و€500 + $1,000 «€ 1,500».
describe("totalsByCurrency", () => {
  it("لا يجمع عملتين", () => {
    const t = totalsByCurrency([
      { amount: 500, currency: "EUR" },
      { amount: "300", currency: "eur" },
      { amount: 1000, currency: "USD" },
    ]);
    expect(t).toEqual([
      { currency: "USD", amount: 1000 },
      { currency: "EUR", amount: 800 },
    ]);
    const text = formatMoneyTotals(t, "USD");
    expect(text).toContain("€");
    expect(text).toContain("$");
    expect(text).toContain(" + ");
  });

  it("المجموع الفارغ صفرٌ بعملةٍ مذكورة", () => {
    expect(formatMoneyTotals([], "EUR")).toContain("€");
  });
});

describe("formatMoneyPaid", () => {
  it.each([
    ["ar", 12.35, "12.35"],
    ["en", "45.50", "45.50"],
    ["en", 1000.01, "1,000.01"],
  ] as const)("ما دُفع أو رُدّ لا يُقرَّب (%s %s)", (locale, amount, text) => {
    expect(formatMoneyPaid(amount, "USD", locale)).toContain(text);
  });

  it("والمبلغ الصحيح بلا أصفارٍ زائدة، كما في بقية الشاشات", () => {
    expect(formatMoneyPaid("50.00", "USD")).toBe(formatMoney(50, "USD"));
    expect(formatMoneyPaid(null, "USD")).toBe(formatMoney(0, "USD"));
  });

  it.each([
    ["PKR", 1250.5, "1,250.50"],
    ["XOF", 0.4, "0.40"],
    ["IQD", 1250.255, "1,250.255"],
    ["TND", 154.855, "154.855"],
    ["USD", 0.1 + 0.2, "0.30"],
  ] as const)("ومبلغٌ له كسرٌ يُكتب بكسره في كلّ عملة (%s)", (currency, amount, text) => {
    for (const locale of ["ar", "en"]) {
      expect(formatMoneyPaid(amount, currency, locale)).toContain(text);
      expect(formatMoneyExact(amount, currency, locale)).toContain(text);
    }
  });

  it("خاناتُ العملة هي نفسُها في القاعدة", () => {
    const sql = readFileSync("supabase/migrations/20261230202000_transfer_batches.sql", "utf8");
    const three = /FUNCTION public\.money_scale[\s\S]*?'\{([A-Z,]+)\}'/.exec(sql)![1]!.split(",");
    expect(three).toContain("TND");
    for (const c of three) expect(moneyScale(c), c).toBe(3);
    for (const c of ["USD", "MAD", "LKR", "PKR", "XOF"]) expect(moneyScale(c), c).toBe(2);
  });

  /** شاشاتٌ يُقرَّر فيها مالٌ دُفع أو يُطابَق بكشفٍ أو يُحوَّل بمبلغه: لا تُقرّبه إلى أقرب عددٍ صحيح. */
  it.each([
    "src/components/admin/AwaitingTransfers.tsx",
    "src/components/admin/FundAllocationsAdmin.tsx",
    "src/components/admin/GuestReviewPanel.tsx",
    "src/components/admin/TransferReconcile.tsx",
    "src/components/admin/decisions/BankRefundDecision.tsx",
    "src/components/admin/decisions/ChargeHoldDecision.tsx",
    "src/components/admin/guest-views/GuestAdminViews.tsx",
    "src/components/admin/today/inbox-line.ts",
    "src/components/impact/FundTrail.tsx",
    "src/components/impact/SupportImpactParts.tsx",
    "src/components/payment/PaymentReturnView.tsx",
    "src/components/sponsorship/PaymentLookup.tsx",
    "src/components/sponsorship/SponsorshipJourney.tsx",
    "src/components/sponsorship/TransferInstructions.tsx",
  ])("%s", (file) => {
    const from = readFileSync(file, "utf8").match(/import \{([^}]*)\} from "@\/lib\/format"/)![1]!;
    const names = from.split(",").map((x) => x.trim());
    expect(names).not.toContain("formatMoney");
  });
});
