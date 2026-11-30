/**
 * مدرّب التصوير الكريم: قبل أن تدخل صورة الطابور يمرّ الموظف على موافقة وقائمة كرامة.
 *
 * كل بند إلزامي، والموافقة تُغني عنها صورة لا يظهر فيها وجه أو صورة مموّهة. لا تُقبل صورة
 * تُظهر الطفل في ضيق أو تكشف مكان سكنه. وتُزال بيانات EXIF (ومنها الموقع) بإعادة رسم الصورة.
 */

export const COACH_ITEMS = [
  "consent",
  "dignity",
  "no_distress",
  "no_location",
  "no_others",
] as const;
export type CoachItem = (typeof COACH_ITEMS)[number];

export type CoachState = {
  checks: Partial<Record<CoachItem, boolean>>;
  /** هل يظهر وجه الطفل؟ إن ظهر دون موافقة موثّقة فالتمويه واجب */
  faceVisible: boolean;
  blur: boolean;
};

export type CoachVerdict = { ok: true } | { ok: false; missing: CoachItem[]; needsBlur: boolean };

export function coachVerdict(s: CoachState): CoachVerdict {
  const missing = COACH_ITEMS.filter((k) =>
    k === "consent" ? s.faceVisible && !s.blur && !s.checks.consent : !s.checks[k],
  );
  const needsBlur = s.faceVisible && !s.checks.consent && !s.blur;
  return missing.length === 0 ? { ok: true } : { ok: false, missing, needsBlur };
}

/**
 * يعيد ترميز الصورة عبر لوحة رسم فتسقط بيانات EXIF كلها، ويموّهها إن طُلب.
 * خارج المتصفّح أو عند الفشل يرفض بدل أن يمرّر الأصل بموقعه.
 */
export async function stripExif(file: Blob, opts: { blur?: boolean } = {}): Promise<Blob> {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") {
    throw new Error("strip_unavailable");
  }
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k);
  const h = Math.round(bmp.height * k);
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("strip_unavailable");
  if (opts.blur) ctx.filter = `blur(${Math.max(8, Math.round(w / 40))}px)`;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
}
