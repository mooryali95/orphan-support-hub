import { useQueryClient } from "@tanstack/react-query";
import { createLazyFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft } from "lucide-react";

import { OwnerLine, OwnerLogoPlate, WamyLogo } from "@/components/brand/OwnerLockup";
import { LanguageSwitch } from "@/components/kit/LanguageSwitch";
import { brandFor } from "@/config/brand";
import { KahataynMark } from "@/components/brand/KahataynMark";
import { GIVING_TRACKS, givingCopy } from "@/config/giving-tracks";
import { HallMenu } from "@/components/hall/HallMenu";
import { HallPoster } from "@/components/hall/HallPoster";
import glimpseTall from "@/assets/hall/hall-glimpse-tall.webp";
import glimpseWide from "@/assets/hall/hall-glimpse-wide.webp";
import { usePayerCurrency } from "@/components/sponsorship/PayCurrency";
import { NETWORK, NETWORK_SITES } from "@/data/vision-network";
import { geoQuery } from "@/lib/geo";
import { hallEntryOf, onPop, onStage, type HallStep } from "@/lib/hall/history";
import { hallLocale } from "@/lib/hall/copy";
import { HALL_LIVE_COPY } from "@/lib/hall/live";
import { donorHall, donorOrphanIds } from "@/lib/hall/donor";
import { onFirstIntent } from "@/lib/hall/intent";
import { loadHallScene, loadHallTrial } from "@/lib/hall/preload";
import { hasWebGL2 } from "@/lib/hall/webgl";
import { hallLanguage, hallLiveRows, hallSource } from "@/lib/hall/source";
import { useDemo } from "@/lib/demo-mode";
import { officeRegisterQuery, withRegister } from "@/lib/office-presence";
import { formatCount } from "@/lib/format";
import { copyOf, defineCopy, dirOf, useLocale } from "@/lib/locale";
import { getPublicOrphan } from "@/lib/orphans.functions";
import { listMySponsorships } from "@/lib/sponsorships.functions";
import { getFocusCountries } from "@/lib/focus-countries.functions";
import { getOperatingLinks } from "@/lib/vision-links.functions";

/**
 * ?try=1 opens the hall in the client demo; ?child=&cadence= replays a simulated gift there;
 * ?c= lands on a country and ?from= is the page to return to (`@/lib/hall/source`).
 */

export const Route = createLazyFileRoute("/hall")({ component: HallPage });

/** the hall's chrome, in the interface language (the scene's own strings are in `lib/hall/copy`) */
const COPY = defineCopy("routes/hall.lazy", {
  ar: {
    gateReal: "الرحلة الحقيقية تبدأ بتسجيلك",
    canvas: "قاعة الأثر ثلاثية الأبعاد",
    skip: "تخطّي إلى المحتوى",
    stepsLabel: "مراحل الرحلة",
    steps: { world: "العالم", country: "الدولة", support: "الدعم", impact: "الأثر" },
    links: "روابط",
    menu: "القائمة",
    home: "الصفحة الرئيسية",
    back: "عودة",
    mine: "إلى أثري",
    mineTrial: "(التجربة)",
    eyebrow: "رحلة الداعم",
    title: "ادخل قاعة الأثر",
    lede: "اختر دولةً من شبكة الندوة، وشاهد أثر عطائك يتحرّك أمامك حتى الطفل.",
    gateStepsLabel: "الرحلة في ثلاث خطوات",
    gateSteps: ["اختر دولةً من الكرة", "اختر نوع العطاء", "شاهد أثرك"],
    donorLead:
      "تدخل القاعة فترى أثرك أنت على خريطة العالم: دول كفالاتك مضيئةً على الكرة، وأرقامك كما في لوحتك. لا محاكاة هنا ولا أرقام نموذجية.",
    lead: "اختر دولةً من خريطة العالم، ثم نوع العطاء ومقداره، فترى أثره على البلد والطفل. الدفع هنا محاكاة لا يُخصم بها شيء.",
    net: (n: string) =>
      `المقرّ في الرياض، ومعه ${n} موقعاً بين مكاتب الندوة ونشاطها الميداني، تختار منها على الكرة.`,
    netTrial: (n: string) =>
      `للندوة مقرٌّ في الرياض، ومعه ${n} موقعاً بين مكاتبها ونشاطها الميداني. والتجربة تفتح معها دولاً لا حضور مؤكَّداً للندوة فيها، وتميّزها القاعة.`,
    unsupported: "متصفّحك لا يدعم الرسم ثلاثي الأبعاد. تجد أثر دعمك في",
    unsupportedLink: "أثري",
    poster: (n: string) =>
      `خريطة العالم بنقاطها، وعليها مقرّ الندوة في الرياض و${n} موقعاً من مكاتبها ونشاطها الميداني`,
    sites: "مواقع الندوة على الخريطة",
    enter: "ادخل القاعة",
    loader: "تُجهَّز القاعة",
    film: "شاهد كفيلم",
    legend: "مفتاح الأثر",
    timeline: "الزمن: الدولة قبل سنة واليوم وبعد سنة",
    play: "شاهد السنة تمرّ",
    month: "الشهر",
    today: "اليوم",
    yearAgo: "قبل سنة",
    yearOn: "بعد سنة",
    screens: "شاشات القاعة",
    prev: "الشاشة السابقة",
    next: "الشاشة التالية",
    views: { impact: "الأثر", map: "الخريطة", kinds: "أنواع الدعم" },
  },
  en: {
    gateReal: "The real journey begins when you register",
    canvas: "The Impact Hall in 3D",
    skip: "Skip to content",
    stepsLabel: "Stages of the journey",
    steps: { world: "World", country: "Country", support: "Support", impact: "Impact" },
    links: "Links",
    menu: "Menu",
    home: "Home page",
    back: "Back",
    mine: "My impact",
    mineTrial: "(trial)",
    eyebrow: "The supporter's journey",
    title: "Enter the Impact Hall",
    lede: "Pick a country from the WAMY network and watch what your support does, all the way to the child.",
    gateStepsLabel: "The journey in three steps",
    gateSteps: ["Pick a country on the globe", "Choose a kind of support", "See your impact"],
    donorLead:
      "Step into the hall to see your own impact on the world map: the countries you sponsor in lit on the globe, and your figures exactly as on your dashboard. Nothing here is simulated or sample data.",
    lead: "Pick a country on the world map, then a kind of support and an amount, and see what it does for the country and the child. Payment here is simulated and nothing is charged.",
    net: (n: string) =>
      `Headquarters in Riyadh, plus ${n} WAMY office and field sites, yours to choose from on the globe.`,
    netTrial: (n: string) =>
      `WAMY has its headquarters in Riyadh, plus ${n} office and field sites. The trial also opens countries where it has no confirmed presence, and the hall marks them.`,
    unsupported: "Your browser cannot draw 3D graphics. The impact of your support is in",
    unsupportedLink: "My impact",
    poster: (n: string) =>
      `A dotted world map marking the WAMY headquarters in Riyadh and ${n} sites among its offices and field work`,
    sites: "WAMY sites on the map",
    enter: "Enter the hall",
    loader: "Preparing the hall",
    film: "Watch as a film",
    legend: "Impact key",
    timeline: "Time: the country a year ago, today and a year from now",
    play: "Watch the year go by",
    month: "Month",
    today: "Today",
    yearAgo: "1 yr ago",
    yearOn: "In 1 yr",
    screens: "Hall screens",
    prev: "Previous screen",
    next: "Next screen",
    views: { impact: "Impact", map: "Map", kinds: "Kinds of support" },
  },
});

/**
 * hall.css is a stylesheet link of the route's head (`routes/hall.tsx`), so it normally lands
 * before the first paint. Should it be late (a slow or failed request), the hall still holds its
 * final box (a fixed full screen on the night ground) and keeps its children unpainted, so the
 * unstyled gate never shows in the page flow and nothing moves when the styles land. hall.css
 * switches the children on by setting --hall-css.
 */
/*
 * The hall itself is one night world, whatever the visitor's theme: its scene, panels, names and
 * key are drawn for the night ground and never switch, so the root declares `color-scheme: dark`
 * here (and in hall.css) and the browser's own controls and scrollbars match it (audit A11). Only
 * the gate follows the site's theme: hall.css turns it light, native controls included, until the
 * scene marks the hall as entered (`data-night`).
 */
const CRITICAL_CSS =
  ".hall{position:fixed;inset:0;z-index:60;overflow:hidden;background:#18070c;color-scheme:dark}" +
  // the poster holds its box from the first paint (no shift when the scene arrives)
  ".hall-poster-wrap{position:absolute;inset:0;display:grid;place-items:center}" +
  ".hall-poster{width:100%;height:auto;max-height:100%}" +
  // the hall's direct children, written without a child combinator so the text needs no escaping
  ":where(.hall *:not(.hall * *)){visibility:var(--hall-css,hidden)}";

function HallPage() {
  const ref = useRef<HTMLDivElement>(null);
  /* the support panel's currency follows the payer's country, as every sheet does: read at
     render time by the scene, so a late answer never remounts the hall */
  const payer = usePayerCurrency();
  const payerRef = useRef<string | null>(null);
  payerRef.current = payer.currency;
  const search = Route.useSearch();
  const appLocale = useLocale();
  const queryClient = useQueryClient();
  const fetchMine = useServerFn(listMySponsorships);
  const router = useRouter();
  // المفتاح الواحد: في وضع التجربة تفتح القاعة على كتالوج التجربة؛ وبعد الاعتماد على أعداد الدليل.
  const demo = useDemo();
  const source = hallSource(search, { demo });
  const trying = source.mode === "trial";
  // القاعة لا تُدخل الجلسة في وضع التجربة أبداً: وحدها صفحات /try تفعل ذلك.
  // القاعة وضعٌ غامر بملء الشاشة، ولوحاتها تحمل شارة العيّنة: شريط التجربة يختفي ما دامت مفتوحة.
  useEffect(() => {
    document.documentElement.classList.add("hall-open");
    return () => document.documentElement.classList.remove("hall-open");
  }, []);
  const donor = source.mode === "donor";
  const locale = hallLanguage(source.mode, appLocale);
  const [state, setState] = useState<"loading" | "ready" | "unsupported">("loading");
  const c = copyOf(COPY, locale);
  const brand = brandFor(locale);
  const hc = hallLocale(locale).copy;
  // the one sample chip of the hall (`@/lib/hall/live`), the same the simulated panels carry
  const sample = copyOf(HALL_LIVE_COPY, locale).sample;
  /* the gate is a static first frame: the enter button works at once, and a press made before
     the scene has loaded waits for it (aria-busy, announced once in a status line) */
  const [pending, setPending] = useState<null | "enter" | "film">(null);
  useEffect(() => {
    if (state !== "ready" || !pending) return;
    setPending(null);
    document.getElementById(pending)?.click();
  }, [state, pending]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    // the answer the route's warm-up already asked for (`@/lib/hall/webgl`): one probe, whose
    // context is given back at once
    if (!hasWebGL2()) {
      setState("unsupported");
      return;
    }
    let hall: ReturnType<typeof import("@/components/hall/hall-scene.js").mountHall> | null = null;
    let cancelled = false;
    /* the browser's Back walks the hall one stage at a time (`@/lib/hall/history`): each stage
       the visitor goes deeper into is an entry of the router's own history, carrying the stage
       in its state, on the same URL (so `c`, `try` and `from` stay as they are). */
    let stack: HallStep[] = [];
    let ignored = 0; // history moves the page made itself: their popstate is not the visitor's
    let moved: (() => void) | null = null;
    let queue = Promise.resolve();
    const here = () => location.pathname + location.search + location.hash;
    const move = (by: number) =>
      new Promise<void>((done) => {
        ignored++;
        const timer = window.setTimeout(() => {
          ignored = Math.max(0, ignored - 1);
          moved = null;
          done();
        }, 2000);
        moved = () => {
          window.clearTimeout(timer);
          done();
        };
        router.history.go(by);
      });
    const onPopState = () => {
      if (ignored > 0) {
        ignored--;
        moved?.();
        moved = null;
        return;
      }
      if (location.pathname !== "/hall") return; // leaving the hall: nothing to walk
      const step = onPop(stack, window.history.state);
      stack = step.stack;
      if (step.bounce) queue = queue.then(() => move(step.bounce));
      if (step.goTo) hall?.goTo(step.goTo);
    };
    window.addEventListener("popstate", onPopState);
    // an entry left by an earlier visit (a reload deep in the hall) is the hall's first again
    if (hallEntryOf(window.history.state)) router.history.replace(here(), {});
    /* two halls behind one switch. The trial hall loads the trial catalogue (`lib/hall/trial`:
       countries, regions, children, pledges and copy, the same the trial pages read) and reads
       no directory; the live hall loads none of it and reads the directory's counts. */
    // the same two chunks the route already asked for on the way in (`@/lib/hall/preload`)
    /* static first paint: the heavy parts (three.js, the scene, the catalogue) are asked for on
       the visitor's first sign of intent (`@/lib/hall/intent`) */
    const start = () =>
      Promise.all([
        loadHallScene(),
        trying ? loadHallTrial() : null,
        // the live hall's own strings and sample names, in the interface language
        trying || donor ? null : import("@/lib/hall/live"),
        // سجلّ المكاتب نفسه الذي تقرؤه الخريطة: لا ينتظر المشهدُ أكثر من ثانية ونصف، ودونه
        // يبقى ملفّ البحث وحده
        Promise.race([
          queryClient
            .fetchQuery(officeRegisterQuery)
            .then((r) => r.offices)
            .catch(() => []),
          new Promise<[]>((resolve) => window.setTimeout(() => resolve([]), 1500)),
        ]),
        import("@/lib/hall/model"),
      ])
        .then(([{ mountHall }, trial, liveHall, register, model]) => {
          if (cancelled) return;
          model.applyRegister((base) => withRegister(base, register));
          hall = mountHall(root, {
            onStage: (stage) => {
              const step = onStage(stack, stage);
              stack = step.stack;
              if (!step.pops && !step.push) return;
              queue = queue.then(async () => {
                if (cancelled) return;
                if (step.pops) await move(-step.pops);
                if (step.push && !cancelled) router.history.push(here(), step.push as never);
              });
            },
            // Escape is one step back, exactly as the browser's Back; on the first stage it does nothing
            onBack: () => {
              if (stack.length) router.history.back();
            },
            brand: brand.name,
            payer: () => payerRef.current,
            i18n: hallLocale(locale),
            text: liveHall ? liveHall.hallLive(locale) : null,
            /* the gate's emblem in 3D, built from the platform mark's own approved paths
             («الإصبعان», `KahataynMark`): the disc in wine lacquer, the crescent and the hairline
             ring in brushed champagne, light standing behind the two fingers. Another vector
             mark is one more set of paths here. */
            // the gate carries no disc: the platform mark stays in the bar (`KahataynMark`)
            mark: null,
            // الدول المتّصلة منصّة تشغيلها فعلاً تظهر «حقيقية»؛ غيرها يبقى افتراضياً.
            linked: donor
              ? []
              : getOperatingLinks()
                  .then((links) => links.map((l) => l.country))
                  .catch(() => []),
            // الوضع الحقيقي يعرض الدول الأساسية وحدها؛ التجربة والداعم لا يقرآنها.
            focus: trying || donor ? null : getFocusCountries().catch(() => []),
            demo: trial
              ? trial.trialDemo({ locale, child: search.child, cadence: search.cadence })
              : null,
            // عدّ الدليل الحقيقي بالدولة (geo_stats)، بالحماية نفسها التي يعرضها الدليل.
            live:
              trying || donor
                ? null
                : queryClient
                    .fetchQuery(geoQuery)
                    .then(hallLiveRows)
                    .catch(() => []),
            /* the donor's own hall: the very list their dashboard reads (same server function,
             same gate, same query key, so the same cached rows), shaped by the dashboard's own
             selectors in `lib/hall/donor`. Only the country comes from elsewhere: each child's
             public card, as any visitor's profile page reads it. A failure shows as unavailable,
             never as sample figures. */
            mine: donor
              ? {
                  kinds: GIVING_TRACKS.map((k) => ({ name: givingCopy(locale).tracks[k].name })),
                  data: queryClient
                    .fetchQuery({ queryKey: ["my-sponsorships"], queryFn: () => fetchMine() })
                    .then(async (res) => {
                      if (res.error) return null;
                      const cards = await Promise.all(
                        donorOrphanIds(res.sponsorships).map((id) =>
                          queryClient
                            .fetchQuery({
                              queryKey: ["orphan", id],
                              queryFn: () => getPublicOrphan({ data: { id } }),
                            })
                            .then((r) => [id, r.orphan?.country ?? null] as const)
                            .catch(() => [id, null] as const),
                        ),
                      );
                      const countries = new Map(cards);
                      return donorHall(res.sponsorships, (id) => countries.get(id));
                    })
                    .catch(() => null),
                }
              : null,
            // الدولة التي كان الزائر ينظر إليها في الصفحات: تُفتح القاعة عليها.
            start: source.start,
            kind: search.kind ?? null,
          });
          setState("ready");
        })
        .catch(() => setState("unsupported"));
    // the scene is fetched when the gate is about to be used: a press, a key, or a pointer or
    // focus on the gate's buttons and the header's chips (`@/lib/hall/intent`)
    const stopIntent = onFirstIntent(
      window,
      () => {
        if (!cancelled) void start();
      },
      (e) =>
        e.target instanceof Element && !!e.target.closest(".gate-actions, #hud button, #hud a"),
    );
    return () => {
      cancelled = true;
      stopIntent();
      window.removeEventListener("popstate", onPopState);
      hall?.();
    };
  }, []);

  /* the visitor's own gate (trial and live, with WebGL) leads with one line and three steps; the
     donor's hall and the fallback keep the intro as their lead */
  const guided = !donor && state !== "unsupported";
  /* the intro is one paragraph (the header carries the hall's one sample chip): the
      lead, the WAMY network (real) and, in the trial, the way to the real journey */
  const intro = (
    <p className={guided ? "gate-lead gate-note" : "gate-lead"} data-hall-intro>
      {donor ? c.donorLead : c.lead}{" "}
      <span className="gate-lead-more">
        {(trying ? c.netTrial : c.net)(formatCount(NETWORK_SITES, locale))}
      </span>
      {trying && (
        <>
          {" "}
          <Link
            to="/auth"
            search={{ redirect: "/dashboard" }}
            data-hall-trial-gate
            style={{ textDecoration: "underline", textUnderlineOffset: 4 }}
          >
            {c.gateReal}
          </Link>
          .
        </>
      )}
    </p>
  );

  return (
    <div
      ref={ref}
      className="hall"
      dir={dirOf(locale)}
      lang={locale}
      data-state={state}
      data-stage="gate"
    >
      <style>{CRITICAL_CSS}</style>
      {/* the hall's skip link: straight to its main landmark, past the scene and the HUD */}
      <a href="#main" className="hall-skip">
        {c.skip}
      </a>
      {/* المشهد في معلَمٍ مسمّى: لا يبقى محتوى خارج المعالم (axe region). */}
      <section aria-label={c.canvas} style={{ position: "absolute", inset: 0 }}>
        {/* the still poster beneath the canvas: drawn from the first paint, faded out once the
            scene is ready, and the hall itself where the scene cannot load */}
        <div className="hall-poster-wrap" aria-hidden={state === "ready" || undefined}>
          <HallPoster label={c.poster(formatCount(NETWORK_SITES, locale))} />
        </div>
        <canvas id="gl" role="img" aria-label={c.canvas} />
      </section>
      <div id="labels" aria-hidden="true" />

      <header id="hud">
        <div className="brand">
          {/* the shared lockup in its compact dark form: the owner's plate, a hairline, the
              platform's mark, and the way home, as in the site header on every other route */}
          <Link to="/" className="hall-home" aria-label={`${brand.name}: ${c.home}`}>
            <span className="hall-owner-plate">
              <WamyLogo />
            </span>
            <span aria-hidden="true" className="hall-home-rule" />
            <KahataynMark compact tone="current" className="hall-platform-logo" />
            {/* a phone's bar carries the owner as text: the logo is never drawn under 28px */}
            <OwnerLine compact onDark className="hall-owner-line" />
          </Link>
          <span className="brand-name">{brand.name}</span>
          <span className="brand-sep">·</span>
          <span className="brand-hall">{hc.hall}</span>
          {/* the persistent mark of what the hall shows, under its name on every stage: the trial,
              the donor's real figures, or the live concept hall and its sample figures */}
          {donor ? (
            <span data-hall-donor="" className="brand-mark">
              {hc.donor.tag}
            </span>
          ) : (
            <span
              {...(trying ? { "data-hall-trial": "" } : { "data-hall-live": "" })}
              className="src brand-mark"
              data-hall-sample
            >
              {sample}
            </span>
          )}
        </div>
        <ol id="steps" aria-label={c.stepsLabel}>
          <li data-s="world">{c.steps.world}</li>
          {/* the donor's hall has the world only: no simulated country, support or impact stage */}
          {!donor && (
            <>
              <li data-s="country">{c.steps.country}</li>
              <li data-s="support">{c.steps.support}</li>
              <li data-s="impact">{c.steps.impact}</li>
            </>
          )}
        </ol>
        <nav className="exits" aria-label={c.links}>
          {/* العودة إلى الصفحة التي جاء منها الزائر، ببحثها كما تركه (ما اختاره يبقى مختاراً) */}
          {source.back && (
            <a
              href={source.back}
              className="chip hall-back"
              data-hall-back
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                router.history.push(source.back!);
              }}
            >
              <ArrowLeft className="rtl:-scale-x-100" aria-hidden="true" />
              <span className="hall-back-word">{c.back}</span>
            </a>
          )}
          <HallMenu label={c.menu}>
            <button id="focusBtn" type="button" className="chip" aria-pressed="false">
              {hc.focus.off}
            </button>
            <button id="soundBtn" type="button" className="chip" aria-pressed="false">
              {hc.sound.off}
            </button>
            <LanguageSwitch className="chip hall-lang" />
            <Link to={source.mine} className="chip exit">
              {c.mine}
              {trying && <span className="exit-note"> {c.mineTrial}</span>}
            </Link>
          </HallMenu>
        </nav>
      </header>

      {/* phones: the scene alone, one press away (the same view as the menu's «عرض المجسّم») */}
      <button id="figureBtn" type="button" className="chip figure-chip" aria-pressed="false">
        {hc.focus.off}
      </button>

      <main id="main" tabIndex={-1} className="hall-main">
        <section
          id="gate"
          aria-labelledby="hall-gate-h"
          data-fallback={state === "unsupported" ? "" : undefined}
        >
          {/* a still of the hall behind its door (hall.css): what waits inside, before the scene
              is fetched; not shown where the scene cannot load */}
          <span
            className="gate-glimpse"
            aria-hidden="true"
            style={
              {
                "--glimpse-wide": `url(${glimpseWide})`,
                "--glimpse-tall": `url(${glimpseTall})`,
              } as CSSProperties
            }
          />
          <div>
            {/* the hall's title lockup (owner decision, docs/audit/expert-decisions.ar.md): WAMY's
                logo on its light plate, a gold hairline and the shared product mark; below sm the
                owner's name stays as OwnerLine text under the gate copy */}
            <div className="gate-lockup" data-brand-owner-plate>
              <OwnerLogoPlate className="gate-lockup-plate" logoClassName="h-9 w-auto max-w-none" />
              <span aria-hidden="true" className="gate-lockup-rule" />
              <KahataynMark compact tone="current" className="gate-lockup-mark" />
            </div>
            <p className="eyebrow" data-hall-eyebrow>
              {c.eyebrow}
            </p>
            <h1 id="hall-gate-h">{c.title}</h1>
            {/* without WebGL the gate leads with the way to the visitor's impact, under the same
              sample chip the simulated panels carry (none in the donor's real hall) */}
            {state === "unsupported" && (
              <div className="gate-actions gate-fallback">
                <Link to={source.mine} className="cta">
                  {c.unsupportedLink}
                </Link>
                {!donor && (
                  <span className="src" data-hall-fallback-sample>
                    {sample}
                  </span>
                )}
              </div>
            )}
            {/* what the hall is, in one line; its full intro (what is real, what is simulated)
              follows the way in, so the door is the first thing a hand reaches */}
            {guided ? (
              <>
                <p className="gate-lede">{c.lede}</p>
                <ol className="gate-steps" aria-label={c.gateStepsLabel}>
                  {c.gateSteps.map((step, i) => (
                    <li key={step}>
                      <span aria-hidden="true">{formatCount(i + 1, locale)}</span>
                      {step}
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              intro
            )}
            {state === "unsupported" ? (
              <>
                <p className="gate-net">
                  {c.unsupported} <Link to={source.mine}>{c.unsupportedLink}</Link>.
                </p>
                {/* the network the scene would have shown, as plain links to the countries page */}
                <nav aria-label={c.sites} data-hall-sites>
                  <ul className="hall-sites">
                    {NETWORK.map((n) => (
                      <li key={n.code}>
                        <Link to="/vision/network">{locale === "ar" ? n.name.ar : n.name.en}</Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              </>
            ) : (
              <>
                <div className="gate-actions">
                  <button
                    id="enter"
                    className="cta"
                    type="button"
                    aria-busy={pending === "enter" || undefined}
                    aria-disabled={pending === "enter" || undefined}
                    onClick={(e) => {
                      if (state === "ready") return; // the scene's own handler opens the door
                      e.preventDefault();
                      setPending("enter");
                    }}
                  >
                    {c.enter}
                  </button>
                  {/* the film walks the simulated journey: it has no place in the donor's real hall */}
                  {!donor && (
                    <button
                      id="film"
                      className="ghost"
                      type="button"
                      aria-busy={pending === "film" || undefined}
                      aria-disabled={pending === "film" || undefined}
                      onClick={(e) => {
                        if (state === "ready") return;
                        e.preventDefault();
                        setPending("film");
                      }}
                    >
                      {c.film}
                    </button>
                  )}
                </div>
                <p className="gate-status" role="status">
                  {pending && state === "loading" ? c.loader : ""}
                </p>
                {guided && intro}
              </>
            )}
            {/* whose hall this is: the owner's line as text (the header carries the hall's one owner plate),
              through the shared lockup parts, centred under the gate copy */}
            <div className="gate-owner" data-brand-owner-lockup>
              <div className="gate-owner-line">
                <OwnerLine onDark />
              </div>
            </div>
          </div>
        </section>
      </main>

      <div id="hint" />
      <aside id="legend" aria-label={c.legend} />
      <div id="timeline" role="group" aria-label={c.timeline}>
        <button id="tlPlay" type="button" className="chip">
          {c.play}
        </button>
        <div className="tl-track">
          <input
            id="tlRange"
            type="range"
            min={-12}
            max={12}
            step={1}
            defaultValue={0}
            aria-label={c.month}
            aria-valuetext={c.today}
          />
          <div className="tl-ticks" aria-hidden="true">
            <span>{c.yearAgo}</span>
            <span>{c.today}</span>
            <span>{c.yearOn}</span>
          </div>
        </div>
        <output id="tlOut" htmlFor="tlRange">
          {c.today}
        </output>
      </div>
      <p id="srLive" className="sr-only" aria-live="polite" />
      <p id="caption" aria-live="polite" />
      <nav id="hallNav" aria-label={c.screens}>
        <button type="button" data-d="-1" aria-label={c.prev}>
          ‹
        </button>
        <button type="button" data-v="0">
          {c.views.impact}
        </button>
        <button type="button" data-v="1" aria-current="true">
          {c.views.map}
        </button>
        <button type="button" data-v="2">
          {c.views.kinds}
        </button>
        <button type="button" data-d="1" aria-label={c.next}>
          ›
        </button>
        {/* what a touch on the globe or on a screen does, for a keyboard and a screen reader too:
            the scene names the second button after the screen in view (`hallView`) */}
        <span className="hall-do">
          <button id="hallPick" type="button">
            {donor ? hc.donor.title : hc.network.pick}
          </button>
          <button id="hallOpen" type="button" hidden>
            {hc.open.screen}
          </button>
        </span>
      </nav>
      {/* not a live region: each stage gives its heading the focus, and a choice keeps it */}
      <aside id="panel" />
      <section id="impact" hidden aria-live="polite" aria-label={c.legend} />
      <div id="veil" />
      <div id="cursor" aria-hidden="true" />
    </div>
  );
}
