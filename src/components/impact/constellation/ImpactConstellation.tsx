import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { monthLabel } from "@/components/sponsorship/sponsor-format";
import {
  buildConstellation,
  monthPosition,
  skySpan,
  type ConstellationInput,
  type ConstellationStar,
} from "@/lib/impact-constellation";
import { dirOf, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

import { CONSTELLATION_COPY } from "./copy";
import { KIND_TONE, StarGlyph, StarShape } from "./StarShape";

export type ImpactConstellationProps = ConstellationInput & {
  /** trial data: the sky carries the «عيّنة» chip */
  sample?: boolean;
  /** K5: star ids new since the last visit; each fades in once (600ms), never under reduced motion */
  fresh?: readonly string[];
  className?: string;
};

const ROW_H = 72;
const PAD_Y = 28;
const PAD_X = 64;

type T = typeof CONSTELLATION_COPY.ar;

function whoOf(s: ConstellationStar, t: T): string {
  if (s.kind === "sponsorship") {
    if (s.childName) return s.childName;
    return s.country ? t.childIn(s.country) : t.aChild;
  }
  return s.target ?? s.country ?? t.support;
}

function starLabel(s: ConstellationStar, t: T, locale: string): string {
  const parts = [t.kind[s.kind], whoOf(s, t), monthLabel(s.month, locale)];
  if (s.kind === "sponsorship") parts.push(t.proven(s.months.length));
  if (s.halo) parts.push(t.halo);
  return parts.join(" · ");
}

/** the viewer's width in real pixels, so the sky is drawn at its true size */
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

/**
 * «كوكبة أثرك» (K1–K4): كلّ دعمٍ نجمة بشكله ونصّه، ونقاط شهور الكفالة المثبتة بخطٍّ ينقطع عند
 * الفجوة، وبطاقة تفتح بالضغط أو بلوحة المفاتيح. من `sm` فما فوق سماءٌ بمقاسها الحقيقي، وتحتها
 * شريطٌ زمني عمودي بأهداف 44px. لا مبالغ ولا صورة طفل. الحركة الوحيدة (K5): النجمة الجديدة
 * منذ آخر زيارة تظهر بتلاشٍ واحد (`star-fresh`)، ولا شيء مع تقليل الحركة.
 */
export function ImpactConstellation({
  ledgers,
  qualification,
  inKind,
  reports,
  sample,
  fresh,
  className,
}: ImpactConstellationProps) {
  const isFresh = (id: string) => !!fresh?.includes(id);
  const t = useCopy(CONSTELLATION_COPY);
  const locale = useLocale();
  const rtl = dirOf(locale) === "rtl";
  const base = useId();
  const stars = useMemo(
    () => buildConstellation({ ledgers, qualification, inKind, reports }),
    [ledgers, qualification, inKind, reports],
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState<string | null>(null);
  const [skyRef, width] = useWidth();
  const starRefs = useRef<Array<SVGGElement | null>>([]);

  if (stars.length === 0) return null;
  const span = skySpan(stars)!;
  const current = stars.find((s) => s.id === selected) ?? null;
  const cardId = `${base}-card`;
  const height = PAD_Y * 2 + stars.length * ROW_H;
  const x = (month: string) => {
    const p = monthPosition(month, span);
    const px = PAD_X + p * Math.max(0, width - PAD_X * 2);
    return rtl ? width - px : px;
  };
  const toggle = (id: string) => setSelected((s) => (s === id ? null : id));
  const move = (i: number) => {
    const n = (i + stars.length) % stars.length;
    setActive(n);
    starRefs.current[n]?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const fwd = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    if (e.key === fwd || e.key === "ArrowDown") move(i + 1);
    else if (e.key === back || e.key === "ArrowUp") move(i - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(stars.length - 1);
    else if (e.key === "Enter" || e.key === " ") toggle(stars[i]!.id);
    else return;
    e.preventDefault();
  };
  const hasGap = stars.some((s) => s.runs.length > 1);

  return (
    <section
      aria-labelledby={`${base}-t`}
      className={cn("rounded-xl border bg-card text-card-foreground", className)}
      data-constellation
    >
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 p-4 sm:p-6">
        <h2 id={`${base}-t`} className="text-h1 font-bold">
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
        <p className="w-full text-body text-muted-foreground">{t.lead}</p>
        {hasGap && <p className="w-full text-small text-muted-foreground">{t.gap}</p>}
      </header>

      {/* below sm: a vertical timeline, one 44px target per star, nothing scrolls sideways */}
      <ol className="grid gap-1 px-4 pb-4 sm:hidden" aria-label={t.listLabel} data-timeline>
        {stars.map((s) => (
          <li key={s.id} className={cn(isFresh(s.id) && "star-fresh")}>
            <button
              type="button"
              className={cn(
                "flex min-h-11 w-full items-center gap-3 rounded-lg border-s-2 px-3 py-2 text-start",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                s.id === selected ? "bg-muted" : "hover:bg-muted/60",
              )}
              aria-expanded={s.id === selected}
              aria-controls={cardId}
              onClick={() => toggle(s.id)}
              data-star={s.kind}
            >
              <StarGlyph kind={s.kind} glow={s.glow} />
              <span className="min-w-0 flex-1">
                <span className="block text-small font-semibold">
                  {t.kind[s.kind]} · {whoOf(s, t)}
                </span>
                <span className="block text-small text-muted-foreground">
                  {monthLabel(s.month, locale)}
                  {s.kind === "sponsorship" ? ` · ${t.proven(s.months.length)}` : ""}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      {/* sm and up: the sky, at its real pixel size */}
      <div className="hidden px-4 pb-4 sm:block sm:px-6" data-sky>
        <div
          ref={skyRef}
          className="w-full overflow-hidden rounded-lg bg-gradient-to-b from-muted to-background"
          style={{ minHeight: height }}
        >
          {width > 0 && (
            <svg
              width={width}
              height={height}
              viewBox={`0 0 ${width} ${height}`}
              role="group"
              aria-label={t.skyLabel}
              className="block"
            >
              {stars.map((s, i) => {
                const y = PAD_Y + i * ROW_H + ROW_H / 2 - 10;
                const sx = x(s.month);
                const tone = KIND_TONE[s.kind];
                return (
                  <g
                    key={s.id}
                    className={cn(tone, isFresh(s.id) && "star-fresh")}
                    data-fresh={isFresh(s.id) || undefined}
                  >
                    {s.runs.map((run, r) =>
                      run.length > 1 ? (
                        <polyline
                          key={r}
                          points={run.map((d) => `${x(d.month)},${y}`).join(" ")}
                          fill="none"
                          stroke="currentColor"
                          strokeOpacity={0.5}
                          strokeWidth={1}
                          data-run
                        />
                      ) : null,
                    )}
                    {s.months.map((d) => (
                      <circle
                        key={d.month}
                        cx={x(d.month)}
                        cy={y}
                        r={d.delivered ? 3.5 : 2.5}
                        fill="currentColor"
                        fillOpacity={d.delivered ? 0.9 : 0.55}
                        data-dot={d.month}
                      />
                    ))}
                    <g
                      ref={(el) => {
                        starRefs.current[i] = el;
                      }}
                      role="button"
                      tabIndex={i === active ? 0 : -1}
                      aria-label={starLabel(s, t, locale)}
                      aria-expanded={s.id === selected}
                      aria-controls={cardId}
                      onClick={() => {
                        setActive(i);
                        toggle(s.id);
                      }}
                      onKeyDown={(e) => onKey(e, i)}
                      onFocus={() => {
                        setActive(i);
                        setFocused(s.id);
                      }}
                      onBlur={() => setFocused((f) => (f === s.id ? null : f))}
                      className="cursor-pointer outline-none"
                      data-star={s.kind}
                    >
                      <circle cx={sx} cy={y} r={22} fill="transparent" />
                      {s.halo && (
                        <circle
                          cx={sx}
                          cy={y}
                          r={17}
                          fill="none"
                          stroke="currentColor"
                          strokeOpacity={0.3}
                          strokeWidth={4}
                          data-halo
                        />
                      )}
                      <StarShape kind={s.kind} x={sx} y={y} glow={s.glow} />
                      {(focused === s.id || selected === s.id) && (
                        <circle
                          cx={sx}
                          cy={y}
                          r={21}
                          fill="none"
                          className="text-ring"
                          stroke="currentColor"
                          strokeWidth={2}
                          data-focus-ring
                        />
                      )}
                      <text
                        x={sx}
                        y={y + 30}
                        textAnchor="middle"
                        className="fill-foreground text-small"
                      >
                        {t.kind[s.kind]}
                      </text>
                    </g>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
        {/* the full text alternative of the sky */}
        <ul className="sr-only" aria-label={t.listLabel}>
          {stars.map((s) => (
            <li key={s.id}>{starLabel(s, t, locale)}</li>
          ))}
        </ul>
      </div>

      <div id={cardId} aria-live="polite" className="empty:hidden">
        {current && (
          <StarCard star={current} t={t} locale={locale} onClose={() => setSelected(null)} />
        )}
      </div>
    </section>
  );
}

function StarCard({
  star,
  t,
  locale,
  onClose,
}: {
  star: ConstellationStar;
  t: T;
  locale: string;
  onClose: () => void;
}) {
  return (
    <div className="mx-4 mb-4 rounded-lg border bg-background p-4 sm:mx-6" data-star-card>
      <div className="flex items-start gap-3">
        <StarGlyph kind={star.kind} glow={star.glow} />
        <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-small">
          <dt className="text-muted-foreground">{t.cardType}</dt>
          <dd className="font-semibold">{t.kind[star.kind]}</dd>
          {star.childName && (
            <>
              <dt className="text-muted-foreground">{t.cardChild}</dt>
              <dd data-child-name>{star.childName}</dd>
            </>
          )}
          {star.target && (
            <>
              <dt className="text-muted-foreground">{t.cardTarget}</dt>
              <dd>{star.target}</dd>
            </>
          )}
          <dt className="text-muted-foreground">{t.cardCountry}</dt>
          <dd>{star.country ?? t.unknownCountry}</dd>
          <dt className="text-muted-foreground">{t.cardSince}</dt>
          <dd>{monthLabel(star.month, locale)}</dd>
          {star.kind === "sponsorship" && (
            <>
              <dt className="text-muted-foreground">{t.cardLast}</dt>
              <dd>
                {star.lastProven ? monthLabel(star.lastProven, locale) : "—"} ·{" "}
                {t.proven(star.months.length)}
              </dd>
            </>
          )}
        </dl>
      </div>
      {star.halo && <p className="mt-2 text-small text-muted-foreground">{t.halo}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {star.href && (
          <a
            href={star.href}
            className="inline-flex min-h-11 items-center rounded-lg border px-3 text-small font-semibold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            data-evidence
          >
            {t.evidence}
          </a>
        )}
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 items-center rounded-lg px-3 text-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t.close}
        </button>
      </div>
    </div>
  );
}

export default ImpactConstellation;
