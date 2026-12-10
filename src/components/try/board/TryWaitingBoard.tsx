import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Hourglass, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { TrySampleChip } from "@/components/try/TryOwnerNote";
import { countryName } from "@/lib/countries";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import {
  buildBoard,
  fitsLabel,
  squarify,
  type BoardCountry,
  type BoardRegion,
  type BoardRegionId,
  type BoardTile,
  type Rect,
} from "@/lib/try-board";
import { TRY_CHILDREN, type TryChild } from "@/lib/try-demo";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/try/board/TryWaitingBoard", {
  ar: {
    note: "أطفالٌ نموذجيون متخيَّلون، لا أطفال حقيقيون ولا أرقام حقيقية.",
    lead: (n: string) =>
      `${n} طفلاً نموذجياً ينتظرون كافلاً، مجمّعين بالإقليم ثم بالدولة، وكلّ طفلٍ مربّعٌ واحد.`,
    howTitle: "كيف تقرأ اللوحة",
    area: "المساحة: ما بقي من حاجة الطفل الشهرية",
    colour: "اللون: الإقليم",
    waiting: "ينتظر كافلاً",
    partial: "مكفول جزئياً (مخطّط)",
    newest: "انضمّ حديثاً",
    longest: "ينتظر منذ أطول مدة",
    howOpen: "اضغط إقليماً لتكبيره، ثم دولةً، ثم مربّعاً لفتح ملفّ الطفل.",
    regions: {
      mena: "الشرق الأوسط وشمال أفريقيا",
      africa: "أفريقيا",
      asia: "آسيا",
      europe: "أوروبا",
      americas: "الأمريكتان",
      oceania: "أوقيانوسيا",
    },
    kids: (n: string) => `${n} طفلاً`,
    count: (n: string) => `${n} ينتظرون`,
    region: (name: string, n: string, c: string) =>
      `${name}: ${n} طفلاً ينتظرون في ${c} دولة. افتح الإقليم`,
    country: (name: string, n: string, p: string) =>
      `${name}: ${n} ينتظرون، منهم ${p} مكفولون جزئياً. افتح الدولة`,
    tile: (state: string, days: string) => `${state}، ينتظر منذ ${days} يوماً. افتح الملفّ`,
    tileMarked: (state: string, days: string, mark: string) =>
      `${state}، ينتظر منذ ${days} يوماً، ${mark}. افتح الملفّ`,
    back: "رجوع",
    all: "كلّ الأقاليم",
    tableTitle: "اللوحة جدولاً",
    countryCol: "الدولة",
    regionCol: "الإقليم",
    waitingCol: "ينتظر كافلاً",
    partialCol: "مكفول جزئياً",
    total: "المجموع",
    empty: "لا أطفال نموذجيين ينتظرون الآن.",
    loading: "تُحمَّل اللوحة…",
    children: "الأطفال في هذه الدولة",
  },
  en: {
    note: "Imagined sample children: not real children and not real figures.",
    lead: (n: string) =>
      `${n} sample children waiting for a sponsor, grouped by region and then country. Each child is one tile.`,
    howTitle: "How to read it",
    area: "Area: what remains of the child's monthly need",
    colour: "Colour: the region",
    waiting: "Waiting for a sponsor",
    partial: "Partly sponsored (striped)",
    newest: "Joined recently",
    longest: "Waiting the longest",
    howOpen: "Press a region to zoom in, then a country, then a tile to open the child's file.",
    regions: {
      mena: "Middle East and North Africa",
      africa: "Africa",
      asia: "Asia",
      europe: "Europe",
      americas: "The Americas",
      oceania: "Oceania",
    },
    kids: (n: string) => `${n} children`,
    count: (n: string) => `${n} waiting`,
    region: (name: string, n: string, c: string) =>
      `${name}: ${n} children waiting in ${c} countries. Open the region`,
    country: (name: string, n: string, p: string) =>
      `${name}: ${n} waiting, ${p} of them partly sponsored. Open the country`,
    tile: (state: string, days: string) => `${state}, waiting for ${days} days. Open the file`,
    tileMarked: (state: string, days: string, mark: string) =>
      `${state}, waiting for ${days} days, ${mark}. Open the file`,
    back: "Back",
    all: "All regions",
    tableTitle: "The board as a table",
    countryCol: "Country",
    regionCol: "Region",
    waitingCol: "Waiting",
    partialCol: "Partly sponsored",
    total: "Total",
    empty: "No sample children are waiting right now.",
    loading: "Loading the board…",
    children: "Children in this country",
  },
});

/** one calm product colour per region; the same utilities follow the light and dark themes */
const REGION_FILL: Record<BoardRegionId, string> = {
  mena: "fill-primary",
  africa: "fill-gold",
  asia: "fill-gold-ink",
  europe: "fill-info",
  americas: "fill-success",
  oceania: "fill-graphite",
};
const REGION_BG: Record<BoardRegionId, string> = {
  mena: "bg-primary",
  africa: "bg-gold",
  asia: "bg-gold-ink",
  europe: "bg-info",
  americas: "bg-success",
  oceania: "bg-graphite",
};

const PATTERN = "try-board-hatch";
const REGION_BAND = 34;
const COUNTRY_BAND = 22;
const PAD = 2;

type Focus = { region?: BoardRegionId; country?: string };

function TileShape({ r, tile, fill }: { r: Rect; tile: BoardTile; fill: string }) {
  const w = Math.max(0, r.w - 1);
  const h = Math.max(0, r.h - 1);
  const icon = Math.min(14, w - 4, h - 4);
  return (
    <>
      <rect x={r.x} y={r.y} width={w} height={h} rx={1.5} className={fill} />
      {tile.state === "partial" && (
        <rect x={r.x} y={r.y} width={w} height={h} rx={1.5} fill={`url(#${PATTERN})`} />
      )}
      {tile.mark && icon >= 8 && (
        <g className="text-background">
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

function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [box, setBox] = useState({ w: 0, vh: 800 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setBox({ w: el.clientWidth, vh: window.innerHeight });
    read();
    if (typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box] as const;
}

const inset = (r: Rect, top: number): Rect => ({
  x: r.x + PAD,
  y: r.y + PAD + top,
  w: Math.max(0, r.w - PAD * 2),
  h: Math.max(0, r.h - PAD * 2 - top),
});

/**
 * «لوحة الانتظار»: أطفال التجربة النموذجيون المنتظرون على شاشةٍ واحدة، إقليمٌ ← دولةٌ ← طفل.
 * لا اسم ولا صورة ولا مدينة على المربّع، ولا رقم مبلغ، ولا كلمة استعجال.
 */
export function TryWaitingBoard() {
  const t = useCopy(COPY);
  const locale = useLocale();
  const navigate = useNavigate();
  const [kids, setKids] = useState<TryChild[] | null>(null);
  const [focus, setFocus] = useState<Focus>({});
  const [phone, setPhone] = useState(false);
  const [ref, { w: width, vh }] = useBox<HTMLDivElement>();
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

  const regions = useMemo(() => (kids ? buildBoard(kids) : []), [kids]);
  const total = regions.reduce((s, r) => s + r.children, 0);
  const regionName = (id: BoardRegionId) => t.regions[id];
  const coName = (co: string) => countryName(co, locale);
  const fRegion = regions.find((r) => r.id === focus.region);
  const fCountry = fRegion?.countries.find((c) => c.id === focus.country);
  const open = (id: string) => void navigate({ to: "/try/$childId", params: { childId: id } });
  const tileLabel = (tile: BoardTile) => {
    const state = tile.state === "waiting" ? t.waiting : t.partial;
    return tile.mark
      ? t.tileMarked(state, n(tile.waitingDays), t[tile.mark])
      : t.tile(state, n(tile.waitingDays));
  };

  // the whole board in about one viewport at desktop width
  const height = Math.round(Math.max(360, Math.min(vh * 0.8, 760)));
  const full: Rect = { x: 0, y: 0, w: width, h: height };

  type CountryBox = BoardCountry & Rect & { region: BoardRegionId; tiles2: (BoardTile & Rect)[] };
  type RegionBox = BoardRegion & Rect & { boxes: CountryBox[] };
  const layout = useMemo<RegionBox[]>(() => {
    if (width <= 0) return [];
    const shown = fRegion ? [fRegion] : regions;
    return squarify(shown, full).map((r) => {
      const countries = fCountry ? [fCountry] : r.countries;
      const boxes = squarify(countries, inset(r, REGION_BAND)).map((c) => {
        const band = !fCountry && fitsLabel(coName(c.id), c, 44) ? COUNTRY_BAND : 0;
        return {
          ...c,
          region: r.id,
          tiles2: squarify(c.tiles, inset(c, band)),
        };
      });
      return { ...r, boxes };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regions, fRegion, fCountry, width, height, locale]);

  const legend = (
    <section aria-labelledby="board-how" className="rounded-2xl border border-border bg-card p-4">
      <h2 id="board-how" className="text-title font-bold">
        {t.howTitle}
      </h2>
      <p className="mt-2 text-small font-semibold">{t.area}</p>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-small">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-4 rounded-sm bg-muted-foreground" />
          {t.waiting}
        </li>
        <li className="flex items-center gap-2">
          <svg aria-hidden="true" className="size-4 rounded-sm" viewBox="0 0 16 16">
            <rect width="16" height="16" className="fill-muted-foreground" />
            <rect width="16" height="16" fill={`url(#${PATTERN})`} />
          </svg>
          {t.partial}
        </li>
        <li className="flex items-center gap-2">
          <Sparkles aria-hidden="true" className="size-4 text-foreground" />
          {t.newest}
        </li>
        <li className="flex items-center gap-2">
          <Hourglass aria-hidden="true" className="size-4 text-foreground" />
          {t.longest}
        </li>
      </ul>
      <p className="mt-3 text-small font-semibold">{t.colour}</p>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-small">
        {regions.map((r) => (
          <li key={r.id} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn("size-4 rounded-sm", REGION_BG[r.id])} />
            {regionName(r.id)}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-small text-muted-foreground">{t.howOpen}</p>
    </section>
  );

  const table = (
    <details className="rounded-2xl border border-border bg-card p-4">
      <summary className="min-h-11 cursor-pointer content-center text-body font-bold">
        {t.tableTitle}
      </summary>
      <div className="mt-3 max-h-96 overflow-y-auto">
        <table className="w-full text-small">
          <thead>
            <tr className="text-muted-foreground">
              <th scope="col" className="py-1 text-start font-semibold">
                {t.countryCol}
              </th>
              <th scope="col" className="py-1 text-start font-semibold">
                {t.regionCol}
              </th>
              <th scope="col" className="py-1 text-start font-semibold">
                {t.waitingCol}
              </th>
              <th scope="col" className="py-1 text-start font-semibold">
                {t.partialCol}
              </th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {regions.flatMap((r) =>
              r.countries.map((c) => (
                <tr key={c.id} className="border-t border-border">
                  <th scope="row" className="py-1.5 text-start font-semibold">
                    {coName(c.id)}
                  </th>
                  <td>{regionName(r.id)}</td>
                  <td>{n(c.tiles.length)}</td>
                  <td>{n(c.partial)}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
    </details>
  );

  const back = () =>
    setFocus(focus.country && focus.region && !phone ? { region: focus.region } : {});
  const crumbs = (focus.region || focus.country) && (
    <div className="flex flex-wrap items-center gap-3" aria-live="polite">
      <button
        type="button"
        onClick={back}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-input px-4 text-small font-bold hover:border-primary/50"
      >
        <ArrowRight aria-hidden="true" className="size-4 ltr:-scale-x-100" />
        {focus.country && !phone ? regionName(focus.region!) : t.all}
      </button>
      <h2 className="text-h3 font-bold">
        {fCountry
          ? `${coName(fCountry.id)} · ${t.count(n(fCountry.tiles.length))}`
          : fRegion
            ? `${regionName(fRegion.id)} · ${t.kids(n(fRegion.children))}`
            : null}
      </h2>
    </div>
  );

  const tileLink = (tile: BoardTile, className: string, children: ReactNode) => (
    <a
      key={tile.id}
      href={`/try/${tile.id}`}
      aria-label={tileLabel(tile)}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        open(tile.id);
      }}
    >
      {children}
    </a>
  );

  const phoneView = fCountry ? (
    <ul aria-label={t.children} className="flex flex-wrap gap-1.5">
      {fCountry.tiles.map((tile) => (
        <li key={tile.id}>
          {tileLink(
            tile,
            cn(
              "relative flex size-11 items-center justify-center overflow-hidden rounded-md text-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              REGION_BG[focus.region!],
            ),
            <>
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
            </>,
          )}
        </li>
      ))}
    </ul>
  ) : (
    <div className="space-y-6">
      {(fRegion ? [fRegion] : regions).map((r) => {
        const max = Math.max(...r.countries.map((c) => c.value));
        return (
          <section key={r.id} aria-label={regionName(r.id)}>
            <h3 className="flex items-center gap-2 text-title font-bold">
              <span aria-hidden="true" className={cn("size-3 rounded-sm", REGION_BG[r.id])} />
              {regionName(r.id)}
              <span className="text-small font-normal text-muted-foreground">
                {t.kids(n(r.children))}
              </span>
            </h3>
            <ul className="mt-2 space-y-1">
              {r.countries.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setFocus({ region: r.id, country: c.id })}
                    aria-label={t.country(coName(c.id), n(c.tiles.length), n(c.partial))}
                    className="block min-h-11 w-full rounded-lg px-1 py-1.5 text-start hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex items-baseline justify-between gap-2 text-small">
                      <span className="min-w-0 font-bold break-words">{coName(c.id)}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {t.count(n(c.tiles.length))}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn("mt-1 block h-2.5 rounded-full", REGION_BG[r.id])}
                      style={{ width: `${Math.max(4, (c.value / max) * 100)}%` }}
                    />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );

  const desktopView = (
    <div className="relative" style={{ height }}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="absolute inset-0"
        role={fCountry ? "group" : undefined}
        aria-label={fCountry ? t.children : undefined}
        aria-hidden={fCountry ? undefined : true}
      >
        {layout.map((r) => (
          <g key={r.id}>
            <rect
              x={r.x + 1}
              y={r.y + 1}
              width={Math.max(0, r.w - 2)}
              height={Math.max(0, r.h - 2)}
              rx={10}
              className="fill-card stroke-border"
            />
            {r.boxes.map((c) => (
              <g key={c.id}>
                <rect
                  x={c.x}
                  y={c.y}
                  width={Math.max(0, c.w - 1)}
                  height={Math.max(0, c.h - 1)}
                  rx={3}
                  className="fill-secondary"
                />
                {c.tiles2.map((tile) =>
                  fCountry ? (
                    tileLink(
                      tile,
                      "outline-none [&:focus-visible>rect:first-child]:stroke-ring [&:focus-visible>rect:first-child]:stroke-[3]",
                      <TileShape r={tile} tile={tile} fill={REGION_FILL[r.id]} />,
                    )
                  ) : (
                    <TileShape key={tile.id} r={tile} tile={tile} fill={REGION_FILL[r.id]} />
                  ),
                )}
              </g>
            ))}
          </g>
        ))}
      </svg>
      {layout.map((r) => (
        <div key={r.id}>
          {fRegion ? (
            <span
              className="pointer-events-none absolute flex items-center gap-2 px-2 text-title font-bold"
              style={{ left: r.x, top: r.y + 4, width: r.w }}
            >
              <span aria-hidden="true" className={cn("size-3 rounded-sm", REGION_BG[r.id])} />
              {regionName(r.id)}
              <span className="text-small font-normal text-muted-foreground">
                {t.kids(n(r.children))}
              </span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setFocus({ region: r.id })}
              aria-label={t.region(regionName(r.id), n(r.children), n(r.countries.length))}
              title={regionName(r.id)}
              className="absolute flex items-start gap-2 rounded-xl px-2 pt-1 text-start text-title font-bold outline-none hover:bg-foreground/5 focus-visible:ring-[3px] focus-visible:ring-ring"
              style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
            >
              <span
                aria-hidden="true"
                className={cn("mt-2 size-3 shrink-0 rounded-sm", REGION_BG[r.id])}
              />
              <span className="min-w-0">
                {regionName(r.id)}{" "}
                <span className="text-small font-normal text-muted-foreground">
                  {t.kids(n(r.children))}
                </span>
              </span>
            </button>
          )}
          {fRegion &&
            !fCountry &&
            r.boxes.map((c) => {
              const name = coName(c.id);
              const label = fitsLabel(name, c, 44);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setFocus({ region: r.id, country: c.id })}
                  aria-label={t.country(name, n(c.tiles.length), n(c.partial))}
                  title={name}
                  className="absolute flex items-start rounded-sm text-start outline-none hover:bg-foreground/10 focus-visible:ring-[3px] focus-visible:ring-ring"
                  style={{ left: c.x, top: c.y, width: c.w, height: c.h }}
                >
                  {label && (
                    <span className="block px-1.5 text-caption font-semibold whitespace-nowrap">
                      {name}
                    </span>
                  )}
                </button>
              );
            })}
          {!fRegion &&
            r.boxes.map(
              (c) =>
                fitsLabel(coName(c.id), c, 44) && (
                  <span
                    key={c.id}
                    aria-hidden="true"
                    className="pointer-events-none absolute px-1.5 text-caption font-semibold whitespace-nowrap"
                    style={{ left: c.x, top: c.y }}
                  >
                    {coName(c.id)}
                  </span>
                ),
            )}
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* the hatch pattern lives once, for the key and the board alike */}
      <svg aria-hidden="true" width="0" height="0" className="absolute">
        <defs>
          <pattern
            id={PATTERN}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="2.5" height="6" className="fill-background/70" />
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
      {crumbs}

      <div ref={ref} className="w-full min-w-0">
        {!kids ? (
          <div role="status" className="h-80 animate-pulse rounded-2xl bg-secondary">
            <span className="sr-only">{t.loading}</span>
          </div>
        ) : regions.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-8 text-center text-small text-muted-foreground">
            {t.empty}
          </p>
        ) : phone ? (
          phoneView
        ) : (
          desktopView
        )}
      </div>

      {kids && regions.length > 0 && table}
    </div>
  );
}
