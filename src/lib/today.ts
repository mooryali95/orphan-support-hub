import type { AppRole } from "@/hooks/useAuth";
import type { CountryAccess } from "@/lib/golden-record";

/**
 * صفحة «اليوم»: كل دور يعرف عند الدخول ما المطلوب منه، بإجراء رئيسي واحد.
 * الترتيب من الأوسع صلاحيةً: المدير ثم مشرف الدولة ثم مدخل البيانات ثم الكافل.
 * لا دور مستقل للمتبرّع: الدعم العام مسارٌ داخل رحلة الكافل.
 * والتوجيه راحةٌ لا حماية؛ القاعدة تحرس كل باب (`is_admin` و`country_can`).
 */
export type TodayRole = "admin" | "supervisor" | "data_entry" | "sponsor";

export function todayRoleFor(roles: readonly AppRole[], access?: CountryAccess | null): TodayRole {
  if (roles.includes("admin") || access?.admin) return "admin";
  const countryRoles = access?.countries.map((c) => c.role) ?? [];
  if (countryRoles.includes("supervisor")) return "supervisor";
  if (countryRoles.includes("data_entry")) return "data_entry";
  return "sponsor";
}

/** الإجراء الرئيسي الوحيد لكل دور. */
export const TODAY_ACTION = {
  admin: "/admin",
  supervisor: "/country-data",
  data_entry: "/country-data",
  sponsor: "/dashboard",
} as const satisfies Record<TodayRole, string>;

/** دول الدور المعني فقط، فلا يُسأل عن دولةٍ لا يملك فيها البتّ. */
export function countriesFor(access: CountryAccess | null | undefined, role: TodayRole): string[] {
  if (!access) return [];
  const want = role === "supervisor" ? "supervisor" : role === "data_entry" ? "data_entry" : null;
  return want ? access.countries.filter((c) => c.role === want).map((c) => c.code) : [];
}

/** عدّ صفحةٍ محدودة: إن امتلأت فالعدد «على الأقل»، فلا يُكتب رقمٌ أصغر من الحقيقة. */
export function pageCount(n: number, page: number): { n: number; more: boolean } {
  return { n, more: n >= page };
}

type SponsorRow = {
  status: string;
  cancel_effective_at: string | null;
  type: string;
  amount: number | string;
  currency: string;
};

/**
 * ما يراه الكافل في «اليوم». الموقوفة وما سُجّل إنهاؤه وشهرُه جارٍ كفالاتٌ قائمة، فلا يُقال
 * لصاحبها «ابدأ كفالتك». والدفع المعلّق زرّه في «يحتاج إجراءك»، فلا يُكرَّر أسفله.
 */
export function sponsorToday<T extends SponsorRow>(
  rows: readonly T[],
): { running: T[]; pending: number; next: "child" | "start" | null; monthly: Map<string, number> } {
  const running = rows.filter((r) => r.status === "active" || r.status === "paused");
  const pending = rows.filter((r) => r.status === "pending_payment").length;
  // ما سيُخصم فعلاً: لا الموقوفة، ولا التي لن يُخصم بعدها شيء.
  const monthly = new Map<string, number>();
  for (const r of running)
    if (r.status === "active" && !r.cancel_effective_at && r.type === "monthly")
      monthly.set(r.currency, (monthly.get(r.currency) ?? 0) + Number(r.amount));
  const next = running.length > 0 ? "child" : pending > 0 ? null : "start";
  return { running, pending, next, monthly };
}
