/**
 * ما يقرؤه مسار «ثلاثة أسئلة» من الرابط، وحده. مفصولٌ عن `child-match.ts` لأنّ ملفّ المسار
 * يدخل حزمة الدخول المشتركة: فلا يحمل منها إلا هذا القدر، والباقي يُحمَّل مع الصفحة.
 */
import type { AgeBand } from "@/integrations/supabase/types.extra";

export type MatchKind = "monthly" | "qualification" | "in_kind";
export const MATCH_KINDS: readonly MatchKind[] = ["monthly", "qualification", "in_kind"];

/** الفئات التي يُسأل عنها؛ «١٨ فأكثر» و«غير محدّدة» تبقيان في الدليل وحده. */
export const MATCH_AGES: readonly AgeBand[] = ["under_6", "age_6_11", "age_12_14", "age_15_17"];

export const ANY = "any";

/** ما في الرابط: `c` البلد، `a` العمر، `k` نوع الدعم، `n` رقم الترشيح (يبدأ من صفر). */
export type MatchSearch = { c?: string; a?: string; k?: MatchKind; n?: number };

export function parseMatchSearch(raw: Record<string, unknown>): MatchSearch {
  const out: MatchSearch = {};
  const c = raw["c"];
  if (typeof c === "string" && c.trim() && c.length <= 80) out.c = c.trim();
  const a = raw["a"];
  if (a === ANY || (MATCH_AGES as readonly unknown[]).includes(a)) out.a = a as string;
  const k = raw["k"];
  if ((MATCH_KINDS as readonly unknown[]).includes(k)) out.k = k as MatchKind;
  const n = Number(raw["n"]);
  if (Number.isInteger(n) && n > 0 && n < 1000) out.n = n;
  return out;
}
