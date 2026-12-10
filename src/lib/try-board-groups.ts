/**
 * مجموعات التأهيل العيّنة على «لوحة الانتظار» (المرحلة أ): مجموعةٌ لكلّ دولةٍ في التجربة،
 * هي مجموعة الدولة نفسها (`TryPlace.group`)، ومقاعدها غير الممولة من 0 إلى `TRY_GROUP_SIZE`
 * ببذرةٍ ثابتة من رمز الدولة. المجموعة الممتلئة (0 مقاعد) لا تُرجع: اللوحة لمن ينتظر.
 * أعدادٌ نموذجية بلا اسم طفلٍ ولا مبلغ.
 */
import { seedOf } from "@/lib/try-board";
import { TRY_GROUP_SIZE, TRY_SESSIONS, type TryPlace } from "@/lib/try-places";

export type BoardGroup = {
  id: string;
  co: string;
  /** the first region of the country: where the group meets */
  region: string;
  /** seats still unfunded, 1 to `TRY_GROUP_SIZE` */
  seats: number;
  /** the next of the six sessions */
  nextSession: number;
  waitingDays: number;
};

export function boardGroups(places: readonly Pick<TryPlace, "co" | "group" | "regions">[]) {
  const out: BoardGroup[] = [];
  for (const p of places) {
    const h = seedOf(`grp:${p.co}`);
    const seats = h % (TRY_GROUP_SIZE + 1);
    if (seats === 0) continue;
    out.push({
      id: p.group.id,
      co: p.co,
      region: p.regions[0].id,
      seats,
      nextSession: 1 + ((h >>> 8) % TRY_SESSIONS),
      waitingDays: 7 + ((h >>> 12) % 200),
    });
  }
  return out;
}
