import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { ATHARI_ANCHORS, ATHARI_VIEWBOX } from "@/data/athari-anchors";
import { supabase } from "@/integrations/supabase/client";
import { countryName } from "@/lib/countries";
import {
  buildConstellation,
  monthPosition,
  skySpan,
  type ConstellationInput,
} from "@/lib/impact-constellation";
import {
  buildLens,
  initialView,
  LENS_STORE_KEY,
  LENS_VIEWS,
  orbitPositions,
  starCodes,
  type Lens,
  type LensCountry,
  type LensStar,
  type LensView,
} from "@/lib/impact-lens";
import type { ImpactKind } from "@/lib/impact-record";
import { dirOf, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

import { KIND_TONE, StarGlyph, StarShape } from "../constellation/StarShape";
import { LENS_COPY } from "./copy";

export type ImpactLensProps = ConstellationInput & {
  /** trial data: one «عيّنة» chip in the head; no account name */
  sample?: boolean;
  /** live: the focus country codes; null or absent in the trial (the whole network) */
  focus?: readonly string[] | null;
  /** K5: star ids new since the last visit; fade in once, never under reduced motion */
  fresh?: readonly string[];
  className?: string;
};

type T = typeof LENS_COPY.ar;

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function readStored(): string | null {
  try {
    return window.localStorage.getItem(LENS_STORE_KEY);
  } catch {
    return null;
  }
}

function keep(view: LensView) {
  try {
    window.localStorage.setItem(LENS_STORE_KEY, view);
  } catch {
    /* a blocked store only forgets the choice */
  }
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("view", view);
    window.history.replaceState(window.history.state, "", url.toString());
  } catch {
    /* the link just won't carry the view */
  }
}

/** the signed-in owner's own profile name; never in the trial, never anyone else's */
function useSelfName(enabled: boolean): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const id = data.user?.id;
        if (!id) return;
        const { data: row } = await supabase
          .from("profiles")
          .select("full_name")
          .eq("id", id)
          .maybeSingle();
        const n = (row as { full_name?: string | null } | null)?.full_name?.trim();
        if (live && n) setName(n);
      } catch {
        /* «أنت» stays */
      }
    })();
    return () => {
      live = false;
    };
  }, [enabled]);
  return name;
}

function placeOf(s: LensStar, locale: string): string | null {
  return s.countryCode ? countryName(s.countryCode, locale) : null;
}

/** who or what the star is, by its own record: a child's name only for its authorized sponsor */
function whoOf(s: LensStar, t: T, locale: string): string {
  const place = placeOf(s, locale);
  if (s.kind === "sponsorship") {
    if (s.childName) return s.childName;
    return place ? t.childIn(place) : t.aChild;
  }
  return place ? t.kindIn(t.kind[s.kind], place) : t.kind[s.kind];
}

function starLine(s: LensStar, t: T, locale: string): string {
  const parts = [t.kind[s.kind], whoOf(s, t, locale), monthLabel(s.month, locale)];
  if (s.kind === "sponsorship")
    parts.push(s.months.length ? t.proven(s.months.length) : t.awaiting);
  if (s.halo) parts.push(t.halo);
  return parts.join(" · ");
}

/**
 * «أثري» الإصدار الثاني: عرضٌ واحد بثلاث درجات «أنت · الدول · الصورة كلّها» على بنيةٍ واحدة
 * (`buildLens`). مفتاحٌ ثلاثي `aria-pressed` بأهداف 44px، و`?view=` في العنوان، والاختيار
 * يُحفظ للزائر وحده. لا حركة عند التبديل؛ الحركة الوحيدة K5 في الدرجة المعروضة. «سجلّ الأثر»
 * تحت العرض بديله النصّي الكامل. لا مبالغ في «أنت» ولا في «الدول»، ولا صورة طفل.
 */
export function ImpactLens({
  ledgers,
  qualification,
  inKind,
  reports,
  sample,
  focus,
  fresh,
  className,
}: ImpactLensProps) {
  const t = useCopy(LENS_COPY);
  const locale = useLocale();
  const base = useId();
  const lens = useMemo(() => {
    const stars = buildConstellation({ ledgers, qualification, inKind, reports });
    return buildLens({
      stars,
      codes: starCodes({ ledgers, qualification, inKind }),
      focus: sample ? null : (focus ?? null),
    });
  }, [ledgers, qualification, inKind, reports, sample, focus]);
  const [view, setView] = useState<LensView>(() =>
    typeof window === "undefined"
      ? lens.hasSponsorship
        ? "person"
        : "country"
      : initialView(lens, window.location.search, readStored()),
  );
  const [said, setSaid] = useState("");
  const selfName = useSelfName(!sample);
  const isFresh = (id: string) => !!fresh?.includes(id);
  const btns = useRef<Array<HTMLButtonElement | null>>([]);
  const rtl = dirOf(locale) === "rtl";

  if (lens.stars.length === 0) return null;

  const choose = (v: LensView, announce = true) => {
    setView(v);
    keep(v);
    if (announce) setSaid(t.showing(t.view[v]));
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const fwd = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    let n = i;
    if (e.key === fwd) n = i + 1;
    else if (e.key === back) n = i - 1;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = LENS_VIEWS.length - 1;
    else return;
    e.preventDefault();
    n = (n + LENS_VIEWS.length) % LENS_VIEWS.length;
    btns.current[n]?.focus();
    choose(LENS_VIEWS[n]!);
  };

  return (
    <section
      aria-labelledby={`${base}-t`}
      className={cn("rounded-xl border bg-card text-card-foreground", className)}
      data-impact-lens
      data-view={view}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4 sm:p-6">
        <h2 id={`${base}-t`} className="text-h2 font-bold">
          {t.title}
        </h2>
        {sample && (
          <span
            className="rounded-full border px-2 text-small text-muted-foreground"
            data-sample-chip
          >
            {t.sample}
          </span>
        )}
        <div
          role="group"
          aria-label={t.switchLabel}
          className="grid w-full grid-cols-3 gap-1 rounded-lg bg-muted p-1 sm:ms-auto sm:w-auto"
          data-lens-switch
        >
          {LENS_VIEWS.map((v, i) => (
            <button
              key={v}
              ref={(el) => {
                btns.current[i] = el;
              }}
              type="button"
              aria-pressed={view === v}
              tabIndex={view === v ? 0 : -1}
              onClick={() => choose(v)}
              onKeyDown={(e) => onKey(e, i)}
              className={cn(
                "min-h-11 rounded-md px-3 text-small font-semibold",
                ring,
                view === v
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
              data-lens-view={v}
            >
              {t.view[v]}
            </button>
          ))}
        </div>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </header>

      <div className="px-4 pb-4 sm:px-6 sm:pb-6">
        <h3 className="mb-3 text-title font-semibold">{t.viewTitle[view]}</h3>
        {view === "person" && (
          <PersonView
            lens={lens}
            t={t}
            locale={locale}
            selfName={selfName}
            isFresh={isFresh}
            base={base}
          />
        )}
        {view === "country" && (
          <CountryView lens={lens} t={t} locale={locale} isFresh={isFresh} base={base} />
        )}
        {view === "whole" && <WholeView lens={lens} t={t} locale={locale} />}
      </div>
    </section>
  );
}

/* ── «أنت»: مدارٌ على سطح المكتب، وقائمةٌ عمودية على الجوال ── */

const ORBIT_H = 420;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0);
      setWidth((prev) => (prev === w ? prev : w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** the selected item's card: Esc closes it and gives focus back to what opened it */
function useSelection() {
  const [selected, setSelected] = useState<string | null>(null);
  const opener = useRef<HTMLElement | SVGElement | null>(null);
  const open = (id: string, el: HTMLElement | SVGElement | null) => {
    opener.current = el;
    setSelected((s) => (s === id ? null : id));
  };
  const close = () => {
    setSelected(null);
    (opener.current as HTMLElement | null)?.focus?.();
  };
  return { selected, open, close };
}

function PersonView({
  lens,
  t,
  locale,
  selfName,
  isFresh,
  base,
}: {
  lens: Lens;
  t: T;
  locale: string;
  selfName: string | null;
  isFresh: (id: string) => boolean;
  base: string;
}) {
  const { selected, open, close } = useSelection();
  const [ref, width] = useWidth();
  const cardId = `${base}-star`;
  const current = lens.stars.find((s) => s.id === selected) ?? null;
  const centre = selfName ? selfName.split(/\s+/)[0]! : t.you;
  const centreLabel = selfName ? t.youLabel(selfName) : t.you;
  const onEsc = (e: KeyboardEvent) => {
    if (e.key === "Escape" && selected) {
      e.preventDefault();
      close();
    }
  };

  const cx = width / 2;
  const cy = ORBIT_H / 2;
  const outerR = Math.min(ORBIT_H / 2 - 48, width / 2 - 120);
  const innerR = lens.stars.some((s) => s.kind !== "sponsorship") ? outerR * 0.55 : outerR * 0.75;
  const pos = orbitPositions(lens.stars, { inner: innerR, outer: outerR });

  return (
    <div onKeyDown={onEsc}>
      {/* below sm: «أنت» on top, then one card per support, joined by a thin vertical line */}
      <ol className="grid gap-2 sm:hidden" aria-label={t.listLabel} data-person-list>
        <li
          className="flex min-h-11 items-center gap-3 rounded-lg border bg-background px-3 py-2"
          data-self
        >
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-gold text-small font-bold"
          >
            {centre.slice(0, 1)}
          </span>
          <span className="min-w-0 truncate text-small font-semibold">{centreLabel}</span>
        </li>
        {lens.stars.map((s) => (
          <li key={s.id} className={cn("ms-4 border-s-2 ps-3", isFresh(s.id) && "star-fresh")}>
            <button
              type="button"
              className={cn(
                "flex min-h-11 w-full items-center gap-3 rounded-lg border px-3 py-2 text-start",
                ring,
                s.id === selected ? "bg-muted" : "bg-background hover:bg-muted/60",
              )}
              aria-expanded={s.id === selected}
              aria-controls={cardId}
              onClick={(e) => open(s.id, e.currentTarget)}
              data-star={s.kind}
            >
              <StarGlyph kind={s.kind} glow={s.glow} />
              <span className="min-w-0 flex-1">
                <span className="block text-small font-semibold">{whoOf(s, t, locale)}</span>
                <span className="block text-small text-muted-foreground">
                  {t.kind[s.kind]} · {monthLabel(s.month, locale)}
                  {s.kind === "sponsorship" &&
                    ` · ${s.months.length ? t.proven(s.months.length) : t.awaiting}`}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      {/* sm and up: an orbit, «أنت» at the centre; children on the inner ring, the rest outside */}
      <div className="hidden gap-4 sm:flex">
        <div
          ref={ref}
          className="min-w-0 flex-1 overflow-hidden rounded-lg bg-gradient-to-b from-muted to-background"
          style={{ height: ORBIT_H }}
          data-orbit
        >
          {width > 0 && (
            <svg
              width={width}
              height={ORBIT_H}
              viewBox={`0 0 ${width} ${ORBIT_H}`}
              role="group"
              aria-label={t.orbitLabel(lens.stars.length)}
              className="block"
            >
              <g className="text-border" aria-hidden="true">
                {[...new Set(Object.values(pos).map((p) => p.r))].map((r) => (
                  <circle
                    key={r}
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill="none"
                    stroke="currentColor"
                    strokeDasharray="2 6"
                  />
                ))}
                {lens.stars.map((s) => {
                  const p = pos[s.id]!;
                  return (
                    <line
                      key={s.id}
                      x1={cx}
                      y1={cy}
                      x2={cx + Math.cos(p.angle) * p.r}
                      y2={cy + Math.sin(p.angle) * p.r}
                      stroke="currentColor"
                      strokeOpacity={0.6}
                    />
                  );
                })}
              </g>
              <g aria-hidden="true" data-self>
                <circle
                  cx={cx}
                  cy={cy}
                  r={34}
                  className="fill-background text-gold"
                  stroke="currentColor"
                  strokeWidth={2}
                />
                <text
                  x={cx}
                  y={cy + 5}
                  textAnchor="middle"
                  className="fill-foreground text-small font-bold"
                >
                  {centre.length > 10 ? `${centre.slice(0, 9)}…` : centre}
                </text>
              </g>
              {lens.stars.map((s) => {
                const p = pos[s.id]!;
                const x = cx + Math.cos(p.angle) * p.r;
                const y = cy + Math.sin(p.angle) * p.r;
                const label = whoOf(s, t, locale);
                return (
                  <g
                    key={s.id}
                    role="button"
                    tabIndex={0}
                    aria-label={starLine(s, t, locale)}
                    aria-expanded={s.id === selected}
                    aria-controls={cardId}
                    onClick={(e) => open(s.id, e.currentTarget)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        open(s.id, e.currentTarget);
                      }
                    }}
                    className={cn(
                      "group cursor-pointer outline-none",
                      KIND_TONE[s.kind],
                      isFresh(s.id) && "star-fresh",
                    )}
                    data-star={s.kind}
                    data-fresh={isFresh(s.id) || undefined}
                  >
                    <circle cx={x} cy={y} r={22} fill="transparent" />
                    {s.halo && (
                      <circle
                        cx={x}
                        cy={y}
                        r={17}
                        fill="none"
                        className="text-gold"
                        stroke="currentColor"
                        strokeOpacity={0.35}
                        strokeWidth={3}
                        data-halo
                      />
                    )}
                    <StarShape kind={s.kind} x={x} y={y} glow={s.glow} />
                    <circle
                      cx={x}
                      cy={y}
                      r={21}
                      fill="none"
                      className={cn(
                        "text-ring opacity-0 group-focus-visible:opacity-100",
                        s.id === selected && "opacity-100",
                      )}
                      stroke="currentColor"
                      strokeWidth={2}
                    />
                    <text
                      x={x}
                      y={y + 32}
                      textAnchor="middle"
                      className="fill-foreground text-caption"
                    >
                      {label.length > 22 ? `${label.slice(0, 21)}…` : label}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
        <div id={cardId} className="w-72 shrink-0 empty:hidden" aria-live="polite">
          {current && <StarCard star={current} t={t} locale={locale} onClose={close} />}
        </div>
      </div>
      <div className="sm:hidden" aria-live="polite">
        {current && (
          <div className="mt-3">
            <StarCard star={current} t={t} locale={locale} onClose={close} />
          </div>
        )}
      </div>
    </div>
  );
}

function Card({ children, onClose, t }: { children: ReactNode; onClose: () => void; t: T }) {
  return (
    <div className="rounded-lg border bg-background p-4" data-lens-card>
      {children}
      <button
        type="button"
        onClick={onClose}
        className={cn("mt-2 inline-flex min-h-11 items-center rounded-lg px-3 text-small", ring)}
      >
        {t.close}
      </button>
    </div>
  );
}

function StarCard({
  star,
  t,
  locale,
  onClose,
}: {
  star: LensStar;
  t: T;
  locale: string;
  onClose: () => void;
}) {
  const place = placeOf(star, locale);
  return (
    <Card onClose={onClose} t={t}>
      <div className="flex items-start gap-3" data-star-card>
        <StarGlyph kind={star.kind} glow={star.glow} />
        <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-small">
          <dt className="text-muted-foreground">{t.cardType}</dt>
          <dd className="font-semibold">{t.kind[star.kind]}</dd>
          {star.childName && (
            <>
              <dt className="text-muted-foreground">{t.cardChild}</dt>
              {/* a photo slot belongs here, keyed on authorization, through the child-access gate only */}
              <dd data-child-name>{star.childName}</dd>
            </>
          )}
          <dt className="text-muted-foreground">{t.cardCountry}</dt>
          <dd>{place ?? t.unknownCountry}</dd>
          <dt className="text-muted-foreground">{t.cardSince}</dt>
          <dd>{monthLabel(star.month, locale)}</dd>
          {star.kind === "sponsorship" && (
            <>
              <dt className="text-muted-foreground">{t.cardLast}</dt>
              <dd>
                {star.lastProven
                  ? `${monthLabel(star.lastProven, locale)} · ${t.proven(star.months.length)}`
                  : t.awaiting}
              </dd>
            </>
          )}
        </dl>
      </div>
      {star.halo && <p className="mt-2 text-small text-muted-foreground">{t.halo}</p>}
      {star.href && (
        <a
          href={star.href}
          className={cn(
            "mt-3 inline-flex min-h-11 items-center rounded-lg border px-3 text-small font-semibold underline-offset-4 hover:underline",
            ring,
          )}
          data-evidence
        >
          {t.evidence}
        </a>
      )}
    </Card>
  );
}

/* ── «الدول»: خريطة نقاطٍ ذهبية، نقطةٌ واحدة لكلّ رمز دولة، وقائمةٌ هي الأهداف ── */

type MapState = { d: string } | "loading" | "failed";

function useDotsPath(): MapState {
  const [state, setState] = useState<MapState>("loading");
  useEffect(() => {
    let live = true;
    fetch("/geo/athari-dots.svg")
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((txt) => {
        const d = /<path d="([^"]+)"/.exec(txt)?.[1];
        if (live) setState(d ? { d } : "failed");
      })
      .catch(() => live && setState("failed"));
    return () => {
      live = false;
    };
  }, []);
  return state;
}

function CountryView({
  lens,
  t,
  locale,
  isFresh,
  base,
}: {
  lens: Lens;
  t: T;
  locale: string;
  isFresh: (id: string) => boolean;
  base: string;
}) {
  const { selected, open, close } = useSelection();
  const cardId = `${base}-country`;
  const many = lens.countries.length > 1;
  const current = lens.countries.find((c) => c.code === selected) ?? null;
  const fresh = (c: LensCountry) => c.star.some(isFresh);

  if (lens.countries.length === 0) {
    return (
      <div>
        <p className="text-body text-muted-foreground">
          {lens.outsideFocus > 0 ? t.outside : t.countryEmpty}
        </p>
        {lens.unplaced > 0 && (
          <p className="mt-2 text-small text-muted-foreground">{t.unplaced(lens.unplaced)}</p>
        )}
      </div>
    );
  }

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === "Escape" && selected) {
          e.preventDefault();
          close();
        }
      }}
    >
      {many ? (
        <DotMap lens={lens} t={t} isFresh={fresh} />
      ) : (
        <CountryCard country={lens.countries[0]!} t={t} locale={locale} />
      )}
      {many && (
        <div className="mt-4 sm:flex sm:items-start sm:gap-4">
          <ul className="grid flex-1 gap-2 sm:grid-cols-2" aria-label={t.countryList}>
            {lens.countries.map((c) => (
              <li key={c.code} className={cn(fresh(c) && "star-fresh")}>
                <button
                  type="button"
                  aria-expanded={c.code === selected}
                  aria-controls={cardId}
                  onClick={(e) => open(c.code, e.currentTarget)}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-3 rounded-lg border px-3 py-2 text-start",
                    ring,
                    c.code === selected ? "bg-muted" : "bg-background hover:bg-muted/60",
                  )}
                  data-country={c.code}
                >
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-gold" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-small font-semibold">
                      {countryName(c.code, locale)}
                    </span>
                    <span className="block text-small text-muted-foreground">
                      {c.kinds.map((k) => t.kind[k]).join(" · ")}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div id={cardId} aria-live="polite" className="mt-3 empty:hidden sm:mt-0 sm:w-72">
            {current && (
              <Card onClose={close} t={t}>
                <CountryFacts country={current} t={t} locale={locale} />
              </Card>
            )}
          </div>
        </div>
      )}
      {lens.unplaced > 0 && (
        <p className="mt-3 text-small text-muted-foreground">{t.unplaced(lens.unplaced)}</p>
      )}
    </div>
  );
}

function CountryFacts({ country, t, locale }: { country: LensCountry; t: T; locale: string }) {
  return (
    <div data-country-card={country.code}>
      <p className="text-title font-semibold">{countryName(country.code, locale)}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-small">
        <dt className="text-muted-foreground">{t.supportsIn}</dt>
        <dd>
          {country.kinds.map((k) => t.kindCount(t.kind[k], country.counts[k] ?? 0)).join(" · ")}
        </dd>
        <dt className="text-muted-foreground">{t.lastMonth}</dt>
        <dd>{monthLabel(country.lastMonth, locale)}</dd>
      </dl>
      {country.halo && <p className="mt-2 text-small text-muted-foreground">{t.halo}</p>}
    </div>
  );
}

function CountryCard({ country, t, locale }: { country: LensCountry; t: T; locale: string }) {
  return (
    <div className="rounded-lg border bg-background p-4">
      <CountryFacts country={country} t={t} locale={locale} />
    </div>
  );
}

function DotMap({ lens, t, isFresh }: { lens: Lens; t: T; isFresh: (c: LensCountry) => boolean }) {
  const state = useDotsPath();
  const placed = lens.countries.filter((c) => ATHARI_ANCHORS[c.code]);
  if (state === "failed") {
    return (
      <p className="text-small text-muted-foreground" data-map-failed>
        {t.mapFailed}
      </p>
    );
  }
  return (
    <div dir="ltr" className="athari-map overflow-hidden rounded-lg" data-dot-map>
      <svg
        viewBox={`0 0 ${ATHARI_VIEWBOX.w} ${ATHARI_VIEWBOX.h}`}
        role="img"
        aria-label={t.mapLabel(placed.length)}
        aria-busy={state === "loading" || undefined}
        className="block h-auto w-full"
      >
        {typeof state === "object" && (
          <path
            d={state.d}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.1}
            strokeLinecap="round"
            className="athari-land"
          />
        )}
        {placed.map((c) => {
          const [x, y] = ATHARI_ANCHORS[c.code]!;
          return (
            <g
              key={c.code}
              className={cn("athari-gold", isFresh(c) && "star-fresh")}
              data-dot={c.code}
            >
              {c.halo && (
                <circle
                  cx={x}
                  cy={y}
                  r={11}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity={0.35}
                  strokeWidth={3}
                  data-halo
                />
              )}
              <circle cx={x} cy={y} r={7} fill="none" stroke="currentColor" strokeWidth={1.2} />
              <circle cx={x} cy={y} r={4} fill="currentColor" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ── «الصورة كلّها»: بطاقة لكلّ نوع، وشريط أشهر بلا ارتفاعات ولا مقياس ── */

function WholeView({ lens, t, locale }: { lens: Lens; t: T; locale: string }) {
  const span = skySpan(lens.stars);
  const rtl = dirOf(locale) === "rtl";
  const per = (k: ImpactKind) => lens.stars.filter((s) => s.kind === k);
  return (
    <div>
      <ul className="grid gap-3 sm:grid-cols-3" data-whole-kinds>
        {lens.kinds.map((k) => {
          const stars = per(k);
          const codes = [...new Set(stars.map((s) => s.countryCode).filter(Boolean))] as string[];
          const months = stars.reduce((n, s) => n + s.months.length, 0);
          return (
            <li key={k} className="rounded-lg border bg-background p-4" data-whole-kind={k}>
              <p className="flex items-center gap-2 text-title font-semibold">
                <StarGlyph kind={k} />
                {t.kind[k]}
              </p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-small">
                <dt className="text-muted-foreground">{t.wholeCount}</dt>
                <dd>{stars.length}</dd>
                {k === "sponsorship" && (
                  <>
                    <dt className="text-muted-foreground">{t.wholeMonths}</dt>
                    <dd>{months}</dd>
                  </>
                )}
                <dt className="text-muted-foreground">{t.wholeCountries}</dt>
                <dd>
                  {codes.length
                    ? codes.map((c) => countryName(c, locale)).join(locale === "ar" ? "، " : ", ")
                    : t.unknownCountry}
                </dd>
              </dl>
            </li>
          );
        })}
      </ul>
      {span && (
        <figure className="mt-4">
          <figcaption className="text-small text-muted-foreground">{t.timeline}</figcaption>
          <div
            role="img"
            aria-label={t.timelineLabel(monthLabel(span.from, locale), monthLabel(span.to, locale))}
            className="relative mt-2 h-10 rounded-lg bg-muted"
            data-whole-timeline
          >
            <svg
              className="absolute inset-0 h-full w-full"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {lens.stars.map((s) => {
                const p = monthPosition(s.month, span);
                const pct = 4 + 92 * (rtl ? 1 - p : p);
                return (
                  <svg
                    key={s.id}
                    x={`${pct}%`}
                    y="50%"
                    overflow="visible"
                    className={KIND_TONE[s.kind]}
                  >
                    <StarShape kind={s.kind} x={0} y={0} r={6} glow={s.glow} />
                  </svg>
                );
              })}
            </svg>
          </div>
          <div className="mt-1 flex justify-between text-caption text-muted-foreground">
            <span>{monthLabel(span.from, locale)}</span>
            <span>{monthLabel(span.to, locale)}</span>
          </div>
        </figure>
      )}
    </div>
  );
}

export default ImpactLens;
