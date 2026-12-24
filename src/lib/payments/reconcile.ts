import { askCharge, readCharge, type ChargeAnswer } from "./charge-answer";
import type { CancelMode, PaymentEvent, PaymentProvider } from "./types";
import { applyEvent } from "./webhook-handler";

/**
 * المطابقة الدورية للمال — يشغّلها المجدول عبر /api/payments/reconcile،
 * ويشغّل الإلغاءَ لدى المزوّد منها أيضاً مسارُ إلغاء الكافل فوراً.
 *
 *   • أوّلاً: خبرٌ من المزوّد سُجّل ولم يُطبَّق يُعاد تطبيقه من حمولته المحفوظة (`replayPaymentEvents`)،
 *     قبل أن تُنهى جلسةُ دفعٍ مهجورة أو تُعدّ شهورٌ لم تُدفع. وفشله لا يوقف ما بعده.
 *   • الإلغاء المجدول عند موعده، والإيقاف المؤقّت عند انقضائه (القاعدة).
 *   • محرّك الرحلات (`cc_journeys_tick`): الإشعار الثاني بعد خروج الطفل (GAP-05) عبر
 *     cc_enqueue، وتذكيرات الضيف، ورحلات المدير المعتمدة بالعينين.
 *   • المقاييس اليومية لمركز التواصل (`cc_metrics_tick`) ثم كنس الاحتفاظ (`cc_retention_sweep`)
 *     في الآخر، وفشل أيّهما لا يوقف مطابقة المال.
 *   • تأكيد وصولٍ تجاوز `delivery_overdue_days()` (O2): تنبيهٌ للمشرفين مرّة لكل تحويل عبر notify().
 *   • جلسات الدفع الإلكتروني المهجورة تنقضي ويتحرّر مفتاحها (APP-07).
 *   • كفالةٌ مالها محتجز يُوقف خصمها التالي لدى المزوّد قبل ثلاثة أيام، ولا يعيده إلا صاحبها
 *     (`transfer_charge_stop_tick` ثم `runChargePauses`)، وفشله لا يوقف مطابقة المال. وما احتُجز
 *     أكثر من شهر بندٌ لمدير (`charge_held_month_tick`)، في نداءٍ وحده.
 *   • ما ينتظر إلغاءً لدى المزوّد يُلغى، وتُسجَّل نتيجته؛ والفاشل يُعاد في
 *     الدورة التالية، وبعد ثلاث محاولات يصير بنداً في صندوق القرارات.
 *   • حساباتٌ غير مؤكَّدة أنشأها إرسال رمز الدخول لدعم الضيف ولم يُكمل صاحبها
 *     خلال سبعة أيام تُحذف (`guest_stale_claim_users` يختارها بحذر: لا دخول، ولا
 *     دور، ولا أيّ أثر). الحذف بواجهة الإدارة، وفشله لا يوقف المطابقة.
 *   • تذكيرا التسجيل لدعم الضيف غير المربوط يدخلان طابور البريد
 *     (رحلة `guest_reminders` تنادي `guest_enqueue_guest_reminders`: أوّل تقرير، واليوم السابع، وما قبل الشهر الثاني،
 *     وثلاث رسائل على الأكثر، وتذكيرٌ واحد لكل دعمٍ في التشغيل).
 *   • كفالة الضيف الشهرية: تذكيرٌ واحد قبل التحصيل الثاني، ثم يُوقف الاشتراك لدى
 *     المزوّد عند انقضاء مهلة المطالبة، فلا تحصيل ثانٍ بلا صاحبٍ معروف.
 */

type DbResult = { data: unknown; error: { message: string } | null };
export type ReconcileDb = {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<DbResult>;
};

type DueCancellation = {
  sponsorship_id: string;
  provider: string | null;
  provider_subscription_id: string;
  mode: CancelMode;
};

/**
 * من يُنادى لاشتراك: من بدأ عنده (`subscriptionProvider` في المسارات)، أو مزوّدٌ بعينه، ولا يُنادى
 * إذن لاشتراك غيره. `null`: لا أسرار له هنا، فيبقى الطلب منتظراً.
 */
export type ProviderSource = PaymentProvider | ((id: string | null) => PaymentProvider | null);
const providerOf = (from: ProviderSource, id: string | null) =>
  typeof from === "function" ? from(id) : !id || id === from.id ? from : null;

async function call(db: ReconcileDb, fn: string, args?: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

export async function processProviderCancellations(
  db: ReconcileDb,
  providers: ProviderSource,
  onlySponsorship?: string,
) {
  const due = ((await call(db, "provider_cancellations_due", { _limit: 100 })) ??
    []) as DueCancellation[];
  let done = 0;
  let failed = 0;
  let skipped = 0;
  for (const row of due) {
    if (onlySponsorship && row.sponsorship_id !== onlySponsorship) continue;
    // لا يُلغى اشتراكٌ بمفتاح مزوّدٍ آخر: يبقى منتظراً.
    const provider = providerOf(providers, row.provider);
    if (!provider) {
      skipped += 1;
      continue;
    }
    let ok = true;
    let message: string | null = null;
    try {
      await provider.cancelSubscription(row.provider_subscription_id, row.mode);
    } catch (error) {
      ok = false;
      message = error instanceof Error ? error.message : String(error);
    }
    await call(db, "mark_provider_cancel_result", {
      _sponsorship: row.sponsorship_id,
      _ok: ok,
      _error: message,
      _subscription_id: row.provider_subscription_id,
    });
    if (ok) done += 1;
    else failed += 1;
  }
  return { done, failed, skipped };
}

type WaitingEvent = { id: string; provider: string; payload: unknown; received_at: string };

const REPLAY_BUDGET_MS = 20_000;

/**
 * أحداثٌ سُجّلت بتوقيعها وفشل تطبيقها حتى سكت المزوّد عن إعادتها: تُطبَّق من جديد بالمعالج نفسه.
 * وما سبق تطبيقه لا أثر لإعادته. والفاشل هنا بندٌ واحد في صندوق القرارات، ويُعاد في الدور التالي.
 */
export async function replayPaymentEvents(db: ReconcileDb, providers: ProviderSource) {
  const started = Date.now();
  const raw = await call(db, "payment_events_waiting", { _limit: 100 });
  let applied = 0;
  let failed = 0;
  const waiting = ((Array.isArray(raw) ? raw : []) as WaitingEvent[]).map((row) => {
    try {
      const provider = providerOf(providers, row.provider);
      if (!provider) throw new Error(`المزوّد ${row.provider} غير مضبوط الآن`);
      const parsed = provider.parseEvent(JSON.stringify(row.payload));
      // وقتُه وقتُ وصوله إن لم يذكره المزوّد، لا وقتُ الإعادة: القاعدة تحكم بين الأخبار بأوقاتها.
      const event = { ...parsed, occurredAt: parsed.occurredAt ?? row.received_at };
      return { row, provider, event, message: null };
    } catch (error) {
      return { row, provider: null, event: null, message: messageOf(error) };
    }
  });
  // ردٌّ يسبق خصمَه هنا ولا يذكر صاحبه: صاحبُه صاحب الخصم الذي ينتظر معه، بمرجعه.
  const owners = new Map<string, PaymentEvent>();
  for (const { event } of waiting) {
    if (!event || (event.kind !== "payment.succeeded" && event.kind !== "subscription.charged"))
      continue;
    if (!event.sponsorshipId && !event.guestSupportId) continue;
    for (const ref of [event.providerPaymentId, event.providerPaymentAlias])
      if (ref) owners.set(ref, event);
  }
  for (const { row, provider, event, message: unread } of waiting) {
    if (Date.now() - started > REPLAY_BUDGET_MS) break;
    let message = unread;
    if (provider && event) {
      const owner =
        event.sponsorshipId || event.guestSupportId
          ? null
          : (owners.get(event.providerPaymentId ?? "") ??
            owners.get(event.providerPaymentAlias ?? ""));
      const known = owner
        ? {
            ...event,
            sponsorshipId: owner.sponsorshipId,
            guestSupportId: owner.guestSupportId ?? null,
          }
        : event;
      message = await applyEvent(db, known, provider).then(() => null, messageOf);
    }
    const noted = {
      _event: row.id,
      _error: message,
      _amount: event?.refundedAmount ?? event?.amount ?? null,
      _currency: event?.refundedCurrency ?? event?.currency ?? null,
      _payment_ref: event?.providerPaymentId ?? null,
    };
    // ما لا يُكتب خبرُه يخسر نفسه وحده: يُكتب بلا مبلغه، وإلا بقي ينتظر الدور التالي، وما بعده يُطبَّق.
    try {
      await call(db, "payment_event_replayed", noted).catch(() =>
        call(db, "payment_event_replayed", { ...noted, _amount: null, _currency: null }),
      );
      if (message === null) applied += 1;
      else failed += 1;
    } catch (error) {
      console.error("[payments] تعذّر تسجيل نتيجة إعادة حدث", messageOf(error));
      failed += 1;
    }
  }
  return { applied, failed };
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

type DuePause = {
  stop_id: string;
  provider: string;
  provider_subscription_id: string;
  /** `pause` يُطلب الإيقاف، و`check_…` يُسأل عن طلبٍ سبق ولم يُعرف جوابه. */
  action: "pause" | "check_pause" | "check_resume";
};

/** دفعات الدور الواحد: 200 اشتراك على الأكثر، ولا تبدأ دفعةٌ بعد عشرين ثانية. */
const PAUSE_BATCH = 50;
const PAUSE_BATCHES = 4;
const PAUSE_BUDGET_MS = 20_000;

/**
 * ما طُلب إيقاف خصمه يُوقف لدى المزوّد، الأقرب خصماً أوّلاً، وتُسجَّل نتيجته. وطلبٌ ضاع جوابه يُسأل
 * عنه حتى يُعرف. الرفض يُعاد في الدور التالي، والثالث بندٌ للإدارة؛ ومزوّدٌ لا يوقف، أو غير المضبوط
 * الآن، بندٌ من أوّل مرّة. لا يُلغى اشتراكٌ هنا أبداً.
 */
export async function runChargePauses(db: ReconcileDb, providers: ProviderSource) {
  const started = Date.now();
  const seen: string[] = [];
  let done = 0;
  let failed = 0;
  for (let n = 0; n < PAUSE_BATCHES && Date.now() - started < PAUSE_BUDGET_MS; n += 1) {
    const raw = await call(db, "charge_pauses_due", { _limit: PAUSE_BATCH, _skip: seen });
    const rows = (Array.isArray(raw) ? raw : []) as DuePause[];
    for (const row of rows) {
      seen.push(row.stop_id);
      const wanted = row.action === "check_resume" ? "resume" : "pause";
      const answer = await answerOf(providerOf(providers, row.provider), row, wanted);
      await call(db, "mark_charge_pause_result", {
        _stop: row.stop_id,
        _action: wanted,
        _result: answer.result,
        _error: answer.message,
      });
      if (answer.result === "ok" || answer.result === "unchanged") done += 1;
      else failed += 1;
    }
    if (rows.length < PAUSE_BATCH) break;
  }
  return { done, failed };
}

async function answerOf(
  provider: PaymentProvider | null,
  row: DuePause,
  wanted: "pause" | "resume",
): Promise<ChargeAnswer> {
  const id = row.provider_subscription_id;
  // اشتراكٌ لدى مزوّدٍ لا أسرار له هنا لا يُوقف بمفتاحٍ آخر، وبطاقته ما زالت تُخصم: يعرف به مدير.
  if (!provider)
    return {
      result: row.action === "pause" ? "unsupported" : "error",
      message: `المزوّد ${row.provider} غير مضبوط الآن`,
    };
  return row.action === "pause"
    ? askCharge(provider, id, wanted)
    : readCharge(provider, id, wanted);
}

type DueGuestStop = {
  guest_support_id: string;
  provider: string | null;
  provider_subscription_id: string;
};

/** اشتراكات ضيوفٍ لم يطالبوا حتى المهلة، أو أُلغيت بالرمز: تُلغى لدى المزوّد فوراً. */
export async function processGuestSubscriptionStops(db: ReconcileDb, providers: ProviderSource) {
  const raw = await call(db, "guest_subscription_stops_due", { _limit: 100 });
  const due = (Array.isArray(raw) ? raw : []) as DueGuestStop[];
  let done = 0;
  let failed = 0;
  let skipped = 0;
  for (const row of due) {
    const provider = providerOf(providers, row.provider);
    if (!provider) {
      skipped += 1;
      continue;
    }
    let ok = true;
    let message: string | null = null;
    try {
      // المحوّل لا يعرف الإيقاف المؤقّت: الإلغاء الفوري يمنع التحصيل الثاني، والاستئناف
      // بعد المطالبة يحتاج موافقة صريحة من الكافل.
      await provider.cancelSubscription(row.provider_subscription_id, "immediate");
    } catch (error) {
      ok = false;
      message = error instanceof Error ? error.message : String(error);
    }
    await call(db, "mark_guest_subscription_stop", {
      _guest: row.guest_support_id,
      _ok: ok,
      _error: message,
    });
    if (ok) done += 1;
    else failed += 1;
  }
  return { done, failed, skipped };
}

export type ReconcileOptions = {
  /** يحذف حساب مصادقة (supabaseAdmin.auth.admin.deleteUser). بدونه لا تنظيف. */
  deleteAuthUser?: (userId: string) => Promise<void>;
};

/** حساباتٌ غير مؤكَّدة أنشأها مسار ربط الضيف ولم تكتمل خلال سبعة أيام. */
export async function cleanupStaleGuestClaimUsers(
  db: ReconcileDb,
  deleteAuthUser: (userId: string) => Promise<void>,
) {
  const ids = ((await call(db, "guest_stale_claim_users", {
    _older_than: "7 days",
    _limit: 100,
  })) ?? []) as string[];
  let removed = 0;
  let failed = 0;
  for (const id of ids) {
    try {
      await deleteAuthUser(id);
      removed += 1;
    } catch {
      failed += 1;
    }
  }
  return { removed, failed };
}

async function optionalTick(
  db: ReconcileDb,
  fn: string,
): Promise<Record<string, unknown> | { error: string }> {
  try {
    return ((await call(db, fn)) as Record<string, unknown> | null) ?? {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : `${fn} failed` };
  }
}

/** تنبيهٌ للمشرفين عبر notify() يعيد عدد ما نبّه عليه؛ فشله لا يوقف مطابقة المال. */
async function alertTick(
  db: ReconcileDb,
  fn: string,
): Promise<{ alerted: number } | { error: string }> {
  try {
    return { alerted: Number(await call(db, fn, { _limit: 200 })) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : `${fn} failed` };
  }
}

export async function runMoneyReconcile(
  db: ReconcileDb,
  providers: ProviderSource,
  options: ReconcileOptions = {},
) {
  const events = await replayPaymentEvents(db, providers).catch((e: unknown) => ({
    error: e instanceof Error ? e.message : "payment_events replay failed",
  }));
  const transitions = (await call(db, "apply_due_sponsorship_transitions")) as {
    cancelled: number;
    resumed: number;
  };
  const expired = Number(await call(db, "expire_stale_checkouts", { _older_than: "24 hours" }));
  const guestExpired = Number(await call(db, "expire_guest_checkouts", { _older_than: "2 days" }));
  const chargeStops = await optionalTick(db, "transfer_charge_stop_tick");
  const chargePauses = await runChargePauses(db, providers).catch((e: unknown) => ({
    error: e instanceof Error ? e.message : "charge_pauses failed",
  }));
  const heldMonth = await optionalTick(db, "charge_held_month_tick");
  const cancellations = await processProviderCancellations(db, providers);
  const guestUsers = options.deleteAuthUser
    ? await cleanupStaleGuestClaimUsers(db, options.deleteAuthUser)
    : { removed: 0, failed: 0 };
  // محرّك الرحلات في نداء واحد: الإشعار الثاني بعد خروج الطفل، ثم تذكيرات الضيف بمساراتها
  // المسمّاة (تذكير واحد على الأكثر لكل دعم في التشغيل، وما قبل الشهر الثاني أولاً لأنه يسبق
  // المال)، ثم رحلات المدير المعتمدة، وفشلها وحدها لا يوقف المطابقة.
  const journeys = (await call(db, "cc_journeys_tick", { _limit: 200 })) as {
    followups?: number;
    reminders?: number;
    monthly?: number;
    reports?: Record<string, unknown>;
  } | null;
  const reminders = journeys;
  const followups = Number(journeys?.followups ?? 0);
  const guestReminders = Number(reminders?.reminders ?? 0);
  const guestMonthlyReminders = Number(reminders?.monthly ?? 0);
  const guestStops = await processGuestSubscriptionStops(db, providers);
  // كفالةٌ موقوفة لم تُستأنف حتى نهاية الحجز: تنتهي ويعود الطفل متاحاً.
  const guestResumesReleased = Number(
    await call(db, "guest_release_lapsed_resumes", { _limit: 100 }),
  );
  // دفعات الحملات أخيراً، ولا يوقف فشلها مطابقة المال: cc_campaigns_tick تحترم التعليق ووقت
  // الهدوء والتقييد، وكل رسالة تمرّ بـ cc_enqueue.
  let campaigns: { enqueued: number; skipped: number } | { error: string };
  try {
    const t = (await call(db, "cc_campaigns_tick")) as {
      enqueued?: number;
      skipped?: number;
    } | null;
    campaigns = { enqueued: Number(t?.enqueued ?? 0), skipped: Number(t?.skipped ?? 0) };
  } catch (e) {
    campaigns = { error: e instanceof Error ? e.message : "cc_campaigns_tick failed" };
  }
  // المقاييس اليومية ثم كنس الاحتفاظ، وفشل أيّهما لا يوقف مطابقة المال.
  const analytics = await optionalTick(db, "cc_metrics_tick");
  const retention = await optionalTick(db, "cc_retention_sweep");
  // سجلّ الاطّلاع على ملفّ الطفل: يُمحى بعد مدّة `data_retention_policy` (24 شهراً).
  const accessLogSweep = await optionalTick(db, "child_access_log_sweep");
  // سجلّ ملفّ الطفل الكامل: يُمحى بعد 24 شهراً مثل سجلّ الاطّلاع (20261228120000).
  const profileAuditSweep = await optionalTick(db, "child_profile_audit_sweep");
  // O2: تأكيد وصولٍ تجاوز `delivery_overdue_days()` ينبَّه عليه المشرفون مرّة لكل تحويل
  // عبر notify()، وفشله لا يوقف مطابقة المال.
  const overdueDeliveries = await alertTick(db, "delivery_overdue_alerts_tick");
  // دفعةٌ مضت مهلتها ولم تُرسل إلى جهة الرعاية: تنبيهٌ واحد لكلّ دولة (20261230204000).
  const unbatchedPayments = await alertTick(db, "transfer_unbatched_alerts_tick");
  // نصّا حجز التحويل يُمحيان بعد 12 شهراً من رفعه، ويبقى رمزه ويوماه.
  const transferNotesSweep = await optionalTick(db, "transfer_notes_sweep");
  // بلاغ حمايةٍ فات وقت ردّه: يعود تنبيه المسؤول به. لا يُعاد عددٌ ولا خبر، فسجلّ التشغيل يقرؤه من ليس مسؤولاً.
  await optionalTick(db, "safeguarding_overdue_tick");
  return {
    events,
    transitions,
    followups,
    journeyReports: journeys?.reports ?? null,
    expired,
    guestExpired,
    guestReminders,
    guestMonthlyReminders,
    guestStops,
    guestResumesReleased,
    chargeStops,
    chargePauses,
    heldMonth,
    cancellations,
    guestUsers,
    campaigns,
    analytics,
    retention,
    accessLogSweep,
    profileAuditSweep,
    overdueDeliveries,
    unbatchedPayments,
    transferNotesSweep,
  };
}
