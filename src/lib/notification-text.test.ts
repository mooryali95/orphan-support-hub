import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { authEmailFrameFor } from "@/lib/email-templates/auth-locale.server";
import { withEmailLang } from "@/lib/email-templates/copy";
import { drainOutbox, type OutboxDeps } from "@/lib/email-outbox.server";
import { localizeNotification, NOTIFICATION_TEXT_COPY } from "@/lib/notification-text";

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

  // what the database writes for a payment, and what the English reader gets, are kept in step here
  it("every payment notice the migration writes has its own English text", () => {
    const sql = readFileSync("supabase/migrations/20261230100000_payment_truth.sql", "utf8");
    const written = [
      ...sql.matchAll(/notify\(_s\.sponsor_id, '(\w+)',[\s\S]*?'\/dashboard', '(\w+)'/g),
    ].map((m) => `${m[1]}:${m[2]}`);
    expect([...new Set(written)].sort()).toEqual([
      "other:sponsorship_provider_ended",
      "payment_failed:sponsorship",
      "payment_failed:sponsorship_ended",
      "payment_failed:sponsorship_unstarted",
      "payment_succeeded:sponsorship",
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
    for (const key of [...written, ...stopped])
      expect(NOTIFICATION_TEXT_COPY.en.kinds[key]).toBeTruthy();
  });

  // a refund is made by a person at the provider or the bank: no notice about money can name its day
  it("a notice that says money will be returned names no date and no number of days, in both languages", () => {
    const sql = ["20261230100000_payment_truth", "20261230300000_charge_stop"]
      .map((f) => readFileSync(`supabase/migrations/${f}.sql`, "utf8"))
      .join("\n");
    const promises = [...sql.matchAll(/notify\([^;]*?;/g)]
      .map((m) => m[0])
      .filter((x) => /سنرد/.test(x));
    // والرابعُ والخامس يقولان إن القرار تغيّر: يذكران الوعد ولا يذكران يوماً كذلك.
    expect(promises).toHaveLength(5);
    for (const text of promises)
      expect(text).not.toMatch(/خلال|يوماً|أيام|أسبوع|ساعة|قريباً|غداً|\d+ يوم/);
    const english = Object.values(NOTIFICATION_TEXT_COPY.en.kinds).filter((t) =>
      /return (it|the money)|be returned to you/.test(t.body),
    );
    expect(english).toHaveLength(3);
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
