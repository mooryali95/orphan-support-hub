import { readdirSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

import { GIVING_COPY } from "@/config/giving-tracks";

import type { InboxKind } from "@/lib/inbox.functions";

import { inboxLine, inboxTitle } from "./inbox-line";
import { MONEY_LINES } from "./money-line";
import { loadMoneyWords } from "./money-words";

const DIR = "supabase/migrations";
const files = readdirSync(DIR)
  .sort()
  .map((f) => readFileSync(`${DIR}/${f}`, "utf8"));
const last = <T>(list: T[]) => list[list.length - 1]!;
const all = (text: string, shape: RegExp) => [...text.matchAll(shape)].map((m) => m[1]!);
/** آخرُ تعريفٍ كاملٍ لدالّة. */
const body = (fn: string) =>
  last(
    files.flatMap((f) =>
      [
        ...f.matchAll(
          new RegExp(`FUNCTION public\\.${fn}\\([\\s\\S]*?AS (\\$\\w*\\$)([\\s\\S]*?)\\1`, "g"),
        ),
      ].map((m) => m[2]!),
    ),
  );
/** الأنواع كما يحصرها قيد القاعدة، وما تكتبه دالّة الصندوق في كلّ نوع. */
const kinds = all(
  last(
    files.flatMap((f) => all(f, /money_issues_kind_check\s+CHECK \(kind IN \(([\s\S]*?)\)\);/g)),
  ),
  /'([a-z_]+)'/g,
);
const inbox = body("admin_decision_inbox").split("CASE m.kind")[1]!;
const ARABIC = /[\u0600-\u06FF]/;
const words = (text: string) =>
  all(text.replace(/^\s*--.*$/gm, ""), /'((?:[^']|'')*)'/g)
    .flatMap((x) => x.split("·"))
    .map((x) => x.trim())
    .filter((x) => ARABIC.test(x));

const HELD = "50.00 USD · شهر 2026-11";
const HELD_EN = "$50 · November 2026";
/** سطرٌ من كلّ نوعٍ وحالٍ كما تعيده القاعدة، وما يقرؤه منه من يقرأ الإنجليزية. */
const SAID: Record<string, [string, string][]> = {
  child_exit: [
    [
      "خروج طفل · عاد إلى أسرته · أُنهيت 2 كفالة · تحقّق من إيقاف التحصيل · دُفع ولم يُرسل 50.00 USD و30.00 SAR · شهر 2026-11، 2026-12 · دُفع قبل انتقال الطفل ولم يُقل أسُوّي 5.25 USD · شهر 2026-10",
      "A child left the programme · returned to the family · sponsorships ended: 2 · check that charging has stopped · paid and not sent: $50 and SAR 30 · November 2026, December 2026 · paid before the child moved, and nobody has said whether it was settled: $5.25 · October 2026",
    ],
  ],
  charge_after_end: [
    [
      "تحصيلٌ بعد انتهاء الكفالة · 50.00 USD · يُردّ للكافل",
      "Charged after the sponsorship ended · $50 · refund it to the sponsor",
    ],
  ],
  currency_mismatch: [
    [
      "تحصيلٌ بعملةٍ مخالفة · 50.00 USD بدل SAR",
      "Charged in a different currency · $50 instead of SAR",
    ],
  ],
  amount_mismatch: [
    [
      "مبلغٌ غير المتّفق عليه · 40.00 USD بدل 50.00",
      "Not the agreed amount · $40 instead of 50.00",
    ],
  ],
  refund_unmatched: [
    ["ردٌّ لا يطابق دفعة · كامل · pay_1", "A refund that matches no payment · in full · pay_1"],
  ],
  dispute_unmatched: [
    ["منازعةٌ لا تطابق دفعة · pay_1", "A dispute that matches no payment · pay_1"],
  ],
  payment_disputed: [
    [
      "منازعةٌ على دفعة · 50.00 USD · أُنهيت الكفالة وأُوقف التحصيل؛ إن كسبناها فسجّل ذلك",
      "A disputed payment · $50 · the sponsorship ended and charging stopped. If we win it, record that",
    ],
    [
      "منازعةٌ على دفعة · 50.00 USD · دفع صاحبها بعدها، فلم تُنهها المنازعة؛ إن كسبناها فسجّل ذلك",
      "A disputed payment · $50 · the sponsor paid after it, so it did not end the sponsorship. If we win it, record that",
    ],
  ],
  payment_refunded: [
    [
      "رُدّت دفعةٌ كاملة · 50.00 USD · قرّر إبقاء الكفالة أو إنهاءها",
      "A payment was refunded in full · $50 · decide whether to keep the sponsorship or end it",
    ],
  ],
  second_subscription: [
    [
      "اشتراكٌ ثانٍ يخصم للكفالة نفسها · 50.00 USD · ألغِه وحده من لوحة المزوّد · sub-2",
      "A second subscription charges for the same sponsorship · $50 · cancel only this one on the provider's dashboard · sub-2",
    ],
  ],
  refund_due: [
    [
      `مبلغ يجب رده عند مزوّد الدفع · ${HELD} · pay_1`,
      `An amount to refund at the payment provider · ${HELD_EN} · pay_1`,
    ],
    [`مبلغ يجب رده بتحويل بنكي · ${HELD}`, `An amount to refund by bank transfer · ${HELD_EN}`],
    [
      `رد بتحويل بنكي ينتظر تأكيد مديرٍ آخر · ${HELD}`,
      `A refund by bank transfer waits for another admin to confirm it · ${HELD_EN}`,
    ],
  ],
  refund_twice: [
    [
      `خرج المبلغ مرّتين: من مزوّد الدفع وبتحويل بنكي · ${HELD} · pay_1`,
      `The amount left twice: from the payment provider and by bank transfer · ${HELD_EN} · pay_1`,
    ],
    [
      `خرج المبلغ مرّتين: بمنازعةٍ وبتحويل بنكي · ${HELD}`,
      `The amount left twice: through a dispute and by bank transfer · ${HELD_EN}`,
    ],
  ],
  charge_held_month: [
    [
      `كفالة محتجزة منذ أكثر من شهر · انتظر، أو رُدّ ما لم يُرسل وأنهِها · ${HELD}`,
      `A sponsorship held for more than a month · wait, or refund what was not sent and end it · ${HELD_EN}`,
    ],
    [
      `وُعد بردّه وأُعيد السؤال · يُجيب غيرُ من وعد · ${HELD}`,
      `A refund was promised and the question was asked again · someone other than the person who promised answers · ${HELD_EN}`,
    ],
    [
      `غادر الطفل ولم يُرسل ما دُفع له · رُدّه إلى صاحبه، أو انتظر بسبب · ${HELD}`,
      `The child left and what was paid was not sent · refund it to the sponsor, or wait with a reason · ${HELD_EN}`,
    ],
    [
      `انتهت الكفالة ولم يُرسل ما دُفع فيها · رُدّه إلى صاحبه، أو انتظر بسبب · قل أوّلاً أسُوّي ما دُفع قبل انتقال الطفل: ${HELD}`,
      `The sponsorship ended and what was paid in it was not sent · refund it to the sponsor, or wait with a reason · first say whether what was paid before the child moved was settled: ${HELD_EN}`,
    ],
  ],
  guest_extra_charge: [
    [
      "خصمٌ زائد على بطاقة من دفع بلا حساب · 50.00 USD · pay_1 · إيصاله G-1 · رُدّ هذه الدفعة وحدها من لوحة المزوّد",
      "An extra charge on the card of someone who paid without an account · $50 · pay_1 · receipt G-1 · refund only this payment on the provider's dashboard",
    ],
  ],
  event_unapplied: [
    ["دفعة 50.00 USD", "payment $50"],
    ["خصم شهري 50.00 USD", "monthly charge $50"],
    ["ردّ 50.00 USD", "refund $50"],
    ["منازعة", "dispute"],
    ["خصمٌ تعثّر", "failed charge"],
    ["حال اشتراك", "subscription state"],
  ].map(([ar, en]) => [
    `خبرٌ من مزوّد الدفع لم يُقيَّد عندنا · ${ar} · pay_1`,
    `News from the payment provider was not recorded here · ${en} · pay_1`,
  ]),
  charge_stop_failed: [
    [
      "لم يتوقّف الخصم الشهري عند مزوّد الدفع · أوقفه من لوحته",
      "The monthly charge did not stop at the payment provider · stop it on the provider's dashboard",
    ],
    [
      "لم يؤكّد مزوّد الدفع إيقاف الخصم الشهري، وقد زال سببه · تأكّد من لوحته أنه موقوف",
      "The payment provider did not confirm that the monthly charge stopped, and the reason for stopping it is gone · check on the provider's dashboard that it is stopped",
    ],
    [
      "لم يؤكّد مزوّد الدفع إيقاف الخصم الشهري، وقد زال سببه · تأكّد من لوحته أنه جارٍ",
      "The payment provider did not confirm that the monthly charge stopped, and the reason for stopping it is gone · check on the provider's dashboard that it is running",
    ],
  ],
  charge_resume_failed: [
    [
      "لم يعد الخصم الشهري عند مزوّد الدفع · أعده من لوحته",
      "The monthly charge did not come back at the payment provider · bring it back on the provider's dashboard",
    ],
  ],
  provider_cancel_failed: [
    [
      "تعذّر إلغاء الاشتراك لدى المزوّد · ألغِه من لوحته",
      "The subscription could not be cancelled at the provider · cancel it on the provider's dashboard",
    ],
  ],
};
/** وصفوفُ غير المال: كلامُ القاعدة بلغة قارئه، وما كتبه الناس بينه (سببٌ أو اسم) كما كتبوه. */
const ROWS: [InboxKind, string, string][] = [
  ["orphan", "ملف LK-0007 · Eastern", "File LK-0007 · Eastern"],
  ["orphan_edit", "تعديلٌ على ملفٍّ منشور · LK-0007", "Edit to a published file · LK-0007"],
  ["access", "طلب اطّلاع · ملف الطفل ناقص", "Access request · ملف الطفل ناقص"],
  [
    "circle_role",
    "دورٌ في دائرة الطفل · guardian · Amna",
    "Role in the child's circle · Guardian · Amna",
  ],
  [
    "circle_role_renewal",
    "تجديد دورٍ في دائرة الطفل · mentor · Amna · انقضى",
    "Renewal of a role in the child's circle · Mentor · Amna · expired",
  ],
  [
    "circle_role_renewal",
    "تجديد دورٍ في دائرة الطفل · trustee · ينقضي قريباً",
    "Renewal of a role in the child's circle · Trustee · expires soon",
  ],
  ["org", "وفاة · تخرّج", "وفاة · تخرّج"],
  ["donor", "جهة مانحة · waqf", "Donor entity · Endowment"],
  ["progress_report", "تقرير جهة · 2026-11", "Organization report · November 2026"],
  ["office_report", "تقرير Colombo office", "Report from Colombo office"],
  [
    "unlock",
    "طلب فكّ · archive · 1/2",
    "Unlock request · The child leaves the programme · 1 of 2 approvals",
  ],
  ["discrepancy", "اختلافٌ من rowad", "Source that differs: The operating platform"],
  ["discrepancy", "اختلافٌ من المصدر", "The source differs from the record"],
  ["discrepancy", "اختلافٌ من other_feed", "The source differs from the record"],
];
const plain = (x: string) => x.replace(/[\u2066-\u2069]/g, "").replace(/\u00a0/g, " ");

describe("سطر بند المال بلغة قارئه", () => {
  it("قبل أن تصل الكلمات يبقى السطر كما كتبته القاعدة", () => {
    expect(inboxLine("money_issue", "منازعةٌ على دفعة", "en")).toBe("منازعةٌ على دفعة");
    expect(inboxTitle("money_issue", "دفعة", "en")).toBe("دفعة");
  });

  describe("وحين تصل", () => {
    beforeAll(loadMoneyWords);

    it("كلّ نوعٍ في القاعدة له سطرُه فيها، وكلماتُه هنا باللغتين", () => {
      expect(kinds.length).toBeGreaterThan(14);
      // نوعٌ بلا سطرٍ في القاعدة يقرؤه المدير «تعذّر إلغاء الاشتراك»: السطرُ الأخير لنوعٍ واحد.
      expect(kinds.filter((k) => !inbox.includes(`WHEN '${k}' THEN`))).toEqual([
        "provider_cancel_failed",
      ]);
      for (const lang of ["ar", "en"] as const)
        expect(kinds.filter((k) => !MONEY_LINES[lang].parts[k])).toEqual([]);
      expect(Object.keys(SAID).sort()).toEqual([...kinds].sort());
      expect(Object.keys(MONEY_LINES.en.parts)).toEqual(Object.keys(MONEY_LINES.ar.parts));
      for (const x of Object.values(MONEY_LINES.en.parts)) expect(x).not.toMatch(ARABIC);
    });

    it("وكلّ كلمةٍ تكتبها القاعدة في هذا السطر معروفةٌ هنا بحروفها", () => {
      const known = [...Object.values(MONEY_LINES.ar.parts), "شهر", "و", "،"];
      const written = words(
        inbox + body("child_exits_money") + body("unsent_text") + body("child_exit_label"),
      );
      expect(new Set(written).size).toBeGreaterThan(40);
      expect(written.filter((w) => !known.some((k) => k.includes(w)))).toEqual([]);
    });

    it("وتخاطب من يقرؤها وحده: لا أمر بصيغة الجمع", () => {
      for (const w of [
        ...words(body("admin_decision_inbox")),
        ...Object.values(MONEY_LINES.ar.parts),
      ])
        expect(w).not.toMatch(/(?:^|\s|و)[\u0621-\u0652]{2,}و(?:ا|ه|ها)(?=[\s:،؛.]|$)/);
    });

    it.each(Object.entries(SAID).flatMap(([kind, lines]) => lines.map((l) => [kind, ...l])))(
      "%s: %s",
      (_, ar, en) => {
        const read = plain(inboxLine("money_issue", ar!, "en"));
        expect(read).toBe(en);
        expect(read).not.toMatch(ARABIC);
        // وقارئ العربية يقرأ كلام القاعدة نفسه.
        expect(inboxLine("money_issue", ar!.replace(/\d{4}-\d{2}/g, "س"), "ar")).toContain(
          ar!.split(" · ")[0],
        );
      },
    );

    it("والتحويل والتعهّد بندا مالٍ أيضاً: لا عربية في سطرهما لقارئ الإنجليزية", () => {
      const inbox = body("admin_decision_inbox");
      expect(inbox).toContain("'تحويل بنكي · '");
      expect(inbox).toContain("' · مرجع '");
      expect(plain(inboxLine("transfer", "تحويل بنكي · 50.00 USD · مرجع 1A2B3C4D", "en"))).toBe(
        "Bank transfer · $50 · reference 1A2B3C4D",
      );
      expect(plain(inboxLine("pledge", "250.00 USD · country", "en"))).toBe("$250 · For a country");
      for (const kind of ["in_kind", "qualification"] as const) {
        const title = GIVING_COPY.ar.tracks[kind].name;
        expect(inbox).toContain(`'${title}'`);
        expect(inboxTitle("pledge", title, "en")).toBe(GIVING_COPY.en.tracks[kind].name);
      }
    });

    it.each(ROWS)("وصفُّ غير المال: %s: %s", (kind, ar, en) => {
      expect(plain(inboxLine(kind, ar, "en"))).toBe(en);
      expect(inboxLine(kind, ar, "ar").split(" · ")[0]).toBe(
        ar.split(" · ")[0]!.replace("rowad", "منصّة التشغيل").replace("other_feed", "المصدر"),
      );
    });

    it("وكلّ كلمةٍ تكتبها القاعدة في صفٍّ منها لها كلمةٌ هنا، ومثالٌ أعلاه", () => {
      const rows = [
        ...body("admin_decision_inbox")
          .split("CASE m.kind")[0]!
          .matchAll(/SELECT '([a-z_]+)'([\s\S]*?)(?=SELECT '|$)/g),
      ].filter(([, kind]) => !["money_issue", "transfer", "pledge"].includes(kind!));
      expect(rows.map(([, kind]) => kind)).toContain("discrepancy");
      const said = rows.flatMap(([, kind, sql]) => words(sql!).map((w) => [kind!, w]));
      expect(said.length).toBeGreaterThan(11);
      for (const [kind, w] of said) {
        const line = ROWS.filter((r) => r[0] === kind).map((r) => r[1]);
        expect([kind, w, line.some((x) => x.includes(w!))]).toEqual([kind, w, true]);
      }
    });

    it("وعنوانُ ما لا طفل له «دفعة» بلغة قارئه، واسمُ الطفل كما هو", () => {
      expect(inboxTitle("money_issue", "دفعة", "en")).toBe("Payment");
      expect(inboxTitle("money_issue", "دفعة", "ar")).toBe("دفعة");
      expect(inboxTitle("money_issue", "سلمى", "en")).toBe("سلمى");
      expect(inboxTitle("org", "دفعة", "en")).toBe("دفعة");
    });
  });

  // قد يكون خصمُها موقوفاً (محتجزة، أو طفلها مجمَّد)، أو انتهت بعد أن كُتب البند: لا يقول بندٌ إن الخصم مستمر.
  it("ولا سطرَ ولا شرحَ يقول إن الكفالة ما زالت تُخصم", () => {
    const ON = /مستمر|يستمر|(?:keeps being|still) charged|charge (?:continues?|goes on)/;
    for (const w of words(body("admin_decision_inbox"))) expect(w).not.toMatch(ON);
    for (const f of ["today/money-line.ts", "decisions/money-issues.ts", "GuestReviewPanel.tsx"])
      expect(readFileSync(`src/components/admin/${f}`, "utf8")).not.toMatch(ON);
  });

  // «اليوم» وما تحمله تُفتح بها الإدارة: لا كلمة إنجليزية فيها لمن يقرأ العربية.
  it("والكلمات تُحمَّل عند الحاجة وحدها", () => {
    for (const f of ["inbox-line.ts", "money-words.ts", "useToday.ts", "TodayRow.tsx"])
      expect(readFileSync(`src/components/admin/today/${f}`, "utf8")).not.toMatch(
        /^import .*money-line"/m,
      );
  });
});
