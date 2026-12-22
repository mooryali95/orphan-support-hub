import type { Locale } from "@/lib/locale";

/**
 * رفض الخادم بلغة الزائر. العربية نصّ الخادم نفسه، وغيرها جملة الرمز، وتُحمَّل الجمل حين يأتي
 * الرفض وحده. ردٌّ بلا رمز (خادمٌ أقدم) يبقى نصّه كما هو، وما لا جملة له null فتقول الورقة
 * «تعذّر…» بلغتها.
 */
export async function refusalText(
  res: { error?: string | null; code?: string; args?: readonly string[] },
  locale: Locale,
): Promise<string | null> {
  if (!res.code || locale === "ar") return res.error || null;
  try {
    const { sentenceOf } = await import("@/lib/start-refusals");
    return sentenceOf(res.code, res.args, locale);
  } catch {
    return null;
  }
}
