import { describe, expect, it, vi } from "vitest";

import {
  processGuestSubscriptionStops,
  processProviderCancellations,
  replayPaymentEvents,
  runChargePauses,
  runMoneyReconcile,
  type ReconcileDb,
} from "./reconcile";
import type { PaymentEvent, PaymentProvider } from "./types";

function provider(id = "creem") {
  const cancel = vi.fn(async (_id: string, _mode?: string) => {});
  return {
    cancel,
    p: {
      id,
      isConfigured: () => true,
      supportsRecurring: () => true,
      createCheckout: async () => ({ providerCheckoutId: "", checkoutUrl: "" }),
      verifyWebhook: () => true,
      parseEvent: () => {
        throw new Error("no");
      },
      cancelSubscription: cancel,
    } satisfies PaymentProvider,
  };
}

function db(due: unknown[], fail?: string) {
  const calls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
  const d: ReconcileDb = {
    rpc: async (fn, args) => {
      calls.push({ fn, ...(args ? { args } : {}) });
      if (fn === fail) return { data: null, error: { message: "boom" } };
      if (fn === "provider_cancellations_due") return { data: due, error: null };
      if (fn === "apply_due_sponsorship_transitions")
        return { data: { cancelled: 1, resumed: 0 }, error: null };
      return { data: 0, error: null };
    },
  };
  return { d, calls };
}

describe("إيقاف اشتراك الضيف قبل التحصيل الثاني", () => {
  it("يلغي فوراً ويسجّل النتيجة، ولا يلمس اشتراك مزوّدٍ آخر", async () => {
    const { p, cancel } = provider();
    const calls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
    const d: ReconcileDb = {
      rpc: async (fn, args) => {
        calls.push({ fn, ...(args ? { args } : {}) });
        if (fn === "guest_subscription_stops_due")
          return {
            data: [
              { guest_support_id: "g1", provider: "creem", provider_subscription_id: "sub_1" },
              { guest_support_id: "g2", provider: "other", provider_subscription_id: "sub_2" },
            ],
            error: null,
          };
        return { data: null, error: null };
      },
    };
    const r = await processGuestSubscriptionStops(d, p);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith("sub_1", "immediate");
    expect(r).toEqual({ done: 1, failed: 0, skipped: 1 });
    expect(calls.filter((c) => c.fn === "mark_guest_subscription_stop")).toEqual([
      { fn: "mark_guest_subscription_stop", args: { _guest: "g1", _ok: true, _error: null } },
    ]);
  });
});

describe("حدثٌ سُجّل ولم يُطبَّق", () => {
  const charge = {
    kind: "subscription.charged",
    sponsorshipId: "s1",
    guestSupportId: null,
    providerCheckoutId: null,
    providerPaymentId: "tx_1",
    providerSubscriptionId: null,
    amount: 50,
    currency: "USD",
    failureReason: null,
    occurredAt: null,
  };
  const waiting = [
    { id: "e1", provider: "creem", payload: charge, received_at: "2026-12-01T10:00:00Z" },
    { id: "e2", provider: "other", payload: charge, received_at: "2026-12-01T11:00:00Z" },
    {
      id: "e3",
      provider: "creem",
      payload: { ...charge, sponsorshipId: null, providerPaymentId: "tx_3" },
      received_at: "2026-12-01T12:00:00Z",
    },
    { id: "e4", provider: "creem", payload: "ليس حدثاً", received_at: "2026-12-01T13:00:00Z" },
  ];
  const reader = () => ({
    ...provider().p,
    parseEvent: (raw: string) => {
      const e = JSON.parse(raw) as typeof charge | string;
      if (typeof e === "string") throw new Error("لا يُفهم");
      return { ...e, providerEventId: "ev" } as PaymentEvent;
    },
  });
  const eventsDb = (
    fail?: string,
    rows: unknown[] = waiting,
    refuse: (fn: string, args: Record<string, unknown>) => boolean = () => false,
  ) => {
    const calls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
    const d: ReconcileDb = {
      rpc: async (fn, args) => {
        calls.push({ fn, ...(args ? { args } : {}) });
        if (fn === fail || refuse(fn, args ?? {}))
          return { data: null, error: { message: "boom" } };
        if (fn === "payment_events_waiting") return { data: rows, error: null };
        if (fn === "apply_due_sponsorship_transitions")
          return { data: { cancelled: 0, resumed: 0 }, error: null };
        return { data: null, error: null };
      },
    };
    const marks = () => calls.filter((c) => c.fn === "payment_event_replayed").map((c) => c.args);
    return { d, calls, marks };
  };

  it("يُطبَّق من حمولته بالمعالج نفسه وبوقت وصوله، وفشلُ واحدٍ لا يوقف غيره", async () => {
    const { d, calls, marks } = eventsDb();
    expect(await replayPaymentEvents(d, reader())).toEqual({ applied: 1, failed: 3 });
    const recorded = calls.filter((c) => c.fn === "record_provider_charge").map((c) => c.args);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ _sponsorship: "s1", _paid_at: "2026-12-01T10:00:00Z" });
    const money = { _amount: 50, _currency: "USD" };
    expect(marks()).toEqual([
      { _event: "e1", _error: null, ...money, _payment_ref: "tx_1" },
      {
        _event: "e2",
        _error: "المزوّد other غير مضبوط الآن",
        _amount: null,
        _currency: null,
        _payment_ref: null,
      },
      { _event: "e3", _error: "الحدث بلا مرجع كفالة", ...money, _payment_ref: "tx_3" },
      { _event: "e4", _error: "لا يُفهم", _amount: null, _currency: null, _payment_ref: null },
    ]);
  });

  const row = (id: string, event: Record<string, unknown>) => ({
    id,
    provider: "creem",
    payload: { ...charge, ...event },
    received_at: "2026-12-01T10:00:00Z",
  });

  it("ما لا يُكتب خبرُه يخسر نفسه وحده، وما بعده يُطبَّق في الدور نفسه", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const rows = [
      row("huge", { sponsorshipId: null, amount: 1e14 }),
      row("lost", { sponsorshipId: null, providerPaymentId: "tx_lost" }),
      row("next", { sponsorshipId: "s2", providerPaymentId: "tx_next" }),
    ];
    const { d, calls, marks } = eventsDb(
      undefined,
      rows,
      (fn, a) =>
        fn === "payment_event_replayed" && (a["_amount"] === 1e14 || a["_event"] === "lost"),
    );
    expect(await replayPaymentEvents(d, reader())).toEqual({ applied: 1, failed: 2 });
    // مبلغٌ لا يسعه العمود: يُكتب خبرُه بلا مبلغ.
    expect(marks().filter((m) => m!["_event"] === "huge")).toMatchObject([
      { _amount: 1e14, _payment_ref: "tx_1" },
      { _amount: null, _currency: null, _error: "الحدث بلا مرجع كفالة", _payment_ref: "tx_1" },
    ]);
    expect(calls.filter((c) => c.fn === "record_provider_charge")).toMatchObject([
      { args: { _sponsorship: "s2" } },
    ]);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("ردٌّ بلا اسم صاحبه يُعاد قبل خصمه: صاحبُه صاحب الخصم الذي ينتظر معه", async () => {
    const back = { kind: "payment.refunded", sponsorshipId: null, refundedAmount: 50 };
    const rows = [
      row("r1", { ...back, providerPaymentId: "ord_9" }),
      row("r2", { ...back, providerPaymentId: "tx_g" }),
      row("r3", { ...back, providerPaymentId: "tx_nobody" }),
      row("c1", { providerPaymentId: "tx_9", providerPaymentAlias: "ord_9" }),
      row("c2", {
        kind: "payment.succeeded",
        sponsorshipId: null,
        guestSupportId: "g1",
        providerPaymentId: "tx_g",
        payerEmail: "payer@example.test",
      }),
    ];
    const { d, calls } = eventsDb(undefined, rows);
    expect(await replayPaymentEvents(d, reader())).toEqual({ applied: 4, failed: 1 });
    const names = calls.map((c) => c.fn);
    expect(calls.find((c) => c.fn === "mark_provider_payment")!.args).toMatchObject({
      _sponsorship: "s1",
      _status: "refunded",
      _amount: 50,
    });
    expect(calls.find((c) => c.fn === "mark_guest_payment")!.args).toMatchObject({ _guest: "g1" });
    expect(names.indexOf("mark_provider_payment")).toBeLessThan(
      names.indexOf("record_provider_charge"),
    );
  });

  it("قبل كلّ ما يعدّ الدفعات في الدور، وتعذّرُ طابوره لا يوقف مطابقة المال", async () => {
    const { d, calls } = eventsDb();
    await runMoneyReconcile(d, reader());
    const names = calls.map((c) => c.fn);
    expect(names[0]).toBe("payment_events_waiting");
    expect(names.lastIndexOf("payment_event_replayed")).toBeLessThan(
      names.indexOf("apply_due_sponsorship_transitions"),
    );
    const broken = eventsDb("payment_events_waiting");
    const r = await runMoneyReconcile(broken.d, reader());
    expect(r.events).toEqual({ error: "payment_events_waiting: boom" });
    expect(broken.calls.map((c) => c.fn)).toContain("expire_stale_checkouts");
  });
});

describe("إيقاف الخصم لدى المزوّد", () => {
  const row = (n: number, action = "pause", of = "creem") => ({
    stop_id: `t${n}`,
    provider: of,
    provider_subscription_id: `sub_${n}`,
    action,
  });
  const three = [row(1), row(2), row(3, "pause", "other")];
  const pauseDb = (fail?: string, rows = three) => {
    const calls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
    const d: ReconcileDb = {
      rpc: async (fn, args) => {
        calls.push({ fn, ...(args ? { args } : {}) });
        if (fn === fail) return { data: null, error: { message: "boom" } };
        if (fn === "charge_pauses_due") {
          const skip = args!["_skip"] as string[];
          return {
            data: rows.filter((r) => !skip.includes(r.stop_id)).slice(0, args!["_limit"] as number),
            error: null,
          };
        }
        if (fn === "apply_due_sponsorship_transitions")
          return { data: { cancelled: 0, resumed: 0 }, error: null };
        return { data: fn === "provider_cancellations_due" ? [] : 0, error: null };
      },
    };
    const marks = () => calls.filter((c) => c.fn === "mark_charge_pause_result").map((c) => c.args);
    return { d, calls, marks };
  };

  const says = (status: string) => async () => ({
    status,
    customerId: null,
    customerEmail: null,
    nextChargeAt: null,
  });

  it("يوقف كلّ اشتراكٍ مرّة، ورفضُ واحدٍ لا يوقف غيره، ولا يلمس مزوّداً آخر ولا يلغي شيئاً", async () => {
    const { p, cancel } = provider();
    const pause = vi.fn(async (_id: string) => {});
    pause.mockRejectedValueOnce(new Error("Creem 503"));
    const { d, marks } = pauseDb();
    const r = await runChargePauses(d, {
      ...p,
      pauseSubscription: pause,
      subscriptionSnapshot: says("active"),
    });
    expect(pause.mock.calls.map((c) => c[0])).toEqual(["sub_1", "sub_2"]);
    expect(marks()).toEqual([
      { _stop: "t1", _action: "pause", _result: "error", _error: "Creem 503" },
      { _stop: "t2", _action: "pause", _result: "ok", _error: null },
      // بطاقتُه ما زالت تُخصم لدى مزوّدٍ لا نملك مفتاحه الآن: يعرف به مدير.
      {
        _stop: "t3",
        _action: "pause",
        _result: "unsupported",
        _error: "المزوّد other غير مضبوط الآن",
      },
    ]);
    expect(cancel).not.toHaveBeenCalled();
    expect(r).toEqual({ done: 1, failed: 2 });
  });

  it("طلبٌ نُفّذ وضاع جوابه ليس رفضاً: تُقرأ حال الاشتراك", async () => {
    const { p } = provider();
    const { d, marks } = pauseDb(undefined, [row(1)]);
    await runChargePauses(d, {
      ...p,
      pauseSubscription: async () => {
        throw new Error("timeout");
      },
      subscriptionSnapshot: says("paused"),
    });
    expect(marks()).toEqual([{ _stop: "t1", _action: "pause", _result: "ok", _error: null }]);
  });

  it("سؤالٌ عن طلبٍ سابق لا يطلب شيئاً: يُسجَّل ما يقوله المزوّد، وما لا يُقرأ يبقى مجهولاً", async () => {
    const { p } = provider();
    const ask = vi.fn(async () => {});
    const run = async (action: string, status: string | null, of = "creem") => {
      const { d, marks } = pauseDb(undefined, [row(1, action, of)]);
      await runChargePauses(d, {
        ...p,
        pauseSubscription: ask,
        resumeSubscription: ask,
        subscriptionSnapshot: status
          ? says(status)
          : async () => {
              throw new Error("HTTP 503");
            },
      });
      const { _action, _result } = marks()[0] as { _action: string; _result: string };
      return `${_action} ${_result}`;
    };
    expect(await run("check_pause", "paused")).toBe("pause ok");
    expect(await run("check_pause", "active")).toBe("pause unchanged");
    expect(await run("check_pause", null)).toBe("pause error");
    expect(await run("check_resume", "active")).toBe("resume ok");
    expect(await run("check_resume", "past_due")).toBe("resume ok");
    expect(await run("check_resume", "paused")).toBe("resume unchanged");
    expect(await run("check_resume", "canceled")).toBe("resume unchanged");
    expect(await run("check_resume", null)).toBe("resume error");
    // «لا يعرفه المزوّد» تُغلق الصفّ: لا تُقال عمّا لا نستطيع قراءته الآن.
    expect(await run("check_pause", "paused", "other")).toBe("pause error");
    expect(ask).not.toHaveBeenCalled();
  });

  it("دفعاتٌ متتابعة في الدور الواحد، ولا يُسأل عن صفٍّ مرّتين، ولا يطول الدور", async () => {
    const { p } = provider();
    const many = Array.from({ length: 320 }, (_, i) => row(i));
    const pause = vi.fn(async (_id: string) => {});
    const { d, calls } = pauseDb(undefined, many);
    const r = await runChargePauses(d, { ...p, pauseSubscription: pause });
    expect(r).toEqual({ done: 200, failed: 0 });
    expect(new Set(pause.mock.calls.map((c) => c[0])).size).toBe(200);
    expect(calls.filter((c) => c.fn === "charge_pauses_due")).toHaveLength(4);

    vi.useFakeTimers();
    try {
      const slow = vi.fn(async () => void vi.advanceTimersByTime(500));
      const again = await runChargePauses(pauseDb(undefined, many).d, {
        ...p,
        pauseSubscription: slow,
      });
      expect(again.done).toBe(50);
    } finally {
      vi.useRealTimers();
    }
  });

  it("مزوّدٌ لا يعرف الإيقاف يصل الإدارة، ولا يُلغى اشتراكه", async () => {
    const { p, cancel } = provider();
    const { d, marks } = pauseDb();
    const r = await runChargePauses(d, p);
    expect(marks()[0]).toEqual({
      _stop: "t1",
      _action: "pause",
      _result: "unsupported",
      _error: null,
    });
    expect(cancel).not.toHaveBeenCalled();
    expect(r).toEqual({ done: 0, failed: 3 });
  });

  it("تعذّرُ الطابور أو دورته لا يوقف مطابقة المال", async () => {
    const { p } = provider();
    for (const fn of ["charge_pauses_due", "mark_charge_pause_result"]) {
      const { d, calls } = pauseDb(fn);
      const r = await runMoneyReconcile(d, p);
      expect(r.chargePauses).toEqual({ error: `${fn}: boom` });
      expect(calls.some((c) => c.fn === "provider_cancellations_due")).toBe(true);
    }
    const { d } = pauseDb("transfer_charge_stop_tick");
    const r = await runMoneyReconcile(d, p);
    expect(r.chargeStops).toEqual({ error: "transfer_charge_stop_tick: boom" });
    expect(r.chargePauses).toEqual({ done: 0, failed: 3 });
    // بند الشهر في نداءٍ وحده: خللُه لا يُسقط إيقافاً طُلب.
    const { d: held, marks } = pauseDb("charge_held_month_tick");
    const h = await runMoneyReconcile(held, p);
    expect(h.heldMonth).toEqual({ error: "charge_held_month_tick: boom" });
    expect(marks()).toHaveLength(3);
  });
});

describe("الإلغاء لدى المزوّد", () => {
  it("يُلغي بالوضع المطلوب ويسجّل النجاح والفشل", async () => {
    const { p, cancel } = provider();
    cancel.mockRejectedValueOnce(new Error("Creem 503"));
    const { d, calls } = db([
      {
        sponsorship_id: "a",
        provider: "creem",
        provider_subscription_id: "sub_a",
        mode: "scheduled",
      },
      {
        sponsorship_id: "b",
        provider: "creem",
        provider_subscription_id: "sub_b",
        mode: "immediate",
      },
    ]);
    const r = await processProviderCancellations(d, p);
    expect(cancel).toHaveBeenNthCalledWith(1, "sub_a", "scheduled");
    expect(cancel).toHaveBeenNthCalledWith(2, "sub_b", "immediate");
    expect(r).toEqual({ done: 1, failed: 1, skipped: 0 });
    const marks = calls.filter((c) => c.fn === "mark_provider_cancel_result");
    expect(marks[0]!.args).toMatchObject({ _sponsorship: "a", _ok: false, _error: "Creem 503" });
    expect(marks[1]!.args).toMatchObject({ _sponsorship: "b", _ok: true });
  });

  // كفالةٌ انتهت ولها اشتراكان: نتيجةُ كلٍّ منهما على ما أُلغي بعينه، لا على اشتراك الكفالة.
  it("يُلغي اشتراكي كفالةٍ واحدة، ويسمّي في كلّ نتيجةٍ ما أُلغي", async () => {
    const { p, cancel } = provider();
    cancel.mockRejectedValueOnce(new Error("Creem 503"));
    const row = { sponsorship_id: "a", provider: "creem", mode: "immediate" };
    const { d, calls } = db([
      { ...row, provider_subscription_id: "sub_second" },
      { ...row, provider_subscription_id: "sub_first", mode: "scheduled" },
    ]);
    const r = await processProviderCancellations(d, p, "a");
    expect(r).toEqual({ done: 1, failed: 1, skipped: 0 });
    expect(calls.filter((c) => c.fn === "mark_provider_cancel_result").map((c) => c.args)).toEqual([
      { _sponsorship: "a", _ok: false, _error: "Creem 503", _subscription_id: "sub_second" },
      { _sponsorship: "a", _ok: true, _error: null, _subscription_id: "sub_first" },
    ]);
  });

  it("لا يُلغي اشتراك مزوّدٍ آخر بمفتاح المزوّد الحالي", async () => {
    const { p, cancel } = provider("manual");
    const { d } = db([
      {
        sponsorship_id: "a",
        provider: "creem",
        provider_subscription_id: "sub_a",
        mode: "scheduled",
      },
    ]);
    expect(await processProviderCancellations(d, p)).toEqual({ done: 0, failed: 0, skipped: 1 });
    expect(cancel).not.toHaveBeenCalled();
  });

  it("يقتصر على كفالةٍ بعينها حين تُذكر", async () => {
    const { p, cancel } = provider();
    const { d } = db([
      {
        sponsorship_id: "a",
        provider: "creem",
        provider_subscription_id: "sub_a",
        mode: "scheduled",
      },
      {
        sponsorship_id: "b",
        provider: "creem",
        provider_subscription_id: "sub_b",
        mode: "scheduled",
      },
    ]);
    await processProviderCancellations(d, p, "b");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith("sub_b", "scheduled");
  });
});

describe("المطابقة الدورية", () => {
  it("تشغّل الانتقالات والإشعار الثاني وانقضاء الجلسات والإلغاء", async () => {
    const { p } = provider();
    const { d, calls } = db([]);
    const r = await runMoneyReconcile(d, p);
    expect(calls.map((c) => c.fn)).toEqual([
      "payment_events_waiting",
      "apply_due_sponsorship_transitions",
      "expire_stale_checkouts",
      "expire_guest_checkouts",
      "transfer_charge_stop_tick",
      "charge_pauses_due",
      "charge_held_month_tick",
      "provider_cancellations_due",
      "cc_journeys_tick",
      "guest_subscription_stops_due",
      "guest_release_lapsed_resumes",
      "cc_campaigns_tick",
      "cc_metrics_tick",
      "cc_retention_sweep",
      "child_access_log_sweep",
      "child_profile_audit_sweep",
      "delivery_overdue_alerts_tick",
      "transfer_unbatched_alerts_tick",
      "transfer_notes_sweep",
      "safeguarding_overdue_tick",
    ]);
    // سجلّ التشغيل يقرؤه كلّ مدير: لا يحمل خبراً عن بلاغ حماية، لا عدداً ولا خطأً.
    expect(JSON.stringify(r)).not.toMatch(/safeguard/i);
    expect(r.transitions.cancelled).toBe(1);
  });

  it("يحذف حسابات الضيف غير المؤكَّدة التي تختارها القاعدة، وفشل واحدٍ لا يوقف غيره", async () => {
    const { p } = provider();
    const calls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
    const d: ReconcileDb = {
      rpc: async (fn, args) => {
        calls.push({ fn, ...(args ? { args } : {}) });
        if (fn === "guest_stale_claim_users") return { data: ["u1", "u2", "u3"], error: null };
        if (fn === "apply_due_sponsorship_transitions")
          return { data: { cancelled: 0, resumed: 0 }, error: null };
        if (fn === "provider_cancellations_due") return { data: [], error: null };
        return { data: 0, error: null };
      },
    };
    const deleted: string[] = [];
    const r = await runMoneyReconcile(d, p, {
      deleteAuthUser: async (id) => {
        if (id === "u2") throw new Error("nope");
        deleted.push(id);
      },
    });
    expect(deleted).toEqual(["u1", "u3"]);
    expect(r.guestUsers).toEqual({ removed: 2, failed: 1 });
    expect(calls.find((c) => c.fn === "guest_stale_claim_users")?.args).toEqual({
      _older_than: "7 days",
      _limit: 100,
    });
  });

  it("فشل دفعة الحملات لا يوقف مطابقة المال", async () => {
    const { p } = provider();
    const d: ReconcileDb = {
      rpc: async (fn) => {
        if (fn === "cc_campaigns_tick") return { data: null, error: { message: "boom" } };
        if (fn === "apply_due_sponsorship_transitions")
          return { data: { cancelled: 0, resumed: 0 }, error: null };
        if (fn === "provider_cancellations_due") return { data: [], error: null };
        return { data: 0, error: null };
      },
    };
    const r = await runMoneyReconcile(d, p);
    expect(r.campaigns).toEqual({ error: "cc_campaigns_tick: boom" });
  });

  it("فشل المقاييس أو كنس الاحتفاظ لا يوقف مطابقة المال", async () => {
    const { p } = provider();
    const d: ReconcileDb = {
      rpc: async (fn) => {
        if (fn === "cc_metrics_tick" || fn === "cc_retention_sweep")
          return { data: null, error: { message: "boom" } };
        if (fn === "apply_due_sponsorship_transitions")
          return { data: { cancelled: 0, resumed: 0 }, error: null };
        if (fn === "provider_cancellations_due") return { data: [], error: null };
        return { data: 0, error: null };
      },
    };
    const r = await runMoneyReconcile(d, p);
    expect(r.analytics).toEqual({ error: "cc_metrics_tick: boom" });
    expect(r.retention).toEqual({ error: "cc_retention_sweep: boom" });
    expect(r.overdueDeliveries).toEqual({ alerted: 0 });
  });

  it("فشل تنبيه الدفعات المنتظرة أو كنس نصوص الحجز لا يوقف مطابقة المال", async () => {
    const { p } = provider();
    const d: ReconcileDb = {
      rpc: async (fn) => {
        if (
          fn === "transfer_unbatched_alerts_tick" ||
          fn === "transfer_notes_sweep" ||
          fn === "safeguarding_overdue_tick"
        )
          return { data: null, error: { message: "boom" } };
        if (fn === "apply_due_sponsorship_transitions")
          return { data: { cancelled: 0, resumed: 0 }, error: null };
        if (fn === "provider_cancellations_due") return { data: [], error: null };
        return { data: 3, error: null };
      },
    };
    const r = await runMoneyReconcile(d, p);
    expect(r.unbatchedPayments).toEqual({ error: "transfer_unbatched_alerts_tick: boom" });
    expect(r.transferNotesSweep).toEqual({ error: "transfer_notes_sweep: boom" });
    expect(JSON.stringify(r)).not.toMatch(/safeguard/i);
    expect(r.overdueDeliveries).toEqual({ alerted: 3 });
  });

  it("يقرأ عدّ التذكيرات والإشعار الثاني من نداء الرحلات الواحد", async () => {
    const { p } = provider();
    const d: ReconcileDb = {
      rpc: async (fn) => {
        if (fn === "cc_journeys_tick")
          return {
            data: { reminders: 2, monthly: 1, followups: 3, reports: { sent: 4 } },
            error: null,
          };
        if (fn === "apply_due_sponsorship_transitions")
          return { data: { cancelled: 0, resumed: 0 }, error: null };
        if (fn === "provider_cancellations_due") return { data: [], error: null };
        return { data: 0, error: null };
      },
    };
    const r = await runMoneyReconcile(d, p);
    expect(r.guestReminders).toBe(2);
    expect(r.guestMonthlyReminders).toBe(1);
    expect(r.followups).toBe(3);
    expect(r.journeyReports).toEqual({ sent: 4 });
  });

  it("بلا دالّة حذفٍ لا يُسأل عن الحسابات أصلاً", async () => {
    const { p } = provider();
    const { d, calls } = db([]);
    const r = await runMoneyReconcile(d, p);
    expect(calls.some((c) => c.fn === "guest_stale_claim_users")).toBe(false);
    expect(r.guestUsers).toEqual({ removed: 0, failed: 0 });
  });

  it("خطأ القاعدة يُرفع ولا يُبتلع", async () => {
    const { p } = provider();
    const { d } = db([], "cc_journeys_tick");
    await expect(runMoneyReconcile(d, p)).rejects.toThrow(/boom/);
  });
});
