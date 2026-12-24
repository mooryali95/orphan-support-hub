/**
 * مصدر «لوحة الانتظار» في التجربة: يسجّل `board.model` في منفذ البيانات (`registerDemo`)،
 * فيقرؤه المحرّك المشترك (`src/components/board`) عبر `demoOnly` دون أن يستورد ملفّ تجربة.
 * الدول والمجموعات والحاجات المولّدة تُحمَّل عند الطلب، كما في دليل التجربة.
 */
import type { BoardData } from "@/lib/board/model";
import { registerDemo } from "@/lib/data-port";
import type { Locale } from "@/lib/locale";
import { buildBoardModel } from "@/lib/try-board";
import { TRY_CHILDREN } from "@/lib/try-demo";

let cache: { model: BoardData["model"]; places: typeof import("@/lib/try-places") } | null = null;

async function load() {
  if (cache) return cache;
  const [w, places, g, needs] = await Promise.all([
    import("@/lib/try-world"),
    import("@/lib/try-places"),
    import("@/lib/try-board-groups"),
    import("@/lib/try-board-needs"),
  ]);
  cache = {
    places,
    model: buildBoardModel({
      children: [...TRY_CHILDREN, ...w.WORLD_CHILDREN, ...w.WORLD_EXTRA_CHILDREN],
      groups: g.boardGroups(places.TRY_PLACES),
      groupSize: places.TRY_GROUP_SIZE,
      sessions: places.TRY_SESSIONS,
      needs: needs.boardNeeds(places.TRY_PLACES),
    }),
  };
  return cache;
}

/** تسجيلٌ صريح يناديه غلاف اللوحة (الاستيراد العاري يُسقطه `sideEffects: false`). */
export function registerBoardDemos() {
  registerDemo("board.model", async (input?: { locale?: Locale }): Promise<BoardData> => {
    const { model, places } = await load();
    const locale = input?.locale ?? "ar";
    const names: Record<string, string> = {};
    for (const door of Object.values(model.kinds))
      for (const r of door.regions)
        for (const c of r.countries)
          for (const t of c.tiles) {
            if (t.region) names[t.region] ??= places.tryRegionName(t.region, locale);
            if (t.kind === "qualification") names[t.id] ??= places.tryGroupName(t.id, locale);
          }
    return { model, names, groupSessions: places.TRY_SESSIONS };
  });
}
