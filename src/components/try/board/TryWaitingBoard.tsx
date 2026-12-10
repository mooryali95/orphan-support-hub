import { WaitingBoard } from "@/components/board/WaitingBoard";
import { TrySampleChip } from "@/components/try/TryOwnerNote";
import type { BoardTile } from "@/lib/board/model";
import { registerBoardDemos } from "@/lib/try-board-source";

registerBoardDemos();

/** where a trial tile leads: the shared support sheet, never a sheet of the board's own */
const tileHref = (tile: BoardTile) =>
  tile.kind === "monthly"
    ? `/try/${encodeURIComponent(tile.id)}`
    : tile.kind === "qualification"
      ? `/try/support?c=${tile.co}&kind=qualification`
      : `/try/support?c=${tile.co}&r=${encodeURIComponent(tile.region ?? "")}&kind=in_kind`;

/**
 * «لوحة الانتظار» في التجربة: المحرّك المشترك (`src/components/board`) ببيانات العيّنة التي
 * يسجّلها `try-board-source` في منفذ البيانات، وشريحة «عيّنة» على العنوان وكلّ رقم.
 */
export function TryWaitingBoard() {
  return <WaitingBoard sample={<TrySampleChip />} tileHref={tileHref} />;
}
