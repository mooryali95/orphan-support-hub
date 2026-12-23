import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * لا وعد بما لا يحدث (2-stay §6.4، وA1.14 وA2.13): لا نقول للكافل إنّ تحويلاً مجدول، ولا
 * إنّ تقريراً دورياً أو رسالةً ستصله، ما دام لا شيء يرسلها.
 *
 * يُقرأ النصّ من شجرة الشيفرة: السلاسل والقوالب ونصّ JSX. فيشمل قيم `defineCopy` ونصوص
 * البريد وصفحات القانون، ولا يشمل التعليقات ولا أسماء الحقول.
 */
const ROOT = join(__dirname, "../..");

/** ما لا يقرؤه الكافل ولا الداعم: شاشات العمل، وعرض المنصّة على الجهات، وما في الخادم وحده. */
const NOT_DONOR = [
  "src/components/admin/",
  "src/components/org/",
  "src/components/office/",
  "src/components/guardian/",
  "src/components/supervisor/",
  "src/components/vision/",
  "src/integrations/",
  "src/i18n/",
  "src/components/try/TryAdmin",
  "src/lib/contact-center/",
  "src/routes/api/",
  "src/routes/vision.",
  "src/routes/try.office",
  "src/routes/try.admin",
  "src/routes/_authenticated/admin",
  "src/routes/_authenticated/org",
  "src/routes/_authenticated/office",
  "src/data/vision-demo.ts",
];

const AR = [
  /مجدول|يجدول/,
  /في دورته/,
  /ليحول/,
  /بانتظار التحويل/,
  /خلال (بضعة )?أيام/,
  /نخبرك|نكتب لك|سنكتب|سنعلمك|نشعرك/,
  /[يت]صلك/,
  /دورية|دوريا(?!ل)/,
  /تقرير(ا)? دوري|التقرير الدوري/,
  /عادة بعد/,
  // متى حُوِّل ومتى وصل: لا شهر موعودٌ بتحويلٍ ولا تسليم، بل بما يُقيَّد حين يُقيَّد
  /متى (دفع|حول|سلم|وصل)/,
  /ترى كل شهر|كل شهر ترى/,
  /([^ا-ي]|^)[وف]?[يت](صل|سلم)(ه|ها|هم)? [^.؟!]*(كل شهر|شهريا)/,
  /([^ا-ي]|^)[يت](صل|سلم)(ه|ها|هم)? شهريا/,
  /كل شهر[^.؟!:]* [يت](صل|سلم)(ه|ها|هم)? /,
  /تسليم شهري/,
  // ولا «التالي تحويلها»: لا يُقال لمتبرّعٍ إنّ تحويلاً قادم، ولو بلا موعد
  /التالي:? تحويل/,
  /تكتمل سلسلته/,
  // والمبلغ الجديد يسري من دفعته القادمة: «التحويل القادم» يُقرأ كأنّ تحويلنا قادم
  /يسري من التحويل/,
  /بمتابعة شهرية/,
  // ولا يُسمّى المدفوع واصلاً: الكوكبة تعدّ ما دُفع أيضاً، ولا «بانتظار» مستندٍ لم يَعِد به أحد
  /وصله(م|ا) عطاؤك|بانتظار أول مستند/,
  /فيصل الطفل كاملا/,
  /يعود إليك (تقرير|تسليم)/,
  // ولا «يعود إليك أثره تقريرا» ولا «ويظهر تحويله وتسليمه حين يقيدان»: لا شاشة تعرض التحويل بعد
  /يعود إليك[^.؟!]* تقرير/,
  /([^ا-ي]|^)و?[سي]*(يظهر|تظهر)[^.؟!]* (حين|بعد أن) (يسجل|تسجل|يقيد|يوثق|يوثقان|يقيدان)/,
  /مستند لكل شهر/,
  /بين يديك كل شهر/,
  /(يتأكد|يحدث هذا عادة) خلال دقائق/,
  // ولا فتحُ تحصيلٍ ولا تواصلٌ لا يقوم به شيء
  /حين يفتح التحصيل، و|سيفتح قريبا/,
  /سنتواصل معك/,
];
const EN = [
  /\bscheduled\b/i,
  /\bthis cycle\b|review cycle/i,
  /\bwithin (?:a few|some|\d+) days\b/i,
  /\bawaiting (?:the )?transfer\b|\bwaiting to be sent\b/i,
  /\byou(?:'ll| will) (?:receive|get|hear|be (?:told|notified))\b/i,
  /\byou receive\b/i,
  /\bwe(?:'ll| will) (?:tell|write|let you|notify|email|send|inform)\b/i,
  /\b(?:regular|periodic) (?:impact )?(?:reports?|updates?)\b/i,
  /\busually (?:arrives?|comes?)\b/i,
  /\b(?:reaches|will reach) you\b/i,
  /\bkeep you (?:informed|posted)\b/i,
  /\b(?:each|every) month,? you\b|\bwith you (?:each|every) month\b/i,
  /\bwhen (?:it|(?:your|the) \w+) (?:was|were) (?:sent|paid|transferred|delivered)\b/i,
  /\bwhen it reached\b/i,
  /\b(?:each|every) month (?:reach|deliver)/i,
  /\b(?:reach\w*|deliver\w*|receives?)\b[^.]* (?:each|every) month\b|^receives each month$/i,
  /\bmonthly (?:delivery|proof of delivery)\b/i,
  /\bso the child receives it\b/i,
  /\bnext[:,] its transfer\b/i,
  /\bchain completes in front of you\b/i,
  /\bappl(?:y|ies) from the next transfer\b/i,
  /\bwith monthly follow-up\b/i,
  /\byour giving reached\b|\bawaiting first proof\b/i,
  /\bsends? you an?\b|\byou get back\b/i,
  /\bconfirmed within minutes\b|\busually takes a few minutes\b/i,
  /\bcomes back to you as a report\b/i,
  /\bshows?\b[^.]*\bonce (?:it is |they are )?(?:recorded|documented)\b/i,
  /\ba document for each month\b/i,
  /\bwill open soon\b/i,
  /\bwe(?:'ll| will) contact you\b/i,
];
/** «جُدول» بحركتها فعلٌ، وبلا حركةٍ اسمُ الجدول؛ فتُفحص قبل نزع الحركات. */
const RAW = [/جُدول/];

/**
 * ما هو صحيحٌ فعلاً: شيءٌ يُرسَل، أو يقوله النصّ منفيّاً. الملفّ ثم بعض النصّ ثم السبب.
 * الإضافة هنا قرار: اذكر ما الذي يرسل الرسالة.
 */
const CODE = "رمز الدخول يُرسل لحظة الطلب";
const RECEIPT = "إيصال الدفع يُرسل مع كلّ دفعة";
const NEGATED = "ينفي الوصول ولا يعد به";
const PREFS = "عنوان تفضيلات الإشعارات";
const ALLOWED: readonly (readonly [file: string, part: string, why: string])[] = [
  ["src/components/account/AccountBoard.tsx", "ما يصلك، ومتى", PREFS],
  ["src/components/account/AccountBoard.tsx", "What reaches you, and when", PREFS],
  ["src/components/account/NotificationPrefsBoard.tsx", "لن يصلك خبرٌ خارجها", NEGATED],
  ["src/components/account/NotificationPrefsBoard.tsx", "nothing reaches you outside it", NEGATED],
  ["src/components/auth/AuthDialog.tsx", "أو رمزٌ يصلك", CODE],
  ["src/components/auth/AuthPanel.tsx", "ادخل برمزٍ يصلك", CODE],
  ["src/components/auth/AuthPanel.tsx", "أو برمزٍ يصلك", CODE],
  ["src/components/try/TryShell.tsx", "يصلك رمزٌ من ستة أرقام", CODE],
  [
    "src/components/sponsorship/TransferInstructions.tsx",
    "Awaiting transfer confirmation",
    "تحويل الكافل نفسه إلى حساب الندوة، لا تحويلنا إلى الجهة",
  ],
  ["src/components/support/SupportSheet.tsx", "ستصلك رسالة إيصال", RECEIPT],
  ["src/components/support/SupportSheet.tsx", "You'll get a receipt by email", RECEIPT],
  ["src/routes/support_.thanks.tsx", "فلن يصلك رابط", NEGATED],
  ["src/routes/support_.thanks.tsx", "لم يصلك البريد؟", NEGATED],
  ["src/routes/unsubscribe.tsx", "لن تصلك رسائل بريدية", NEGATED],
  ["src/routes/legal.faq.tsx", "يصلك إيصالٌ برقمٍ يبدأ بـG", RECEIPT],
  ["src/routes/legal.terms.tsx", "ويصلك إيصالٌ برابطٍ خاصّ", RECEIPT],
  ["src/routes/legal.terms.tsx", "ويصلك إشعارٌ بكلّ ردٍّ", "إشعار الردّ يُكتب مع كلّ حدث ردّ"],
  ["src/routes/contact.lazy.tsx", "سيصلك الرد على بريدك", "الردّ من صندوق التواصل"],
  ["src/lib/program-copy.ts", "فحوص دورية", "فحصٌ طبّي، لا تقرير"],
];

const strip = (s: string) => s.replace(/[\u064B-\u0652\u0670]/g, "").replace(/\s+/g, " ");
const breaks = (s: string) =>
  RAW.some((r) => r.test(s)) ||
  AR.some((r) => r.test(strip(s))) ||
  EN.some((r) => r.test(s.replace(/\s+/g, " ")));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx?$/.test(e) && !/\.(test|gen)\.tsx?$/.test(e) ? [p] : [];
  });
}

/** نصوص ملفٍّ كما تُكتب للقارئ. الرمز المجرّد (`scheduled`) اسمُ حالةٍ لا جملة. */
function texts(file: string, source: string): string[] {
  const kind = file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const out: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteralLike(n) || ts.isJsxText(n) || ts.isTemplateLiteralToken(n)) {
      const t = n.text.trim();
      if (t && !/^[a-z0-9_.:/@$-]+$/.test(t)) out.push(t);
    }
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false, kind));
  return out;
}

/** قيم ملفّ الهوية: وصف المنصّة في رأس كلّ صفحةٍ منه. */
const values = (v: unknown): string[] =>
  typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(values) : [];
const BRAND_FILE = "src/config/brand.json";
const brand = values(JSON.parse(readFileSync(join(ROOT, BRAND_FILE), "utf8")))
  .filter(breaks)
  .map((text) => ({ file: BRAND_FILE, text }));

const found = files(join(ROOT, "src"))
  .map((p) => relative(ROOT, p))
  .filter((p) => !NOT_DONOR.some((d) => p.startsWith(d)))
  .flatMap((file) => {
    const source = readFileSync(join(ROOT, file), "utf8");
    return breaks(source)
      ? texts(file, source)
          .filter(breaks)
          .map((text) => ({ file, text }))
      : [];
  })
  .concat(brand);

describe("لا وعد بتحويلٍ ولا تقريرٍ ولا رسالةٍ لا يرسلها شيء", () => {
  it("لا نصّ يقرؤه الداعم يعد بما لا يحدث", () => {
    const bad = found.filter(
      (f) => !ALLOWED.some(([file, part]) => f.file === file && f.text.includes(part)),
    );
    expect(bad.map((f) => `${f.file}: ${f.text}`)).toEqual([]);
  });

  it("كلّ استثناءٍ ما زال مستعملاً", () => {
    // ملفّات العرض تُحذف معه يوم الإطلاق، فاستثناؤها يسقط بحذف العرض كلّه لا بحذف ملفٍّ منه
    const trial = existsSync(join(ROOT, "src/components/try"));
    const stale = ALLOWED.filter(([file]) => trial || !file.includes("/try/")).filter(
      ([file, part]) => !found.some((f) => f.file === file && f.text.includes(part)),
    );
    expect(stale).toEqual([]);
  });
});
