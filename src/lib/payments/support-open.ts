import { untypedRpc } from "@/lib/rpc-call";
import { refuse, type Refusal } from "@/lib/start-refusals";

/**
 * لا يُحصَّل لكفالة طفلٍ مالٌ لا نستطيع إرساله: ملفّه يقبل دعماً جديداً، ولبلده وجهته إعداد تحويلٍ
 * فعّال (`transfer_support_open`). null = مفتوح. قراءةٌ فاشلة إغلاقٌ آمن. والملفّ المغلق يقول نصّه
 * المحايد هو نفسه مهما كان سببه.
 */
export async function childSupportRefusal(
  admin: unknown,
  orphanId: string,
): Promise<Refusal | null> {
  const db = untypedRpc(admin);
  const open = await db.rpc("transfer_support_open", { _orphan: orphanId });
  if (open.error || typeof open.data !== "boolean") return refuse("start_failed");
  if (open.data) return null;
  const file = await db.rpc("golden_accepts_new_support", { _orphan: orphanId });
  if (file.error || typeof file.data !== "boolean") return refuse("start_failed");
  return refuse(file.data ? "country_not_ready" : "child_under_verification");
}

type DbRefusal = { message: string; details?: string | null | undefined };

/** الطفل لغيره، أو المبلغ أكبر ممّا بقي (`details`: ما بقي وعملته)، أو لم يعد الطلب ينتظر دفعاً، بحكم القاعدة نفسه. */
export function placeRefusal({ message, details }: DbRefusal): Refusal | null {
  if (/child_(reserved|taken)/.test(message)) return refuse("child_taken");
  if (message.includes("sponsorship_ended")) return refuse("sponsorship_ended");
  if (message.includes("sponsorship_not_due")) return refuse("sponsorship_not_due");
  if (!message.includes("request_too_big")) return null;
  const [left = "", currency = ""] = (details ?? "").split(" ");
  return refuse("request_too_big", left.replace(/\.0+$/, ""), currency);
}

/**
 * هل يسع الطفل هذا الطلب الآن (`request_door`)؟ يُسأل قبل صفحة المزوّد وقبل إعادة صفحةٍ مفتوحة؛
 * والحكم الملزم إدراجُ صفّ الدفع نفسه. قراءةٌ فاشلة إغلاقٌ آمن.
 */
export async function requestRefusal(admin: unknown, sponsorshipId: string) {
  const { data, error } = await untypedRpc(admin).rpc("request_door", {
    _sponsorship: sponsorshipId,
  });
  const door = data as { code?: string; left?: string } | null;
  if (error || !door?.code) return refuse("start_failed");
  return door.code === "ok" ? null : placeRefusal({ message: door.code, details: door.left });
}

/** `agreed`: مبلغها وعملتها ما زالا ما دفعه ضيفاً. `payer_country`: الدولة التي دفع منها يومها. */
type ClaimedLate = { continue_by: string; agreed: boolean; payer_country: string | null };

/**
 * كفالةٌ رُبطت بحسابٍ بعد مهلتها وقد أُلغي اشتراكها (`claimed_late`، ومنها `continue_by` على
 * الشاشة): الطفل محفوظٌ لصاحبها إلى يومٍ، ويتابعها باشتراكٍ جديد. null = لا تُتابَع.
 */
export async function claimedLate(
  admin: unknown,
  sponsorshipId: string,
): Promise<ClaimedLate | null | "failed"> {
  const { data, error } = await untypedRpc(admin).rpc("claimed_late", {
    _sponsorship: sponsorshipId,
  });
  if (error || !Array.isArray(data)) return "failed";
  const row = data[0] as ClaimedLate | undefined;
  return row?.continue_by ? row : null;
}

/** ما ترفضه حوارس القاعدة عند تسجيل كفالة، بجملته: رمزٌ بلا جملة يقرؤه الكافل رمزاً. */
export function insertRefusal(error: DbRefusal): Refusal | null {
  const { message } = error;
  const place = placeRefusal(error);
  if (place) return place;
  if (message.includes("file_under_verification")) return refuse("file_under_verification");
  if (message.includes("country_emergency")) return refuse("file_unavailable");
  return null;
}
