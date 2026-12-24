import type { PaymentEvent, PaymentProvider } from "./types";

/**
 * معالجة webhook المزوّد — مفصولةٌ عن المسار لتُختبر بقاعدةٍ مزيّفة.
 *
 * ثلاثة عقود (APP-03 / ARC-03):
 *   1. كل كتابةٍ يُفحص خطؤها. supabase-js لا يرمي، فخطأٌ مُهمَل كان يُعلَّم
 *      «عولج» ويُرجع 200 فلا يعيد المزوّد الإرسال، وتضيع الدفعة.
 *   2. الحدث لا يُعلَّم معالَجاً إلا بعد نجاح تطبيقه؛ وإلا 500 فيعيد المزوّد.
 *   3. الإعادة بلا أثر: حدثٌ مسجَّل لم يُعالَج يُطبَّق من جديد، والمعالَج
 *      يُجاب بـ200. والقيد نفسه ذرّيّ في القاعدة (record_provider_charge)
 *      فتطبيقه مرّتين لا يقيّد دفعتين.
 */

type DbError = { message: string; code?: string } | null;
type DbResult<T = unknown> = { data: T | null; error: DbError };

/** ما تحتاجه المعالجة من عميل Supabase — بلا أنواع القاعدة المولَّدة. */
export type WebhookDb = {
  from(table: "payment_events"): {
    insert(row: Record<string, unknown>): {
      select(cols: string): { single(): PromiseLike<DbResult<{ id: string }>> };
    };
    select(cols: string): {
      eq(
        col: string,
        value: string,
      ): {
        eq(
          col: string,
          value: string,
        ): { maybeSingle(): PromiseLike<DbResult<{ id: string; processed_at: string | null }>> };
      };
    };
    update(row: Record<string, unknown>): { eq(col: string, value: string): PromiseLike<DbResult> };
  };
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<DbResult>;
};

/** تطبيق الحدث لا يحتاج إلا دوالّ القاعدة: فتعيده المطابقة بعميلها. */
export type ApplyDb = Pick<WebhookDb, "rpc">;

export type WebhookResult = { status: number; body: string };

export class WebhookApplyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WebhookApplyError";
  }
}

function must<T>(res: DbResult<T>, what: string): T | null {
  if (res.error) throw new WebhookApplyError(`${what}: ${res.error.message}`);
  return res.data;
}

export async function handlePaymentWebhook(
  raw: string,
  headers: Headers,
  provider: PaymentProvider,
  db: WebhookDb,
): Promise<WebhookResult> {
  if (!provider.verifyWebhook(raw, headers)) {
    console.warn("[payments] رُفض webhook: توقيع غير صالح");
    return { status: 401, body: "invalid signature" };
  }

  let event: PaymentEvent;
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
    event = provider.parseEvent(raw);
  } catch (error) {
    console.error("[payments] تعذّر تفسير الحدث", error);
    return { status: 400, body: "unparseable" };
  }
  if (!event.providerEventId) return { status: 400, body: "missing event id" };

  // التسجيل أولاً: القيد الفريد على (provider, provider_event_id) يكشف الإعادة.
  let eventRowId: string;
  const stored = await db
    .from("payment_events")
    .insert({
      provider: provider.id,
      provider_event_id: event.providerEventId,
      event_type: event.kind,
      sponsorship_id: event.sponsorshipId,
      ...(event.guestSupportId ? { guest_support_id: event.guestSupportId } : {}),
      payload,
      signature_verified: true,
    })
    .select("id")
    .single();

  if (stored.error) {
    if (stored.error.code !== "23505") {
      console.error("[payments] تعذّر تسجيل الحدث", stored.error.message);
      return { status: 500, body: "storage error" };
    }
    // سُجّل سابقاً: إن عولج فالإعادة بلا أثر؛ وإلا فمحاولةٌ سابقة فشلت ويُعاد تطبيقه.
    const prior = await db
      .from("payment_events")
      .select("id, processed_at")
      .eq("provider", provider.id)
      .eq("provider_event_id", event.providerEventId)
      .maybeSingle();
    if (prior.error || !prior.data) {
      console.error("[payments] تعذّر قراءة الحدث المسجَّل", prior.error?.message);
      return { status: 500, body: "storage error" };
    }
    if (prior.data.processed_at) return { status: 200, body: "already processed" };
    eventRowId = prior.data.id;
  } else if (stored.data) {
    eventRowId = stored.data.id;
  } else {
    return { status: 500, body: "storage error" };
  }

  try {
    await applyEvent(db, event, provider);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[payments] فشل تطبيق الحدث", message);
    const marked = await db
      .from("payment_events")
      .update({ error: message.slice(0, 1000) })
      .eq("id", eventRowId);
    if (marked.error) console.error("[payments] تعذّر تسجيل الخطأ", marked.error.message);
    // 500 يدفع المزوّد لإعادة المحاولة، والحدث مسجَّلٌ بخطئه للتدقيق.
    return { status: 500, body: "apply failed" };
  }

  const done = await db
    .from("payment_events")
    .update({ processed_at: new Date().toISOString(), error: null })
    .eq("id", eventRowId);
  if (done.error) {
    // التطبيق نجح والقيد ذرّيّ: الإعادة ستُجاب «replay». فـ500 آمنٌ هنا.
    console.error("[payments] تعذّر تعليم الحدث معالَجاً", done.error.message);
    return { status: 500, body: "storage error" };
  }
  return { status: 200, body: "ok" };
}

type ChargeOutcome = {
  outcome: "recorded" | "replay" | "refused";
  reason?: string;
  cancel_subscription?: string | null;
  /** وقتُ الخصم كما قُيّد أوّل مرّة، في إعادته. */
  paid_at?: string | null;
};

const MONEY_KINDS: readonly PaymentEvent["kind"][] = [
  "payment.succeeded",
  "subscription.charged",
  "payment.refunded",
  "payment.disputed",
];

/** أوقات الحدث وحاله تُمرَّر دائماً: الأحداث تصل بغير ترتيبها، والقاعدة تحكم بالوقت. */
const at = (event: PaymentEvent) => event.occurredAt ?? new Date().toISOString();

/**
 * المرجع الذي قُيّدت به الدفعة عندنا. دفعاتٌ قديمة قُيّدت بمعرّف الطلب لا المعاملة،
 * فتُسأل القاعدة مرّةً لكلّ حدث مالٍ يحمل المعرّفين، قبل أيّ كتابة.
 */
async function withKnownRef(
  db: ApplyDb,
  event: PaymentEvent,
  provider: PaymentProvider,
): Promise<PaymentEvent> {
  if (!MONEY_KINDS.includes(event.kind)) return event;
  if (!event.providerPaymentId || !event.providerPaymentAlias) return event;
  const ref = must(
    await db.rpc("provider_payment_ref", {
      _provider: provider.id,
      _ref: event.providerPaymentId,
      _alias: event.providerPaymentAlias,
      // المرجع الثاني يُقبل للمدّة نفسها: تجديدٌ يحمل طلب الشهر الأوّل شهرٌ جديد لا إعادة.
      _period:
        event.periodStart ?? (event.kind === "subscription.charged" ? event.occurredAt : null),
    }),
    "provider_payment_ref",
  );
  return { ...event, providerPaymentId: typeof ref === "string" ? ref : event.providerPaymentId };
}

/**
 * حدثٌ بلا مرجعنا في metadata (المزوّد لا يعيدها في كلّ حدث): صاحبه يُعرف من الاشتراك
 * أو من الدفعة. وإن لم يُعرف بقي الحدث كما هو ويقرّر المنادي.
 */
async function withKnownTarget(
  db: ApplyDb,
  event: PaymentEvent,
  provider: PaymentProvider,
): Promise<PaymentEvent> {
  if (event.sponsorshipId || event.guestSupportId) return event;
  const found = must(
    await db.rpc("provider_event_target", {
      _provider: provider.id,
      _subscription_id: event.providerSubscriptionId,
      _payment_ref: event.providerPaymentId,
      _payment_alias: event.providerPaymentAlias ?? null,
    }),
    "provider_event_target",
  ) as { sponsorship_id?: string | null; guest_support_id?: string | null } | null;
  return {
    ...event,
    sponsorshipId: found?.sponsorship_id ?? null,
    guestSupportId: found?.guest_support_id ?? null,
  };
}

/** العميل وحال الاشتراك وموعد الخصم التالي: للخادم وحده، بعد أن يُقيَّد الحدث نفسه. */
async function applyBilling(
  db: ApplyDb,
  event: PaymentEvent,
  provider: PaymentProvider,
  sponsorshipId: string,
) {
  if (!event.providerSubscriptionId) return;
  if (!event.providerCustomerId && !event.providerSubscriptionStatus) return;
  must(
    await db.rpc("billing_state_apply", {
      _sponsorship: sponsorshipId,
      _provider: provider.id,
      _customer: event.providerCustomerId ?? null,
      _status: event.providerSubscriptionStatus ?? null,
      _next_charge: event.nextChargeAt ?? null,
      _at: at(event),
      _subscription_id: event.providerSubscriptionId,
      _customer_email: event.payerEmail ?? null,
    }),
    "billing_state_apply",
  );
}

/** نتيجة إلغاء الاشتراك تُسجَّل؛ فشلها لا يُفشل الحدث (المجدول يعيد المحاولة). */
async function cancelNow(
  db: ApplyDb,
  provider: PaymentProvider,
  sponsorshipId: string,
  sub: string,
) {
  let ok = true;
  let message: string | null = null;
  try {
    await provider.cancelSubscription(sub, "immediate");
  } catch (error) {
    ok = false;
    message = error instanceof Error ? error.message : String(error);
    console.error("[payments] تعذّر إلغاء الاشتراك لدى المزوّد", message);
  }
  must(
    await db.rpc("mark_provider_cancel_result", {
      _sponsorship: sponsorshipId,
      _ok: ok,
      _error: message,
      _subscription_id: sub,
    }),
    "mark_provider_cancel_result",
  );
}

export async function applyEvent(
  db: ApplyDb,
  received: PaymentEvent,
  provider: PaymentProvider,
): Promise<void> {
  // حدثٌ معروف لا فعل له عندنا: سُجّل خاماً، وهذا كل المطلوب.
  if (received.kind === "unknown") return;
  const event = await withKnownRef(db, await withKnownTarget(db, received, provider), provider);
  // دعم الضيف بلا عقد كفالة: فرعه وحده، ولا يمسّ sponsorships قبل المطالبة.
  if (event.guestSupportId) return applyGuestEvent(db, event, provider, event.guestSupportId);
  if (event.sponsorshipId) return applySponsorshipEvent(db, event, provider, event.sponsorshipId);
  // خبرُ حالٍ عن اشتراكٍ لا نعرفه: لا مال فيه ولا وعد، فلا يُطلب من المزوّد إعادته.
  if (event.kind === "subscription.resumed" || event.kind === "subscription.ending") return;
  throw new WebhookApplyError("الحدث بلا مرجع كفالة");
}

const STATE_OF = {
  "subscription.cancelled": "cancelled",
  "subscription.paused": "paused",
  "subscription.resumed": "resumed",
  "subscription.ending": "ending",
} as const;

async function applySponsorshipEvent(
  db: ApplyDb,
  event: PaymentEvent,
  provider: PaymentProvider,
  id: string,
): Promise<void> {
  switch (event.kind) {
    case "payment.succeeded":
    case "subscription.charged": {
      const result = must(
        await db.rpc("record_provider_charge", {
          _sponsorship: id,
          _provider: provider.id,
          _event_id: event.providerEventId,
          _payment_ref: event.providerPaymentId,
          _checkout_id: event.providerCheckoutId,
          _subscription_id: event.providerSubscriptionId,
          _amount: event.amount,
          _currency: event.currency,
          _paid_at: event.occurredAt,
          _period: event.periodStart ?? null,
          _payer_amount: event.payerAmount ?? null,
          _payer_currency: event.payerCurrency ?? null,
        }),
        "record_provider_charge",
      ) as ChargeOutcome | null;
      // تحصيلٌ على كفالةٍ منتهية: لم يُقيَّد ورُفع للردّ؛ والاشتراك يُلغى الآن.
      if (result?.outcome === "refused") {
        if (result.cancel_subscription) {
          await cancelNow(db, provider, id, result.cancel_subscription);
        }
        return;
      }
      // خصمٌ قُيّد من قبل وأُعيد إرساله: يتكلّم عن وقته هو، لا عن وقت إعادته، فلا يمحو إيقافاً وقع بعده.
      if (result?.outcome === "replay" && result.paid_at) {
        return applyBilling(db, { ...event, occurredAt: result.paid_at }, provider, id);
      }
      break;
    }
    case "payment.failed": {
      must(
        await db.rpc("record_provider_failure", {
          _sponsorship: id,
          _provider: provider.id,
          _event_id: event.providerEventId,
          _payment_ref: event.providerPaymentId,
          _checkout_id: event.providerCheckoutId,
          _amount: event.amount,
          _currency: event.currency,
          _reason: event.failureReason,
          _at: at(event),
          _subscription_id: event.providerSubscriptionId,
          _period: event.periodStart ?? null,
        }),
        "record_provider_failure",
      );
      break;
    }
    case "payment.refunded":
    case "payment.disputed": {
      must(
        await db.rpc("mark_provider_payment", {
          _sponsorship: id,
          _provider: provider.id,
          _payment_ref: event.providerPaymentId,
          _checkout_id: event.providerCheckoutId,
          _status: event.kind === "payment.refunded" ? "refunded" : "disputed",
          // ردٌّ جزئيّ يُسجَّل بمبلغه؛ بلا مبلغ يُعدّ كاملاً.
          _amount: event.kind === "payment.refunded" ? (event.refundedAmount ?? null) : null,
          // مفتاح السجلّ: لا الحدث نفسه ولا الردّ نفسه بحدثٍ جديد يضيف المبلغ مرّتين.
          _event_id: event.providerEventId,
          _refund_id: event.providerRefundId ?? null,
          _currency: event.kind === "payment.refunded" ? (event.refundedCurrency ?? null) : null,
          // منازعةٌ دفع صاحبها شهراً بعدها لا تُنهي كفالته: القاعدة تحكم بوقتها.
          _at: at(event),
        }),
        "mark_provider_payment",
      );
      break;
    }
    case "subscription.cancelled":
    case "subscription.paused":
    case "subscription.resumed":
    case "subscription.ending": {
      must(
        await db.rpc("record_provider_subscription_state", {
          _sponsorship: id,
          _state: STATE_OF[event.kind],
          _subscription_id: event.providerSubscriptionId,
          _at: at(event),
          _effective: event.effectiveAt ?? null,
        }),
        "record_provider_subscription_state",
      );
      break;
    }
    default:
      throw new WebhookApplyError(`نوع حدث غير معروف: ${event.kind as string}`);
  }
  await applyBilling(db, event, provider, id);
}

/**
 * دعم الضيف (`guest_supports`). الدفع لا يُعدّ مكتملاً إلا هنا، لا بعودة
 * المتصفّح إلى صفحة الشكر. والبريد من المزوّد وحده: إن غاب عن الحدث
 * يُقرأ من جلسة الدفع لديه، وإلا فشل التطبيق فيعيد المزوّد الإرسال.
 */
async function applyGuestEvent(
  db: ApplyDb,
  event: PaymentEvent,
  provider: PaymentProvider,
  guestId: string,
): Promise<void> {
  switch (event.kind) {
    case "payment.succeeded":
    case "subscription.charged": {
      let email = event.payerEmail ?? null;
      let customerId = event.providerCustomerId ?? null;
      let subscriptionId = event.providerSubscriptionId;
      if (!email && !event.payerErased && event.providerCheckoutId && provider.lookupCheckout) {
        const found = await provider.lookupCheckout(event.providerCheckoutId);
        email = found.email;
        customerId = customerId ?? found.customerId;
        subscriptionId = subscriptionId ?? found.subscriptionId;
      }
      // التجديد يتبع دفعةً عُرف صاحبها: يُقيَّد ولو سقط بريده من الحدث، والقاعدة وحدها ترفض
      // أوّل دفعةٍ بلا بريد. وإلا أُعيد الحدث بلا نهاية وبقي مالٌ خُصم بلا سطر.
      if (!email && !event.payerErased && event.kind !== "subscription.charged")
        throw new WebhookApplyError("دفعة ضيفٍ بلا بريدٍ من المزوّد");
      // بريد الإيصال يُوضع في الطابور مرّةً واحدة برابطٍ بلا رمز؛ رمز المطالبة
      // يصكّه المُصرِّف لحظة الإرسال (email-outbox.server.ts)، فلا يُحفظ صريحاً.
      const recorded = must(
        await db.rpc("record_guest_payment", {
          _guest: guestId,
          _provider: provider.id,
          _checkout_id: event.providerCheckoutId,
          _payment_ref: event.providerPaymentId,
          _customer_id: customerId,
          _subscription_id: subscriptionId,
          _email: email,
          _amount: event.amount,
          _currency: event.currency,
          _paid_at: event.occurredAt,
        }),
        "record_guest_payment",
      ) as { outcome?: string; sponsorship_id?: string } | null;
      // كفالة طفلٍ شهرية طالب بها صاحبها: التحصيل الجديد للكفالة بقواعدها العادية.
      if (recorded?.outcome === "route_sponsorship" && recorded.sponsorship_id) {
        return applySponsorshipEvent(db, event, provider, recorded.sponsorship_id);
      }
      return;
    }
    case "payment.refunded":
    case "payment.disputed":
    case "subscription.cancelled": {
      must(
        await db.rpc("mark_guest_payment", {
          _guest: guestId,
          _status:
            event.kind === "payment.refunded"
              ? "refunded"
              : event.kind === "payment.disputed"
                ? "disputed"
                : "cancelled",
          // الردّ الجزئيّ يُسجَّل ولا يُلغي الدعم؛ بلا مبلغٍ يُعدّ كاملاً.
          _amount: event.kind === "payment.refunded" ? (event.refundedAmount ?? null) : null,
          // ردّ تحصيلٍ بعد المطالبة يذهب إلى الكفالة؛ الدفعة الأولى تبقى على الإيصال.
          _payment_ref: event.providerPaymentId,
          _event_id: event.providerEventId,
          _refund_id: event.providerRefundId ?? null,
          _currency: event.kind === "payment.refunded" ? (event.refundedCurrency ?? null) : null,
          _at: at(event),
        }),
        "mark_guest_payment",
      );
      if (event.kind === "subscription.cancelled")
        await guestSubscriptionState(db, event, provider, guestId, "canceled");
      return;
    }
    // كفالة الضيف الشهرية: حالة الاشتراك تُسجَّل، ولا تغيّر حالة المال.
    case "subscription.paused":
      return guestSubscriptionState(db, event, provider, guestId, "paused");
    case "subscription.resumed":
      return guestSubscriptionState(db, event, provider, guestId, "active");
    case "subscription.ending":
      return guestSubscriptionState(db, event, provider, guestId, "scheduled_cancel");
    // بعد المطالبة صار الشهر شهر كفالة: فشلُه خبرٌ لصاحبها وطريقٌ لبطاقته. وقبلها لا
    // يغيّر شيئاً: الجلسة تبقى معلّقة حتى تنتهي، ولا تحصيل ثانٍ بلا صاحب.
    case "payment.failed": {
      const sponsorship = must(
        await db.rpc("guest_event_route", { _guest: guestId }),
        "guest_event_route",
      );
      if (typeof sponsorship === "string") {
        await applySponsorshipEvent(db, event, provider, sponsorship);
      }
      return;
    }
    default:
      throw new WebhookApplyError(`نوع حدث غير معروف: ${event.kind as string}`);
  }
}

async function guestSubscriptionState(
  db: ApplyDb,
  event: PaymentEvent,
  provider: PaymentProvider,
  guestId: string,
  state: "active" | "paused" | "scheduled_cancel" | "canceled",
): Promise<void> {
  const result = must(
    await db.rpc("guest_subscription_event", {
      _guest: guestId,
      _state: state,
      _subscription_id: event.providerSubscriptionId,
      _at: at(event),
      _effective: event.effectiveAt ?? null,
    }),
    "guest_subscription_event",
  ) as { outcome?: string; sponsorship_id?: string } | null;
  if (result?.outcome === "routed" && result.sponsorship_id) {
    await applyBilling(db, event, provider, result.sponsorship_id);
  }
}
