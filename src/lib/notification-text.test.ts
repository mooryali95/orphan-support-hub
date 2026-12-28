import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { authEmailFrameFor } from "@/lib/email-templates/auth-locale.server";
import { withEmailLang } from "@/lib/email-templates/copy";
import { drainOutbox, type OutboxDeps } from "@/lib/email-outbox.server";
import { localizeNotification, NOTIFICATION_TEXT_COPY } from "@/lib/notification-text";
import { WAITS } from "@/lib/transfers";

const ar = {
  kind: "payment_failed",
  entity: "sponsorship",
  title: "لم يكتمل دفع كفالتك هذا الشهر",
  body: "رفض البنك خصم 50 $. افتح «أثري» وحدّث بطاقتك. وقد تُعاد المحاولة من تلقاء نفسها.",
};

describe("notification text per recipient locale", () => {
  it("keeps Arabic for Arabic readers and gives English readers English text by kind", () => {
    expect(localizeNotification(ar, "ar")).toEqual(ar);
    const en = localizeNotification(ar, "en");
    expect(en.title).toBe("This month's payment did not go through");
    expect(en.body).toBe(
      "Your bank declined $50. Open My impact and update your card. The charge may also be tried again on its own.",
    );
  });

  it("falls back to a generic English notice and keeps text already written in English", () => {
    expect(localizeNotification({ kind: "other", title: "تنبيه", body: null }, "en").title).toBe(
      "New notice",
    );
    const written = { kind: "welcome", title: "Welcome", body: "Hello" };
    expect(localizeNotification(written, "en")).toEqual(written);
  });

  it("two events of one kind read as two different notices, in English as in Arabic", () => {
    const ended = localizeNotification(
      {
        kind: "payment_failed",
        entity: "sponsorship_ended",
        title: "توقّفت كفالتك لأن الدفع لم يكتمل",
        body: "لم ينجح الخصم بعد عدة محاولات، فانتهت الكفالة ولن يُخصم منك شيء بعدها.",
      },
      "en",
    );
    expect(ended.title).toBe("Your sponsorship stopped because the payment did not go through");
    expect(ended.body).toContain("nothing more will be charged");
    expect(ended.body).not.toContain("update your card");
  });

  it("the amount is the one the donor's notice names, and no amount leaves no gap", () => {
    const en = (body: string) => localizeNotification({ ...ar, body }, "en").body!;
    expect(en("رفض البنك خصم 12.50 €. افتح «أثري».")).toContain("declined €12.50.");
    expect(en("رفض البنك خصم 180 AED. افتح «أثري».")).toContain("declined 180 AED.");
    expect(en("راجع وسيلة الدفع")).toContain("declined the charge.");
    const mistake = localizeNotification(
      {
        kind: "other",
        entity: "sponsorship_charge_mistake",
        title: "خُصم من بطاقتك بالخطأ",
        body: "خُصم 50 $ من بطاقتك لكفالتك، وكان ينبغي ألا يُخصم. سنرده إليك، ولا شيء مطلوب منك.",
      },
      "en",
    );
    expect(mistake.body).toBe(
      "$50 was taken from your card for your sponsorship, and it should not have been. We will return it to you, and nothing is needed from you.",
    );
    const late = localizeNotification(
      {
        kind: "payment_succeeded",
        entity: "sponsorship_late_refund",
        title: "وصلت دفعةٌ سبقت نهاية كفالتك وسنردها",
        body: "خُصم 50 $ قبل أن تنتهي كفالتك، ولن يُخصم منك شيء بعدها. سنرده إليك، ولا شيء مطلوب منك.",
      },
      "en",
    );
    expect(late.body).toBe(
      "$50 was taken before your sponsorship ended, and nothing more will be charged. We will return it to you, and nothing is needed from you.",
    );
    for (const text of Object.values(NOTIFICATION_TEXT_COPY.en.kinds)) {
      expect(text.title).not.toContain("{amount}");
      if (text.body.includes("{amount}")) expect(text.bare).toBeTruthy();
      expect(text.bare ?? "").not.toContain("{");
    }
  });

  // an event applied weeks after it happened: the Arabic names its month, and the English reader reads the same month
  it("a late notice names the month of the payment, in English as in Arabic", () => {
    const en = (kind: string, entity: string, body: string) =>
      localizeNotification({ kind, entity, title: "عنوان", body }, "en").body;
    expect(
      en(
        "payment_succeeded",
        "sponsorship_late",
        "خُصم 50 $ عن شهر أكتوبر 2026 في وقته، وقُيّد عندنا الآن. تجد إيصاله في «أثري».",
      ),
    ).toBe(
      "$50 was taken for October 2026 in its time and is recorded with us now. Its receipt is in My impact.",
    );
    expect(
      en(
        "payment_failed",
        "sponsorship_late",
        "رفض البنك خصم 50 $ عن شهر يناير 2027. افتح «أثري».",
      ),
    ).toContain("declined $50 for January 2027.");
    expect(
      en(
        "other",
        "sponsorship_payment",
        "المبلغ المردود: 20.00 USD من دفعة شهر ديسمبر 2026. رقم إشعار الدائن: CN-1.",
      ),
    ).toContain("20.00 USD of your payment for December 2026 was refunded");
    expect(
      en(
        "payment_succeeded",
        "guest_support",
        "المبلغ: 50.00 USD، دُفع في مايو 2026، دفعةٌ واحدة.",
      ),
    ).toContain("made in May 2026");
    const first = en(
      "other",
      "sponsorship_first_refunded",
      "المبلغ المردود: 50.00 USD من دفعة شهر ديسمبر 2026، إيصال G-1. رُدّ هذا الشهر وحده، وكفالتك باقية كما هي.",
    );
    expect(first).toContain("50.00 USD of your payment for December 2026 was refunded");
    expect(first).toContain("your sponsorship continues");
    // a payment from before the end, heard of after it, is never read as this month's payment
    expect(
      en(
        "payment_succeeded",
        "sponsorship_late_end",
        "خُصم 50 $ عن شهر أكتوبر 2026 قبل أن تنتهي كفالتك، ولن يُخصم منك شيء بعدها. تجد إيصاله في «أثري».",
      ),
    ).toBe(
      "$50 was taken for October 2026 before your sponsorship ended, and nothing more will be charged. Its receipt is in My impact.",
    );
    // a charge taken after the end, heard of weeks later, names its month too
    expect(
      en(
        "other",
        "sponsorship_charge_mistake",
        "خُصم 50 $ من بطاقتك لكفالتك عن شهر أكتوبر 2026، وكان ينبغي ألا يُخصم. سنرده إليك، ولا شيء مطلوب منك.",
      ),
    ).toBe(
      "$50 was taken from your card for your sponsorship for October 2026, and it should not have been. We will return it to you, and nothing is needed from you.",
    );
    // on its own day it names none, and with no amount it still leaves no gap
    expect(en("payment_failed", "sponsorship_unstarted", "رفض البنك خصم 50 $، ولم تبدأ")).toBe(
      "Your bank declined $50, and the sponsorship has not started yet. You can try again from My impact.",
    );
    expect(en("payment_failed", "sponsorship_late", "عن شهر يناير 2027")).not.toContain("{");
    // a month is an optional part of the sentence: brackets never reach a reader, and the text without an amount has none
    const dated = Object.values(NOTIFICATION_TEXT_COPY.en.kinds).filter((t) =>
      t.body.includes("["),
    );
    expect(dated.length).toBeGreaterThanOrEqual(7);
    for (const t of dated) {
      expect(t.body).toMatch(/^[^[\]]*\[[^[\]]*\{month\}[^[\]]*\][^[\]]*$/);
      expect(t.bare).not.toMatch(/[[\]{}]/);
    }
    expect(en("payment_succeeded", "sponsorship_late", "خُصم 50 $ في وقته")).toBe(
      "$50 was taken in its time and is recorded with us now. Its receipt is in My impact.",
    );
    const sql = readFileSync("supabase/migrations/20261230100000_payment_truth.sql", "utf8");
    const months = /FUNCTION public\.notice_month[\s\S]*?ARRAY\[([^\]]+)\]/.exec(sql)![1]!;
    for (const m of months.matchAll(/'([^']+)'/g))
      expect(en("payment_failed", "sponsorship_late", `خصم 50 $ عن شهر ${m[1]} 2026.`)).toContain(
        "2026",
      );
  });

  // two live subscriptions: until the second is cancelled the Arabic promises nothing (`no_more_charges`), nor does the English
  it("says that nothing more will be charged only when the Arabic says it", () => {
    const en = (kind: string, entity: string, body: string, title = "انتهت كفالتك") =>
      localizeNotification({ kind, entity, title, body }, "en").body!;
    const ends: Array<[string, string, string, string?]> = [
      ["payment_failed", "sponsorship_ended", "لم ينجح الخصم بعد عدة محاولات، فانتهت الكفالة"],
      ["other", "sponsorship_provider_ended", "أُلغي اشتراكك في صفحة الدفع، فانتهت الكفالة"],
      ["other", "sponsorship_dispute_ended", "اعتُرض لدى مصرفك على خصمٍ من بطاقتك، فانتهت الكفالة"],
      ["other", "sponsorship_hold_refund", "كفالتك منتهية"],
      ["payment_succeeded", "sponsorship_late_end", "خُصم 50 $ قبل أن تنتهي كفالتك"],
      ["payment_succeeded", "sponsorship_late_refund", "خُصم 50 $ قبل أن تنتهي كفالتك"],
      ["other", "guest_support", "المبلغ المردود: 50 $. انتهى هذا الدعم", "رُدّت دفعتك كاملة"],
    ];
    for (const [kind, entity, said, title] of ends) {
      const more = title ? " ولن نحصّل عنه شيئاً" : "، ولن يُخصم منك شيء بعدها";
      expect(en(kind, entity, `${said}${more}.`, title)).toMatch(
        /ended, and nothing more will be charged\.( |$)/,
      );
      const quiet = en(kind, entity, `${said}.`, title);
      expect(quiet).toMatch(/ended\.( |$)/);
      expect(quiet).not.toMatch(/nothing more|[{}]/);
    }
    // and it is said in one place, so no text can promise it on its own
    const { kinds, promise } = NOTIFICATION_TEXT_COPY.en;
    expect(promise).toBe(", and nothing more will be charged");
    for (const t of Object.values(kinds))
      expect(`${t.body} ${t.bare ?? ""}`).not.toMatch(
        /nothing (more|else)|no more charge|not be charged/,
      );
    expect(
      Object.keys(kinds)
        .filter((k) => kinds[k]!.body.includes("{promise}"))
        .sort(),
    ).toEqual(
      ends.map(([kind, entity, , title]) => [kind, entity, title].filter(Boolean).join(":")).sort(),
    );
  });

  // a part returned: the rest is support only when none of it was promised back, and the English says what the Arabic says
  it("a partial refund names what remains as the Arabic names it", () => {
    const sql = readFileSync("supabase/migrations/20261230420000_refund_roads.sql", "utf8");
    const rest = /FUNCTION public\.guest_refund_rest\([\s\S]*?\$fn\$;/.exec(sql)![0];
    for (const said of ["' وما زال '", "' قيد الردّ إليك.'", "' يبقى '", "' دعماً قائماً.'"])
      expect(rest).toContain(said);
    const en = (remains: string, title = "رُدّ جزءٌ من دفعتك") =>
      localizeNotification(
        {
          kind: "other",
          entity: "guest_support",
          title,
          body: `المبلغ المردود: 20.00 USD من دفعة شهر ديسمبر 2026، إيصال G-1. يعود المبلغ إلى الوسيلة التي دُفع بها، بحسب مزوّد الدفع والمصرف.${remains}`,
        },
        "en",
      );
    // the road stands beside the amount it speaks of: after "30.00 USD is still being returned" it would speak of the 30
    const back =
      "20.00 USD of your payment for December 2026 was refunded to you. When the money arrives depends on the payment provider and the bank.";
    expect(en(" وما زال 30.00 USD قيد الردّ إليك.").title).toBe(
      "Part of your payment was refunded",
    );
    expect(en(" وما زال 30.00 USD قيد الردّ إليك.").body).toBe(
      `${back} 30.00 USD is still being returned to you.`,
    );
    expect(en(" يبقى 30.00 USD دعماً قائماً.").body).toBe(
      `${back} 30.00 USD stays as active support.`,
    );
    expect(en(" وما زال 10.00 USD قيد الردّ إليك. يبقى 20.00 USD دعماً قائماً.").body).toBe(
      `${back} 10.00 USD is still being returned to you. 20.00 USD stays as active support.`,
    );
    expect(en("").body).toBe(back);
    // two events of one entity are told apart by the title the database writes
    const notice = readFileSync("supabase/migrations/20261230100000_payment_truth.sql", "utf8");
    for (const title of ["رُدّت دفعتك كاملة", "رُدّ جزءٌ من دفعتك"])
      expect(notice).toContain(`'${title}'`);
    const full = en(" انتهى هذا الدعم.", "رُدّت دفعتك كاملة");
    expect([full.title, full.body]).toEqual([
      "Your payment was refunded in full",
      `${back} This support has ended.`,
    ]);
  });

  // money we sent from our own bank never "returns to the card": the English names the road the Arabic names
  it("a refund notice names the road the money took, as the Arabic names it", () => {
    const sql = readFileSync("supabase/migrations/20261230420000_refund_roads.sql", "utf8");
    const road = /FUNCTION public\.refund_road\([\s\S]*?\$fn\$;/.exec(sql)![0];
    // what we sent from our bank is named when the provider returned a part too
    const said = [...road.matchAll(/WHEN 'en' THEN '([^']+)'\s*ELSE '([^']+)'/g)].map((m) =>
      [m[2]!, m[1]!].map((text) => text.replace("{amount}", "15.00 USD")),
    );
    expect(said).toHaveLength(3);
    const en = (entity: string, title: string, body: string) =>
      localizeNotification({ kind: "other", entity, title, body }, "en").body;
    const of = "المبلغ المردود: 20.00 USD من دفعة شهر ديسمبر 2026";
    for (const [ar, text] of said) {
      for (const title of ["رُدّت دفعتك كاملة", "رُدّ جزءٌ من دفعتك"])
        expect(en("guest_support", title, `${of}، إيصال G-1. ${ar}`)).toContain(
          `was refunded to you. ${text}`,
        );
      expect(en("sponsorship_first_refunded", "رُدّت دفعتك كاملة", `${of}. ${ar}`)).toBe(
        `20.00 USD of your payment for December 2026 was refunded to you. ${text} Only this month was returned, and your sponsorship continues as it is.`,
      );
    }
    const [bank] = said[0]!;
    const month = "رُدّ جزءٌ من دفعتك";
    expect(en("sponsorship_payment", month, `${of}. ${bank} هذا إشعار دائن لدفعتك.`)).toBe(
      "20.00 USD of your payment for December 2026 was refunded to you. We sent it to you by bank transfer. The payment and its credit note stay in your account.",
    );
    expect(en("sponsorship_payment", month, `${of}. هذا إشعار دائن لدفعتك.`)).toBe(
      "20.00 USD of your payment for December 2026 was refunded to you. The payment and its credit note stay in your account.",
    );
  });

  // what the database writes for a payment, and what the English reader gets, are kept in step here
  it("every payment notice the migration writes has its own English text", () => {
    const sql = readFileSync("supabase/migrations/20261230100000_payment_truth.sql", "utf8");
    const written = [
      ...sql.matchAll(/notify\(_s\.sponsor_id, '(\w+)',[\s\S]*?'\/dashboard', '(\w+)'/g),
    ].map((m) => `${m[1]}:${m[2]}`);
    expect([...new Set(written)].sort()).toEqual([
      "other:sponsorship_dispute_ended",
      "other:sponsorship_provider_ended",
      "payment_failed:sponsorship",
      "payment_failed:sponsorship_ended",
      "payment_failed:sponsorship_late",
      "payment_failed:sponsorship_unstarted",
      "payment_succeeded:sponsorship",
      "payment_succeeded:sponsorship_late",
      "payment_succeeded:sponsorship_late_end",
      "payment_succeeded:sponsorship_late_refund",
      "sponsorship_started:sponsorship",
    ]);
    // إيقاف الخصم: سطر الخصم الخطأ، وسطر من لم يستأنف في مدّته، وسطر الردّ بعد قرار المدير. كلّ نداءٍ حتى فاصلته.
    const stop = readFileSync("supabase/migrations/20261230300000_charge_stop.sql", "utf8");
    const stopped = [
      ...stop.matchAll(
        /notify\(_\w\.sponsor_id, '(\w+)',[^;]*?(?:\|\| _\w+|'\/dashboard'), '(\w+)'/g,
      ),
    ].map((m) => `${m[1]}:${m[2]}`);
    expect(stopped).toEqual([
      "other:sponsorship_charge_mistake",
      "other:sponsorship_not_resumed",
      "other:sponsorship_refund_changed",
      "other:sponsorship_refund_waits",
      "other:sponsorship_hold_refund",
    ]);
    expect(stopped).toHaveLength(stop.match(/notify\(/g)!.length);
    // كافلٌ واحد لكلّ جزء: تحويلٌ سبق صاحبَه غيرُه، وآخر لا ينتظره طلب، وطلبٌ أغلقته الإدارة، وحاجةٌ نقصت بعد أن اختار مبلغه.
    const funder = readFileSync(
      "supabase/migrations/20261230400000_one_child_one_funder.sql",
      "utf8",
    );
    const told = [
      ...funder.matchAll(
        /notify\(_s(?:\.sponsor_id|ponsor), '(\w+)',[^;]*?\|\| _s(?:ponsorship|\.id), '(\w+)'/g,
      ),
    ].map((m) => `${m[1]}:${m[2]}`);
    expect(told).toEqual([
      "other:sponsorship_need_fell",
      "other:sponsorship_transfer_taken",
      "other:sponsorship_transfer_back",
      "other:sponsorship_request_ended",
    ]);
    expect(told).toHaveLength(funder.match(/notify\(/g)!.length);
    for (const key of [...written, ...stopped, ...told])
      expect(NOTIFICATION_TEXT_COPY.en.kinds[key]).toBeTruthy();
  });

  // ما تكتبه الهجرة لضيفٍ ربط دفعته: لكلّ خبرٍ نصُّه الإنجليزي، والموعد فيه يومٌ يُقرأ.
  it("every notice of the silence migration has its English text, and names the day it names", () => {
    const sql = readFileSync("supabase/migrations/20261230430000_silence.sql", "utf8");
    const calls = [
      ...sql.matchAll(
        /notify\(_[\w.]+, '(\w+)',\s*'([^']+)',[^;]*?'(guest_\w+|sponsorship_\w+)', _[\w.]+\);/g,
      ),
    ];
    expect(calls).toHaveLength(sql.match(/PERFORM public\.notify\(/g)!.length);
    for (const [, kind, title, entity] of calls) {
      const said = localizeNotification(
        { kind: kind!, entity: entity!, title: title!, body: "قبل 5 يناير 2027 خُصم 50.00 USD" },
        "en",
      );
      expect(said.title, title).not.toBe(NOTIFICATION_TEXT_COPY.en.other.title);
      expect(said.body, title).not.toMatch(/[{}[\]]|\s\s/);
    }
    expect(
      localizeNotification(
        {
          kind: "other",
          entity: "guest_claim_late",
          title: "رُبطت",
          body: "الطفل محفوظ لك حتى 5 يناير 2027، وتتابعها",
        },
        "en",
      ).body,
    ).toContain("kept for you until January 5, 2027");
  });

  // خبر التحويل لمديرٍ أو لصاحب جهةٍ يقرأ الإنجليزية: رقمه ومبلغاه كما في العربية، ولكلّ سببٍ نصُّه.
  it("every transfer notice of the facts migration has its English text, with its number and its amounts", () => {
    const sql = readFileSync("supabase/migrations/20261230410000_transfer_facts.sql", "utf8");
    const calls = [...sql.matchAll(/(?:notify|transfer_tell_owner)\((?!UUID|_batch UUID)[^;]*?;/g)]
      .map((m) => m[0])
      .join("\n");
    const written = [
      ...`${calls}\n${sql}`.matchAll(
        /'(transfer_(?:accept|batch_overdue|slip_refused|family_waiting|rest_back)\w*)'/g,
      ),
    ]
      .map((m) => m[1]!)
      .filter((e) => !e.endsWith("_"));
    const all = [...new Set([...written, ...WAITS.slice(1).map((w) => `transfer_accept_${w}`)])];
    expect(all.length).toBe(13);
    for (const e of all) expect(NOTIFICATION_TEXT_COPY.en.kinds[`other:${e}`], e).toBeTruthy();
    const en = (entity: string, body: string) =>
      localizeNotification({ kind: "other", entity, title: "عنوان", body }, "en").body!;
    expect(
      en(
        "transfer_accept_over",
        "التحويل TB-000042: أُرسل 100.00 USD، ووصل الجهة 30.545 KWD. سلّمت الجهة أسرةً أكثر من نصيبها، فتغيّرت الأنصبة. لا يُؤكَّد فيه تسليمٌ حتى تقبله.",
      ),
    ).toBe(
      "Transfer TB-000042: 100.00 USD was sent, and 30.545 KWD reached the organization. The organization gave a family more than its share, so the shares changed. No handover in it is confirmed until you accept it.",
    );
    expect(
      en("transfer_slip_refused", "التحويل TB-000042، السطر 3: ردّت الإدارة صورة الإيصال."),
    ).toBe(
      "Transfer TB-000042, line 3: the administration returned the photo of the slip. The reason is on your page.",
    );
    for (const e of all)
      expect(en(e, "التحويل TB-000042، السطر 3: 100.00 USD، ووصل 90.00 USD."), e).not.toMatch(
        /[{}]|\s\s| ,/,
      );
  });

  // a refund is made by a person at the provider or the bank: no notice about money can name its day
  it("a notice that says money will be returned names no date and no number of days, in both languages", () => {
    const sql = [
      "20261230100000_payment_truth",
      "20261230300000_charge_stop",
      "20261230400000_one_child_one_funder",
      "20261230430000_silence",
    ]
      .map((f) => readFileSync(`supabase/migrations/${f}.sql`, "utf8"))
      .join("\n");
    const promises = [...sql.matchAll(/notify\([^;]*?;/g)]
      .map((m) => m[0])
      .filter((x) => /سنرد/.test(x));
    // والرابعُ والخامس يقولان إن القرار تغيّر: يذكران الوعد ولا يذكران يوماً كذلك.
    expect(promises).toHaveLength(8);
    for (const text of promises)
      expect(text).not.toMatch(/خلال|يوماً|أيام|أسبوع|ساعة|قريباً|غداً|\d+ يوم/);
    const english = Object.values(NOTIFICATION_TEXT_COPY.en.kinds).filter((t) =>
      /return (it|the money)|be returned to you/.test(t.body),
    );
    expect(english).toHaveLength(7);
    english.push(NOTIFICATION_TEXT_COPY.en.kinds["other:sponsorship_refund_changed"]!);
    english.push(NOTIFICATION_TEXT_COPY.en.kinds["other:sponsorship_refund_waits"]!);
    for (const t of english)
      expect(`${t.body} ${t.bare ?? ""}`).not.toMatch(/\bdays?\b|week|hour|soon|within|shortly/i);
  });

  // «تغيّر القرار» جوابان لا يقولان الشيء نفسه: يُرسل إلى الطفل، أو يبقى محفوظاً الآن. ولكلٍّ نصّه في اللغتين.
  it("says in English what each changed refund decision says in Arabic", () => {
    const stop = readFileSync("supabase/migrations/20261230300000_charge_stop.sql", "utf8");
    const arabic = (entity: string) =>
      [...stop.matchAll(/notify\([^;]*?;/g)].map((m) => m[0]).find((x) => x.includes(entity))!;
    const said = (entity: string) => NOTIFICATION_TEXT_COPY.en.kinds[`other:${entity}`]!.body;
    for (const e of ["sponsorship_refund_changed", "sponsorship_refund_waits"]) {
      expect(arabic(e)).toContain("سنرد إليك ما لم يُرسل من كفالتك. تغيّر القرار: لن يُرد ");
      expect(arabic(e)).toMatch(/'ما بقي منه' ELSE 'إليك'/);
      expect(said(e)).toContain("what was not sent from your sponsorship. That decision changed");
      expect(said(e)).toContain("what has not been returned yet will not be returned");
    }
    expect(arabic("sponsorship_refund_changed")).toContain("وهو لمن كفلته كما أردته حين دفعت");
    expect(said("sponsorship_refund_changed")).toMatch(/it is for the child you sponsored/);
    expect(said("sponsorship_refund_changed")).not.toMatch(/for now|kept/);
    expect(arabic("sponsorship_refund_waits")).toContain(" الآن، ويبقى محفوظاً لكفالتك");
    expect(said("sponsorship_refund_waits")).toMatch(/for now, and it stays kept/);
    expect(said("sponsorship_refund_waits")).not.toMatch(/for the child/);
  });

  // the bell is in the header of every signed in page, and an Arabic reader never needs these texts
  it("the bell loads these texts on demand, not with every page", () => {
    const bell = readFileSync("src/components/NotificationBell.tsx", "utf8");
    expect(bell).toContain('await import("@/lib/notification-text")');
    expect(bell).not.toMatch(/^import .*notification-text/m);
    // نصٌّ لم يُترجم يبقى عربياً في صفحةٍ إنجليزية: يأخذ اتجاهه من نفسه.
    expect(bell).toMatch(/dir="auto"[^>]*>\s*\{n\.title\}/);
    expect(bell).toMatch(/dir="auto"[^>]*>\s*\{n\.body\}/);
  });

  it("sends English content, not only an English frame, to English recipients", async () => {
    const sent: Array<Record<string, unknown>> = [];
    const deps: OutboxDeps = {
      rpc: async (fn) =>
        fn === "claim_email_batch"
          ? {
              data: [
                {
                  id: "1",
                  recipient: "a@x.test",
                  ...ar,
                  link: null,
                  unsubscribe_token: "t",
                  attempts: 1,
                  locale: "en",
                },
                {
                  id: "2",
                  recipient: "b@x.test",
                  ...ar,
                  link: null,
                  unsubscribe_token: "t",
                  attempts: 1,
                  locale: "ar",
                },
              ],
              error: null,
            }
          : { data: null, error: null },
      send: async (_to, data) => (sent.push(data), { sent: true }),
      baseUrl: "https://app.example",
      configured: true,
      siteName: "Site",
    };
    await drainOutbox(deps);
    expect(sent[0]?.["title"]).toBe("This month's payment did not go through");
    expect(sent[0]?.["body"]).toContain("$50");
    expect(sent[1]?.["title"]).toBe(ar.title);
  });
});

describe("auth email locale", () => {
  it("reads lang from the link, then the stored account locale, then Arabic", async () => {
    const link = (back: string) =>
      `https://auth.example/verify?redirect_to=${encodeURIComponent(back)}`;
    const never = async () => {
      throw new Error("not asked");
    };
    expect(
      (
        await authEmailFrameFor(
          { url: link(withEmailLang("https://a.example/x", "en")), email: "e" },
          never,
        )
      ).locale,
    ).toBe("en");
    expect(
      (await authEmailFrameFor({ url: link("https://a.example/x"), email: "e" }, async () => "en"))
        .locale,
    ).toBe("en");
    expect(
      (await authEmailFrameFor({ url: link("https://a.example/x"), email: "e" }, async () => null))
        .locale,
    ).toBe("ar");
  });
});
