/**
 * معرّف جهازٍ عشوائيّ لحدّ معدّل الدفع بلا حساب — ليس بصمةً ولا هوية.
 *
 * يُولَّد مرّةً ويبقى في متصفّح الزائر وحده. لا يُوثق به في الخادم (يكتبه
 * المتصفّح)؛ هو قيدٌ إضافيّ على العنوان لا بديلٌ عنه. وإن تعذّر التخزين
 * (تصفّحٌ خاصّ) عاد undefined، فيُعدّ الطلب بالعنوان وحده.
 */
const KEY = "kh_device";

export function deviceId(): string | undefined {
  try {
    const store = window.localStorage;
    const saved = store.getItem(KEY);
    if (saved && /^[A-Za-z0-9_-]{16,64}$/.test(saved)) return saved;
    const fresh = crypto.randomUUID().replace(/-/g, "");
    store.setItem(KEY, fresh);
    return fresh;
  } catch {
    return undefined;
  }
}
