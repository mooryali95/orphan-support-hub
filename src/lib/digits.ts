// في وحدته الخفيفة: البحث في الطوابير يحتاجه دون قارئ ملفّات الإدخال (ميزانية الصفحات).
const INDIC_DIGIT = /[\u0660-\u0669\u06F0-\u06F9]/g;

/** أرقامٌ عربية هندية وفارسية ← لاتينية (تُكتب بأرقامها الموحّدة لا بحروفها). */
export function latinDigits(text: string): string {
  return text.replace(INDIC_DIGIT, (d) =>
    String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)),
  );
}
