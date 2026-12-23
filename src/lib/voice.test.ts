/**
 * الصوت المؤسسي (docs/institutional-voice.ar.md): مفهومٌ واحد = اسمٌ واحد. يقفل هذا الاختبار
 * المعجمَ المعتمد على فهرس النصوص كلّه، فلا يعود مصطلحٌ مرفوض في نصٍّ جديد.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Entry = { ar?: string; en?: string };
const entries = Object.entries(
  (JSON.parse(readFileSync("src/i18n/catalog.json", "utf8")) as { entries: Record<string, Entry> })
    .entries,
);

const offenders = (lang: "ar" | "en", rx: RegExp, allow: RegExp = /$^/) =>
  entries
    .filter(([key, e]) => rx.test(e[lang] ?? "") && !allow.test(e[lang] ?? "") && key)
    .map(([key, e]) => `${key}: ${e[lang]}`);

describe("المعجم الموحَّد", () => {
  it("«تجريبي» للوضع و«نموذجي» للبيانات — لا «افتراضي»", () => {
    expect(offenders("ar", /افتراضي/)).toEqual([]);
  });

  it("«الداعم» و«الكافل» — لا «متبرّع»", () => {
    // the one deliberate contrast on the home page: «الكافل شريكٌ في نظام، لا متبرّعٌ في صندوق»
    expect(offenders("ar", /متبرّع|متبرع/, /لا متبرّعٌ في صندوق/)).toEqual([]);
  });

  it("«ملفّ» الطفل — لا كلمةٌ أعجمية له", () => {
    expect(offenders("ar", /بروفايل/)).toEqual([]);
  });

  // جنسُ الطفل معروفٌ في ملفّه، والنصّ واحد: ما يُكتب على ملفّ طفلٍ أو طفلةٍ بعينها يصلح لهما.
  it("ما يُكتب بجوار اسم الطفل لا يفترض أنّه ذكر", () => {
    const child =
      /^(components\/(OrphanCard|ExcessSuggestion|orphan\/|brand\/(Surplus|Mural)|profile\/|protection\/AccessGate|sponsorship\/(ChildExitNote|QualificationJourney|SponsorshipChildPage|ManageSponsorship)|matching\/SuggestionsPanel\.(stalled|building|completes)|support\/GuestChildMonthly|impact\/MyChildrenNow)|lib\/(event-labels|try-demo|try-sponsor-center)|routes\/(orphans\.orphanId|auth)\.)/;
    const masculine =
      /ملفّ?ه |ملفّ?ه$|احتياجه|حاجته|رحلته|برنامجه|كفالته|مدينته|تحصيله|لوازمه|مكفول|اكفله|(?<!من )تكفله|اجتازها| بلغها|^بلغها|سلّمها|توفّي الطفل|عاد الطفل|أتمّ الطفل/;
    expect(offenders("ar", masculine).filter((x) => child.test(x))).toEqual([]);
  });

  it("«مسؤول الحماية» كلمةٌ واحدة في الشاشات والإشعارات والدليل", () => {
    const other =
      /ضابط (ال)?حماية|ضابطها|(مسؤولو?|مسؤولاً|مسؤولي) (ل?حماية|مفعّلاً لحماية) (ال)?طفل|child protection officer/i;
    expect(offenders("ar", other)).toEqual([]);
    expect(offenders("en", other)).toEqual([]);
    for (const file of [
      "docs/launch-runbook.ar.md",
      "docs/runbook.ar.md",
      "docs/launch-readiness-review.ar.md",
      "docs/design/contact-center.ar.md",
      "docs/profile/build.py",
      "docs/profile/en.json",
      "supabase/migrations/20261230120000_protection_and_notices.sql",
    ])
      expect(readFileSync(file, "utf8"), file).not.toMatch(other);
  });

  it("«الجهة الميدانية» — لا «جهة الرعاية»", () => {
    expect(offenders("ar", /جهة الرعاية|جهات الرعاية|جهة رعاية/)).toEqual([]);
  });

  it("زرّ الفعل العامّ «اكفل يتيمًا» — لا «اكفل طفلاً»", () => {
    expect(offenders("ar", /اكفل طفلاً/)).toEqual([]);
  });

  it("الرسم: «منصّة» بالشدّة", () => {
    expect(offenders("ar", /منصة/)).toEqual([]);
  });

  it("English: supporter or sponsor, not donor (donor entities are a different concept)", () => {
    expect(offenders("en", /\bdonors?\b/i, /donor entit|donor to a fund/i)).toEqual([]);
  });

  it("English: demo mode and sample data, not virtual", () => {
    expect(offenders("en", /\bvirtual\b/i)).toEqual([]);
  });
});
