/**
 * مدقّق النبرة لقوالب الحملات: يمنع عبارات الضغط والاستعجال الزائف والندرة الزائفة
 * وإثارة الذنب والتشهير وتصوير الطفل بما يستغل ضعفه، بالعربية والإنجليزية.
 * Tone checker for campaign templates: blocks pressure, false urgency or scarcity,
 * guilt, shame and child exploitation framing, in Arabic and English.
 *
 * مرآة حرفية لـ cc_tone_rules وcc_tone_normalize في
 * supabase/migrations/20261225102000_contact_center_templates.sql؛ القاعدة تفحص عند
 * الإرسال للاعتماد وعند الاعتماد، وهذا الملف يُظهر النتيجة للمؤلف قبل ذلك.
 * tone.test.ts يقفل تطابق القائمتين.
 */

export const TONE_CATEGORIES = ["urgency", "scarcity", "guilt", "shame", "exploitation"] as const;
export type ToneCategory = (typeof TONE_CATEGORIES)[number];

export type ToneRule = { phrase: string; category: ToneCategory };

/**
 * العبارات مكتوبة بعد التطبيع (حروف صغيرة، بلا تشكيل ولا تطويل، والألف والياء
 * والتاء المربوطة موحّدة)، والمطابقة احتواء نصي بسيط حتى تتطابق مع SQL حرفاً بحرف.
 */
export const TONE_RULES: readonly ToneRule[] = [
  // urgency
  { phrase: "act now", category: "urgency" },
  { phrase: "last chance", category: "urgency" },
  { phrase: "hours left", category: "urgency" },
  { phrase: "before it's too late", category: "urgency" },
  { phrase: "before it is too late", category: "urgency" },
  { phrase: "time is running out", category: "urgency" },
  { phrase: "don't wait", category: "urgency" },
  { phrase: "expires tonight", category: "urgency" },
  { phrase: "countdown", category: "urgency" },
  { phrase: "اخر فرصه", category: "urgency" },
  { phrase: "الفرصه الاخيره", category: "urgency" },
  { phrase: "قبل فوات الاوان", category: "urgency" },
  { phrase: "الوقت ينفد", category: "urgency" },
  { phrase: "العد التنازلي", category: "urgency" },
  { phrase: "سارع", category: "urgency" },
  { phrase: "لا تتاخر", category: "urgency" },
  { phrase: "ساعات فقط", category: "urgency" },
  // scarcity
  { phrase: "only a few left", category: "scarcity" },
  { phrase: "limited spots", category: "scarcity" },
  { phrase: "while supplies last", category: "scarcity" },
  { phrase: "اماكن محدوده", category: "scarcity" },
  { phrase: "لم يبق الا", category: "scarcity" },
  { phrase: "لم يتبق الا", category: "scarcity" },
  // guilt
  { phrase: "if you don't give", category: "guilt" },
  { phrase: "if you do not give", category: "guilt" },
  { phrase: "you will regret", category: "guilt" },
  { phrase: "life is in your hands", category: "guilt" },
  { phrase: "how can you sleep", category: "guilt" },
  { phrase: "feel guilty", category: "guilt" },
  { phrase: "ستندم", category: "guilt" },
  { phrase: "بين يديك", category: "guilt" },
  { phrase: "ان لم تتبرع", category: "guilt" },
  { phrase: "اذا لم تتبرع", category: "guilt" },
  { phrase: "لو لم تتبرع", category: "guilt" },
  { phrase: "كيف تنام", category: "guilt" },
  // shame
  { phrase: "shame on", category: "shame" },
  { phrase: "be ashamed", category: "shame" },
  { phrase: "everyone else has given", category: "shame" },
  { phrase: "عار عليك", category: "shame" },
  { phrase: "الا تخجل", category: "shame" },
  { phrase: "اين ضميرك", category: "shame" },
  { phrase: "الجميع تبرع الا", category: "shame" },
  // exploitation framing
  { phrase: "will die", category: "exploitation" },
  { phrase: "starving child", category: "exploitation" },
  { phrase: "desperate child", category: "exploitation" },
  { phrase: "helpless child", category: "exploitation" },
  { phrase: "begging for", category: "exploitation" },
  { phrase: "سيموت", category: "exploitation" },
  { phrase: "ستموت", category: "exploitation" },
  { phrase: "يتضور جوعا", category: "exploitation" },
  { phrase: "يتوسل", category: "exploitation" },
  { phrase: "الطفل البائس", category: "exploitation" },
  { phrase: "لا تتركه يموت", category: "exploitation" },
];

/** التطبيع نفسه في cc_tone_normalize. */
export function normalizeTone(text: string): string {
  return text
    .toLowerCase()
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[’‘]/g, "'")
    .replace(/[ً-ْـ]/g, "")
    .replace(/\s+/g, " ");
}

export type ToneFlag = { phrase: string; category: ToneCategory };

/** كل عبارة مطابقة في النصوص كلها، بترتيب القائمة وبلا تكرار. */
export function checkTone(...texts: readonly string[]): ToneFlag[] {
  const hay = normalizeTone(texts.join(" \n "));
  return TONE_RULES.filter((r) => hay.includes(r.phrase)).map((r) => ({ ...r }));
}
