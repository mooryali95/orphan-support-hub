import { describe, expect, it, vi } from "vitest";

import { drainOutbox, type OutboxDeps } from "./email-outbox.server";

const row = (id: string) => ({
  id,
  recipient: `${id}@example.test`,
  kind: "welcome",
  title: "أهلاً",
  body: null,
  link: "/dashboard",
  unsubscribe_token: `tok-${id}`,
  attempts: 1,
});

function deps(over: Partial<OutboxDeps> = {}) {
  const rpc = vi.fn(async (fn: string) =>
    fn === "claim_email_batch"
      ? { data: [row("a"), row("b")], error: null }
      : { data: null, error: null },
  );
  const send = vi.fn(async () => ({ sent: true }));
  return {
    rpc,
    send,
    d: { rpc, send, baseUrl: "https://app.example/", configured: true, siteName: "X", ...over },
  };
}

describe("الخلاصة يقرؤها كلّ مدير: بريد بلاغات الحماية لا يُعدّ فيها", () => {
  const protection = [
    { ...row("p1"), entity: "safeguarding_report" },
    { ...row("p2"), entity: "safeguarding_ticket" },
    { ...row("p3"), entity: "safeguarding_erasure" },
  ];
  const summary = async (rows: unknown[]) => {
    const rpc = vi.fn(async (fn: string) =>
      fn === "claim_email_batch" ? { data: rows, error: null } : { data: null, error: null },
    );
    const send = vi.fn(async (to: string) => {
      if (to.startsWith("p2")) throw new Error("smtp");
      return { sent: !to.startsWith("p3") };
    });
    const { d } = deps({ rpc, send });
    return { out: await drainOutbox(d), rpc, send };
  };

  it("تخرج وتُعلَّم كغيرها، والأعداد أعدادُ دفعةٍ بلا بلاغ", async () => {
    const plain = [{ ...row("a"), entity: "sponsorship" }, row("b")];
    const without = await summary(plain);
    const { out, rpc, send } = await summary([...protection, ...plain]);
    expect(out).toEqual(without.out);
    expect(out).toEqual({ claimed: 2, sent: 2, suppressed: 0, failed: 0, halted: null });
    expect(send).toHaveBeenCalledTimes(5);
    expect(rpc).toHaveBeenCalledWith("mark_email_sent", { _ids: ["p1", "a", "b"] });
    expect(rpc).toHaveBeenCalledWith("mark_email_failed", expect.objectContaining({ _id: "p2" }));
    expect(rpc).toHaveBeenCalledWith("mark_email_suppressed", { _id: "p3" });
  });
});

describe("رسائل الضيف: رابط الإيقاف يُصكّ لحظة الإرسال", () => {
  const guestRow = {
    ...row("r"),
    link: "/claim",
    unsubscribe_token: null,
    guest_support_id: "g-2",
  };

  it("يضع رابط الإيقاف في الرسالة، ويحفظ تجزئة رمزه وحدها", async () => {
    const stops: Array<Record<string, unknown>> = [];
    const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
      if (fn === "claim_email_batch") return { data: [guestRow], error: null };
      if (fn === "guest_mail_stop_token") {
        stops.push(args);
        return { data: true, error: null };
      }
      if (fn === "guest_receipt_mail_token") return { data: true, error: null };
      return { data: null, error: null };
    });
    const { d, send } = deps({ rpc });
    expect(await drainOutbox(d)).toMatchObject({ sent: 1 });
    const data = (send.mock.calls as unknown as Array<[string, Record<string, unknown>]>)[0]![1];
    expect(String(data["link"]).startsWith("/claim#t=")).toBe(true);
    const stop = String(data["unsubscribeUrl"]);
    const token = /^https:\/\/app\.example\/claim#s=([A-Za-z0-9_-]{43})$/.exec(stop)?.[1];
    expect(token).toBeTruthy();
    const { hashClaimToken } = await import("@/lib/claim-token");
    expect(stops).toEqual([{ _notification: "r", _token_hash: await hashClaimToken(token!) }]);
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(token);
  });

  it("بلا رمز إيقافٍ من القاعدة لا رابط إيقاف، وخطؤها يُفشل الرسالة فتُعاد", async () => {
    const rpc = vi.fn(async (fn: string) => {
      if (fn === "claim_email_batch") return { data: [guestRow], error: null };
      if (fn === "guest_mail_stop_token") return { data: null, error: { message: "down" } };
      return { data: false, error: null };
    });
    const { d, send } = deps({ rpc });
    expect(await drainOutbox(d)).toMatchObject({ sent: 0, failed: 1 });
    expect(send).not.toHaveBeenCalled();
  });
});

describe("بريد إيصال الضيف: الرمز يُصكّ لحظة الإرسال", () => {
  const guestRow = {
    ...row("g"),
    link: "/support/thanks?g=g-1",
    unsubscribe_token: null,
    guest_support_id: "g-1",
  };

  it("يضع الرمز في الرسالة وحدها، ويحفظ تجزئته فقط", async () => {
    const minted: Array<Record<string, unknown>> = [];
    const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
      if (fn === "claim_email_batch") return { data: [guestRow], error: null };
      if (fn === "guest_receipt_mail_token") {
        minted.push(args);
        return { data: true, error: null };
      }
      return { data: null, error: null };
    });
    const { d, send } = deps({ rpc });
    expect(await drainOutbox(d)).toMatchObject({ sent: 1 });
    const link = String(
      (send.mock.calls as unknown as Array<[string, Record<string, unknown>]>)[0]![1]["link"],
    );
    const token = /#t=([A-Za-z0-9_-]{43})$/.exec(link)?.[1];
    expect(link.startsWith("/support/thanks?g=g-1#t=")).toBe(true);
    const { hashClaimToken } = await import("@/lib/claim-token");
    expect(minted).toEqual([{ _notification: "g", _token_hash: await hashClaimToken(token!) }]);
    // لا يمرّ الرمز الصريح إلى القاعدة في أيّ نداء.
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(token);
  });

  it("دعمٌ لم يعد مدفوعاً يُرسل رابطه بلا رمز", async () => {
    const rpc = vi.fn(async (fn: string) =>
      fn === "claim_email_batch"
        ? { data: [guestRow], error: null }
        : { data: fn === "guest_receipt_mail_token" ? false : null, error: null },
    );
    const { d, send } = deps({ rpc });
    await drainOutbox(d);
    const calls = send.mock.calls as unknown as Array<[string, Record<string, unknown>]>;
    expect(calls[0]![1]["link"]).toBe("/support/thanks?g=g-1");
  });

  it("خطأ الصكّ يُفشل الرسالة فتُعاد، ولا تخرج بلا رمز", async () => {
    const rpc = vi.fn(async (fn: string) =>
      fn === "claim_email_batch"
        ? { data: [guestRow], error: null }
        : fn === "guest_receipt_mail_token"
          ? { data: null, error: { message: "down" } }
          : { data: null, error: null },
    );
    const { d, send } = deps({ rpc });
    expect(await drainOutbox(d)).toMatchObject({ sent: 0, failed: 1 });
    expect(send).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith("mark_email_failed", expect.anything());
  });

  it("رسالة الحساب العاديّ لا تُصكّ لها رموز", async () => {
    const { d, rpc } = deps();
    await drainOutbox(d);
    expect(rpc.mock.calls.some((c) => c[0] === "guest_receipt_mail_token")).toBe(false);
  });
});

describe("ARC-02/APP-05: طريق البريد الواحد", () => {
  it("كلّ رسالةٍ تخرج تحمل رابط إلغاء الاشتراك بعنوان الأصل المضبوط", async () => {
    const { d, send, rpc } = deps();
    const out = await drainOutbox(d);
    expect(out).toMatchObject({ claimed: 2, sent: 2, halted: null });
    for (const call of send.mock.calls as unknown as Array<[string, Record<string, unknown>]>) {
      expect(call[1]["unsubscribeUrl"]).toMatch(/^https:\/\/app\.example\/unsubscribe\?token=tok-/);
    }
    expect(rpc).toHaveBeenCalledWith("mark_email_sent", { _ids: ["a", "b"] });
  });

  it("passes the recipient locale to the template, Arabic when unset", async () => {
    const rpc = vi.fn(async (fn: string) =>
      fn === "claim_email_batch"
        ? { data: [{ ...row("a"), locale: "en" }, row("b")], error: null }
        : { data: null, error: null },
    );
    const { d, send } = deps({ rpc });
    await drainOutbox(d);
    const calls = send.mock.calls as unknown as Array<[string, Record<string, unknown>]>;
    expect(calls.map((c) => c[1]["locale"])).toEqual(["en", "ar"]);
  });

  it("المطالبة من claim_email_batch وحدها (التي تكنس الإلغاء والكتم والحجب) لا قراءة مباشرة", async () => {
    const { d, rpc } = deps();
    await drainOutbox(d);
    expect(rpc.mock.calls[0]?.[0]).toBe("claim_email_batch");
  });

  it("بلا عنوان أصل لا يُرسل شيء ولا يُطالَب بشيء — ولا نطاق احتياطيّ", async () => {
    const { d, rpc, send } = deps({ baseUrl: null });
    expect((await drainOutbox(d)).halted).toBe("base_url_missing");
    expect(rpc).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("بلا مفتاح إرسال يتوقّف قبل المطالبة فلا تُستهلك محاولات", async () => {
    const { d, rpc } = deps({ configured: false });
    expect((await drainOutbox(d)).halted).toBe("email_unconfigured");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("فشل الإرسال يُعاد للطابور، والمرفوض عند المزوّد يُكتم", async () => {
    const { d, rpc, send } = deps();
    send.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce({ sent: false });
    const out = await drainOutbox(d);
    expect(out).toMatchObject({ sent: 0, failed: 1, suppressed: 1 });
    expect(rpc).toHaveBeenCalledWith("mark_email_failed", expect.objectContaining({ _id: "a" }));
    expect(rpc).toHaveBeenCalledWith("mark_email_suppressed", { _id: "b" });
  });
});

describe("رمز الرد في Reply-To يُصكّ لحظة الإرسال", () => {
  it("يضيف reply+<token> ويحفظ تجزئة الرمز وحدها", async () => {
    const mints: Array<Record<string, unknown>> = [];
    const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
      if (fn === "claim_email_batch") return { data: [row("m")], error: null };
      if (fn === "cc_reply_mail_token") {
        mints.push(args);
        return { data: true, error: null };
      }
      return { data: null, error: null };
    });
    const { d, send } = deps({ rpc, replyAddress: "reply@inbox.example" });
    expect(await drainOutbox(d)).toMatchObject({ sent: 1 });
    const call = send.mock.calls[0] as unknown as [string, unknown, string, string];
    const token = /^reply\+([A-Za-z0-9_-]{43})@inbox\.example$/.exec(call[3])?.[1];
    expect(token).toBeTruthy();
    const { hashReplyToken } = await import("@/lib/contact-center/inbound");
    expect(mints).toEqual([{ _notification: "m", _token_hash: hashReplyToken(token!) }]);
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(token);
  });

  it("إشعار ليس من محادثة يخرج بلا Reply-To، وبلا عنوان لا يُصكّ شيء", async () => {
    const rpc = vi.fn(async (fn: string) =>
      fn === "claim_email_batch" ? { data: [row("n")], error: null } : { data: false, error: null },
    );
    const { d, send } = deps({ rpc, replyAddress: "reply@inbox.example" });
    await drainOutbox(d);
    expect(send.mock.calls[0]).toHaveLength(3);
    const plain = deps();
    await drainOutbox(plain.d);
    expect(plain.rpc.mock.calls.map((c) => c[0])).not.toContain("cc_reply_mail_token");
  });
});
