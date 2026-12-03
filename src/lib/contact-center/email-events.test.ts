import { describe, expect, it } from "vitest";

import { parseEmailEvents, signEmailEvents, verifyEmailEvents } from "./email-events";

const body = JSON.stringify({
  events: [{ id: "ev1", type: "hard_bounce", email: "a@example.test" }],
});
const now = 1_800_000_000;

describe("أحداث مزوّد البريد", () => {
  it("التوقيع الصحيح يمر", () => {
    const signature = signEmailEvents(body, String(now), "s3cret");
    expect(
      verifyEmailEvents({
        rawBody: body,
        timestamp: String(now),
        signature,
        secret: "s3cret",
        nowSeconds: now,
      }),
    ).toEqual({ ok: true });
  });

  it("بلا سرّ، أو توقيع خاطئ، أو طلب قديم: يُرفض", () => {
    const signature = signEmailEvents(body, String(now), "s3cret");
    const base = { rawBody: body, timestamp: String(now), signature, nowSeconds: now };
    expect(verifyEmailEvents({ ...base, secret: undefined })).toEqual({
      ok: false,
      reason: "no_secret",
    });
    expect(verifyEmailEvents({ ...base, secret: "other" })).toEqual({
      ok: false,
      reason: "bad_signature",
    });
    expect(verifyEmailEvents({ ...base, rawBody: body + " ", secret: "s3cret" }).ok).toBe(false);
    expect(verifyEmailEvents({ ...base, secret: "s3cret", nowSeconds: now + 301 })).toEqual({
      ok: false,
      reason: "stale",
    });
    expect(verifyEmailEvents({ ...base, timestamp: null, secret: "s3cret" }).ok).toBe(false);
  });

  it("الجسم بالشكل المتّفق عليه فقط", () => {
    expect(parseEmailEvents(body)).toEqual([
      { id: "ev1", type: "hard_bounce", email: "a@example.test" },
    ]);
    expect(parseEmailEvents("nope")).toBeNull();
    expect(parseEmailEvents(JSON.stringify({ events: [] }))).toBeNull();
    expect(
      parseEmailEvents(
        JSON.stringify({ events: [{ id: "x", type: "delivered", email: "a@b.co" }] }),
      ),
    ).toBeNull();
    expect(
      parseEmailEvents(JSON.stringify({ events: [{ id: "x", type: "complaint", email: "bad" }] })),
    ).toBeNull();
  });
});

describe("email events route provider", () => {
  it("never reads the provider from a request header", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/routes/api/comms/email-events.ts", "utf8");
    expect(src).not.toMatch(/x-kahatayn-provider/);
    expect(src).toMatch(/_provider: EMAIL_EVENTS_PROVIDER/);
  });
});
