/**
 * «ثلاثة أسئلة ترشّح طفلاً» — المنطق وحده، بلا واجهة ولا خادم.
 *
 * الزائر يجيب عن البلد والعمر ونوع الدعم، فيُعرض له طفلٌ واحد من الدليل العامّ نفسه
 * (`list_orphan_cards`): لا جدول جديد، ولا عمود جديد، ولا شيء يُحفظ عن الزائر. الإجابات
 * في الرابط وحده، فيعيدها زرّ الرجوع وتُشارَك.
 *
 * الترتيب هو ترتيب الدليل الافتراضي: الأطول انتظاراً أوّلاً. لا يُرتَّب بأكبر ثغرة ولا
 * بأيّ وصفٍ للطفل، والجنس ليس سؤالاً. وإن لم يطابق أحدٌ الإجابات كلّها وُسِّع البحث درجةً
 * درجة، ويُقال للزائر ما الذي وُسِّع.
 */
import type { AgeBand, OrphanCardRow } from "@/integrations/supabase/types.extra";

export type MatchKind = "monthly" | "qualification" | "in_kind";
export const MATCH_KINDS: readonly MatchKind[] = ["monthly", "qualification", "in_kind"];

/** الفئات التي يُسأل عنها؛ «١٨ فأكثر» و«غير محدّدة» تبقيان في الدليل وحده. */
export const MATCH_AGES: readonly AgeBand[] = ["under_6", "age_6_11", "age_12_14", "age_15_17"];

export const ANY = "any";

/** ما في الرابط: `c` البلد، `a` العمر، `k` نوع الدعم، `n` رقم الترشيح (يبدأ من صفر). */
export type MatchSearch = { c?: string; a?: string; k?: MatchKind; n?: number };

export type MatchAnswers = {
  /** قيمة البلد كما يقبلها الدليل، أو غيابها لـ«أيّ بلد» */
  country?: string;
  ageBand?: AgeBand;
  kind: MatchKind;
};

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

export type MatchStep = 1 | 2 | 3 | "result";

/** الخطوة تُقرأ من الرابط: أوّل سؤالٍ بلا جواب، بالترتيب. */
export function matchStep(s: MatchSearch): MatchStep {
  if (!s.c) return 1;
  if (!s.a) return 2;
  if (!s.k) return 3;
  return "result";
}

export function answersOf(s: MatchSearch): MatchAnswers | null {
  if (!s.c || !s.a || !s.k) return null;
  return {
    ...(s.c !== ANY ? { country: s.c } : {}),
    ...(s.a !== ANY ? { ageBand: s.a as AgeBand } : {}),
    kind: s.k,
  };
}

export type MatchFilters = { country?: string; ageBand?: AgeBand; building?: boolean };
/** ما الذي وُسِّع عن إجابات الزائر حتى وُجد طفل. */
export type Widened = "none" | "age" | "country" | "both";
export type MatchAttempt = { filters: MatchFilters; widened: Widened };

/**
 * محاولات البحث بالترتيب: الإجابات كما هي، ثم بلا العمر (البلد أهمّ ما يسأل عنه الكافل)،
 * ثم بلا البلد، ثم الدليل كلّه. ومن اختار «تأهيل» يُقدَّم له أوّلاً طفلٌ برنامجه قائم.
 */
export function matchAttempts(a: MatchAnswers): MatchAttempt[] {
  const exact: MatchFilters = {
    ...(a.country ? { country: a.country } : {}),
    ...(a.ageBand ? { ageBand: a.ageBand } : {}),
  };
  const out: MatchAttempt[] = [];
  if (a.kind === "qualification") {
    out.push({ filters: { ...exact, building: true }, widened: "none" });
  }
  out.push({ filters: exact, widened: "none" });
  if (a.ageBand && a.country) out.push({ filters: { country: a.country }, widened: "age" });
  if (a.country) {
    out.push({
      filters: a.ageBand ? { ageBand: a.ageBand } : {},
      widened: "country",
    });
  }
  if (a.ageBand && a.country) out.push({ filters: {}, widened: "both" });
  else if (a.ageBand && !a.country) out.push({ filters: {}, widened: "age" });
  return out;
}

export type MatchPage = { rows: OrphanCardRow[]; total: number; error: string | null };

/** مصدر الترشيح: الدليل الحقيقي، أو عيّنة التجربة في جلسة العرض. */
export type MatchSource = {
  /** بطاقاته عيّنةٌ لا أطفالٌ حقيقيون */
  sample: boolean;
  countries: () => Promise<string[]>;
  /** بطاقاتٌ مفتوحة للكفالة بهذه الشروط، الأطول انتظاراً أوّلاً */
  find: (filters: MatchFilters) => Promise<MatchPage>;
};

export type MatchResult =
  | { state: "found"; child: OrphanCardRow; total: number; index: number; widened: Widened }
  | { state: "none" }
  | { state: "failed" };

/**
 * الطفل المرشَّح: أوّل محاولةٍ فيها بطاقة. `n` يدور داخل المحاولة نفسها («رشّح غيره»)،
 * فلا يخرج الترشيح التالي عمّا طابق الإجابات ما دام فيه غيره.
 */
export async function findMatch(
  source: MatchSource,
  answers: MatchAnswers,
  n = 0,
): Promise<MatchResult> {
  let failed = false;
  for (const attempt of matchAttempts(answers)) {
    const page = await source.find(attempt.filters);
    if (page.error) {
      failed = true;
      continue;
    }
    if (page.rows.length === 0) continue;
    const index = n % page.rows.length;
    return {
      state: "found",
      child: page.rows[index]!,
      total: Math.max(page.total, page.rows.length),
      index,
      widened: attempt.widened,
    };
  }
  return failed ? { state: "failed" } : { state: "none" };
}

/** الفئة العمرية لعمرٍ بالسنوات (عيّنة التجربة تحفظ العمر رقماً). */
export function ageBandOf(age: number): AgeBand {
  if (age < 6) return "under_6";
  if (age <= 11) return "age_6_11";
  if (age <= 14) return "age_12_14";
  if (age <= 17) return "age_15_17";
  return "age_18_plus";
}
