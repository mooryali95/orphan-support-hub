/**
 * آخر مكانٍ نظر إليه زائر التجربة على «لوحة الانتظار» (`c` و`kind`)، لرابط «عد إلى اللوحة» في
 * «أثري» بعد الدفع (`docs/design/waiting-board.ar.md` 4.2). راحةٌ لكلّ متصفّح في الجلسة وحدها:
 * يُقرأ ويُكتب داخل try/catch، وغيابه يعيد إلى اللوحة كلّها. لا معرّف طفل فيه.
 */
import {
  boardQuery,
  boardTransit,
  parseBoardSearch,
  type BoardSearch,
} from "@/lib/board/link-state";

const KEY = "kh-board-place";

export function rememberBoardPlace(s: BoardSearch) {
  try {
    const t = boardTransit(s);
    if (t.c || t.kind) window.sessionStorage.setItem(KEY, JSON.stringify(t));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // storage blocked: the link goes back to the whole board
  }
}

/** «عد إلى اللوحة»: the board on the remembered country and kind, at the country's level */
export function boardReturnHref(): string {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    const t = raw ? boardTransit(parseBoardSearch(JSON.parse(raw) as Record<string, unknown>)) : {};
    return `/try/board${boardQuery({ ...t, ...(t.c ? { z: 2 as const } : {}) })}`;
  } catch {
    return "/try/board";
  }
}
