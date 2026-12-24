import { describe, expect, it, vi } from "vitest";

import { handlePaymentWebhook, type WebhookDb } from "./webhook-handler";
import type { PaymentEvent, PaymentProvider } from "./types";

/**
 * APP-03 / ARC-03 / APP-02: الـwebhook يفحص كل كتابة، ولا يُعلّم الحدث
 * معالَجاً إلا بعد نجاحه، ويعيد تطبيق ما فشل، ويُلغي الاشتراك حين يُرفض
 * تحصيلٌ على كفالةٍ منتهية.
 */

const baseEvent: PaymentEvent = {
  providerEventId: "evt_1",
  kind: "subscription.charged",
  sponsorshipId: "sp-1",
  providerCheckoutId: null,
  providerPaymentId: "ord_1",
  providerSubscriptionId: "sub_1",
  amount: 40,
  currency: "EUR",
  failureReason: null,
  occurredAt: null,
};

function fakeProvider(event: Partial<PaymentEvent> = {}, verified = true) {
  const cancel = vi.fn(async () => {});
  const provider: PaymentProvider = {
    id: "creem",
    isConfigured: () => true,
    supportsRecurring: () => true,
    createCheckout: async () => ({ providerCheckoutId: "x", checkoutUrl: "x" }),
    verifyWebhook: () => verified,
    parseEvent: () => ({ ...baseEvent, ...event }),
    cancelSubscription: cancel,
  };
  return { provider, cancel };
}

type Opts = {
  insertError?: { message: string; code?: string } | null;
  prior?: { id: string; processed_at: string | null } | null;
  rpc?: (fn: string, args: Record<string, unknown>) => { data: unknown; error: unknown };
  updateError?: { message: string } | null;
};

function fakeDb(opts: Opts = {}) {
  const updates: Array<Record<string, unknown>> = [];
  const rpcs: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const db = {
    from: () => ({
      insert: () => ({
        select: () => ({
          single: async () =>
            opts.insertError
              ? { data: null, error: opts.insertError }
              : { data: { id: "row-1" }, error: null },
        }),
      }),
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: opts.prior ?? null, error: null }) }),
        }),
      }),
      update: (row: Record<string, unknown>) => ({
        eq: async () => {
          updates.push(row);
          return { data: null, error: opts.updateError ?? null };
        },
      }),
    }),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcs.push({ fn, args });
      return (opts.rpc?.(fn, args) ?? { data: { outcome: "recorded" }, error: null }) as {
        data: unknown;
        error: null;
      };
    },
  } as unknown as WebhookDb;
  return { db, updates, rpcs };
}

const raw = JSON.stringify({ id: "evt_1" });

describe("handlePaymentWebhook", () => {
  it("يرفض توقيعاً غير صالح قبل أي كتابة", async () => {
    const { provider } = fakeProvider({}, false);
    const { db, rpcs } = fakeDb();
    const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
    expect(res.status).toBe(401);
    expect(rpcs).toHaveLength(0);
  });

  it("التحصيل يمرّ بدالّةٍ ذرّية ثم يُعلَّم معالَجاً", async () => {
    const { provider } = fakeProvider();
    const { db, rpcs, updates } = fakeDb();
    const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
    expect(res.status).toBe(200);
    expect(rpcs[0]!.fn).toBe("record_provider_charge");
    expect(rpcs[0]!.args["_currency"]).toBe("EUR");
    expect(updates.at(-1)).toHaveProperty("processed_at");
  });

  // ARC-03: خطأ الكتابة كان يُبتلع فيُعلَّم الحدث معالَجاً ولا يعيده المزوّد.
  it("خطأ الكتابة يُرجع 500 ولا يُعلّم الحدث معالَجاً", async () => {
    const { provider } = fakeProvider();
    const { db, updates } = fakeDb({
      rpc: () => ({ data: null, error: { message: "invoice trigger failed" } }),
    });
    const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
    expect(res.status).toBe(500);
    expect(updates.some((u) => "processed_at" in u)).toBe(false);
    expect(updates.at(-1)!["error"]).toMatch(/invoice trigger failed/);
  });

  // APP-03: إعادة المزوّد لحدثٍ فشل كانت تُجاب «already processed».
  it("حدثٌ مسجَّل لم يُعالَج يُعاد تطبيقه", async () => {
    const { provider } = fakeProvider();
    const { db, rpcs } = fakeDb({
      insertError: { message: "dup", code: "23505" },
      prior: { id: "row-0", processed_at: null },
    });
    const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
    expect(res.status).toBe(200);
    expect(rpcs[0]!.fn).toBe("record_provider_charge");
  });

  it("حدثٌ معالَج سابقاً يُجاب 200 بلا تطبيق", async () => {
    const { provider } = fakeProvider();
    const { db, rpcs } = fakeDb({
      insertError: { message: "dup", code: "23505" },
      prior: { id: "row-0", processed_at: "2026-11-01T00:00:00Z" },
    });
    const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
    expect(res.status).toBe(200);
    expect(rpcs).toHaveLength(0);
  });

  it("تعذّر تعليم الحدث معالَجاً يُرجع 500 لتُعاد المحاولة", async () => {
    const { provider } = fakeProvider();
    const { db } = fakeDb({ updateError: { message: "down" } });
    const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
    expect(res.status).toBe(500);
  });

  // APP-02: التجديد على كفالةٍ ملغاة لا يُعيدها؛ والاشتراك يُلغى فوراً.
  it("تحصيلٌ مرفوض على كفالةٍ منتهية يُلغي الاشتراك فوراً ويسجّل النتيجة", async () => {
    const { provider, cancel } = fakeProvider();
    const { db, rpcs } = fakeDb({
      rpc: (fn) =>
        fn === "record_provider_charge"
          ? {
              data: {
                outcome: "refused",
                reason: "charge_after_end",
                cancel_subscription: "sub_1",
              },
              error: null,
            }
          : { data: null, error: null },
    });
    const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
    expect(res.status).toBe(200);
    expect(cancel).toHaveBeenCalledWith("sub_1", "immediate");
    expect(rpcs.map((r) => r.fn)).toEqual([
      "record_provider_charge",
      "mark_provider_cancel_result",
    ]);
    expect(rpcs[1]!.args["_ok"]).toBe(true);
    // والنتيجة تسمّي ما أُلغي: قد يكون اشتراكاً ثانياً لا اشتراك الكفالة.
    expect(rpcs[1]!.args["_subscription_id"]).toBe("sub_1");
  });

  it("فشل الإلغاء لدى المزوّد يُسجَّل ولا يُفشل الحدث", async () => {
    const { provider, cancel } = fakeProvider();
    cancel.mockRejectedValueOnce(new Error("Creem 503"));
    const { db, rpcs } = fakeDb({
      rpc: (fn) =>
        fn === "record_provider_charge"
          ? { data: { outcome: "refused", cancel_subscription: "sub_1" }, error: null }
          : { data: null, error: null },
    });
    const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
    expect(res.status).toBe(200);
    expect(rpcs[1]!.args).toMatchObject({ _ok: false, _error: "Creem 503" });
  });

  it("الردّ والإلغاء من المزوّد يمرّان بدوالّهما", async () => {
    for (const [kind, fn] of [
      ["payment.refunded", "mark_provider_payment"],
      ["subscription.cancelled", "record_provider_subscription_state"],
      ["payment.failed", "record_provider_failure"],
    ] as const) {
      const { provider } = fakeProvider({ kind });
      const { db, rpcs } = fakeDb();
      const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
      expect(res.status).toBe(200);
      expect(rpcs[0]!.fn).toBe(fn);
    }
  });

  it("حدثٌ لا فعل له يُعتمد بلا كتابة", async () => {
    const { provider } = fakeProvider({ kind: "unknown", sponsorshipId: null });
    const { db, rpcs } = fakeDb();
    const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
    expect(res.status).toBe(200);
    expect(rpcs).toHaveLength(0);
  });

  describe("دعم الضيف", () => {
    const guest = {
      kind: "payment.succeeded" as const,
      sponsorshipId: null,
      guestSupportId: "g-1",
      providerCheckoutId: "ch_1",
      providerSubscriptionId: null,
    };

    it("يُسجَّل في guest_supports ببريد المزوّد ولا يمسّ الكفالات", async () => {
      const { provider } = fakeProvider({ ...guest, payerEmail: "payer@example.test" });
      const { db, rpcs } = fakeDb();
      const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
      expect(res.status).toBe(200);
      expect(rpcs.map((r) => r.fn)).toEqual(["record_guest_payment"]);
      expect(rpcs[0]!.args).toMatchObject({ _guest: "g-1", _email: "payer@example.test" });
      // لا رمز مطالبة يمرّ إلى القاعدة: المُصرِّف يصكّه لحظة الإرسال.
      expect(Object.keys(rpcs[0]!.args)).not.toContain("_mail_token");
    });

    it("البريد الغائب عن الحدث يُقرأ من جلسة المزوّد", async () => {
      const { provider } = fakeProvider(guest);
      const lookup = vi.fn(async () => ({
        email: "from-api@example.test",
        customerId: "cus_9",
        subscriptionId: null,
      }));
      provider.lookupCheckout = lookup;
      const { db, rpcs } = fakeDb();
      const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
      expect(res.status).toBe(200);
      expect(lookup).toHaveBeenCalledWith("ch_1");
      expect(rpcs[0]!.args).toMatchObject({
        _email: "from-api@example.test",
        _customer_id: "cus_9",
      });
    });

    it("دفعةٌ مُحي بريدُها من حمولتها تُقيَّد بلا بريد، ولا يُسأل عنه المزوّد", async () => {
      const { provider } = fakeProvider({ ...guest, payerErased: true });
      const lookup = vi.fn(async () => ({
        email: "erased@example.test",
        customerId: "cus_9",
        subscriptionId: null,
      }));
      provider.lookupCheckout = lookup;
      const { db, rpcs } = fakeDb();
      const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
      expect(res.status).toBe(200);
      expect(lookup).not.toHaveBeenCalled();
      expect(rpcs[0]!.fn).toBe("record_guest_payment");
      expect(rpcs[0]!.args).toMatchObject({ _email: null, _customer_id: null });
    });

    it("دفعةٌ بلا بريدٍ من المزوّد تُرجع 500 ليعيدها، ولا تُعلَّم معالَجة", async () => {
      const { provider } = fakeProvider(guest);
      const { db, rpcs, updates } = fakeDb();
      const res = await handlePaymentWebhook(raw, new Headers(), provider, db);
      expect(res.status).toBe(500);
      expect(rpcs).toHaveLength(0);
      expect(updates.some((u) => "processed_at" in u)).toBe(false);
    });

    it("تجديدٌ سقط بريده من الحدث يصل القاعدة: مالٌ خُصم لا يضيع لغياب بريد", async () => {
      const { provider } = fakeProvider({ ...guest, kind: "subscription.charged" });
      const { db, rpcs } = fakeDb({
        rpc: () => ({ data: { outcome: "needs_review" }, error: null }),
      });
      expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(200);
      expect(rpcs.map((r) => r.fn)).toContain("record_guest_payment");
    });

    it("كفالة الضيف بعد المطالبة: التحصيل الجديد يُقيَّد على الكفالة", async () => {
      const { provider } = fakeProvider({ ...guest, payerEmail: "payer@example.test" });
      const { db, rpcs } = fakeDb({
        rpc: (fn) =>
          fn === "record_guest_payment"
            ? { data: { outcome: "route_sponsorship", sponsorship_id: "s-9" }, error: null }
            : { data: { outcome: "recorded" }, error: null },
      });
      expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(200);
      expect(rpcs.map((r) => r.fn)).toEqual(["record_guest_payment", "record_provider_charge"]);
      expect(rpcs[1]!.args["_sponsorship"]).toBe("s-9");
    });

    it("حالة اشتراك الضيف تُسجَّل، والردّ يحمل مرجع الدفعة", async () => {
      const paused = fakeProvider({
        ...guest,
        kind: "subscription.paused",
        occurredAt: "2027-01-05T10:00:00.000Z",
      });
      const p = fakeDb();
      await handlePaymentWebhook(raw, new Headers(), paused.provider, p.db);
      expect(p.rpcs).toEqual([
        {
          fn: "guest_subscription_event",
          args: {
            _guest: "g-1",
            _state: "paused",
            _subscription_id: null,
            _at: "2027-01-05T10:00:00.000Z",
            _effective: null,
          },
        },
      ]);
      const cancelled = fakeProvider({ ...guest, kind: "subscription.cancelled" });
      const c = fakeDb();
      await handlePaymentWebhook(raw, new Headers(), cancelled.provider, c.db);
      expect(c.rpcs.map((r) => r.fn)).toEqual(["mark_guest_payment", "guest_subscription_event"]);
      const refund = fakeProvider({ ...guest, kind: "payment.refunded" });
      const r = fakeDb();
      await handlePaymentWebhook(raw, new Headers(), refund.provider, r.db);
      expect(r.rpcs[0]!.args["_payment_ref"]).toBe("ord_1");
    });

    it("الردّ والمنازعة يمرّان بـ mark_guest_payment، وفشلٌ قبل المطالبة بلا أثر", async () => {
      for (const [kind, status] of [
        ["payment.refunded", "refunded"],
        ["payment.disputed", "disputed"],
      ] as const) {
        const { provider } = fakeProvider({
          ...guest,
          kind,
          occurredAt: "2026-10-01T09:00:00.000Z",
        });
        const { db, rpcs } = fakeDb();
        expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(200);
        // بوقته: منازعةٌ أو ردٌّ يُحكم بمتى وقع، لا بمتى وصل.
        expect(rpcs[0]).toMatchObject({
          fn: "mark_guest_payment",
          args: { _status: status, _at: "2026-10-01T09:00:00.000Z" },
        });
      }
      const partial = fakeProvider({ ...guest, kind: "payment.refunded", refundedAmount: 7.5 });
      const pdb = fakeDb();
      await handlePaymentWebhook(raw, new Headers(), partial.provider, pdb.db);
      expect(pdb.rpcs[0]).toMatchObject({
        fn: "mark_guest_payment",
        args: { _status: "refunded", _amount: 7.5 },
      });
      const { provider } = fakeProvider({ ...guest, kind: "payment.failed" });
      const { db, rpcs } = fakeDb({ rpc: () => ({ data: null, error: null }) });
      expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(200);
      // يُسأل من صاحبه وحسب: لا سطر ولا إشعار ما لم تكن له كفالة.
      expect(rpcs.map((r) => r.fn)).toEqual(["guest_event_route"]);
    });

    it("بعد المطالبة فشلُ الشهر يُقيَّد على الكفالة", async () => {
      const { provider } = fakeProvider({
        ...guest,
        kind: "payment.failed",
        providerSubscriptionId: "sub_1",
        providerCustomerId: "cus_1",
        providerSubscriptionStatus: "past_due",
        failureReason: "card_declined",
      });
      const { db, rpcs } = fakeDb({
        rpc: (fn) => ({
          data: fn === "guest_event_route" ? "s-9" : { outcome: "recorded" },
          error: null,
        }),
      });
      expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(200);
      expect(rpcs.map((r) => r.fn)).toEqual([
        "guest_event_route",
        "record_provider_failure",
        "billing_state_apply",
      ]);
      expect(rpcs[1]!.args).toMatchObject({ _sponsorship: "s-9", _reason: "card_declined" });
      expect(rpcs[2]!.args).toMatchObject({ _sponsorship: "s-9", _status: "past_due" });
    });

    // A3.12: كان كلّ حدثٍ من هذين يُجاب 500 فيعيده المزوّد إلى ما لا نهاية.
    it("«جارٍ» و«ينتهي لاحقاً»: قبل المطالبة تُسجَّل الحال، وبعدها تتبع الكفالة", async () => {
      for (const [kind, state] of [
        ["subscription.resumed", "active"],
        ["subscription.ending", "scheduled_cancel"],
      ] as const) {
        const event = {
          ...guest,
          kind,
          providerSubscriptionId: "sub_1",
          providerCustomerId: "cus_1",
          effectiveAt: "2027-02-05T10:00:00.000Z",
        };
        const before = fakeDb({
          rpc: () => ({ data: { outcome: "applied", state }, error: null }),
        });
        const a = await handlePaymentWebhook(
          raw,
          new Headers(),
          fakeProvider(event).provider,
          before.db,
        );
        expect(a.status).toBe(200);
        expect(before.rpcs.map((r) => r.fn)).toEqual(["guest_subscription_event"]);
        expect(before.rpcs[0]!.args).toMatchObject({
          _state: state,
          _effective: "2027-02-05T10:00:00.000Z",
        });
        const after = fakeDb({
          rpc: (fn) => ({
            data:
              fn === "guest_subscription_event"
                ? { outcome: "routed", sponsorship_id: "s-9" }
                : null,
            error: null,
          }),
        });
        const b = await handlePaymentWebhook(
          raw,
          new Headers(),
          fakeProvider(event).provider,
          after.db,
        );
        expect(b.status).toBe(200);
        expect(after.rpcs.map((r) => r.fn)).toEqual([
          "guest_subscription_event",
          "billing_state_apply",
        ]);
        expect(after.rpcs[1]!.args).toMatchObject({ _sponsorship: "s-9", _customer: "cus_1" });
      }
    });
  });

  describe("مرجع الدفعة وصاحبها", () => {
    it("حدثُ مالٍ بمعرّفين: المرجع يُسأل عنه مرّةً ثم يُقيَّد به", async () => {
      const { provider } = fakeProvider({
        kind: "payment.refunded",
        providerPaymentId: "tran_1",
        providerPaymentAlias: "ord_1",
        refundedAmount: 40,
      });
      const { db, rpcs } = fakeDb({
        rpc: (fn) => ({ data: fn === "provider_payment_ref" ? "ord_1" : {}, error: null }),
      });
      expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(200);
      expect(rpcs.map((r) => r.fn)).toEqual(["provider_payment_ref", "mark_provider_payment"]);
      expect(rpcs[0]!.args).toEqual({
        _provider: "creem",
        _ref: "tran_1",
        _alias: "ord_1",
        _period: null,
      });
      expect(rpcs[1]!.args["_payment_ref"]).toBe("ord_1");
    });

    it("المدّة تصحب السؤال عن المرجع، وتجديدٌ بلا مدّةٍ يُسأل بوقته", async () => {
      const at = "2026-11-05T10:00:00.000Z";
      const start = "2026-11-04T10:00:00.000Z";
      for (const [event, period] of [
        [{ periodStart: start, occurredAt: at }, start],
        [{ occurredAt: at }, at],
        [{ kind: "payment.refunded", occurredAt: at }, null],
      ] as const) {
        const { provider } = fakeProvider({
          providerPaymentId: "tran_1",
          providerPaymentAlias: "ord_1",
          ...event,
        });
        const { db, rpcs } = fakeDb();
        await handlePaymentWebhook(raw, new Headers(), provider, db);
        expect(rpcs[0]!.args["_period"]).toBe(period);
      }
    });

    it("المدّة وعملة الدافع ومعرّف الردّ وعملته تبلغ القاعدة", async () => {
      const send = async (event: Partial<PaymentEvent>) => {
        const { db, rpcs } = fakeDb({ rpc: () => ({ data: {}, error: null }) });
        const { provider } = fakeProvider(event);
        expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(200);
        return rpcs[0]!;
      };
      const periodStart = "2026-11-05T10:00:00.000Z";
      expect(await send({ periodStart, payerAmount: 189.85, payerCurrency: "PLN" })).toMatchObject({
        fn: "record_provider_charge",
        args: { _period: periodStart, _payer_amount: 189.85, _payer_currency: "PLN" },
      });
      expect(await send({ kind: "payment.failed", periodStart })).toMatchObject({
        fn: "record_provider_failure",
        args: { _period: periodStart },
      });
      const refund = {
        kind: "payment.refunded",
        refundedAmount: 20,
        refundedCurrency: "USD",
        providerRefundId: "ref_1",
        occurredAt: "2026-10-01T09:00:00.000Z",
      } as const;
      const args = {
        _amount: 20,
        _currency: "USD",
        _refund_id: "ref_1",
        _event_id: "evt_1",
        _at: "2026-10-01T09:00:00.000Z",
      };
      expect(await send(refund)).toMatchObject({ fn: "mark_provider_payment", args });
      expect(await send({ ...refund, sponsorshipId: null, guestSupportId: "g-1" })).toMatchObject({
        fn: "mark_guest_payment",
        args,
      });
    });

    it("تعذّر السؤال عن المرجع يُرجع 500 قبل أيّ قيد", async () => {
      const { provider } = fakeProvider({
        providerPaymentId: "tran_1",
        providerPaymentAlias: "ord_1",
      });
      const { db, rpcs } = fakeDb({ rpc: () => ({ data: null, error: { message: "down" } }) });
      expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(500);
      expect(rpcs.map((r) => r.fn)).toEqual(["provider_payment_ref"]);
    });

    it("حدثٌ بلا مرجعنا يُعرف صاحبه من اشتراكه أو دفعته", async () => {
      for (const [found, fn] of [
        [{ sponsorship_id: "s-7", guest_support_id: null }, "record_provider_failure"],
        [{ sponsorship_id: null, guest_support_id: "g-7" }, "guest_event_route"],
      ] as const) {
        const { provider } = fakeProvider({ kind: "payment.failed", sponsorshipId: null });
        const { db, rpcs } = fakeDb({
          rpc: (name) => ({ data: name === "provider_event_target" ? found : null, error: null }),
        });
        expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(200);
        expect(rpcs.map((r) => r.fn)).toEqual(["provider_event_target", fn]);
      }
    });

    it("مالٌ بلا صاحبٍ يُرجع 500 ليعود، وخبرُ حالٍ بلا صاحبٍ لا يُعاد", async () => {
      const nobody = () => fakeDb({ rpc: () => ({ data: null, error: null }) });
      const money = fakeProvider({ sponsorshipId: null });
      expect(
        (await handlePaymentWebhook(raw, new Headers(), money.provider, nobody().db)).status,
      ).toBe(500);
      for (const kind of ["subscription.resumed", "subscription.ending"] as const) {
        const { provider } = fakeProvider({ kind, sponsorshipId: null });
        const { db, rpcs } = nobody();
        expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(200);
        expect(rpcs.map((r) => r.fn)).toEqual(["provider_event_target"]);
      }
    });
  });

  describe("حال الاشتراك بعد الحدث", () => {
    const known = {
      providerCustomerId: "cus_1",
      providerSubscriptionStatus: "active" as const,
      nextChargeAt: "2027-02-05T10:00:00.000Z",
      occurredAt: "2027-01-05T10:00:00.000Z",
      payerEmail: "payer@example.test",
    };

    it("العميل والحال وموعد الخصم التالي تُحفظ بعد القيد", async () => {
      const { provider } = fakeProvider(known);
      const { db, rpcs } = fakeDb();
      expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(200);
      expect(rpcs.map((r) => r.fn)).toEqual(["record_provider_charge", "billing_state_apply"]);
      expect(rpcs[1]!.args).toEqual({
        _sponsorship: "sp-1",
        _provider: "creem",
        _customer: "cus_1",
        _status: "active",
        _next_charge: "2027-02-05T10:00:00.000Z",
        _at: "2027-01-05T10:00:00.000Z",
        _subscription_id: "sub_1",
        _customer_email: "payer@example.test",
      });
    });

    it("خصمٌ قُيّد من قبل وأُعيد إرساله: حالُه بوقته الذي قُيّد به، لا بوقت إعادته", async () => {
      const { provider } = fakeProvider({ ...known, occurredAt: null });
      const { db, rpcs } = fakeDb({
        rpc: (fn) => ({
          data:
            fn === "record_provider_charge"
              ? { outcome: "replay", paid_at: "2026-12-05T10:00:00+00:00" }
              : null,
          error: null,
        }),
      });
      await handlePaymentWebhook(raw, new Headers(), provider, db);
      expect(rpcs[1]).toMatchObject({
        fn: "billing_state_apply",
        args: { _at: "2026-12-05T10:00:00+00:00", _status: "active" },
      });
    });

    it("تحصيلٌ مرفوض لا يكتب حالاً لكفالةٍ انتهت", async () => {
      const { provider } = fakeProvider(known);
      const { db, rpcs } = fakeDb({
        rpc: (fn) => ({
          data: fn === "record_provider_charge" ? { outcome: "refused" } : null,
          error: null,
        }),
      });
      await handlePaymentWebhook(raw, new Headers(), provider, db);
      expect(rpcs.map((r) => r.fn)).toEqual(["record_provider_charge"]);
    });

    it("كلّ حدث اشتراكٍ يصل بحاله ووقته وموعد نهايته", async () => {
      for (const [kind, state] of [
        ["subscription.cancelled", "cancelled"],
        ["subscription.paused", "paused"],
        ["subscription.resumed", "resumed"],
        ["subscription.ending", "ending"],
      ] as const) {
        const { provider } = fakeProvider({
          kind,
          occurredAt: known.occurredAt,
          effectiveAt: "2027-02-05T10:00:00.000Z",
        });
        const { db, rpcs } = fakeDb();
        expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(200);
        expect(rpcs[0]).toEqual({
          fn: "record_provider_subscription_state",
          args: {
            _sponsorship: "sp-1",
            _state: state,
            _subscription_id: "sub_1",
            _at: known.occurredAt,
            _effective: "2027-02-05T10:00:00.000Z",
          },
        });
      }
    });

    it("رقم العميل لا يظهر في سجلّ الخادم حتى حين يفشل الحفظ", async () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const { provider } = fakeProvider(known);
      const { db, updates } = fakeDb({
        rpc: (fn) =>
          fn === "billing_state_apply"
            ? { data: null, error: { message: "down" } }
            : { data: { outcome: "recorded" }, error: null },
      });
      expect((await handlePaymentWebhook(raw, new Headers(), provider, db)).status).toBe(500);
      expect(JSON.stringify([spy.mock.calls, updates])).not.toContain("cus_1");
      spy.mockRestore();
    });
  });
});
