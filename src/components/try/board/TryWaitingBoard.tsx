import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, GraduationCap, HeartHandshake, Package, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { TrySampleChip } from "@/components/try/TryOwnerNote";
import { GIVING_TRACKS, type GivingTrack } from "@/config/giving-tracks";
import { countryName } from "@/lib/countries";
import { defineCopy, useCopy, useLocale, type Locale } from "@/lib/locale";
import {
  buildBoardModel,
  fitsLabel,
  squarify,
  type BoardCountry,
  type BoardDoor,
  type BoardModel,
  type BoardRegion,
  type BoardRegionId,
  type BoardTile,
  type Rect,
} from "@/lib/try-board";
import type { NeedItem } from "@/lib/try-board-needs";
import { TRY_CHILDREN } from "@/lib/try-demo";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/try/board/TryWaitingBoard", {
  ar: {
    note: "أطفالٌ ومجموعاتٌ وحاجاتٌ نموذجية متخيَّلة، لا أرقام حقيقية.",
    heroTitle: "ما ينتظر الدعم الآن",
    legend:
      "كلّ مربّع طفلٌ أو مجموعةٌ أو حاجة. الحجم عددٌ لا مال، ولا يُقارَن بين الأبواب. الألوان حسب: نوع الدعم.",
    waiting: "ينتظر كافلاً",
    waitingAny: "لم يُموَّل بعد",
    partial: "مموَّل جزئياً",
    newest: "انضمّ حديثاً",
    longest: "ينتظر منذ أطول مدة",
    howOpen: "اضغط إقليماً لتكبيره، ثم دولة، ثم مربّعاً لفتحه.",
    kindsLabel: "نوع الدعم",
    all: "الكلّ",
    kinds: { monthly: "كفالة", qualification: "تأهيل", in_kind: "عيني" },
    unitLine: {
      monthly: "طفلاً ينتظرون كافلاً",
      qualification: (g: string) => `مقعداً في ${g} مجموعة تأهيل`,
      in_kind: "قطعة عينية تنتظر",
    },
    doorLine: {
      monthly: (n: string) => `${n} طفلاً ينتظرون كافلاً`,
      qualification: (g: string, s: string) => `${g} مجموعة فيها ${s} مقعداً`,
      in_kind: (n: string) => `${n} قطعة تنتظر`,
    },
    unit: {
      child: (n: string) => `${n} طفلاً`,
      seat: (n: string) => `${n} مقعداً`,
      item: (n: string) => `${n} قطعة`,
    },
    regions: {
      mena: "الشرق الأوسط وشمال أفريقيا",
      africa: "أفريقيا",
      asia: "آسيا",
      europe: "أوروبا",
      americas: "الأمريكتان",
      oceania: "أوقيانوسيا",
    },
    items: { bags: "حقائب مدرسية", clothes: "كسوة", devices: "أجهزة تعليمية" },
    region: (name: string, what: string, c: string) =>
      `${name}: ${what} في ${c} دولة. افتح الإقليم`,
    country: (name: string, what: string) => `${name}: ${what}. افتح الدولة`,
    tile: (state: string, days: string) => `${state}، ينتظر منذ ${days} يوماً. افتح الملفّ`,
    tileMarked: (state: string, days: string, mark: string) =>
      `${state}، ينتظر منذ ${days} يوماً، ${mark}. افتح الملفّ`,
    group: (name: string, s: string, of: string, next: string, sessions: string) =>
      `${name}: ${s} مقاعد من ${of} تنتظر، الجلسة التالية ${next} من ${sessions}. ادعم التأهيل`,
    need: (item: string, place: string, n: string, of: string) =>
      `${item} في ${place}: ${n} من ${of} تنتظر. تبرّع عيناً`,
    back: "رجوع",
    allRegions: "كلّ الأقاليم",
    tableTitle: "اللوحة جدولاً",
    kindCol: "النوع",
    countryCol: "الدولة",
    regionCol: "الإقليم",
    waitingCol: "ينتظر",
    partialCol: "مموَّل جزئياً",
    empty: "لا شيء ينتظر في هذا الباب الآن.",
    loading: "تُحمَّل اللوحة…",
    tiles: "المربّعات في هذه الدولة",
  },
  en: {
    note: "Imagined sample children, groups and needs: not real figures.",
    heroTitle: "What is waiting for support now",
    legend:
      "Each tile is a child, a group or a need. Size is a count, not money, and is never compared across doors. Colours by: kind of support.",
    waiting: "Waiting for a sponsor",
    waitingAny: "Nothing funded yet",
    partial: "Partly funded",
    newest: "Joined recently",
    longest: "Waiting the longest",
    howOpen: "Press a region to zoom in, then a country, then a tile to open it.",
    kindsLabel: "Kind of support",
    all: "All",
    kinds: { monthly: "Sponsorship", qualification: "Qualification", in_kind: "In kind" },
    unitLine: {
      monthly: "children waiting for a sponsor",
      qualification: (g: string) => `seats in ${g} qualification groups`,
      in_kind: "in-kind items waiting",
    },
    doorLine: {
      monthly: (n: string) => `${n} children waiting for a sponsor`,
      qualification: (g: string, s: string) => `${g} groups with ${s} seats`,
      in_kind: (n: string) => `${n} items waiting`,
    },
    unit: {
      child: (n: string) => `${n} children`,
      seat: (n: string) => `${n} seats`,
      item: (n: string) => `${n} items`,
    },
    regions: {
      mena: "Middle East and North Africa",
      africa: "Africa",
      asia: "Asia",
      europe: "Europe",
      americas: "The Americas",
      oceania: "Oceania",
    },
    items: { bags: "School bags", clothes: "Clothing", devices: "Learning devices" },
    region: (name: string, what: string, c: string) =>
      `${name}: ${what} in ${c} countries. Open the region`,
    country: (name: string, what: string) => `${name}: ${what}. Open the country`,
    tile: (state: string, days: string) => `${state}, waiting for ${days} days. Open the file`,
    tileMarked: (state: string, days: string, mark: string) =>
      `${state}, waiting for ${days} days, ${mark}. Open the file`,
    group: (name: string, s: string, of: string, next: string, sessions: string) =>
      `${name}: ${s} of ${of} seats waiting, next session ${next} of ${sessions}. Support qualification`,
    need: (item: string, place: string, n: string, of: string) =>
      `${item} in ${place}: ${n} of ${of} waiting. Give in kind`,
    back: "Back",
    allRegions: "All regions",
    tableTitle: "The board as a table",
    kindCol: "Kind",
    countryCol: "Country",
    regionCol: "Region",
    waitingCol: "Waiting",
    partialCol: "Partly funded",
    empty: "Nothing is waiting in this door right now.",
    loading: "Loading the board…",
    tiles: "Tiles in this country",
  },
});

/** one colour per door, the same token on every surface (`--kind-*` in styles.css) */
const KIND_FILL: Record<GivingTrack, string> = {
  monthly: "fill-kind-monthly",
  qualification: "fill-kind-qualification",
  in_kind: "fill-kind-in-kind",
};
const KIND_TEXT: Record<GivingTrack, string> = {
  monthly: "text-kind-monthly",
  qualification: "text-kind-qualification",
  in_kind: "text-kind-in-kind",
};
const KIND_BG: Record<GivingTrack, string> = {
  monthly: "bg-kind-monthly",
  qualification: "bg-kind-qualification",
  in_kind: "bg-kind-in-kind",
};
const KIND_ICON: Record<GivingTrack, LucideIcon> = {
  monthly: HeartHandshake,
  qualification: GraduationCap,
  in_kind: Package,
};
const UNIT_OF: Record<GivingTrack, "child" | "seat" | "item"> = {
  monthly: "child",
  qualification: "seat",
  in_kind: "item",
};

const REGION_BAND = 26;
const COUNTRY_BAND = 20;

type Choice = "all" | GivingTrack;
type Focus = { region?: BoardRegionId; country?: string };
type Places = typeof import("@/lib/try-places");

type TileBox = BoardTile & Rect;
type CountryBox = BoardCountry & Rect & { label: boolean; tiles2: TileBox[] };
type RegionBox = BoardRegion & Rect & { label: boolean; boxes: CountryBox[] };

const inset = (r: Rect, pad: number, top = 0): Rect => ({
  x: r.x + pad,
  y: r.y + pad + top,
  w: Math.max(0, r.w - pad * 2),
  h: Math.max(0, r.h - pad * 2 - top),
});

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

/** a tile: tint for its door, lighter when partly funded, and small marks that never stand alone */
function TileShape({ r, tile }: { r: TileBox; tile: BoardTile }) {
  const w = Math.max(0, r.w - 1);
  const h = Math.max(0, r.h - 1);
  const room = Math.min(w, h) >= 12;
  return (
    <>
      <rect
        x={r.x}
        y={r.y}
        width={w}
        height={h}
        rx={Math.min(2, w / 4, h / 4)}
        className={KIND_FILL[tile.kind]}
        fillOpacity={tile.state === "partial" ? 0.42 : 0.88}
      />
      {room && tile.state === "partial" && (
        <circle cx={r.x + w - 4} cy={r.y + h - 4} r={1.75} className="fill-foreground/70" />
      )}
      {room && tile.mark === "newest" && (
        <circle
          cx={r.x + 5}
          cy={r.y + 5}
          r={2.5}
          fill="none"
          strokeWidth={1.25}
          className="stroke-foreground"
        />
      )}
      {room && tile.mark === "longest" && (
        <line
          x1={r.x + w - 8}
          y1={r.y + 8}
          x2={r.x + w - 3}
          y2={r.y + 3}
          strokeWidth={1.5}
          strokeLinecap="round"
          className="stroke-foreground"
        />
      )}
    </>
  );
}

/** the same marks, drawn for the one-line key */
function KeyMark({
  kind,
  mark,
}: {
  kind: "waiting" | "partial" | "plain";
  mark?: BoardTile["mark"];
}) {
  return (
    <svg aria-hidden="true" viewBox="0 0 14 14" className="size-3.5 shrink-0">
      <rect
        width="14"
        height="14"
        rx="2"
        className="fill-muted-foreground"
        fillOpacity={kind === "partial" ? 0.35 : kind === "waiting" ? 0.8 : 0.18}
      />
      {kind === "partial" && <circle cx="10" cy="10" r="1.75" className="fill-foreground/70" />}
      {mark === "newest" && (
        <circle
          cx="5"
          cy="5"
          r="2.5"
          fill="none"
          strokeWidth="1.25"
          className="stroke-foreground"
        />
      )}
      {mark === "longest" && (
        <line
          x1="6"
          y1="8"
          x2="11"
          y2="3"
          strokeWidth="1.5"
          strokeLinecap="round"
          className="stroke-foreground"
        />
      )}
    </svg>
  );
}

function layoutDoor(
  door: BoardDoor,
  box: Rect,
  focus: Focus,
  regionTitle: (r: BoardRegion) => string,
  coName: (co: string) => string,
): RegionBox[] {
  if (box.w <= 0) return [];
  const fRegion = door.regions.find((r) => r.id === focus.region);
  const fCountry = fRegion?.countries.find((c) => c.id === focus.country);
  const shown = fRegion ? [fRegion] : door.regions;
  return squarify(shown, box).map((r) => {
    const label = !fCountry && fitsLabel(regionTitle(r), r, 60);
    const countries = fCountry ? [fCountry] : r.countries;
    const boxes = squarify(countries, inset(r, 2, label ? REGION_BAND : 0)).map((c) => {
      const cLabel = !fCountry && !!fRegion && fitsLabel(coName(c.id), c, 44);
      return {
        ...c,
        label: cLabel,
        tiles2: squarify(c.tiles, inset(c, 1.5, cLabel ? COUNTRY_BAND : 0)),
      };
    });
    return { ...r, label, boxes };
  });
}

/**
 * «لوحة الانتظار» (المرحلة أ): ثلاثة أبوابٍ متساوية، تأهيل وكفالة وعيني، لكلّ بابٍ وحدته
 * ومساحته، ولا رقم يجمع بينها. لا اسم ولا صورة ولا مدينة على المربّع، ولا مبلغ، ولا كلمة استعجال.
 */
export function TryWaitingBoard() {
  const t = useCopy(COPY);
  const locale = useLocale();
  const navigate = useNavigate();
  const [data, setData] = useState<{ model: BoardModel; places: Places } | null>(null);
  const [choice, setChoice] = useState<Choice>("all");
  const [focus, setFocus] = useState<Focus>({});
  const [phone, setPhone] = useState(false);
  const [ref, { w: width, vh }] = useBox<HTMLDivElement>();
  const n = (v: number) => v.toLocaleString(locale, { numberingSystem: "latn" });

  useEffect(() => {
    let live = true;
    // the generated countries, groups and needs load on demand, as in the trial directory
    void Promise.all([
      import("@/lib/try-world"),
      import("@/lib/try-places"),
      import("@/lib/try-board-groups"),
      import("@/lib/try-board-needs"),
    ]).then(([w, places, g, needs]) => {
      if (!live) return;
      setData({
        places,
        model: buildBoardModel({
          children: [...TRY_CHILDREN, ...w.WORLD_CHILDREN, ...w.WORLD_EXTRA_CHILDREN],
          groups: g.boardGroups(places.TRY_PLACES),
          groupSize: places.TRY_GROUP_SIZE,
          needs: needs.boardNeeds(places.TRY_PLACES),
        }),
      });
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

  const model = data?.model;
  const coName = (co: string) => countryName(co, locale);
  const regionName = (id: BoardRegionId) => t.regions[id];
  const placeName = (id: string) => data?.places.tryRegionName(id, locale) ?? id;
  const what = (kind: GivingTrack, count: number) => t.unit[UNIT_OF[kind]](n(count));
  const pick = (c: Choice, f: Focus = {}) => {
    setChoice(c);
    setFocus(f);
  };

  const tileLabel = (tile: BoardTile, l: Locale) => {
    if (tile.kind === "qualification")
      return t.group(
        data?.places.tryGroupName(tile.id, l) ?? tile.id,
        n(tile.count),
        n(tile.of ?? 0),
        n(tile.nextSession ?? 1),
        n(data?.places.TRY_SESSIONS ?? 6),
      );
    if (tile.kind === "in_kind")
      return t.need(
        t.items[tile.item as NeedItem],
        `${placeName(tile.region ?? "")}، ${coName(tile.co)}`,
        n(tile.count),
        n(tile.of ?? 0),
      );
    const state = tile.state === "waiting" ? t.waiting : t.partial;
    const days = n(tile.waitingDays ?? 0);
    return tile.mark ? t.tileMarked(state, days, t[tile.mark]) : t.tile(state, days);
  };
  const tileHref = (tile: BoardTile) =>
    tile.kind === "monthly"
      ? `/try/${tile.id}`
      : tile.kind === "qualification"
        ? `/try/support?c=${tile.co}&kind=qualification`
        : `/try/support?c=${tile.co}&r=${encodeURIComponent(tile.region ?? "")}&kind=in_kind`;
  const openTile = (tile: BoardTile) => {
    if (tile.kind === "monthly")
      void navigate({ to: "/try/$childId", params: { childId: tile.id } });
    else
      void navigate({
        to: "/try/support",
        search: {
          c: tile.co,
          kind: tile.kind,
          ...(tile.kind === "in_kind" && tile.region ? { r: tile.region } : {}),
        },
      });
  };

  const gap = phone ? 0 : 17;
  const colW = choice === "all" && !phone ? Math.floor((width - gap * 2) / 3) : width;
  const height = phone
    ? choice === "all"
      ? 280
      : Math.max(320, Math.round(vh - 220))
    : Math.round(Math.max(420, Math.min(vh * 0.72, 720)));

  const doors = useMemo(
    () =>
      !model
        ? []
        : choice === "all"
          ? GIVING_TRACKS.map((k) => model.kinds[k])
          : [model.kinds[choice]],
    [model, choice],
  );

  const doorHeadline = (door: BoardDoor) =>
    door.kind === "qualification"
      ? t.doorLine.qualification(n(door.tiles), n(door.total))
      : t.doorLine[door.kind](n(door.total));

  const hero = (
    <section
      aria-labelledby="board-hero"
      className="rounded-2xl bg-linear-to-b from-info/10 to-background px-4 pt-6 pb-4 sm:px-6"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="board-hero" className="text-h2 font-bold">
          {t.heroTitle}
        </h2>
        <TrySampleChip />
      </div>
      {!model ? (
        <div role="status" className="mt-4 h-16 animate-pulse rounded-xl bg-secondary/60">
          <span className="sr-only">{t.loading}</span>
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:gap-x-10">
          {(choice === "all" ? GIVING_TRACKS : [choice]).map((k) => {
            const door = model.kinds[k];
            const Icon = KIND_ICON[k];
            const unit =
              k === "qualification" ? t.unitLine.qualification(n(door.tiles)) : t.unitLine[k];
            return (
              <li key={k} className="flex min-w-0 items-start gap-3">
                <Icon aria-hidden="true" className={cn("mt-2 size-6 shrink-0", KIND_TEXT[k])} />
                <div className="min-w-0">
                  <p className="flex items-center gap-2">
                    <span
                      className={cn(
                        "font-bold tabular-nums",
                        choice === "all" ? "text-h1" : "text-display",
                      )}
                    >
                      {n(door.total)}
                    </span>
                    <TrySampleChip />
                  </p>
                  <p className="text-small text-muted-foreground">{unit}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-small text-muted-foreground">{t.note}</p>
    </section>
  );

  const legend = (
    <div className="space-y-2">
      <p className="text-small">{t.legend}</p>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-muted-foreground">
        {(choice === "all" ? GIVING_TRACKS : [choice]).map((k) => (
          <li key={k} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-3 rounded-sm", KIND_BG[k])} />
            {t.kinds[k]}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <KeyMark kind="waiting" />
          {t.waitingAny}
        </li>
        <li className="flex items-center gap-1.5">
          <KeyMark kind="partial" />
          {t.partial}
        </li>
        <li className="flex items-center gap-1.5">
          <KeyMark kind="plain" mark="newest" />
          {t.newest}
        </li>
        <li className="flex items-center gap-1.5">
          <KeyMark kind="plain" mark="longest" />
          {t.longest}
        </li>
      </ul>
      <p className="text-small text-muted-foreground">{t.howOpen}</p>
    </div>
  );

  const kindSwitch = (
    <div role="group" aria-label={t.kindsLabel} className="flex flex-wrap gap-2">
      {(["all", "monthly", "qualification", "in_kind"] as const).map((k) => {
        const on = k === choice;
        const Icon = k === "all" ? null : KIND_ICON[k];
        return (
          <button
            key={k}
            type="button"
            aria-pressed={on}
            onClick={() => pick(k)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-small font-bold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none",
              on
                ? "border-foreground bg-foreground text-background"
                : "border-input bg-card hover:border-primary/50",
            )}
          >
            {Icon && (
              <Icon
                aria-hidden="true"
                className={cn("size-4", !on && KIND_TEXT[k as GivingTrack])}
              />
            )}
            {k === "all" ? t.all : t.kinds[k]}
          </button>
        );
      })}
    </div>
  );

  const single = choice !== "all" ? model?.kinds[choice] : undefined;
  const fRegion = single?.regions.find((r) => r.id === focus.region);
  const fCountry = fRegion?.countries.find((c) => c.id === focus.country);
  const back = () => setFocus(focus.country && focus.region ? { region: focus.region } : {});
  const crumbs = single && fRegion && (
    <div className="flex flex-wrap items-center gap-3" aria-live="polite">
      <button
        type="button"
        onClick={back}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-input px-4 text-small font-bold hover:border-primary/50 focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
      >
        <ArrowRight aria-hidden="true" className="size-4 ltr:-scale-x-100" />
        {fCountry ? regionName(fRegion.id) : t.allRegions}
      </button>
      <h3 className="text-h3 font-bold">
        {fCountry
          ? `${coName(fCountry.id)} · ${what(single.kind, fCountry.count)}`
          : `${regionName(fRegion.id)} · ${what(single.kind, fRegion.count)}`}
      </h3>
    </div>
  );

  const doorView = (door: BoardDoor, w: number) => {
    const f = choice === "all" ? {} : focus;
    const regionTitle = (r: BoardRegion) => `${regionName(r.id)} ${n(r.count)}`;
    const layout = layoutDoor(door, { x: 0, y: 0, w, h: height }, f, regionTitle, coName);
    const atCountry = !!f.country && layout.some((r) => r.boxes.some((c) => c.id === f.country));
    const Icon = KIND_ICON[door.kind];
    return (
      <section
        key={door.kind}
        aria-label={t.kinds[door.kind]}
        className="min-w-0"
        style={{ width: w }}
      >
        <h3 className="mb-2 flex items-center gap-2 text-title font-bold">
          <Icon aria-hidden="true" className={cn("size-5 shrink-0", KIND_TEXT[door.kind])} />
          <span className="min-w-0">
            {t.kinds[door.kind]}{" "}
            <span className="text-small font-normal text-muted-foreground">
              {doorHeadline(door)}
            </span>
          </span>
        </h3>
        {door.regions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-small text-muted-foreground">
            {t.empty}
          </p>
        ) : (
          <div className="relative" style={{ height }}>
            <svg
              width={w}
              height={height}
              viewBox={`0 0 ${w} ${height}`}
              className="absolute inset-0"
              role={atCountry ? "group" : undefined}
              aria-label={atCountry ? t.tiles : undefined}
              aria-hidden={atCountry ? undefined : true}
            >
              {layout.map((r) =>
                r.boxes.map((c) =>
                  c.tiles2.map((tile) =>
                    atCountry ? (
                      <a
                        key={tile.id}
                        href={tileHref(tile)}
                        aria-label={tileLabel(tile, locale)}
                        className="outline-none [&:focus-visible>rect:first-child]:stroke-ring [&:focus-visible>rect:first-child]:stroke-[3]"
                        onClick={(e) => {
                          e.preventDefault();
                          openTile(tile);
                        }}
                      >
                        <TileShape r={tile} tile={tile} />
                      </a>
                    ) : (
                      <TileShape key={tile.id} r={tile} tile={tile} />
                    ),
                  ),
                ),
              )}
            </svg>
            {layout.map((r) => (
              <div key={r.id}>
                {r.label && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute flex items-baseline gap-1.5 px-1 text-small font-bold whitespace-nowrap"
                    style={{ left: r.x, top: r.y, width: r.w, height: REGION_BAND }}
                  >
                    {regionName(r.id)}
                    <span className="font-normal text-muted-foreground tabular-nums">
                      {n(r.count)}
                    </span>
                  </span>
                )}
                {!f.region && (
                  <button
                    type="button"
                    onClick={() => pick(door.kind, { region: r.id })}
                    aria-label={t.region(
                      regionName(r.id),
                      what(door.kind, r.count),
                      n(r.countries.length),
                    )}
                    title={regionName(r.id)}
                    className="absolute rounded-md outline-none hover:bg-foreground/5 focus-visible:ring-[3px] focus-visible:ring-ring"
                    style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
                  />
                )}
                {f.region &&
                  !atCountry &&
                  r.boxes.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setFocus({ region: r.id, country: c.id })}
                      aria-label={t.country(coName(c.id), what(door.kind, c.count))}
                      title={coName(c.id)}
                      className="absolute flex items-start rounded-sm text-start outline-none hover:bg-foreground/10 focus-visible:ring-[3px] focus-visible:ring-ring"
                      style={{ left: c.x, top: c.y, width: c.w, height: c.h }}
                    >
                      {c.label && (
                        <span className="block px-1.5 text-caption font-semibold whitespace-nowrap">
                          {coName(c.id)}
                        </span>
                      )}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        )}
      </section>
    );
  };

  const table = model && (
    <details className="rounded-2xl border border-border bg-card p-4">
      <summary className="min-h-11 cursor-pointer content-center text-body font-bold">
        {t.tableTitle}
      </summary>
      <div className="mt-3 max-h-96 overflow-auto">
        <table className="w-full text-small">
          <thead>
            <tr className="text-muted-foreground">
              {[t.kindCol, t.countryCol, t.regionCol, t.waitingCol, t.partialCol].map((h) => (
                <th key={h} scope="col" className="px-1 py-1 text-start font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {(choice === "all" ? GIVING_TRACKS : [choice]).flatMap((k) =>
              model.kinds[k].regions.flatMap((r) =>
                r.countries.map((c) => (
                  <tr key={`${k}:${c.id}`} className="border-t border-border">
                    <td className="px-1 py-1.5">{t.kinds[k]}</td>
                    <th scope="row" className="px-1 py-1.5 text-start font-semibold">
                      {coName(c.id)}
                    </th>
                    <td className="px-1">{regionName(r.id)}</td>
                    <td className="px-1">{what(k, c.count)}</td>
                    <td className="px-1">{n(c.partial)}</td>
                  </tr>
                )),
              ),
            )}
          </tbody>
        </table>
      </div>
    </details>
  );

  return (
    <div className="space-y-5">
      {hero}
      {kindSwitch}
      {legend}
      {crumbs}
      <div ref={ref} className="w-full min-w-0">
        {!model ? (
          <div role="status" className="h-80 animate-pulse rounded-2xl bg-secondary">
            <span className="sr-only">{t.loading}</span>
          </div>
        ) : width <= 0 ? null : (
          <div
            className={cn("flex", phone || choice !== "all" ? "flex-col gap-6" : "items-stretch")}
          >
            {doors.map((door, i) => (
              <div key={door.kind} className={cn("flex", phone ? "flex-col" : "")}>
                {i > 0 && !phone && choice === "all" && (
                  <span aria-hidden="true" className="mx-2 w-px self-stretch bg-gold-line" />
                )}
                {doorView(door, colW)}
              </div>
            ))}
          </div>
        )}
      </div>
      {table}
    </div>
  );
}
