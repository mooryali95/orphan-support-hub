/**
 * «تابع الكفالة» في الخادم: كلّ رفضٍ بترتيبه، والموافقة تُحفظ قبل طلب المزوّد، ولا يُقال «عادت»
 * إلا وقد عادت.
 */
import { beforeEach, describe, expect, it } from "vitest";

import type { CardPageDeps } from "./card-page.server";
import { resumeCharge } from "./charge-resume.server";
import type { PaymentProvider } from "./payments/types";

const WHO = { userId: "u1", sponsorshipId: "11111111-0000-4000-8000-000000000001" };
const BEGUN = { ok: true, stop: "t1", provider: "creem", subscription_id: "sub_1" };

type Over = {
  allowed?: boolean;
  hold?: unknown;
  holdError?: boolean;
  begun?: unknown;
  beginError?: boolean;
  markError?: boolean;
  state?: string;
  provider?: Partial<PaymentProvider> | null;
};

let calls: string[] = [];
let marked: unknown[] = [];
let errors: string[] = [];
beforeEach(() => {
  calls = [];
  marked = [];
  errors = [];
});

const deps = (over: Over = {}): CardPageDeps => ({
  allowed: async () => over.allowed ?? true,
  provider: async (id) => {
    calls.push(`provider:${id}`);
    if (over.provider === null) return null;
    return (over.provider ?? {
      resumeSubscription: async (id: string) => void calls.push(`resume:${id}`),
    }) as PaymentProvider;
  },
  onError: (step) => errors.push(step),
  rpc: async (fn, args) => {
    calls.push(fn);
    const err = (on?: boolean) => (on ? { message: "secret detail" } : null);
    if (fn === "payment_hold_state")
      return {
        data: over.hold === undefined ? { payments_on_hold: false } : over.hold,
        error: err(over.holdError),
      };
    if (fn === "charge_resume_begin") {
      expect(args).toEqual({ _sponsorship: WHO.sponsorshipId, _user: WHO.userId });
      return { data: over.begun ?? BEGUN, error: err(over.beginError) };
    }
    marked.push(args);
    return { data: over.state ?? "restarted", error: err(over.markError) };
  },
});

describe("«تابع الكفالة»", () => {
  it("يحفظ موافقته أوّلاً، ثم يطلب من المزوّد مرّةً، ثم يسجّل أنه عاد", async () => {
    expect(await resumeCharge(deps(), WHO)).toEqual({ ok: true });
    expect(calls).toEqual([
      "payment_hold_state",
      "charge_resume_begin",
      "provider:creem",
      "resume:sub_1",
      "mark_charge_pause_result",
    ]);
    expect(marked).toEqual([{ _stop: "t1", _action: "resume", _result: "ok", _error: null }]);
  });

  it("لا يصل المزوّد من لا يحقّ له أو وقتٌ لا يُحصَّل فيه", async () => {
    const cases: [Over, string][] = [
      [{ allowed: false }, "rate_limited"],
      [{ hold: { payments_on_hold: true } }, "try_later"],
      [{ hold: null }, "try_later"],
      [{ holdError: true }, "try_later"],
      [{ beginError: true }, "try_later"],
      [{ begun: { ok: false, code: "not_found" } }, "not_released"],
      [{ begun: { ok: false, code: "not_released" } }, "not_released"],
      [{ begun: { ok: false, code: "busy" } }, "busy"],
      [{ provider: null }, "try_later"],
    ];
    for (const [over, reason] of cases) {
      calls = [];
      expect(await resumeCharge(deps(over), WHO)).toEqual({ ok: false, reason });
      expect(calls.some((c) => c.startsWith("resume:"))).toBe(false);
      expect(calls).not.toContain("mark_charge_pause_result");
    }
    // الموافقة لا تُحفظ والتحصيل معلّق
    calls = [];
    await resumeCharge(deps({ hold: { payments_on_hold: true } }), WHO);
    expect(calls).toEqual(["payment_hold_state"]);
  });

  it("جوابٌ ضاع أو رُفض: يُسجَّل، ولا يُقال له عادت ولا يُقال لم يُخصم", async () => {
    const lost = {
      resumeSubscription: async () => {
        throw new Error("HTTP 503");
      },
    };
    expect(await resumeCharge(deps({ provider: lost, state: "released" }), WHO)).toEqual({
      ok: false,
      reason: "busy",
    });
    expect(marked).toEqual([
      { _stop: "t1", _action: "resume", _result: "error", _error: "HTTP 503" },
    ]);
    // نُفّذ وضاع جوابه: حال الاشتراك تقولها، فيُقال له عادت.
    marked = [];
    const active = {
      ...lost,
      subscriptionSnapshot: async () => ({
        status: "active",
        customerId: null,
        customerEmail: null,
        nextChargeAt: null,
      }),
    };
    expect(await resumeCharge(deps({ provider: active }), WHO)).toEqual({ ok: true });
    expect(marked).toEqual([{ _stop: "t1", _action: "resume", _result: "ok", _error: null }]);
    expect(errors).toEqual(["provider"]);
    expect(await resumeCharge(deps({ markError: true }), WHO)).toEqual({
      ok: false,
      reason: "busy",
    });
  });

  it("مزوّدٌ لا يعيده يصل الإدارة، وحجزٌ عاد بين الضغطة والجواب ليس «عادت»", async () => {
    expect(await resumeCharge(deps({ provider: {}, state: "released" }), WHO)).toEqual({
      ok: false,
      reason: "contact",
    });
    expect(marked).toEqual([
      { _stop: "t1", _action: "resume", _result: "unsupported", _error: null },
    ]);
    expect(await resumeCharge(deps({ state: "stopping" }), WHO)).toEqual({
      ok: false,
      reason: "not_released",
    });
  });
});
