import { GraduationCap, HeartHandshake, Package, type LucideIcon } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { BOARD_COPY } from "@/components/board/board.copy";
import { BOARD_LINKS_COPY } from "@/components/board/board-links.copy";
import { BoardSentence } from "@/components/board/BoardSentence";
import { GIVING_TRACKS, type GivingTrack } from "@/config/giving-tracks";
import { LENS_APPLIES, LENS_STEPS, RAMP_FROM, RAMP_TO, type Lens } from "@/lib/board/lenses";
import type { BoardSearch } from "@/lib/board/link-state";
import { coveredBy, UNIT_OF, type BoardData, type BoardTile } from "@/lib/board/model";
import { countryName } from "@/lib/countries";
import { demoOnly } from "@/lib/data-port";
import { useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";
import { TableScroll } from "@/components/ui/table-scroll";

/** the engine (canvas, camera, lenses, overlay, toolbar) loads after the header and the table */
const BoardCanvas = lazy(() => import("@/components/board/BoardCanvas"));

const KIND_ICON: Record<GivingTrack, LucideIcon> = {
  monthly: HeartHandshake,
  qualification: GraduationCap,
  in_kind: Package,
};
const KIND_TEXT: Record<GivingTrack, string> = {
  monthly: "text-kind-monthly",
  qualification: "text-kind-qualification",
  in_kind: "text-kind-in-kind",
};
const KIND_VAR: Record<GivingTrack, string> = {
  monthly: "var(--kind-monthly)",
  qualification: "var(--kind-qualification)",
  in_kind: "var(--kind-in-kind)",
};

type Choice = "all" | GivingTrack;

/** one legend swatch: a stripe per door the lens covers, at that band's tone, and its pattern */
function Swatch({
  lens,
  band,
  kinds,
}: {
  lens: Lens;
  band: number;
  kinds: readonly GivingTrack[];
}) {
  const steps = LENS_STEPS[lens];
  const share =
    lens === "kind"
      ? 100
      : Math.round((RAMP_FROM + ((RAMP_TO - RAMP_FROM) * band) / Math.max(1, steps - 1)) * 100);
  const stripes = lens === "kind" ? [kinds[band]!] : lens === "level" ? (["fg"] as const) : kinds;
  const ordered = lens === "wait" || lens === "gap" || lens === "age";
  const k = band - (steps - 4);
  const gap = ordered ? (k < 0 ? 0 : [8, 6, 4, 2][k]!) : 0;
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="board-swatch size-4 shrink-0">
      {stripes.map((s, i) => (
        <rect
          key={s}
          x={(16 / stripes.length) * i}
          width={16 / stripes.length}
          height="16"
          style={{
            fill: `color-mix(in srgb, ${s === "fg" ? "var(--foreground)" : KIND_VAR[s]} ${share}%, var(--card))`,
          }}
        />
      ))}
      {gap > 0 && (
        <g className="board-hatch" stroke="currentColor" strokeWidth="1">
          {Array.from({ length: Math.ceil(32 / gap) }, (_, i) => (
            <line key={i} x1={i * gap - 16} y1="16" x2={i * gap} y2="0" />
          ))}
        </g>
      )}
      <rect x="0.5" y="0.5" width="15" height="15" fill="none" className="board-swatch-edge" />
    </svg>
  );
}

/**
 * «لوحة الانتظار» المشتركة (`docs/design/waiting-board.ar.md`): الرأس بأرقام الأبواب الثلاثة
 * متجاورةً بلا مجموع، ومفتاح «نوع الدعم»، وسطر المفتاح للعدسة الحالية، والجدول البديل. المحرّك
 * يُحمَّل بعدها (`BoardCanvas`). البيانات من `board.model` في منفذ البيانات؛ لا ملفّ تجربة هنا.
 */
export function WaitingBoard({
  sample,
  tileHref,
  search = {},
  onSearch,
  hallHref,
  mapHref,
}: {
  /** the trial's «عيّنة» chip beside the title and each figure */
  sample?: ReactNode;
  tileHref: (tile: BoardTile) => string;
  /** the shared state in the link (`link-state`): place, kind, lens, level, open tile */
  search?: BoardSearch;
  onSearch?: (next: BoardSearch) => void;
  /** the hall and the map on the chosen country, each naming its own mode */
  hallHref?: (s: BoardSearch) => string;
  mapHref?: (s: BoardSearch) => string;
}) {
  const t = useCopy(BOARD_COPY);
  const l$ = useCopy(BOARD_LINKS_COPY);
  const locale = useLocale();
  const [data, setData] = useState<BoardData | null>(null);
  const [failed, setFailed] = useState(false);
  // kind and lens live in the link when the page keeps one, else here
  const [ownChoice, setOwnChoice] = useState<Choice>(search.kind ?? "all");
  const [ownLens, setOwnLens] = useState<Lens>(search.lens ?? "kind");
  const choice: Choice = onSearch ? (search.kind ?? "all") : ownChoice;
  const lens: Lens = onSearch ? (search.lens ?? "kind") : ownLens;
  const setChoice = (k: Choice) => {
    setOwnChoice(k);
    const { kind: _k, sel: _s, ...rest } = search;
    onSearch?.({ ...rest, ...(k === "all" ? {} : { kind: k }) });
  };
  const setLens = (l: Lens) => {
    setOwnLens(l);
    const { lens: _l, ...rest } = search;
    onSearch?.({ ...rest, ...(l === "kind" ? {} : { lens: l }) });
  };
  const onView = useCallback(
    (v: { c?: string; z?: 0 | 1 | 2 | 3; sel?: string }) => {
      if (!onSearch) return;
      const { c: _c, r, z: _z, sel: _s, ...rest } = search;
      onSearch({ ...rest, ...v, ...(v.c && v.c === search.c && r ? { r } : {}) });
    },
    [onSearch, search],
  );
  const [pledge, setPledge] = useState<{ amount: number | null; currency: string | null }>({
    amount: null,
    currency: null,
  });
  const onAmount = useCallback(
    (amount: number | null, currency: string | null) => setPledge({ amount, currency }),
    [],
  );
  const [box, setBox] = useState({ phone: false, vh: 800 });
  const n = (v: number) => v.toLocaleString(locale, { numberingSystem: "latn" });

  const load = useCallback(() => {
    setFailed(false);
    demoOnly<BoardData>("board.model", { locale }).then(
      (d) => (d ? setData(d) : setFailed(true)),
      () => setFailed(true),
    );
  }, [locale]);
  useEffect(load, [load]);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const apply = () => setBox({ phone: mq.matches, vh: window.innerHeight });
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);

  const model = data?.model;
  const shown = useMemo(() => (choice === "all" ? GIVING_TRACKS : [choice]), [choice]);
  const doors = useMemo(() => (model ? shown.map((k) => model.kinds[k]) : []), [model, shown]);
  const cover = useMemo(
    () => coveredBy(doors, pledge.amount, pledge.currency),
    [doors, pledge.amount, pledge.currency],
  );
  const focus = useMemo(
    () => ({
      ...(search.c ? { c: search.c } : {}),
      ...(search.z !== undefined ? { z: search.z } : {}),
      ...(search.sel ? { sel: search.sel } : {}),
    }),
    [search.c, search.z, search.sel],
  );
  const what = (kind: GivingTrack, count: number) => t.unit[UNIT_OF[kind]](n(count));
  const regionName = (id: keyof typeof t.regions) => t.regions[id];
  const coName = (co: string) => countryName(co, locale);
  const phone = box.phone;
  const height = phone
    ? choice === "all"
      ? 280 * 3 + 32
      : Math.max(320, Math.round(box.vh - 220))
    : Math.round(Math.max(420, Math.min(box.vh * 0.72, 720)));

  const hero = (
    <section
      aria-labelledby="board-hero"
      className="rounded-2xl bg-linear-to-b from-info/10 to-background px-4 pt-6 pb-4 sm:px-6"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="board-hero" className="text-h2 font-bold">
          {t.heroTitle}
        </h2>
        {sample}
      </div>
      {!model ? (
        <div role="status" className="mt-4 h-16 animate-pulse rounded-xl bg-secondary/60">
          <span className="sr-only">{failed ? t.failed : t.loading}</span>
        </div>
      ) : (
        <ul className="mt-4 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:gap-x-10">
          {shown.map((k) => {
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
                    {sample}
                  </p>
                  <p className="text-small text-muted-foreground">{unit}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {sample && <p className="mt-4 text-small text-muted-foreground">{t.note}</p>}
    </section>
  );

  const kindSwitch = (
    <div role="group" aria-label={t.kindsLabel} className="flex flex-wrap gap-2">
      {(["all", ...GIVING_TRACKS] as const).map((k) => {
        const on = k === choice;
        const Icon = k === "all" ? null : KIND_ICON[k];
        return (
          <button
            key={k}
            type="button"
            aria-pressed={on}
            onClick={() => setChoice(k)}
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

  // the personal sentence: what the amount covers, in its own currency only, said plainly
  const sentenceNote =
    pledge.amount === null
      ? null
      : !pledge.currency
        ? l$.noPayer
        : cover.currencies.size > 0 && !cover.currencies.has(pledge.currency)
          ? l$.noCurrency(pledge.currency, [...cover.currencies].join("، "))
          : cover.ids.size > 0
            ? l$.framed(n(cover.ids.size))
            : cover.currencies.size > 0
              ? l$.framedNone
              : null;
  const sentence = (
    <div className="space-y-2">
      <BoardSentence kind={choice} kinds={t.kinds} onKind={setChoice} onAmount={onAmount} />
      <p aria-live="polite" className="min-h-6 text-small text-muted-foreground" data-board-framed>
        {sentenceNote}
      </p>
    </div>
  );

  // the country the link or the reader chose: its hall and its map, each naming its mode
  const place = search.c ? coName(search.c) : null;
  const placeBar = place && (hallHref || mapHref) && (
    <div
      data-board-place={search.c}
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-border bg-card px-4 py-2"
    >
      <p className="text-body font-bold">{l$.countryOf(place)}</p>
      {hallHref && (
        <a
          href={hallHref(search)}
          data-board-to-hall
          className="inline-flex min-h-11 items-center text-small font-bold text-primary underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
        >
          {l$.toHall(place)}
        </a>
      )}
      {mapHref && (
        <a
          href={mapHref(search)}
          data-board-to-map
          className="inline-flex min-h-11 items-center text-small font-bold text-primary underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
        >
          {l$.toMap(place)}
        </a>
      )}
    </div>
  );

  // the one-line key follows the lens: its bands, the doors it covers, and the marks
  const covered = shown.filter((k) => LENS_APPLIES[lens].includes(k));
  const bands: { label: string; band: number }[] =
    lens === "kind"
      ? covered.map((k) => ({ label: t.kinds[k], band: GIVING_TRACKS.indexOf(k) }))
      : lens === "level"
        ? covered.map((k) => {
            const level = k === "monthly" ? 0 : k === "qualification" ? 1 : 3;
            return { label: t.bands.level[level]!, band: level };
          })
        : t.bands[lens].map((label, band) => ({ label, band }));
  const legend = (
    <div className="space-y-2">
      <p className="text-small">{t.legend(t.lenses[lens])}</p>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-muted-foreground">
        {bands.map((b) => (
          <li key={b.label} className="flex items-center gap-1.5">
            <Swatch lens={lens} band={b.band} kinds={lens === "kind" ? GIVING_TRACKS : covered} />
            {b.label}
          </li>
        ))}
        {covered.length < shown.length && (
          <li className="flex items-center gap-1.5">
            <svg aria-hidden="true" viewBox="0 0 16 16" className="board-swatch size-4 shrink-0">
              <rect
                width="16"
                height="16"
                style={{ fill: "color-mix(in srgb, var(--foreground) 10%, var(--card))" }}
              />
              <rect
                x="0.5"
                y="0.5"
                width="15"
                height="15"
                fill="none"
                className="board-swatch-edge"
              />
            </svg>
            {t.notApplicable}
          </li>
        )}
        <li className="flex items-center gap-1.5">
          <MarkKey kind="partial" />
          {t.partial}
        </li>
        <li className="flex items-center gap-1.5">
          <MarkKey kind="newest" />
          {t.newest}
        </li>
        <li className="flex items-center gap-1.5">
          <MarkKey kind="longest" />
          {t.longest}
        </li>
      </ul>
    </div>
  );

  const table = model && (
    <details className="rounded-2xl border border-border bg-card p-4">
      <summary className="min-h-11 cursor-pointer content-center text-body font-bold">
        {t.tableTitle}
      </summary>
      <TableScroll label={t.tableTitle} className="mt-3 max-h-96 overflow-auto">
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
            {shown.flatMap((k) =>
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
      </TableScroll>
    </details>
  );

  const skeleton = (
    <div role="status" className="animate-pulse rounded-2xl bg-secondary" style={{ height }}>
      <span className="sr-only">{t.loading}</span>
    </div>
  );

  return (
    <div data-board className="space-y-5">
      {hero}
      {sentence}
      {kindSwitch}
      {legend}
      {placeBar}
      <div className="w-full min-w-0">
        {failed ? (
          <div className="rounded-2xl border border-border p-6 text-small">
            <p>{t.failed}</p>
            <button
              type="button"
              onClick={load}
              className="mt-3 inline-flex min-h-11 items-center rounded-full border border-input px-4 font-bold focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none"
            >
              {t.retry}
            </button>
          </div>
        ) : !model ? (
          skeleton
        ) : (
          <Suspense fallback={skeleton}>
            <BoardCanvas
              doors={doors}
              vertical={phone && choice === "all"}
              phone={phone}
              height={height}
              lens={lens}
              onLens={setLens}
              names={data.names}
              sessions={data.groupSessions ?? 6}
              tileHref={tileHref}
              framed={cover.ids}
              focus={focus}
              onView={onView}
            />
          </Suspense>
        )}
      </div>
      {table}
    </div>
  );
}

/** the tile marks as the canvas draws them, for the key: partly funded, newest, longest */
function MarkKey({ kind }: { kind: "partial" | "newest" | "longest" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="board-swatch size-4 shrink-0">
      <rect
        width="16"
        height="16"
        style={{ fill: "color-mix(in srgb, var(--foreground) 18%, var(--card))" }}
      />
      <rect
        x="0.5"
        y="0.5"
        width="15"
        height="15"
        fill="none"
        strokeDasharray={kind === "partial" ? "3 2" : undefined}
        className="board-swatch-edge"
      />
      {kind === "partial" && <circle cx="11" cy="11" r="1.75" fill="currentColor" />}
      {kind === "newest" && (
        <circle cx="5" cy="5" r="3" fill="none" stroke="currentColor" strokeWidth="1.25" />
      )}
      {kind === "longest" && (
        <line x1="3" y1="9" x2="9" y2="3" stroke="currentColor" strokeWidth="1.25" />
      )}
    </svg>
  );
}
