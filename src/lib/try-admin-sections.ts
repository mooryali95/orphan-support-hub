/**
 * أقسام لوحة الإدارة في العرض: مهامّ `/admin` (`JOBS`) بالترتيب نفسه، عدا «التواصل»
 * (`comms`): مركز التواصل حقيقيٌّ وحده، ولا جهات نموذجية في العرض.
 * `JOBS` مصدر الحقيقة، ويقفل `try-admin-sections.test.ts` التطابق.
 */
import type { Job } from "@/components/admin/nav";

export const TRY_ADMIN_SECTIONS = [
  "today",
  "countries",
  "quality",
  "money",
  "people",
  "settings",
] as const satisfies readonly Job[];
