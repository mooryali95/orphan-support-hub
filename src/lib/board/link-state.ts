/**
 * الحالة المشتركة في الرابط بين «لوحة الانتظار» والخريطة والقاعة و«أثري»
 * (`docs/design/waiting-board.ar.md` 4.1): مفاتيح القاعة نفسها (`parseHallSearch`) فلا يُترجم
 * شيء. `c` الدولة، `r` المنطقة، `kind` النوع، `lens` العدسة، `z` الدرجة 0 إلى 3، `sel` المربّع
 * المفتوح (في التجربة فقط). الانتقال بين الأسطح يحمل `c` و`r` و`kind` وحدها، والباقي محلّيّ.
 * خالصٌ لا يستورد ملفّ تجربة؛ يُختبر وحده (`link-state.test.ts`).
 */
import type { GivingTrack } from "@/config/giving-tracks";
import type { Lens } from "@/lib/board/lenses";

/*
 * Light on purpose: the route's `validateSearch` runs in the shared entry, so the kinds and the
 * lenses are spelled here (equal to `GIVING_TRACKS` and `LENSES`, locked by the test) instead of
 * importing their modules.
 */
export const LINK_KINDS = ["monthly", "qualification", "in_kind"] as const;
export const LINK_LENSES = ["wait", "gap", "age", "stage", "level"] as const;

export type BoardSearch = {
  c?: string;
  r?: string;
  kind?: GivingTrack;
  lens?: Lens;
  z?: 0 | 1 | 2 | 3;
  sel?: string;
};

const text = (v: unknown, shape: RegExp) => (typeof v === "string" && shape.test(v) ? v : null);

/** checks each key by shape only; what is not in the source is ignored where it is resolved */
export function parseBoardSearch(raw: Record<string, unknown>, opts: { sel?: boolean } = {}) {
  const out: BoardSearch = {};
  const c = text(raw["c"], /^[A-Z]{2}$/);
  const r = text(raw["r"], /^[A-Za-z0-9-]{1,32}$/);
  const kind = raw["kind"];
  const lens = raw["lens"];
  const z = Number(raw["z"]);
  const sel = text(raw["sel"], /^[\w-]{1,64}$/);
  if (c) out.c = c;
  if (c && r) out.r = r;
  if (typeof kind === "string" && (LINK_KINDS as readonly string[]).includes(kind))
    out.kind = kind as GivingTrack;
  if (typeof lens === "string" && (LINK_LENSES as readonly string[]).includes(lens))
    out.lens = lens as Lens;
  if (raw["z"] !== undefined && raw["z"] !== "" && Number.isInteger(z) && z >= 0 && z <= 3)
    out.z = z as 0 | 1 | 2 | 3;
  // a child's id is written in a link only in the trial; the real board never takes one
  if (sel && opts.sel) out.sel = sel;
  return out;
}

/** what travels to another surface: the place and the kind, nothing local to the board */
export const boardTransit = (s: BoardSearch): Pick<BoardSearch, "c" | "r" | "kind"> => ({
  ...(s.c ? { c: s.c } : {}),
  ...(s.c && s.r ? { r: s.r } : {}),
  ...(s.kind ? { kind: s.kind } : {}),
});

/** the board's own search as a query string, in a fixed key order (for `from` and sharing) */
export function boardQuery(s: BoardSearch): string {
  const q = new URLSearchParams();
  for (const k of ["c", "r", "kind", "lens", "z", "sel"] as const) {
    const v = s[k];
    if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  }
  const out = q.toString();
  return out ? `?${out}` : "";
}

/**
 * from the board to the hall: the place and the kind, the mode named explicitly (`try=1` in the
 * trial, `live=1` in the real board), and the board's full search as `from` to come back to.
 */
export function boardHallHref(s: BoardSearch, opts: { trial: boolean; board: string }): string {
  const t = boardTransit(s);
  const q = new URLSearchParams();
  if (t.c) q.set("c", t.c);
  if (t.kind) q.set("kind", t.kind);
  q.set("from", `${opts.board}${boardQuery(s)}`);
  const rest = q.toString();
  return opts.trial ? `/hall?try=1&${rest}` : `/hall?live=1&${rest}`;
}
