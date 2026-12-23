/**
 * صورة الهاتف قبل رفعها: ضلعها الأطول 2000 نقطة وJPEG، فتُرفع عشرون صورةً على شبكةٍ ضعيفة. وإعادة
 * الترميز تُسقط ما تكتبه الكاميرا داخل الصورة، ومنه موقع بيت الأسرة. ما تعذّر تصغيره يُرفع كما هو.
 */
export const PHOTO_EDGE = 2000;

/** الأبعاد بعد التصغير. لا تُكبَّر صورةٌ صغيرة. */
export function fitWithin(w: number, h: number, edge = PHOTO_EDGE): { w: number; h: number } {
  const k = Math.min(1, edge / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

export async function shrinkPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { w, h } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff"; // شفافية PNG تصير بيضاء لا سوداء
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const out = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return out ?? file;
  } catch {
    return file;
  }
}
