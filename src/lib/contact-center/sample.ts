/**
 * علامة العيّنة على جهة: المدير وحده يضعها أو يرفعها بسبب مكتوب عبر
 * `cc_contact_mark_sample` (مدقّقة في `cc_audit`)، فلا تدخل الجهة شريحة ولا حملة.
 * الجهة المرتبطة بدعم ضيف على المزوّد التجريبي `fake` عيّنة دائماً، ولا ترفعها العلامة.
 */
export const SAMPLE_REASON_MIN = 3;
export const SAMPLE_REASON_MAX = 500;

export type SampleState = { marked: boolean; sample: boolean };

export const SAMPLE_ERRORS = ["forbidden", "reason_required", "not_found"] as const;
export type SampleError = (typeof SAMPLE_ERRORS)[number] | "failed";

export const sampleError = (e: string): SampleError =>
  (SAMPLE_ERRORS as readonly string[]).includes(e) ? (e as SampleError) : "failed";

export function sampleReasonOk(r: string): boolean {
  const n = r.trim().length;
  return n >= SAMPLE_REASON_MIN && n <= SAMPLE_REASON_MAX;
}

/** عيّنة بلا علامة يدوية: مشتقّة من المزوّد التجريبي، فرفع العلامة لا يغيّرها. */
export const derivedOnly = (s: SampleState): boolean => s.sample && !s.marked;
