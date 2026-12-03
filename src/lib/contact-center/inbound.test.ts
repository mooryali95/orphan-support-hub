import { describe, expect, it } from "vitest";
import {
  hashReplyToken,
  inboundErrorStatus,
  parseInbound,
  replyAddressFor,
  replyTokenFrom,
  signInbound,
  verifyInbound,
} from "./inbound";

const TOKEN = "abcdefghijklmnopqrstuvwxyz012345";

describe("البريد الوارد", () => {
  it("التوقيع: بلا سرّ مرفوض، والصحيح مقبول، والقديم مرفوض", () => {
    const now = 1_800_000_000;
    const ts = String(now);
    const raw = '{"id":"1"}';
    const sig = signInbound(raw, ts, "s3cret");
    const base = { rawBody: raw, timestamp: ts, signature: sig, nowSeconds: now };
    expect(verifyInbound({ ...base, secret: undefined })).toEqual({
      ok: false,
      reason: "no_secret",
    });
    expect(verifyInbound({ ...base, secret: "s3cret" })).toEqual({ ok: true });
    expect(verifyInbound({ ...base, secret: "other" })).toEqual({
      ok: false,
      reason: "bad_signature",
    });
    expect(verifyInbound({ ...base, secret: "s3cret", nowSeconds: now + 900 })).toEqual({
      ok: false,
      reason: "stale",
    });
  });

  it("رمز الرد من عنوان reply+ وحده", () => {
    expect(replyTokenFrom(["Team <reply+" + TOKEN + "@inbox.example>"])).toBe(TOKEN);
    expect(replyTokenFrom(["other@example.test", `reply+${TOKEN}@inbox.example`])).toBe(TOKEN);
    expect(replyTokenFrom(["reply+short@inbox.example"])).toBeNull();
    expect(replyTokenFrom(["reply@inbox.example"])).toBeNull();
  });

  it("عنوان Reply-To يبنى من العنوان الأساسي", () => {
    expect(replyAddressFor("reply@inbox.example", TOKEN)).toBe(`reply+${TOKEN}@inbox.example`);
    expect(replyAddressFor("reply+x@inbox.example", TOKEN)).toBeNull();
    expect(replyAddressFor("", TOKEN)).toBeNull();
  });

  it("التجزئة تطابق cc_token_hash (sha256 hex)", () => {
    expect(hashReplyToken("tok-one")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashReplyToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("الجسم: المرفقات أسماء فقط، والبريد من صيغة الاسم", () => {
    const mail = parseInbound(
      JSON.stringify({
        id: "pm-1",
        from: "Ali <Ali@Example.test>",
        to: [`reply+${TOKEN}@inbox.example`],
        subject: "Re: سؤال",
        text: "شكراً",
        attachments: [{ filename: "a.pdf", content: "QUJD" }, { filename: " " }],
      }),
    );
    expect(mail).toEqual({
      id: "pm-1",
      from: "Ali@Example.test",
      replyToken: TOKEN,
      subject: "Re: سؤال",
      text: "شكراً",
      attachmentNames: ["a.pdf"],
    });
    expect(JSON.stringify(mail)).not.toContain("QUJD");
    expect(parseInbound("{")).toBeNull();
    expect(parseInbound(JSON.stringify({ id: "x", from: "bad", to: ["a@b.c"] }))).toBeNull();
    expect(parseInbound(JSON.stringify({ id: "x", from: "a@b.co", to: [] }))).toBeNull();
  });

  it("أخطاء القاعدة إلى حالات HTTP", () => {
    expect(inboundErrorStatus("expired_token").status).toBe(410);
    expect(inboundErrorStatus("unknown_token").status).toBe(404);
    expect(inboundErrorStatus("rate_limited").status).toBe(429);
    expect(inboundErrorStatus("boom").status).toBe(500);
  });
});
