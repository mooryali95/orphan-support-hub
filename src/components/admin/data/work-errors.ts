import { useCopy } from "@/lib/locale";

import { SOURCES_ERRORS_COPY } from "./sources-errors.copy";
import { WORK_ERRORS_COPY } from "./work-errors.copy";

// رسائل الأخطاء وحدها، فلا يجرّ الحسمُ في «اليوم» نصوصَ القوائم كلّها (ميزانية الصفحات).
/** رمز خطأٍ من القاعدة ← جملة، من نصوص الخانتين معاً. */
export function useWorkErr() {
  const s = useCopy(SOURCES_ERRORS_COPY);
  const w = useCopy(WORK_ERRORS_COPY);
  return (code: string | null | undefined) =>
    w.errors[code ?? ""] ?? s.errors[code ?? ""] ?? s.errors["failed"]!;
}
