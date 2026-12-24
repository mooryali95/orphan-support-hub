import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { creemProvider } from "./creem";
import documented from "./fixtures/creem-events.json";
import { CurrencyNotSupportedError } from "./types";

const SECRET = "whsec_test_secret";

function sign(body: string, secret = SECRET) {
  return createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

function headers(signature: string | null) {
  const h = new Headers();
  if (signature !== null) h.set("creem-signature", signature);
  return h;
}

/** الحمولة كما وثّقها Creem حرفياً (docs.creem.io/code/webhooks)، ومرجعنا في metadata. */
function parsed(type: keyof typeof documented, metadata?: Record<string, string>) {
  const event = structuredClone(documented[type]) as { object: Record<string, unknown> };
  if (metadata) event.object["metadata"] = metadata;
  return creemProvider.parseEvent(JSON.stringify(event));
}

/** الحمولة الموثَّقة بحقولٍ مغيَّرة على الاشتراك أو الردّ، وعلى الحدث نفسه. */
function altered(
  type: keyof typeof documented,
  object: Record<string, unknown>,
  root: Record<string, unknown> = {},
) {
  const event = structuredClone(documented[type]) as { object: Record<string, unknown> };
  return creemProvider.parseEvent(
    JSON.stringify({ ...event, ...root, object: { ...event.object, ...object } }),
  );
}

beforeEach(() => {
  process.env["CREEM_API_KEY"] = "creem_test_key";
  process.env["CREEM_WEBHOOK_SECRET"] = SECRET;
  process.env["CREEM_PRODUCT_MONTHLY"] = "prod_monthly";
  process.env["CREEM_PRODUCT_ONETIME"] = "prod_onetime";
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of [
    "CREEM_API_KEY",
    "CREEM_WEBHOOK_SECRET",
    "CREEM_PRODUCT_MONTHLY",
    "CREEM_PRODUCT_ONETIME",
  ]) {
    delete process.env[k];
  }
});

describe("verifyWebhook", () => {
  const body = JSON.stringify({ id: "evt_1", eventType: "checkout.completed" });

  it("يقبل توقيعاً صحيحاً", () => {
    expect(creemProvider.verifyWebhook(body, headers(sign(body)))).toBe(true);
  });

  // جوهر الأمان: توقيع صالح لجسم آخر لا يصلح لهذا الجسم.
  it("يرفض جسماً عُدِّل بعد التوقيع", () => {
    const tampered = JSON.stringify({ id: "evt_1", eventType: "subscription.paid" });
    expect(creemProvider.verifyWebhook(tampered, headers(sign(body)))).toBe(false);
  });

  it("يرفض توقيعاً بسرّ آخر", () => {
    expect(creemProvider.verifyWebhook(body, headers(sign(body, "wrong_secret")))).toBe(false);
  });

  it("يرفض غياب الترويسة", () => {
    expect(creemProvider.verifyWebhook(body, headers(null))).toBe(false);
  });

  // بلا سرّ لا تحقّق، والقبول هنا يعني قبول أي حمولة من أي جهة.
  it("يرفض حين لا سرّ مضبوطاً أصلاً", () => {
    delete process.env["CREEM_WEBHOOK_SECRET"];
    expect(creemProvider.verifyWebhook(body, headers(sign(body)))).toBe(false);
  });
});

describe("parseEvent", () => {
  it("يقرأ إتمام الدفع ويستخرج مرجع الكفالة والمبلغ", () => {
    const event = parsed("checkout.completed", { sponsorship_id: "sp-uuid-1" });
    expect(event.providerEventId).toBe("evt_5WHHcZPv7VS0YUsberIuOz");
    expect(event.kind).toBe("payment.succeeded");
    expect(event.sponsorshipId).toBe("sp-uuid-1");
    expect(event.providerSubscriptionId).toBe("sub_6pC2lNB6joCRQIZ1aMrTpi");
    expect(event.providerCustomerId).toBe("cust_1OcIK1GEuVvXZwD19tjq2z");
    expect(event.providerCheckoutId).toBe("ch_4l0N34kxo16AhRKUHFUuXr");
    // السنتات تتحوّل إلى الوحدة الكبرى كما تخزّنها القاعدة.
    expect(event.amount).toBe(10);
    expect(event.currency).toBe("EUR");
    expect(event.occurredAt).toBe("2024-10-12T11:58:47.412Z");
  });

  // Creem يخبر عن الخصم الأوّل مرّتين: إتمامُ الدفع والتجديد. ومعهما الردّ والمنازعة،
  // فكلّها تعود إلى معرّف المعاملة نفسه، ومعرّف الطلب اسمٌ ثانٍ يُطابَق به القديم.
  it("مرجعٌ واحد لكلّ دفعة في الأحداث الأربعة الموثَّقة", () => {
    const tran = "tran_5yMaWzAl3jxuGJMCOrYWwk";
    const ord = "ord_4aDwWXjMLpes4Kj4XqNnUA";
    for (const type of ["checkout.completed", "subscription.paid", "refund.created"] as const) {
      expect(parsed(type), type).toMatchObject({
        providerPaymentId: tran,
        providerPaymentAlias: ord,
      });
    }
    expect(parsed("dispute.created")).toMatchObject({
      providerPaymentId: "tran_4Dk8CxWFdceRUQgMFhCCXX",
      providerPaymentAlias: "ord_57bf8042UmG8fFypxZrfnj",
    });
  });

  it("الردّ والمنازعة يذكران جلسة الدفع والعميل والاشتراك، ولا يُعدّان خبراً عن حاله", () => {
    expect(parsed("refund.created")).toMatchObject({
      kind: "payment.refunded",
      providerCheckoutId: "ch_4l0N34kxo16AhRKUHFUuXr",
      providerSubscriptionId: "sub_6pC2lNB6joCRQIZ1aMrTpi",
      providerCustomerId: "cust_1OcIK1GEuVvXZwD19tjq2z",
      providerSubscriptionStatus: null,
      refundedAmount: 12.1,
    });
    expect(parsed("dispute.created")).toMatchObject({
      kind: "payment.disputed",
      providerSubscriptionStatus: null,
    });
  });

  it("التجديد لا جلسة دفعٍ له، ويحمل موعد الخصم التالي", () => {
    expect(parsed("subscription.paid", { sponsorship_id: "sp-uuid-1" })).toMatchObject({
      kind: "subscription.charged",
      sponsorshipId: "sp-uuid-1",
      providerSubscriptionId: "sub_6pC2lNB6joCRQIZ1aMrTpi",
      providerCheckoutId: null,
      providerSubscriptionStatus: "active",
      nextChargeAt: "2024-11-12T11:58:38.000Z",
      amount: 10,
    });
  });

  // أحداث الحال تعيد آخر دفعةٍ نجحت: أخذُ مرجعها يخلط فشلاً أو إلغاءً بدفعةٍ مدفوعة.
  it("أحداث الحال لا تحمل مالاً ولا مرجع دفعة، ولكلٍّ فعله وحاله", () => {
    for (const [type, kind, status] of [
      ["subscription.active", "subscription.resumed", "active"],
      ["subscription.past_due", "payment.failed", "past_due"],
      ["subscription.unpaid", "payment.failed", "unpaid"],
      ["subscription.paused", "subscription.paused", "paused"],
      ["subscription.scheduled_cancel", "subscription.ending", "scheduled_cancel"],
      ["subscription.canceled", "subscription.cancelled", "canceled"],
      // خبرٌ يوميّ أن المدّة انتهت بلا دفع والمحاولات باقية: لا يُنهي كفالة.
      ["subscription.expired", "unknown", "expired"],
    ] as const) {
      const event = parsed(type);
      expect(event, type).toMatchObject({
        kind,
        providerSubscriptionStatus: status,
        providerPaymentId: null,
        providerPaymentAlias: null,
        amount: null,
        currency: null,
      });
      expect(event.providerSubscriptionId, type).toMatch(/^sub_/);
      expect(event.providerCustomerId, type).toMatch(/^cust_/);
      expect(event.nextChargeAt, type).toMatch(/^20\d\d-/);
    }
    expect(parsed("subscription.scheduled_cancel").effectiveAt).toBe("2024-11-12T11:58:38.000Z");
    expect(parsed("subscription.past_due").effectiveAt).toBeNull();
  });

  it("«انتهت المدّة» لا يُنهي الاشتراك ما لم تقل حاله «أُلغي»", () => {
    const expired = (status: string) => altered("subscription.expired", { status }).kind;
    for (const status of ["active", "past_due", "unpaid", "expired", "paused"]) {
      expect(expired(status), status).toBe("unknown");
    }
    expect(expired("canceled")).toBe("subscription.cancelled");
  });

  // إعادة الإرسال بيد المزوّد حدثٌ جديد بوقتٍ جديد، وحمولتُه من يومها.
  it("خبرُ حالٍ تناقضه حمولته لا يُطبَّق، ووقتُه وقتُ التغيير لا وقتُ الإرسال", () => {
    for (const [type, status] of [
      ["subscription.scheduled_cancel", "active"],
      ["subscription.scheduled_cancel", "canceled"],
      ["subscription.paused", "active"],
      ["subscription.active", "scheduled_cancel"],
      ["subscription.active", "past_due"],
    ] as const) {
      expect(altered(type, { status }).kind, `${type} ${status}`).toBe("unknown");
    }
    expect(altered("subscription.active", { status: "trialing" }).kind).toBe(
      "subscription.resumed",
    );
    const object = {
      current_period_start_date: "2026-12-05T10:00:00.000Z",
      current_period_end_date: "2027-01-05T10:00:00.000Z",
    };
    const resent = { created_at: Date.parse("2026-12-20T09:00:00Z") };
    expect(
      altered(
        "subscription.scheduled_cancel",
        { ...object, updated_at: "2026-12-10T12:00:00.000Z" },
        resent,
      ).occurredAt,
    ).toBe("2026-12-10T12:00:00.000Z");
    // وقتٌ خارج المدّة، أو بعد الإرسال، أو غائب: وقت الإرسال.
    for (const updated_at of ["2025-12-10T12:00:00.000Z", "2026-12-21T00:00:00.000Z", null]) {
      expect(
        altered("subscription.scheduled_cancel", { ...object, updated_at }, resent).occurredAt,
        String(updated_at),
      ).toBe("2026-12-20T09:00:00.000Z");
    }
    // «جارٍ» بمدّةٍ انتهت قبل إرساله ولا يقول متى تغيّر: لقطةٌ قديمة.
    const over = { created_at: Date.parse("2027-01-06T09:00:00Z") };
    expect(altered("subscription.active", { ...object, updated_at: null }, over).kind).toBe(
      "unknown",
    );
    expect(
      altered("subscription.active", { ...object, updated_at: "2027-01-06T08:59:00.000Z" }, over),
    ).toMatchObject({ kind: "subscription.resumed", occurredAt: "2027-01-06T08:59:00.000Z" });
  });

  it("كلّ خصمٍ وفشلٍ وردٍّ يقول المدّة التي هو لها", () => {
    // التجديد: مدّة المعاملة، وإلا مدّة الاشتراك. ولا يهمّ متى وصل.
    expect(parsed("subscription.paid").periodStart).toBe("2024-10-12T11:58:38.000Z");
    const late = { created_at: Date.parse("2024-12-03T09:00:00Z") };
    const paid = documented["subscription.paid"].object;
    expect(
      altered(
        "subscription.paid",
        {
          last_transaction: {
            ...paid.last_transaction,
            period_start: Date.parse("2024-11-28T10:00:00Z"),
          },
        },
        late,
      ).periodStart,
    ).toBe("2024-11-28T10:00:00.000Z");
    expect(parsed("checkout.completed").periodStart).toMatch(/^2024-10-12T/);
    // التعثّر: يُبقي المزوّد المدّة السابقة فآخرُها أوّلُ المستحقّة، أو يدخل المستحقّة.
    const failed = (start: string, end: string, at: string) =>
      altered(
        "subscription.past_due",
        { current_period_start_date: start, current_period_end_date: end, updated_at: at },
        { created_at: Date.parse(at) + 1000 },
      ).periodStart;
    const [oct, nov, dec] = ["2026-10-05", "2026-11-05", "2026-12-05"].map(
      (d) => `${d}T10:00:00.000Z`,
    ) as [string, string, string];
    expect(failed(oct, nov, "2026-11-05T10:01:00.000Z")).toBe(nov);
    expect(failed(nov, dec, "2026-11-05T10:01:00.000Z")).toBe(nov);
    expect(parsed("refund.created").periodStart).toMatch(/^2024-10-12T/);
    expect(parsed("subscription.paused").periodStart).toBeNull();
  });

  it("الردّ والمنازعة يحملان معرّفهما: به لا بمعرّف الحدث يُعرف المكرّر", () => {
    expect(parsed("refund.created").providerRefundId).toBe(documented["refund.created"].object.id);
    expect(parsed("dispute.created").providerRefundId).toBe(
      documented["dispute.created"].object.id,
    );
    expect(parsed("subscription.paid").providerRefundId).toBeNull();
  });

  it("ردٌّ بعملة الدافع يُقاس بحصّته من المدفوع ويُكتب بعملة الدفعة", () => {
    const refund = (cents: number, currency: string, paid: object, order: object = {}) => {
      const o = documented["refund.created"].object;
      return altered("refund.created", {
        refund_amount: cents,
        refund_currency: currency,
        transaction: { ...o.transaction, refunded_amount: null, ...paid },
        order: { ...o.order, amount: 5000, currency: "USD", ...order },
      });
    };
    const pln = { amount: 18985, amount_paid: 18985, currency: "PLN" };
    expect(refund(6000, "PLN", pln)).toMatchObject({
      refundedAmount: 15.8,
      refundedCurrency: "USD",
    });
    // كامل: لا يُعدّ جزئيّاً لأن الرقم أصغر، ولا يضيع فرق التقريب في آخر الردود.
    const gbp = { amount: 3950, amount_paid: 3950, currency: "GBP" };
    expect(refund(3950, "GBP", gbp)).toMatchObject({ refundedAmount: 50, refundedCurrency: "USD" });
    expect(refund(1000, "GBP", { ...gbp, refunded_amount: 3950 }).refundedAmount).toBe(50);
    // المدفوع بعملته على الطلب حين تأتي المعاملة بعملة المنتج.
    expect(
      refund(
        6000,
        "PLN",
        { amount: 5000, amount_paid: 5000, currency: "USD" },
        { fx_currency: "PLN", fx_amount_paid: 18985 },
      ),
    ).toMatchObject({ refundedAmount: 15.8, refundedCurrency: "USD" });
    // لا يُحسب: يبقى بعملته لتراجعه الإدارة، ولا يُكتب بعملةٍ ليست له.
    for (const paid of [
      { ...pln, amount_paid: null },
      { ...pln, currency: "EUR" },
    ]) {
      expect(refund(6000, "PLN", paid)).toMatchObject({
        refundedAmount: 60,
        refundedCurrency: "PLN",
      });
    }
    expect(refund(6000, "USD", { amount: 5000, amount_paid: 6050, currency: "USD" })).toMatchObject(
      { refundedAmount: 60, refundedCurrency: "USD" },
    );
  });

  it("تجديدٌ خُصم بعملة الدافع يُقيَّد بسعر المنتج، ويُذكر ما خُصم", () => {
    const paid = documented["subscription.paid"].object;
    const last_transaction = {
      ...paid.last_transaction,
      amount: 18985,
      amount_paid: 18985,
      currency: "PLN",
    };
    const product = { ...paid.product, price: 100, currency: "USD" };
    const items = [{ ...paid.items[0], units: 50 }];
    expect(altered("subscription.paid", { last_transaction, product, items })).toMatchObject({
      amount: 50,
      currency: "USD",
      payerAmount: 189.85,
      payerCurrency: "PLN",
    });
    // بلا سعرٍ أو وحدات لا تخمين: الرقم كما وصل، والقاعدة ترفعه.
    expect(altered("subscription.paid", { last_transaction, product, items: [] })).toMatchObject({
      amount: 189.85,
      currency: "PLN",
    });
    expect(parsed("subscription.paid").payerCurrency ?? null).toBeNull();
  });

  it("إلغاء Creem من صفحته يصل بلا مرجع كفالة: الحدث يُقرأ والاشتراك يبقى مرجعه", () => {
    const event = parsed("subscription.active");
    expect(event.sponsorshipId).toBeNull();
    expect(event.guestSupportId).toBeNull();
    expect(event.providerSubscriptionId).toBe("sub_21lfZb67szyvMiXnm6SVi0");
  });

  it("يقرأ دعم الضيف وبريد الدافع من المزوّد", () => {
    const event = creemProvider.parseEvent(
      JSON.stringify({
        id: "evt_guest_1",
        eventType: "checkout.completed",
        object: {
          id: "ch_g",
          customer: { id: "cus_1", email: " Payer@Example.TEST " },
          order: { id: "ord_g", amount: 2500, currency: "USD" },
          metadata: { guest_support_id: "g-1", kind: "guest" },
        },
      }),
    );
    expect(event.sponsorshipId).toBeNull();
    expect(event.guestSupportId).toBe("g-1");
    expect(event.payerEmail).toBe("payer@example.test");
    expect(event.providerCustomerId).toBe("cus_1");
  });

  it("حمولةٌ مُحي منها الدافع (payment_events_forget) تُقرأ كما كانت إلا هويّته", () => {
    for (const type of Object.keys(documented) as (keyof typeof documented)[]) {
      const wiped = JSON.parse(JSON.stringify(documented[type]), (key, value) =>
        key === "customer" || key === "custom_fields" ? undefined : value,
      ) as object;
      const after = creemProvider.parseEvent(JSON.stringify({ ...wiped, payer_erased: true }));
      expect(after, type).toEqual({
        ...parsed(type),
        payerEmail: null,
        providerCustomerId: null,
        payerErased: true,
      });
    }
  });

  it("مرجع ضيفٍ بلا kind لا يُعدّ ضيفاً", () => {
    const event = creemProvider.parseEvent(
      JSON.stringify({
        id: "evt_x",
        eventType: "checkout.completed",
        object: { id: "ch_x", metadata: { guest_support_id: "g-1" } },
      }),
    );
    expect(event.guestSupportId).toBeNull();
  });

  // Creem يرسل أنواعاً أكثر مما يلزمنا؛ ما لا فعل له عندنا يجب ألّا يُرمى به
  // استثناء، وإلا أعاد المزوّد إرساله بلا نهاية.
  it("يُرجع unknown لنوع لا فعل له بدل أن يفشل", () => {
    const event = creemProvider.parseEvent(
      JSON.stringify({ id: "evt_x", eventType: "subscription.trialing", object: {} }),
    );
    expect(event.kind).toBe("unknown");
    expect(event.providerEventId).toBe("evt_x");
  });

  it("يميّز المنازعة عن ردّ المبلغ", () => {
    const dispute = creemProvider.parseEvent(
      JSON.stringify({ id: "e1", eventType: "dispute.created", object: {} }),
    );
    const refund = creemProvider.parseEvent(
      JSON.stringify({ id: "e2", eventType: "refund.created", object: {} }),
    );
    expect(dispute.kind).toBe("payment.disputed");
    expect(refund.kind).toBe("payment.refunded");
  });

  it("المعاملة تُقرأ معرّفاً نصّياً أو كائناً، وبلا معاملةٍ يبقى الطلب مرجعاً", () => {
    const refund = creemProvider.parseEvent(
      JSON.stringify({
        id: "e3",
        eventType: "refund.created",
        object: { id: "ref_1", transaction: { id: "tran_9", order: "ord_9" } },
      }),
    );
    const dispute = creemProvider.parseEvent(
      JSON.stringify({
        id: "e4",
        eventType: "dispute.created",
        object: { id: "dsp_1", transaction: "tran_8", order: "ord_8" },
      }),
    );
    const bare = creemProvider.parseEvent(
      JSON.stringify({
        id: "e7",
        eventType: "checkout.completed",
        object: { id: "ch_7", order: { id: "ord_7", amount: 500, currency: "USD" } },
      }),
    );
    expect(refund).toMatchObject({ providerPaymentId: "tran_9", providerPaymentAlias: "ord_9" });
    expect(dispute).toMatchObject({ providerPaymentId: "tran_8", providerPaymentAlias: "ord_8" });
    expect(bare).toMatchObject({ providerPaymentId: "ord_7", providerPaymentAlias: null });
  });

  it("الردّ يحمل مبلغه نفسه (الجزئيّ لا يُلغي)، وبلا مبلغٍ يبقى null", () => {
    const partial = creemProvider.parseEvent(
      JSON.stringify({
        id: "e5",
        eventType: "refund.created",
        object: { id: "ref_2", refund_amount: 750, transaction: { id: "ord_9", amount: 2000 } },
      }),
    );
    const bare = creemProvider.parseEvent(
      JSON.stringify({ id: "e6", eventType: "refund.created", object: { id: "ref_3" } }),
    );
    expect(partial.refundedAmount).toBe(7.5);
    expect(bare.refundedAmount).toBeNull();
  });
});

describe("createCheckout", () => {
  function stubFetch() {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url: String(url), body: JSON.parse(String(init.body)) });
        return new Response(JSON.stringify({ id: "ch_1", checkout_url: "https://pay/x" }), {
          status: 200,
        });
      }),
    );
    return calls;
  }

  const base = {
    sponsorshipId: "sp-1",
    idempotencyKey: "idem-1",
    description: "كفالة",
    returnUrl: "https://app/ok",
    cancelUrl: "https://app/no",
    currency: "USD",
  };

  // القيد المحوري: المبلغ المتكرّر يُمرَّر كعدد وحدات لا كسعر، لأن
  // custom_price لا يعمل مع المنتجات المتكرّرة.
  it("الكفالة الشهرية تُمرَّر بالوحدات بلا custom_price", async () => {
    const calls = stubFetch();
    await creemProvider.createCheckout({ ...base, amount: 80, recurring: true });

    expect(calls[0]!.url).toBe("https://test-api.creem.io/v1/checkouts");
    expect(calls[0]!.body["product_id"]).toBe("prod_monthly");
    expect(calls[0]!.body["units"]).toBe(80);
    expect(calls[0]!.body).not.toHaveProperty("custom_price");
    expect(calls[0]!.body["metadata"]).toEqual({ sponsorship_id: "sp-1" });
  });

  it("بريد الحساب المؤكَّد يملأ نموذج المزوّد، وبلا بريدٍ لا يُرسل حقله", async () => {
    const calls = stubFetch();
    const req = { ...base, amount: 50, recurring: true };
    await creemProvider.createCheckout({ ...req, customerEmail: "a@example.test" });
    await creemProvider.createCheckout(req);
    expect(calls[0]!.body["customer"]).toEqual({ email: "a@example.test" });
    expect(calls[1]!.body).not.toHaveProperty("customer");
  });

  it("دعم الضيف يحمل مرجعه ونوعه في metadata لا كفالة", async () => {
    const calls = stubFetch();
    await creemProvider.createCheckout({
      ...base,
      sponsorshipId: undefined,
      guestSupportId: "g-1",
      amount: 25,
      recurring: false,
    });
    expect(calls[0]!.body["metadata"]).toEqual({ guest_support_id: "g-1", kind: "guest" });
  });

  it("الدفعة الواحدة تستعمل custom_price بالسنتات", async () => {
    const calls = stubFetch();
    await creemProvider.createCheckout({ ...base, amount: 80, recurring: false });

    expect(calls[0]!.body["product_id"]).toBe("prod_onetime");
    expect(calls[0]!.body["custom_price"]).toBe(8000);
    expect(calls[0]!.body["units"]).toBe(1);
  });

  // مفتاح الاختبار على نطاق الإنتاج يُرفض من المزوّد، فالاشتقاق من
  // المفتاح يمنع تناقضاً لا يظهر إلا عند أول دفعة حقيقية.
  it("يشتقّ نطاق الإنتاج من مفتاح الإنتاج", async () => {
    process.env["CREEM_API_KEY"] = "creem_live_key";
    const calls = stubFetch();
    await creemProvider.createCheckout({ ...base, amount: 25, recurring: true });
    expect(calls[0]!.url).toBe("https://api.creem.io/v1/checkouts");
  });

  // APP-04: منتجٌ بدولار واحد يحصّل 40 دولاراً لكفالةٍ بـ40 يورو.
  it("يرفض عملةً لا منتج لها بدل تحصيلها بعملةٍ أخرى", async () => {
    const calls = stubFetch();
    await expect(
      creemProvider.createCheckout({ ...base, currency: "EUR", amount: 40, recurring: true }),
    ).rejects.toBeInstanceOf(CurrencyNotSupportedError);
    expect(calls).toHaveLength(0);
  });

  it("يختار منتج العملة حين يُضبط", async () => {
    process.env["CREEM_PRODUCT_MONTHLY_EUR"] = "prod_monthly_eur";
    try {
      const calls = stubFetch();
      await creemProvider.createCheckout({ ...base, currency: "EUR", amount: 40, recurring: true });
      expect(calls[0]!.body["product_id"]).toBe("prod_monthly_eur");
      expect(calls[0]!.body["units"]).toBe(40);
    } finally {
      delete process.env["CREEM_PRODUCT_MONTHLY_EUR"];
    }
  });

  it("المنتج العامّ بعملته المعلنة", async () => {
    process.env["CREEM_PRODUCT_CURRENCY"] = "EUR";
    try {
      const calls = stubFetch();
      await creemProvider.createCheckout({ ...base, currency: "eur", amount: 40, recurring: true });
      expect(calls[0]!.body["product_id"]).toBe("prod_monthly");
      await expect(
        creemProvider.createCheckout({ ...base, currency: "USD", amount: 40, recurring: true }),
      ).rejects.toBeInstanceOf(CurrencyNotSupportedError);
    } finally {
      delete process.env["CREEM_PRODUCT_CURRENCY"];
    }
  });

  it("يُعلن العملات التي يحصّل بها قبل أن تُعرض على الكافل", () => {
    // المنتج العامّ بالدولار (الافتراض)، ولا منتج باليورو.
    expect(creemProvider.supportsCurrency?.("USD", true)).toBe(true);
    expect(creemProvider.supportsCurrency?.("usd", false)).toBe(true);
    expect(creemProvider.supportsCurrency?.("EUR", true)).toBe(false);
    process.env["CREEM_PRODUCT_MONTHLY_EUR"] = "prod_monthly_eur";
    try {
      expect(creemProvider.supportsCurrency?.("EUR", true)).toBe(true);
      // منتج الدفعة الواحدة باليورو لم يُضبط.
      expect(creemProvider.supportsCurrency?.("EUR", false)).toBe(false);
    } finally {
      delete process.env["CREEM_PRODUCT_MONTHLY_EUR"];
    }
  });

  it("لا يدوّر مبلغاً شهرياً كسرياً صامتاً", async () => {
    stubFetch();
    await expect(
      creemProvider.createCheckout({ ...base, amount: 40.5, recurring: true }),
    ).rejects.toThrow();
  });

  it("يرفض مبلغاً دون الحدّ الأدنى بدل إرساله للمزوّد", async () => {
    stubFetch();
    await expect(
      creemProvider.createCheckout({ ...base, amount: 0.4, recurring: true }),
    ).rejects.toThrow();
  });
});

describe("cancelSubscription", () => {
  function stubCancel(status = 200, text = "{}") {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url: String(url), body: JSON.parse(String(init.body)) });
        return new Response(text, { status });
      }),
    );
    return calls;
  }

  // APP-02: إلغاء الكافل نافذٌ آخر الدورة المدفوعة، لا فوراً.
  it("الإلغاء المجدول يُرسل mode=scheduled", async () => {
    const calls = stubCancel();
    await creemProvider.cancelSubscription("sub_1", "scheduled");
    expect(calls[0]!.url).toBe("https://test-api.creem.io/v1/subscriptions/sub_1/cancel");
    expect(calls[0]!.body).toEqual({ mode: "scheduled" });
  });

  it("الافتراض فوريّ (خروج الطفل)", async () => {
    const calls = stubCancel();
    await creemProvider.cancelSubscription("sub_2");
    expect(calls[0]!.body).toEqual({ mode: "immediate" });
  });

  it("اشتراكٌ مُلغى سلفاً نجاح", async () => {
    stubCancel(400, '{"message":"Subscription already canceled"}');
    await expect(creemProvider.cancelSubscription("sub_3")).resolves.toBeUndefined();
  });

  it("خطأ المزوّد الآخر يُرفع ليُعاد لاحقاً", async () => {
    stubCancel(503, "unavailable");
    await expect(creemProvider.cancelSubscription("sub_4")).rejects.toThrow(/503/);
  });
});

describe("صفحة البطاقة والإيقاف", () => {
  function stub(answer: unknown, status = 200) {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({
          url: String(url),
          method: String(init.method),
          body: init.body ? JSON.parse(String(init.body)) : null,
        });
        return new Response(JSON.stringify(answer), { status });
      }),
    );
    return calls;
  }
  const ask = () =>
    creemProvider.billingPortalLink!({ customerId: "cust_1", subscriptionId: "sub_1" });

  it("يطلب رابط اشتراكٍ بعينه ويعيده", async () => {
    const calls = stub({
      customer_portal_link: "https://creem.io/my-orders/login/abc",
      expires_at: "2026-12-30T00:00:00.000Z",
    });
    await expect(ask()).resolves.toEqual({ url: "https://creem.io/my-orders/login/abc" });
    expect(calls).toEqual([
      {
        url: "https://test-api.creem.io/v1/customers/billing",
        method: "POST",
        body: { customer_id: "cust_1", subscription_id: "sub_1" },
      },
    ]);
  });

  it("رابطٌ على نطاقٍ آخر أو بلا تشفير يُرفض، ولا يُذكر في الخطأ", async () => {
    for (const link of [
      "https://creem.io.evil.test/x",
      "https://evilcreem.io/x",
      "http://creem.io/x",
      "https://user:pw@creem.io/x",
      "javascript:alert(1)",
      "",
      null,
    ]) {
      stub({ customer_portal_link: link });
      const error = await ask().then(
        () => null,
        (e: Error) => e,
      );
      expect(error, String(link)).toBeInstanceOf(Error);
      if (link) expect(error!.message).not.toContain(link);
    }
    stub({ customer_portal_link: "https://www.creem.io/portal/x" });
    await expect(ask()).resolves.toEqual({ url: "https://www.creem.io/portal/x" });
  });

  it("حال الاشتراك من المزوّد: العميل والموعد التالي", async () => {
    const calls = stub(documented["subscription.paid"].object);
    await expect(creemProvider.subscriptionSnapshot!("sub_1")).resolves.toEqual({
      status: "active",
      customerId: "cust_1OcIK1GEuVvXZwD19tjq2z",
      customerEmail: documented["subscription.paid"].object.customer.email.toLowerCase(),
      nextChargeAt: "2024-11-12T11:58:38.000Z",
    });
    expect(calls[0]).toMatchObject({
      url: "https://test-api.creem.io/v1/subscriptions?subscription_id=sub_1",
      method: "GET",
    });
  });

  it("الإيقاف والاستئناف بلا إلغاء، وخطأ المزوّد يُرفع", async () => {
    const calls = stub({});
    await creemProvider.pauseSubscription!("sub_1");
    await creemProvider.resumeSubscription!("sub_1");
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST https://test-api.creem.io/v1/subscriptions/sub_1/pause",
      "POST https://test-api.creem.io/v1/subscriptions/sub_1/resume",
    ]);
    stub({ message: "down" }, 503);
    await expect(creemProvider.pauseSubscription!("sub_1")).rejects.toThrow(/503/);
    await expect(creemProvider.resumeSubscription!("sub_1")).rejects.toThrow(/503/);
  });
});

describe("isConfigured", () => {
  it("يشترط المفتاح والسرّ والمنتج المتكرّر", () => {
    expect(creemProvider.isConfigured()).toBe(true);
    delete process.env["CREEM_PRODUCT_MONTHLY"];
    expect(creemProvider.isConfigured()).toBe(false);
  });
});
