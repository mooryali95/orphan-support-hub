/**
 * «لوحة الانتظار» في التجربة وحدها، المرحلة أ: ثلاثة أبوابٍ لا تتشارك وحدة ولا مساحة
 * (`docs/design/waiting-board.ar.md` 3.1 و3.2). كفالة: كلّ طفلٍ مربّعٌ مساحته 1. تأهيل: كلّ
 * مجموعةٍ مربّعٌ مساحته مقاعدها غير الممولة. عيني: كلّ حاجةٍ مربّعٌ مساحته وحداتها الناقصة حتى
 * سقفٍ ثابت. المساحة عددٌ لا مال، والنموذج لا يحمل رقماً يجمع بين الأبواب. حسابٌ خالص يُختبر
 * وحده (`try-board.test.ts`). لا اسم ولا صورة ولا مدينة.
 */
import type { BoardGroup } from "@/lib/try-board-groups";
import type { BoardNeed } from "@/lib/try-board-needs";
import { gapOf, TRY_CURRENCY, type TryChild } from "@/lib/try-demo";

/** the owner's cap: a need draws at most 40 units; its full figure stays in the text */
export const NEED_AREA_CAP = 40;

/** a small fixed hash (FNV-1a), so the sample board draws the same on every load */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

import {
  arrange,
  door,
  type BoardModel,
  type BoardRegion,
  type BoardTile,
} from "@/lib/board/model";
import { ageBand, childStage, gapBand, groupStage, waitBand } from "@/lib/board/lenses";

export { squarify, fitsLabel } from "@/lib/board/layout";
export { boardRegionOf } from "@/lib/board/model";
export type {
  BoardCountry,
  BoardDoor,
  BoardMark,
  BoardModel,
  BoardRegion,
  BoardRegionId,
  BoardState,
  BoardTile,
  BoardUnit,
  Placed,
  Rect,
  Weighted,
} from "@/lib/board/model";

type BoardChild = Pick<TryChild, "id" | "co" | "need" | "funded" | "waitingDays" | "age">;

/** من ينتظر: لم تكتمل حاجته الشهرية. */
export const isWaiting = (c: BoardChild) => gapOf(c) > 0;

/**
 * باب الكفالة: إقليم ← دولة ← طفل. كلّ طفلٍ منتظرٍ مربّعٌ مساحته 1، مهما بقي من حاجته؛
 * المبلغ ليس مساحة. منتظرون فقط، والمكرّر يُحذف. الأطول انتظاراً والأحدث في كلّ دولة معلَّمان.
 */
export function buildBoard(children: readonly BoardChild[]): BoardRegion[] {
  const seen = new Set<string>();
  const byCo = new Map<string, BoardChild[]>();
  for (const c of children) {
    if (seen.has(c.id) || !isWaiting(c)) continue;
    seen.add(c.id);
    byCo.set(c.co, [...(byCo.get(c.co) ?? []), c]);
  }
  const tiles: BoardTile[] = [];
  for (const list of byCo.values()) {
    const kids = [...list].sort(
      (a, b) => b.waitingDays - a.waitingDays || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
    const longest = kids[0]?.id;
    const newest = kids.length > 1 ? kids.at(-1)?.id : undefined;
    for (const c of kids)
      tiles.push({
        id: c.id,
        kind: "monthly",
        co: c.co,
        state: c.funded > 0 ? "partial" : "waiting",
        count: 1,
        value: 1,
        waitingDays: c.waitingDays,
        // what is still missing this month, in the need's own currency (never converted)
        cover: { amount: gapOf(c), currency: TRY_CURRENCY },
        facets: {
          wait: waitBand(c.waitingDays),
          gap: gapBand(c.need > 0 ? gapOf(c) / c.need : 0),
          age: ageBand(c.age),
          stage: childStage(c.age),
          level: "child",
        },
        ...(c.id === longest ? { mark: "longest" as const } : {}),
        ...(c.id === newest ? { mark: "newest" as const } : {}),
      });
  }
  return arrange(tiles);
}

/** باب التأهيل: كلّ مجموعةٍ فيها مقعدٌ غير ممول مربّعٌ مساحته مقاعدها الفارغة. */
export function buildGroupDoor(
  groups: readonly BoardGroup[],
  size: number,
  sessions = 6,
): BoardRegion[] {
  return arrange(
    groups
      .filter((g) => g.seats > 0)
      .map((g) => ({
        id: g.id,
        kind: "qualification" as const,
        co: g.co,
        region: g.region,
        state: g.seats < size ? ("partial" as const) : ("waiting" as const),
        count: g.seats,
        value: g.seats,
        of: size,
        nextSession: g.nextSession,
        waitingDays: g.waitingDays,
        facets: {
          wait: waitBand(g.waitingDays),
          gap: gapBand(g.seats / size),
          stage: groupStage(g.nextSession, sessions),
          level: "group" as const,
        },
      })),
  );
}

/** باب العيني: كلّ حاجةٍ مربّعٌ مساحته الوحدات الناقصة حتى `NEED_AREA_CAP`، والرقم الكامل في `count`. */
export function buildNeedDoor(needs: readonly BoardNeed[]): BoardRegion[] {
  return arrange(
    needs
      .filter((n) => n.missing > 0)
      .map((n) => ({
        id: n.id,
        kind: "in_kind" as const,
        co: n.co,
        region: n.region,
        state: n.missing < n.of ? ("partial" as const) : ("waiting" as const),
        count: n.missing,
        value: Math.min(n.missing, NEED_AREA_CAP),
        of: n.of,
        item: n.item,
        facets: { gap: gapBand(n.of > 0 ? n.missing / n.of : 1), level: "region" as const },
      })),
  );
}

/** النموذج الكامل: ثلاثة أبوابٍ بوحداتها، ولا مجموع بينها. */
export function buildBoardModel(input: {
  children: readonly BoardChild[];
  groups: readonly BoardGroup[];
  groupSize: number;
  sessions?: number;
  needs: readonly BoardNeed[];
}): BoardModel {
  return {
    kinds: {
      qualification: door(
        "qualification",
        "seat",
        buildGroupDoor(input.groups, input.groupSize, input.sessions),
      ),
      monthly: door("monthly", "child", buildBoard(input.children)),
      in_kind: door("in_kind", "item", buildNeedDoor(input.needs)),
    },
  };
}
