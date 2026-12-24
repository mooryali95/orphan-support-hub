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

/** ما ترفضه حوارس القاعدة عند تسجيل كفالة، بجملته: رمزٌ بلا جملة يقرؤه الكافل رمزاً. */
export function insertRefusal(message: string): Refusal | null {
  if (message.includes("file_under_verification")) return refuse("file_under_verification");
  // دفع زائرٌ شهرها الأوّل ولم يربطه بحسابه بعد
  if (message.includes("child_reserved")) return refuse("child_taken");
  if (message.includes("country_emergency")) return refuse("file_unavailable");
  return null;
}
