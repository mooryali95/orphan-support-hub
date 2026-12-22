import { describe, expect, it, vi } from "vitest";

import {
  processGuestSubscriptionStops,
  processProviderCancellations,
  runChargePauses,
  runMoneyReconcile,
  type ReconcileDb,
} from "./reconcile";
import type { PaymentProvider } from "./types";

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

describe("إيقاف الخصم لدى المزوّد", () => {
  const rows = [
    { stop_id: "t1", provider: "creem", provider_subscription_id: "sub_1" },
    { stop_id: "t2", provider: "creem", provider_subscription_id: "sub_2" },
    { stop_id: "t3", provider: "other", provider_subscription_id: "sub_3" },
  ];
  const pauseDb = (fail?: string) => {
    const calls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
    const d: ReconcileDb = {
      rpc: async (fn, args) => {
        calls.push({ fn, ...(args ? { args } : {}) });
        if (fn === fail) return { data: null, error: { message: "boom" } };
        if (fn === "charge_pauses_due") return { data: rows, error: null };
        if (fn === "apply_due_sponsorship_transitions")
          return { data: { cancelled: 0, resumed: 0 }, error: null };
        return { data: fn === "provider_cancellations_due" ? [] : 0, error: null };
      },
    };
    const marks = () => calls.filter((c) => c.fn === "mark_charge_pause_result").map((c) => c.args);
    return { d, calls, marks };
  };

  it("يوقف كلّ اشتراكٍ مرّة، ورفضُ واحدٍ لا يوقف غيره، ولا يلمس مزوّداً آخر ولا يلغي شيئاً", async () => {
    const { p, cancel } = provider();
    const pause = vi.fn(async (_id: string) => {});
    pause.mockRejectedValueOnce(new Error("Creem 503"));
    const { d, marks } = pauseDb();
    const r = await runChargePauses(d, { ...p, pauseSubscription: pause });
    expect(pause.mock.calls.map((c) => c[0])).toEqual(["sub_1", "sub_2"]);
    expect(marks()).toEqual([
      { _stop: "t1", _action: "pause", _result: "error", _error: "Creem 503" },
      { _stop: "t2", _action: "pause", _result: "ok", _error: null },
    ]);
    expect(cancel).not.toHaveBeenCalled();
    expect(r).toEqual({ done: 1, failed: 1, skipped: 1 });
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
    expect(r).toEqual({ done: 0, failed: 2, skipped: 1 });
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
    expect(r.chargePauses).toEqual({ done: 0, failed: 2, skipped: 1 });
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
      "apply_due_sponsorship_transitions",
      "expire_stale_checkouts",
      "expire_guest_checkouts",
      "transfer_charge_stop_tick",
      "charge_pauses_due",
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
    ]);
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
        if (fn === "transfer_unbatched_alerts_tick" || fn === "transfer_notes_sweep")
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
