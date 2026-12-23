import { defineCopy, useCopy } from "@/lib/locale";
import type { MySponsorship } from "@/lib/sponsorships.functions";

/** تسميات حالة الكفالة بلغة الواجهة، للكافل ولسجلّات الإدارة (`RecordsConsole`). */
export const STATUS_COPY = defineCopy("components/sponsorship/status", {
  ar: {
    pending_payment: "بانتظار الدفع",
    active: "نشطة",
    paused: "موقوفة",
    cancelled: "ملغاة",
    completed: "مكتملة",
  },
  en: {
    pending_payment: "Awaiting payment",
    active: "Active",
    paused: "Paused",
    cancelled: "Cancelled",
    completed: "Completed",
  },
});

/** يعيد دالةً تسمّي الحالة، وتُبقي الحالة المجهولة كما هي. */
export function useStatusLabel(): (status: string) => string {
  const t: Record<string, string> = useCopy(STATUS_COPY);
  return (status) => t[status] ?? status;
}

/** موقوفةٌ بلا موعد عودة ولم يُطلب إنهاؤها: أوقفنا خصمها نحن، أو أُوقفت عند مزوّد الدفع. */
export const pausedOpenly = (
  s: Pick<MySponsorship, "status" | "paused_until" | "cancel_effective_at">,
): boolean => s.status === "paused" && !s.paused_until && !s.cancel_effective_at;
