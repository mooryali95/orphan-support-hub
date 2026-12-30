import { useEffect, type ComponentProps } from "react";

import { WaitingBoard } from "@/components/board/WaitingBoard";
import { boardHallHref, boardTransit, type BoardSearch } from "@/lib/board/link-state";
import type { BoardTile } from "@/lib/board/model";
import { registerBoardDemos } from "@/lib/try-board-source";
import { rememberBoardPlace } from "@/lib/try-board-place";

registerBoardDemos();

/** where a trial tile leads: the shared support sheet, never a sheet of the board's own */
const tileHref = (tile: BoardTile) =>
  tile.kind === "monthly"
    ? `/try/${encodeURIComponent(tile.id)}`
    : tile.kind === "qualification"
      ? `/try/support?c=${tile.co}&kind=qualification`
      : `/try/support?c=${tile.co}&r=${encodeURIComponent(tile.region ?? "")}&kind=in_kind`;

/** the trial hall on the chosen country (`try=1`), returning to this board as it was */
const hallHref = (s: BoardSearch) => boardHallHref(s, { trial: true, board: "/try/board" });

/** the trial map on the chosen country; it takes only the kinds it supports from the map */
const mapHref = (s: BoardSearch) => {
  const t = boardTransit(s);
  const q = new URLSearchParams();
  if (t.c) q.set("c", t.c);
  if (t.r) q.set("r", t.r);
  if (t.kind === "qualification" || t.kind === "in_kind") q.set("kind", t.kind);
  return `/try/support?${q.toString()}`;
};

/**
 * «لوحة الانتظار» في التجربة: المحرّك المشترك (`src/components/board`) ببيانات العيّنة التي
 * يسجّلها `try-board-source` في منفذ البيانات، والرأس الموحّد يحمل «محاكاة» داخل كلّ رقم. الحالة في
 * الرابط (`c` `r` `kind` `lens` `z` `sel`)، والدولة المختارة تُذكر لـ«أثري» كي يعود إليها.
 */
export function TryWaitingBoard({
  header,
  search,
  onSearch,
}: {
  header: ComponentProps<typeof WaitingBoard>["header"];
  search: BoardSearch;
  onSearch: (next: BoardSearch) => void;
}) {
  // the place the link opened on counts too (a visitor who came from the map)
  useEffect(() => rememberBoardPlace(search), [search]);
  return (
    <WaitingBoard
      header={header}
      tileHref={tileHref}
      search={search}
      onSearch={onSearch}
      hallHref={hallHref}
      mapHref={mapHref}
    />
  );
}
