import { withPhase7 } from "@/integrations/supabase/types.extra";

/**
 * تحديد المعدّل (M6).
 *
 * العدّاد في القاعدة لا في ذاكرة العملية: النشر على Cloudflare يعني عدّة
 * عمليات لا واحدة، وعدّاد في الذاكرة يُقسَّم عليها فيصير الحدّ المعلن
 * أضعافه فعلياً — وهو أسوأ من غيابه لأنه يوهم بالحماية.
 */

export type Bucket =
  | "auth"
  | "search"
  | "checkout"
  | "intake"
  | "api"
  | "api_client"
  | "cron"
  | "sso"
  | "guest_checkout"
  | "claim"
  | "claim_account"
  | "portal";

/** حدود محافظة: تُوقف الآلة ولا تُزعج الإنسان. */
const LIMITS: Record<Bucket, { limit: number; windowSeconds: number }> = {
  // محاولة دخول كل ستّ ثوانٍ وسطياً: بعيد جداً عن استخدام بشري،
  // وقريب جداً من أن يجعل تخمين كلمات المرور بلا جدوى.
  auth: { limit: 10, windowSeconds: 60 },
  search: { limit: 60, windowSeconds: 60 },
  checkout: { limit: 10, windowSeconds: 300 },
  intake: { limit: 20, windowSeconds: 3600 },
  // بوّابات التكامل: كل طلبٍ بمفتاحٍ يكلّف تجزئة scrypt، فبلا حدٍّ يصير
  // التخمين مجّانياً واستنزاف المعالج ممكناً. مئةٌ وعشرون في الدقيقة لكل
  // مصدر تكفي مزامنةً بدفعات من خمسمئة.
  api: { limit: 120, windowSeconds: 60 },
  // بعد المصادقة: لكلّ مفتاح شريك، أيّاً كان عنوانه — فلا يتوزّع مفتاحٌ
  // مسرَّب على عناوين كثيرة ليتجاوز الحدّ.
  api_client: { limit: 300, windowSeconds: 60 },
  // مسارات المجدول (التصريف والصحّة): قبل فحص السرّ، فلا يُخمَّن بلا حدّ.
  cron: { limit: 30, windowSeconds: 60 },
  // دخول الندوة (F8): دلوٌ وحده، فلا يستهلك تدفّقُ إطلاقٍ حصّةَ بوّابات التكامل ولا العكس.
  sso: { limit: 20, windowSeconds: 60 },
  // الدفع بلا حساب: خمس جلسات في الساعة لكلّ عنوانٍ ولكلّ جهاز. الداعم العاديّ
  // لا يبلغها، واختبار البطاقات المسروقة يتوقّف عندها.
  guest_checkout: { limit: 5, windowSeconds: 3600 },
  // إرسال رمز الدخول إلى بريد الدفع والتحقّق منه: لكلّ عنوان.
  claim: { limit: 10, windowSeconds: 3600 },
  // محاولات الربط لكلّ حساب في اليوم.
  claim_account: { limit: 20, windowSeconds: 86_400 },
  // صفحة البطاقة لدى المزوّد: كلّ ضغطةٍ تطلب رابطاً جديداً منه.
  portal: { limit: 10, windowSeconds: 300 },
};

/**
 * ما يُغلق عند تعذّر العدّ (APP-10). الدخول والدفع والبوّابات والمجدول
 * والإدخال حسّاسة: حاجزٌ معطّل فيها بابٌ مفتوح للتخمين والاستنزاف، والإغلاق
 * المؤقّت أهون. أمّا البحث العامّ فيبقى مفتوحاً: تعطيل الدليل لعطلٍ في
 * العدّاد يضرّ الزائرين ولا يحمي شيئاً.
 */
export const FAIL_CLOSED: ReadonlySet<Bucket> = new Set<Bucket>([
  "auth",
  "checkout",
  "intake",
  "api",
  "api_client",
  "cron",
  "sso",
  "guest_checkout",
  "claim",
  "claim_account",
  "portal",
]);

/**
 * عنوان الطالب من ترويسة المنصّة وحدها. Cloudflare تضع cf-connecting-ip
 * وتستبدل ما يرسله العميل بالاسم نفسه؛ أمّا x-forwarded-for فيكتبه العميل
 * كما يشاء، فالثقة به تجعل لكلّ طلبٍ دلواً جديداً.
 */
export function clientIp(request: Request): string {
  return request.headers.get("cf-connecting-ip")?.trim() || "unknown";
}

/**
 * هوية الطالب.
 *
 * المستخدم المسجَّل يُعرَّف بمعرّفه؛ وغيره بعنوانه من ترويسة المنصّة وحدها
 * (APP-10: وكيل المتصفّح كان جزءاً من البصمة، فتغييره يعطي دلواً جديداً).
 * والعنوان يُجزَّأ لا يُخزَّن خاماً: عنوان IP بيانٌ شخصي.
 */
export async function identityOf(request: Request, userId?: string | null): Promise<string> {
  if (userId) return `u:${userId}`;
  const { createHash } = await import("node:crypto");
  return `a:${createHash("sha256").update(clientIp(request)).digest("hex").slice(0, 32)}`;
}

/**
 * هويّات الدفع بلا حساب: العنوان دائماً، والجهاز إن أرسل معرّفاً سليماً.
 * معرّف الجهاز يكتبه المتصفّح فلا يُوثق به وحده؛ هو قيدٌ إضافيّ على من
 * يتنقّل بين العناوين بالجهاز نفسه، والعنوان هو الحدّ الذي لا يُتجاوز.
 */
export async function guestIdentities(request: Request, device?: string | null): Promise<string[]> {
  const out = [await identityOf(request)];
  if (device && /^[A-Za-z0-9_-]{16,64}$/.test(device)) out.push(`d:${device}`);
  return out;
}

/**
 * من هو الضيف الذي يحجز طفلاً: جهازه، وإلا عنوانه؛ مجزّأً. شبكة الجوال الواحدة يشترك في
 * عنوانها كثيرون، فلا يُحسبون واحداً. والحدّ على العنوان يبقى في `guestIdentities`.
 */
export async function guestHolder(request: Request, device?: string | null): Promise<string> {
  const [address, own] = await guestIdentities(request, device);
  if (!own) return address!.slice(2);
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(own).digest("hex").slice(0, 32);
}

/** يمرّ الطلب إن سمحت به كلّ الهويّات؛ وتُعدّ كلّها ولو رُفض بأوّلها. */
export async function hitAll(bucket: Bucket, identities: string[]): Promise<RateVerdict> {
  let denied: RateVerdict | null = null;
  let first: RateVerdict | null = null;
  for (const id of identities) {
    const v = await hitRateLimit(bucket, id);
    first ??= v;
    if (!v.allowed) denied ??= v;
  }
  return denied ?? first ?? { allowed: false, hits: 0, limit: LIMITS[bucket].limit, resetAt: null };
}

export type RateVerdict = {
  allowed: boolean;
  hits: number;
  limit: number;
  resetAt: string | null;
};

export async function hitRateLimit(bucket: Bucket, identity: string): Promise<RateVerdict> {
  const cfg = LIMITS[bucket];

  let data: unknown = null;
  let error: unknown = null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    ({ data, error } = await withPhase7(supabaseAdmin).rpc("hit_rate_limit", {
      _bucket: bucket,
      _identity: identity,
      _limit: cfg.limit,
      _window_seconds: cfg.windowSeconds,
    }));
  } catch (thrown) {
    // مفتاح الخدمة غائب أو الشبكة انقطعت: الحكم نفسه كخطأ القاعدة.
    error = thrown;
  }

  if (error) {
    // تعذّر العدّ: الحسّاس يُغلق، والبحث العامّ يمرّ (FAIL_CLOSED أعلاه).
    const { logServerError } = await import("@/lib/server-log");
    logServerError("rate_limit.unavailable", error, { bucket });
    return { allowed: !FAIL_CLOSED.has(bucket), hits: 0, limit: cfg.limit, resetAt: null };
  }

  const v = data as { allowed: boolean; hits: number; limit: number; reset_at: string };
  return { allowed: v.allowed, hits: v.hits, limit: v.limit, resetAt: v.reset_at };
}

/**
 * حدّ الطلب الجاري داخل دالّة خادم (بلا Request في يدها): يقرأ العنوان من
 * طلب TanStack الحالي. يُعيد الحكم، والدالّة تختار ردّها.
 */
export async function limitCurrentRequest(
  bucket: Bucket,
  userId?: string | null,
): Promise<RateVerdict> {
  const { getRequest } = await import("@tanstack/react-start/server");
  const request = getRequest();
  return hitRateLimit(bucket, await identityOf(request, userId));
}

export const RATE_LIMITED_MESSAGE = "محاولات كثيرة في وقت قصير. أعد المحاولة بعد قليل.";

/** استجابة 429 قياسية مع `Retry-After`. */
export function tooManyRequests(verdict: RateVerdict): Response {
  const retry = verdict.resetAt
    ? Math.max(1, Math.ceil((new Date(verdict.resetAt).getTime() - Date.now()) / 1000))
    : 60;

  return new Response(
    JSON.stringify({ error: "محاولات كثيرة في وقت قصير. أعد المحاولة بعد قليل." }),
    {
      status: 429,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "retry-after": String(retry),
      },
    },
  );
}
