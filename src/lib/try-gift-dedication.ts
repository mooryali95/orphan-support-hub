/**
 * «عمّن هذا العطاء؟» في التجربة: ما اختاره الزائر لعطاءاته وتعهّداته المحاكاة، في متصفّحه وحده.
 * الشاشات الحقيقية نفسها («أثري»، سجلّ التبرّعات) تقرؤه وتعدّله عبر منفذ البيانات. ينتقل من
 * صفحة الطفل إلى الدفع في حالة التنقّل (`tryDedication`)، لا في شريط العنوان.
 */
import { registerDemo } from "@/lib/data-port";
import {
  giftRelation,
  type GiftDedications,
  type GiftRelation,
  type GiftSource,
} from "@/lib/gift-dedication";
import { loadGifts, setGiftDedication } from "@/lib/try-demo";

declare module "@tanstack/react-router" {
  interface HistoryState {
    tryDedication?: GiftRelation;
  }
}

export function tryDedications(gifts = loadGifts()): GiftDedications {
  return {
    sponsorships: gifts.flatMap((g) =>
      g.dedication ? [{ id: g.id, relation: g.dedication }] : [],
    ),
    pledges: [],
  };
}

type Input = { data: { source: GiftSource; id: string; relation: GiftRelation | null } };

/** تُنادى صراحةً من مسار التجربة (`sideEffects: false` يحذف الاستيراد المجرّد). */
export function registerGiftDedicationDemos() {
  registerDemo("gifts.dedications", async () => ({ ok: true as const, items: tryDedications() }));
  registerDemo("gifts.setDedication", async ({ data }: Input) => {
    const relation = giftRelation(data.relation);
    const ok = data.source === "sponsorship" && setGiftDedication(data.id, relation);
    return { ok, relation: ok ? relation : null };
  });
}
