import type { ClaimedEmail } from "@/integrations/supabase/types.extra";
import { normalizeBase, unsubscribeUrl } from "@/lib/email-templates/links";
import { localizeNotification } from "@/lib/notification-text";

/**
 * مُصرِّف طابور البريد — الطريق الوحيد لإرسال الإشعارات بريداً (ARC-02/APP-05).
 *
 * يناديه مساران: زرّ الإدارة (drainEmailOutbox) والمجدول
 * (/api/notifications/dispatch). وكلاهما يمرّ بالضمانات نفسها:
 *
 *   ١. claim_email_batch في القاعدة تكنس أوّلاً (sweep_email_outbox): ما ألغى
 *      صاحبه اشتراكه، أو كتم نوعه، أو حُجب بريد المنصّة كلّه — يخرج من
 *      الطابور **لحظة الإرسال** لا لحظة الإنشاء وحدها.
 *   ٢. المطالبة بـSKIP LOCKED ومهلة، فمُصرِّفان متوازيان لا يرسلان مرّتين.
 *   ٣. كلّ رسالةٍ تحمل رابط إلغاء الاشتراك، وبلا عنوان أصلٍ لا يُرسل شيء.
 *   ٤. بلا مفتاح إرسال يتوقّف قبل المطالبة، فلا تُستهلك محاولات.
 */

export const MAX_ATTEMPTS = 5;
/** ما مضى على حجزه أكثر منها يُعاد للطابور — إنقاذاً من مُصرِّف مات. */
export const LEASE_SECONDS = 300;

/**
 * الأعداد بلا بريد بلاغات الحماية: الخلاصة تُكتب في `dispatch_runs` ويقرؤها كلّ مدير،
 * وعددٌ زاد ساعةَ بلاغٍ يقول إنّ بلاغاً وصل. ما تعثّر منه يراه مسؤول الحماية في طابور الإشعارات.
 */
export type DrainSummary = {
  claimed: number;
  sent: number;
  suppressed: number;
  failed: number;
  /** لماذا لم يجرِ شيء، إن لم يجرِ. */
  halted: "base_url_missing" | "email_unconfigured" | "claim_failed" | null;
};

type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

export type OutboxDeps = {
  rpc: Rpc;
  /** يرسل قالب «notification»؛ sent:false = مستلمٌ مرفوض عند المزوّد. */
  send: (
    to: string,
    templateData: Record<string, unknown>,
    idempotencyKey: string,
    replyTo?: string,
  ) => Promise<{ sent: boolean }>;
  baseUrl: string | null;
  configured: boolean;
  siteName: string;
  /** عنوان الرد الأساسي (`COMMS_REPLY_ADDRESS`)؛ بلا قيمة لا يُصكّ رمز رد. */
  replyAddress?: string | null;
  onError?: (event: string, error: unknown) => void;
};

/** يطابق `notification_protected` في القاعدة (20261230120000). */
const isProtection = (row: ClaimedEmail) => row.entity?.startsWith("safeguarding") === true;

const EMPTY: DrainSummary = { claimed: 0, sent: 0, suppressed: 0, failed: 0, halted: null };

export async function drainOutbox(deps: OutboxDeps, limit = 25): Promise<DrainSummary> {
  const base = deps.baseUrl ? normalizeBase(deps.baseUrl) : "";
  // رسالةٌ بلا رابط إلغاء مخالفة، فالغياب يوقف الإرسال ولا يُرسل نصف رسالة.
  if (!base) return { ...EMPTY, halted: "base_url_missing" };
  if (!deps.configured) return { ...EMPTY, halted: "email_unconfigured" };

  const { data: rows, error } = await deps.rpc("claim_email_batch", {
    _limit: limit,
    _lease_seconds: LEASE_SECONDS,
    _max_attempts: MAX_ATTEMPTS,
  });
  if (error) {
    deps.onError?.("email.claim_failed", error);
    return { ...EMPTY, halted: "claim_failed" };
  }

  const claimed = (rows ?? []) as ClaimedEmail[];
  const sentIds: string[] = [];
  let sent = 0;
  let suppressed = 0;
  let failed = 0;

  // بالتتابع لا بالتوازي: المزوّد يحدّ المعدّل، ودفعةٌ متوازية تصطدم
  // بالحدّ فتفشل كلها معاً بدل أن تمرّ واحدةً واحدة.
  for (const claimedRow of claimed) {
    // المحتوى بلغة المستلم كالغلاف: القاعدة تكتبه بالعربية، فيُعرض للإنجليزي نصّ نوعه بلغته.
    const row = localizeNotification(claimedRow, claimedRow.locale ?? "ar");
    const counts = isProtection(claimedRow) ? 0 : 1;
    try {
      const link = await guestReceiptLink(deps, claimedRow, row.link);
      const guestStop = await guestStopUrl(deps, claimedRow, base);
      const replyTo = await conversationReplyTo(deps, claimedRow);
      const res = await deps.send(
        row.recipient,
        {
          siteName: deps.siteName,
          siteUrl: base,
          kind: row.kind,
          entity: row.entity ?? undefined,
          title: row.title,
          body: row.body ?? undefined,
          link: link ?? undefined,
          unsubscribeUrl: row.unsubscribe_token
            ? unsubscribeUrl(base, row.unsubscribe_token)
            : (guestStop ?? undefined),
          // لغة المستلم: الغلاف والزرّ بلغته (NotificationEmail).
          locale: row.locale ?? "ar",
        },
        // معرّف الإشعار مفتاحَ تفرّد: إعادة المحاولة بعد انقطاع لا تُنتج
        // رسالةً ثانية — التكرار يُطرح عند المزوّد.
        row.id,
        ...(replyTo ? [replyTo] : []),
      );
      if (res.sent) {
        sentIds.push(row.id);
        sent += counts;
      } else {
        // مستلمٌ مرفوض عند المزوّد ليس فشلاً يُعاد: إعادته إهدار.
        await deps.rpc("mark_email_suppressed", { _id: row.id });
        suppressed += counts;
      }
    } catch (err) {
      failed += counts;
      deps.onError?.("email.send_failed", err);
      await deps.rpc("mark_email_failed", {
        _id: row.id,
        _error: err instanceof Error ? err.message : String(err),
        _max_attempts: MAX_ATTEMPTS,
      });
    }
  }

  if (sentIds.length > 0) await deps.rpc("mark_email_sent", { _ids: sentIds });

  return {
    claimed: claimed.filter((r) => !isProtection(r)).length,
    sent,
    suppressed,
    failed,
    halted: null,
  };
}

/**
 * رابط بريد إيصال الضيف: رمز المطالبة يُصكّ هنا لحظة الإرسال، والقاعدة تحفظ
 * تجزئته وحدها؛ النصّ الصريح يعيش في هذه الدالّة وفي الرسالة الخارجة فقط، ولا
 * يُكتب في `notifications` ولا في غيره. دعمٌ لم يعد مدفوعاً (ردٌّ، منازعة، رُبط)
 * يُرسل رابطه بلا رمز. وخطأ القاعدة يُفشل الرسالة فتُعاد، لا تخرج بلا رمز.
 */
async function guestReceiptLink(
  deps: OutboxDeps,
  row: ClaimedEmail,
  link: string | null,
): Promise<string | null> {
  if (!row.guest_support_id || !link) return link;
  const { generateClaimToken, hashClaimToken } = await import("@/lib/claim-token");
  const token = generateClaimToken();
  const minted = await deps.rpc("guest_receipt_mail_token", {
    _notification: row.id,
    _token_hash: await hashClaimToken(token),
  });
  if (minted.error) throw new Error(`guest_receipt_mail_token: ${minted.error.message}`);
  return minted.data === true ? `${link.split("#")[0]}#t=${token}` : link;
}

/**
 * رابط إيقاف تذكيرات الضيف: رمزٌ يُصكّ لحظة الإرسال كرمز المطالبة، وتُحفظ تجزئته
 * مع البريد (`guest_mail_stop_token`)؛ صفحة `/claim#s=` توقف التذكيرات لهذا البريد.
 * يُضاف إلى كلّ رسالةٍ للضيف، والإيصال منها، فيوقف ما بعده.
 */
async function guestStopUrl(
  deps: OutboxDeps,
  row: ClaimedEmail,
  base: string,
): Promise<string | null> {
  if (!row.guest_support_id) return null;
  const { generateClaimToken, hashClaimToken } = await import("@/lib/claim-token");
  const token = generateClaimToken();
  const minted = await deps.rpc("guest_mail_stop_token", {
    _notification: row.id,
    _token_hash: await hashClaimToken(token),
  });
  if (minted.error) throw new Error(`guest_mail_stop_token: ${minted.error.message}`);
  return minted.data === true ? `${base}/claim#s=${token}` : null;
}

/**
 * عنوان Reply-To لرسالة صادرة من محادثة: رمز يُصكّ لحظة الإرسال، والقاعدة تحفظ تجزئته
 * (`cc_reply_mail_token`)، فيصل الرد إلى محادثته عبر `/api/comms/inbound`. إشعار ليس من
 * محادثة لا يحمل رمزاً. خطأ القاعدة يُفشل الرسالة فتُعاد.
 */
async function conversationReplyTo(deps: OutboxDeps, row: ClaimedEmail): Promise<string | null> {
  if (!deps.replyAddress) return null;
  const { generateReplyToken, hashReplyToken, replyAddressFor } =
    await import("@/lib/contact-center/inbound");
  const token = generateReplyToken();
  const address = replyAddressFor(deps.replyAddress, token);
  if (!address) return null;
  const minted = await deps.rpc("cc_reply_mail_token", {
    _notification: row.id,
    _token_hash: hashReplyToken(token),
  });
  if (minted.error) throw new Error(`cc_reply_mail_token: ${minted.error.message}`);
  return minted.data === true ? address : null;
}

/** الاعتماديات الحقيقية: مفتاح الخدمة، وقالب Lovable، والإعداد الموحّد. */
export async function liveOutboxDeps(): Promise<OutboxDeps> {
  const [{ supabaseAdmin }, { emailAdapterFor }, env, { BRAND }, log] = await Promise.all([
    import("@/integrations/supabase/client.server"),
    import("@/lib/comms/registry"),
    import("@/lib/env.server"),
    import("@/config/brand"),
    import("@/lib/server-log"),
  ]);
  const client = supabaseAdmin as unknown as { rpc: Rpc };
  return {
    rpc: (fn, args) => client.rpc(fn, args),
    // سجل القنوات: محوّل البريد، أو التجريبي في وضع الاختبار متى فُعّل.
    send: (to, templateData, idempotencyKey, replyTo) =>
      emailAdapterFor().send({ to, templateData, ...(replyTo ? { replyTo } : {}) }, idempotencyKey),
    baseUrl: env.appBaseUrl(),
    configured: Boolean(env.serverConfig().env.LOVABLE_API_KEY),
    siteName: BRAND.name,
    replyAddress: process.env["COMMS_REPLY_ADDRESS"] ?? null,
    onError: (event, error) => void log.logServerError(event, error),
  };
}
