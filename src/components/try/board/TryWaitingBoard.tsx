import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Hourglass, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { TrySampleChip } from "@/components/try/TryOwnerNote";
import { countryName } from "@/lib/countries";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import {
  BOARD_MIN_GROUP,
  buildBoard,
  OTHER,
  squarify,
  type BoardGroup,
  type BoardTile,
  type Rect,
} from "@/lib/try-board";
import { TRY_CHILDREN, type TryChild } from "@/lib/try-demo";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/try/board/TryWaitingBoard", {
  ar: {
    note: "أطفالٌ نموذجيون متخيَّلون، لا أطفال حقيقيون ولا أرقام حقيقية.",
    lead: (n: string) =>
      `${n} طفلاً نموذجياً ينتظرون كافلاً، كلّ طفلٍ مربّعٌ واحد، ومساحة الدولة عدد من ينتظر فيها.`,
    howTitle: "كيف تقرأ اللوحة",
    waiting: "ينتظر كافلاً",
    partial: "مكفول جزئياً",
    newest: "انضمّ حديثاً",
    longest: "ينتظر منذ أطول مدة",
    howOpen: "اضغط دولةً لتكبيرها، ثم اضغط مربّعاً لفتح ملفّ الطفل.",
    other: "أخرى",
    otherHint: (n: string) => `دولٌ فيها أقلّ من ${n} أطفال`,
    count: (n: string) => `${n} ينتظرون`,
    block: (name: string, n: string, p: string) =>
      `${name}: ${n} ينتظرون، منهم ${p} مكفولون جزئياً. افتح الدولة`,
    tile: (state: string, days: string) => `${state}، ينتظر منذ ${days} يوماً. افتح الملفّ`,
    tileMarked: (state: string, days: string, mark: string) =>
      `${state}، ينتظر منذ ${days} يوماً، ${mark}. افتح الملفّ`,
    back: "كلّ الدول",
    tableTitle: "اللوحة جدولاً",
    country: "الدولة",
    total: "المجموع",
    empty: "لا أطفال نموذجيين ينتظرون الآن.",
    loading: "تُحمَّل اللوحة…",
    children: "الأطفال في هذه الدولة",
  },
  en: {
    note: "Imagined sample children: not real children and not real figures.",
    lead: (n: string) =>
      `${n} sample children waiting for a sponsor. Each child is one tile, and each country's area is the number waiting there.`,
    howTitle: "How to read it",
    waiting: "Waiting for a sponsor",
    partial: "Partly sponsored",
    newest: "Joined recently",
    longest: "Waiting the longest",
    howOpen: "Press a country to zoom in, then press a tile to open the child's file.",
    other: "Other",
    otherHint: (n: string) => `Countries with fewer than ${n} children`,
    count: (n: string) => `${n} waiting`,
    block: (name: string, n: string, p: string) =>
      `${name}: ${n} waiting, ${p} of them partly sponsored. Open the country`,
    tile: (state: string, days: string) => `${state}, waiting for ${days} days. Open the file`,
    tileMarked: (state: string, days: string, mark: string) =>
      `${state}, waiting for ${days} days, ${mark}. Open the file`,
    back: "All countries",
    tableTitle: "The board as a table",
    country: "Country",
    total: "Total",
    empty: "No sample children are waiting right now.",
    loading: "Loading the board…",
    children: "Children in this country",
  },
});

const GAP = 3;
const PATTERN = "try-board-hatch";

/** a tile's fill and pattern: colour plus hatching, so the state never rests on colour alone */
function TileShape({ r, tile }: { r: Rect; tile: BoardTile }) {
  const w = Math.max(0, r.w - 1.5);
  const h = Math.max(0, r.h - 1.5);
  const icon = Math.min(14, w - 4, h - 4);
  return (
    <>
      <rect
        x={r.x}
        y={r.y}
        width={w}
        height={h}
        rx={2}
        className={tile.state === "waiting" ? "fill-primary" : "fill-gold"}
      />
      {tile.state === "partial" && (
        <rect x={r.x} y={r.y} width={w} height={h} rx={2} fill={`url(#${PATTERN})`} />
      )}
      {tile.mark && icon >= 8 && (
        <g className="text-primary-foreground">
          {tile.mark === "newest" ? (
            <Sparkles x={r.x + 2} y={r.y + 2} width={icon} height={icon} strokeWidth={2.5} />
          ) : (
            <Hourglass x={r.x + 2} y={r.y + 2} width={icon} height={icon} strokeWidth={2.5} />
          )}
        </g>
      )}
    </>
  );
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    if (typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/**
 * «لوحة الانتظار»: أطفال التجربة النموذجيون المنتظرون على شاشةٍ واحدة. لا اسم ولا صورة
 * ولا مدينة على المربّع، ولا كلمة استعجال: الحالة ومدّة الانتظار فقط.
 */
export function TryWaitingBoard() {
  const t = useCopy(COPY);
  const locale = useLocale();
  const navigate = useNavigate();
  const [kids, setKids] = useState<TryChild[] | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [phone, setPhone] = useState(false);
  const [ref, width] = useWidth<HTMLDivElement>();
  const n = (v: number) => v.toLocaleString(locale, { numberingSystem: "latn" });

  useEffect(() => {
    let live = true;
    // أطفال الدول المولَّدون يُحمَّلون عند الحاجة، كما في دليل التجربة
    void import("@/lib/try-world").then((m) => {
      if (live) setKids([...TRY_CHILDREN, ...m.WORLD_CHILDREN, ...m.WORLD_EXTRA_CHILDREN]);
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const apply = () => setPhone(mq.matches);
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);

  const groups = useMemo(() => (kids ? buildBoard(kids) : []), [kids]);
  const total = groups.reduce((s, g) => s + g.tiles.length, 0);
  const nameOf = (g: BoardGroup) => (g.id === OTHER ? t.other : countryName(g.id, locale));
  const focused = groups.find((g) => g.id === focus) ?? null;
  const open = (id: string) => void navigate({ to: "/try/$childId", params: { childId: id } });
  const tileLabel = (tile: BoardTile) => {
    const state = tile.state === "waiting" ? t.waiting : t.partial;
    return tile.mark
      ? t.tileMarked(state, n(tile.waitingDays), t[tile.mark])
      : t.tile(state, n(tile.waitingDays));
  };

  // كلّ دولةٍ تأخذ ما يكفي لاسمها وعددها: الطول يتبع عدد الدول، بحدٍّ أعلى
  const height = Math.round(
    focused
      ? Math.max(320, Math.min(640, width * 0.62))
      : Math.max(
          320,
          Math.min(1600, Math.max(width * 0.62, (groups.length * 92 * 92) / Math.max(1, width))),
        ),
  );
  const blocks = useMemo(
    () =>
      width > 0
        ? squarify(
            (focused ? [focused] : groups).map((g) => ({ ...g, value: g.tiles.length })),
            { x: 0, y: 0, w: width, h: height },
          )
        : [],
    [groups, focused, width, height],
  );
  const LABEL = 28;
  const tilesOf = (b: (typeof blocks)[number]) => {
    const inner = {
      x: b.x + GAP,
      y: b.y + GAP + (b.h > 56 ? LABEL : 0),
      w: b.w - GAP * 2,
      h: b.h - GAP * 2 - (b.h > 56 ? LABEL : 0),
    };
    return squarify(
      b.tiles.map((tile) => ({ ...tile, value: 1 })),
      inner,
    );
  };

  const legend = (
    <section aria-labelledby="board-how" className="rounded-2xl border border-border bg-card p-4">
      <h2 id="board-how" className="text-title font-bold">
        {t.howTitle}
      </h2>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-small">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-4 rounded-sm bg-primary" />
          {t.waiting}
        </li>
        <li className="flex items-center gap-2">
          <svg aria-hidden="true" className="size-4 rounded-sm" viewBox="0 0 16 16">
            <rect width="16" height="16" className="fill-gold" />
            <rect width="16" height="16" fill={`url(#${PATTERN})`} />
          </svg>
          {t.partial}
        </li>
        <li className="flex items-center gap-2">
          <Sparkles aria-hidden="true" className="size-4 text-primary" />
          {t.newest}
        </li>
        <li className="flex items-center gap-2">
          <Hourglass aria-hidden="true" className="size-4 text-primary" />
          {t.longest}
        </li>
      </ul>
      <p className="mt-2 text-small text-muted-foreground">{t.howOpen}</p>
    </section>
  );

  const table = (
    <details className="rounded-2xl border border-border bg-card p-4">
      <summary className="min-h-11 cursor-pointer content-center text-body font-bold">
        {t.tableTitle}
      </summary>
      <table className="mt-3 w-full text-small">
        <thead>
          <tr className="text-start text-muted-foreground">
            <th scope="col" className="py-1 text-start font-semibold">
              {t.country}
            </th>
            <th scope="col" className="py-1 text-start font-semibold">
              {t.waiting}
            </th>
            <th scope="col" className="py-1 text-start font-semibold">
              {t.partial}
            </th>
            <th scope="col" className="py-1 text-start font-semibold">
              {t.total}
            </th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {groups.map((g) => (
            <tr key={g.id} className="border-t border-border">
              <th scope="row" className="py-1.5 text-start font-semibold">
                {nameOf(g)}
              </th>
              <td>{n(g.waiting)}</td>
              <td>{n(g.partial)}</td>
              <td>{n(g.tiles.length)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );

  const backButton = focused && (
    <button
      type="button"
      onClick={() => setFocus(null)}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-input px-4 text-small font-bold hover:border-primary/50"
    >
      <ArrowRight aria-hidden="true" className="size-4 ltr:-scale-x-100" />
      {t.back}
    </button>
  );

  return (
    <div className="space-y-5">
      {/* the hatch pattern lives once, for the legend and the board alike */}
      <svg aria-hidden="true" width="0" height="0" className="absolute">
        <defs>
          <pattern
            id={PATTERN}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="2" height="6" className="fill-foreground/35" />
          </pattern>
        </defs>
      </svg>

      <div className="flex flex-wrap items-center gap-2">
        <TrySampleChip />
        <p role="note" className="text-small text-muted-foreground">
          {t.note}
        </p>
      </div>
      {kids && <p className="text-body text-muted-foreground">{t.lead(n(total))}</p>}
      {legend}

      <div className="flex flex-wrap items-center gap-3" aria-live="polite">
        {backButton}
        {focused && (
          <h2 className="text-h3 font-bold">
            {nameOf(focused)} · {t.count(n(focused.tiles.length))}
          </h2>
        )}
      </div>

      <div ref={ref} className="w-full min-w-0">
        {!kids ? (
          <div
            role="status"
            className="h-80 animate-pulse rounded-2xl bg-secondary text-small text-muted-foreground"
          >
            <span className="sr-only">{t.loading}</span>
          </div>
        ) : groups.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-8 text-center text-small text-muted-foreground">
            {t.empty}
          </p>
        ) : phone ? (
          focused ? (
            <section aria-label={t.children}>
              <ul className="flex flex-wrap gap-1.5">
                {focused.tiles.map((tile) => (
                  <li key={tile.id}>
                    <a
                      href={`/try/${tile.id}`}
                      aria-label={tileLabel(tile)}
                      onClick={(e) => {
                        e.preventDefault();
                        open(tile.id);
                      }}
                      className={cn(
                        "relative flex size-11 items-center justify-center overflow-hidden rounded-md text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                        tile.state === "waiting" ? "bg-primary" : "bg-gold",
                      )}
                    >
                      {tile.state === "partial" && (
                        <svg aria-hidden="true" className="absolute inset-0 size-full">
                          <rect width="100%" height="100%" fill={`url(#${PATTERN})`} />
                        </svg>
                      )}
                      {tile.mark === "newest" && (
                        <Sparkles aria-hidden="true" className="relative size-4" />
                      )}
                      {tile.mark === "longest" && (
                        <Hourglass aria-hidden="true" className="relative size-4" />
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <ul className="space-y-2">
              {groups.map((g) => {
                const max = groups[0] ? Math.max(...groups.map((x) => x.tiles.length)) : 1;
                return (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => setFocus(g.id)}
                      aria-label={t.block(nameOf(g), n(g.tiles.length), n(g.partial))}
                      className="block min-h-11 w-full rounded-lg px-1 py-1.5 text-start hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex items-baseline justify-between gap-2 text-small">
                        <span className="min-w-0 truncate font-bold">{nameOf(g)}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {t.count(n(g.tiles.length))}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className="mt-1 flex h-3 overflow-hidden rounded-full"
                        style={{ width: `${(g.tiles.length / max) * 100}%` }}
                      >
                        <span className="bg-primary" style={{ flexGrow: g.waiting }} />
                        <svg className="bg-gold" style={{ flexGrow: g.partial }}>
                          <rect width="100%" height="100%" fill={`url(#${PATTERN})`} />
                        </svg>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        ) : (
          <div className="relative" style={{ height }}>
            <svg
              width={width}
              height={height}
              viewBox={`0 0 ${width} ${height}`}
              className="absolute inset-0"
              role={focused ? "group" : undefined}
              aria-label={focused ? t.children : undefined}
              aria-hidden={focused ? undefined : true}
            >
              {blocks.map((b) => (
                <g key={b.id}>
                  <rect
                    x={b.x + 1}
                    y={b.y + 1}
                    width={Math.max(0, b.w - 2)}
                    height={Math.max(0, b.h - 2)}
                    rx={8}
                    className="fill-card stroke-border"
                  />
                  {tilesOf(b).map((tile) =>
                    focused ? (
                      <a
                        key={tile.id}
                        href={`/try/${tile.id}`}
                        aria-label={tileLabel(tile)}
                        className="outline-none [&:focus-visible>rect:first-child]:stroke-ring [&:focus-visible>rect:first-child]:stroke-[3]"
                        onClick={(e) => {
                          e.preventDefault();
                          open(tile.id);
                        }}
                      >
                        <TileShape r={tile} tile={tile} />
                      </a>
                    ) : (
                      <TileShape key={tile.id} r={tile} tile={tile} />
                    ),
                  )}
                </g>
              ))}
            </svg>
            {!focused &&
              blocks.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setFocus(b.id)}
                  aria-label={t.block(nameOf(b), n(b.tiles.length), n(b.partial))}
                  title={b.id === OTHER ? t.otherHint(n(BOARD_MIN_GROUP)) : undefined}
                  className="absolute rounded-lg text-start outline-none hover:bg-foreground/5 focus-visible:ring-[3px] focus-visible:ring-ring"
                  style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
                >
                  {b.h > 56 && b.w > 64 && (
                    <span className="flex items-baseline gap-2 truncate px-2 pt-1 text-small">
                      <span className="truncate font-bold">{nameOf(b)}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {n(b.tiles.length)}
                      </span>
                    </span>
                  )}
                </button>
              ))}
          </div>
        )}
      </div>

      {kids && groups.length > 0 && table}
    </div>
  );
}
