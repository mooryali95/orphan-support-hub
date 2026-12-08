/**
 * «أثري» الإصدار الثاني (`ImpactLens`): بنيةٌ واحدة تقرؤها الدرجات الثلاث «أنت · الدول · الصورة
 * كلّها»، فوق نجوم `buildConstellation`، فلا تختلف الأرقام بين الدرجات.
 *
 * كلّ مكانٍ من رمز دولة سجلّه: يقرأ النموذج `countryCode` الصريح لكلّ صفّ (من الخادم، أو من
 * عيّنة التجربة)، ولا يشتقّ رمزاً من اسمٍ أبداً؛ الاسم المعروض يُبنى من الرمز. صفٌّ تخالف فيه
 * دولةُ هدفه (الطفل أو المنطقة) دولتَه يُسقَط ويُعدّ في `incoherent`. الصفّ بلا رمز يبقى في
 * «أنت» وفي «سجلّ الأثر»، ويُعدّ في الدول «غير محدّدة». في الوضع الحقيقي لا تظهر في «الدول»
 * إلا الدول الأساسية (`public_focus_countries`)، والصفّ القديم خارجها في السجلّ وحده.
 * لا مبلغ في النموذج، ولا جمع عبر الأنواع، ولا صورة طفل.
 */
import type { ConstellationStar } from "@/lib/impact-constellation";
import type { ImpactKind } from "@/lib/impact-record";
import type { SponsorshipLedger } from "@/lib/ledger.functions";
import type { InKindImpact, QualificationImpact } from "@/lib/support-impact";

export type LensView = "person" | "country" | "whole";
export const LENS_VIEWS: readonly LensView[] = ["person", "country", "whole"];
/** per-viewer convenience only (localStorage), never shared state */
export const LENS_STORE_KEY = "kh-athari-lens";

/** a record's own country, and its target's (the child, or the region) when the server says it */
export type StarCodes = { country: string | null; target?: string | null };

export type LensStar = ConstellationStar & {
  /** the record's own country code (ISO, upper case), or null when the record has none */
  countryCode: string | null;
};

export type LensCountry = {
  code: string;
  /** kinds present, in the fixed order sponsorship, qualification, in-kind */
  kinds: ImpactKind[];
  /** how many supports of each kind; never an amount */
  counts: Partial<Record<ImpactKind, number>>;
  /** the newest month a support there began or was proven (YYYY-MM) */
  lastMonth: string;
  /** a published office report there after a support began (K7) */
  halo: boolean;
  star: string[];
};

export type Lens = {
  /** every coherent star, oldest first: «أنت» */
  stars: LensStar[];
  /** one entry per country code, in the order first supported: «الدول» */
  countries: LensCountry[];
  /** coherent stars with no country code: listed as «الدولة غير محدّدة», never drawn */
  unplaced: number;
  /** live mode: coherent stars in a country outside the focus list; in the log only */
  outsideFocus: number;
  /** rows dropped because their target's country differs from their own */
  incoherent: number;
  kinds: ImpactKind[];
  hasSponsorship: boolean;
};

export type LensInput = {
  stars: readonly ConstellationStar[];
  /** star id → its codes; a star missing here has no code */
  codes: Readonly<Record<string, StarCodes>>;
  /** live: the focus country codes; null in the trial (the whole network) */
  focus: readonly string[] | null;
};

const KIND_ORDER: readonly ImpactKind[] = ["sponsorship", "qualification", "in_kind"];

/** a code as a code: trimmed and upper-cased; anything not two letters is no code */
export function normCode(code: string | null | undefined): string | null {
  const c = (code ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : null;
}

/**
 * the codes each star stands on, read only from explicit code fields on the records
 * (`orphan.country_code`, a pledge's `countryCode`/`country_code`, a region's
 * `regionCountryCode`); a record without one gets `country: null`. Names are never read here.
 */
export function starCodes(input: {
  ledgers: readonly SponsorshipLedger[];
  qualification: readonly QualificationImpact[];
  inKind: readonly InKindImpact[];
}): Record<string, StarCodes> {
  type Coded = {
    country_code?: string | null;
    countryCode?: string | null;
    childCountryCode?: string | null;
    regionCountryCode?: string | null;
  };
  const out: Record<string, StarCodes> = {};
  for (const l of input.ledgers) {
    const s = l.sponsorship as typeof l.sponsorship & Coded;
    const o = l.orphan as typeof l.orphan & Coded;
    const own = normCode(s.country_code ?? s.countryCode ?? o.country_code ?? o.countryCode);
    const child = normCode(o.country_code ?? o.countryCode);
    out[`s-${l.sponsorship.id}`] = { country: own, target: child };
  }
  for (const p of [...input.qualification, ...input.inKind]) {
    const c = p as typeof p & Coded;
    const target = normCode(c.childCountryCode ?? c.regionCountryCode);
    out[`${p.kind === "in_kind" ? "k" : "q"}-${p.id}`] = {
      country: normCode(c.countryCode ?? c.country_code),
      ...(target ? { target } : {}),
    };
  }
  return out;
}

export function buildLens(input: LensInput): Lens {
  const focus = input.focus ? new Set(input.focus.map(normCode).filter(Boolean)) : null;
  const stars: LensStar[] = [];
  let incoherent = 0;
  for (const s of input.stars) {
    const codes = input.codes[s.id];
    // the record's own code (starCodes), else the code the constellation already carries (countryCodeOf)
    const own = normCode(codes ? codes.country : s.countryCode);
    const target = normCode(codes?.target);
    // a child or a region in another country than the record: never shown anywhere
    if (own && target && own !== target) {
      incoherent++;
      continue;
    }
    stars.push({ ...s, countryCode: own ?? target ?? null });
  }
  stars.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));

  const byCode = new Map<string, LensCountry>();
  let unplaced = 0;
  let outsideFocus = 0;
  for (const s of stars) {
    const code = s.countryCode;
    if (!code) {
      unplaced++;
      continue;
    }
    if (focus && !focus.has(code)) {
      outsideFocus++;
      continue;
    }
    const last = s.lastProven && s.lastProven > s.month ? s.lastProven : s.month;
    const c = byCode.get(code) ?? {
      code,
      kinds: [],
      counts: {},
      lastMonth: last,
      halo: false,
      star: [],
    };
    c.counts[s.kind] = (c.counts[s.kind] ?? 0) + 1;
    if (last > c.lastMonth) c.lastMonth = last;
    c.halo ||= s.halo;
    c.star.push(s.id);
    byCode.set(code, c);
  }
  const countries = [...byCode.values()].map((c) => ({
    ...c,
    kinds: KIND_ORDER.filter((k) => (c.counts[k] ?? 0) > 0),
  }));
  const kinds = KIND_ORDER.filter((k) => stars.some((s) => s.kind === k));
  return {
    stars,
    countries,
    unplaced,
    outsideFocus,
    incoherent,
    kinds,
    hasSponsorship: kinds.includes("sponsorship"),
  };
}

/** owner decision: «أنت» for a sponsor, «الدول» for a supporter without a sponsorship */
export function defaultView(lens: Pick<Lens, "hasSponsorship">): LensView {
  return lens.hasSponsorship ? "person" : "country";
}

export function parseView(v: unknown): LensView | null {
  return typeof v === "string" && (LENS_VIEWS as readonly string[]).includes(v)
    ? (v as LensView)
    : null;
}

/** the view to open on: the link's `?view=`, then the viewer's last choice, then the default */
export function initialView(
  lens: Pick<Lens, "hasSponsorship">,
  search: string | null | undefined,
  stored: string | null | undefined,
): LensView {
  let fromUrl: LensView | null = null;
  try {
    fromUrl = parseView(new URLSearchParams(search ?? "").get("view"));
  } catch {
    fromUrl = null;
  }
  return fromUrl ?? parseView(stored) ?? defaultView(lens);
}

/**
 * «أنت» on a ring: inner ring for children, outer ring for qualification and in-kind, in time
 * order (oldest at the top, clockwise in LTR). The distance says the kind, never a value.
 */
export function orbitPositions(
  stars: readonly Pick<LensStar, "id" | "kind">[],
  radii: { inner: number; outer: number },
): Record<string, { angle: number; r: number }> {
  const out: Record<string, { angle: number; r: number }> = {};
  const place = (ring: readonly Pick<LensStar, "id">[], r: number, offset: number) => {
    const n = ring.length;
    ring.forEach((s, i) => {
      out[s.id] = { angle: -Math.PI / 2 + offset + (2 * Math.PI * i) / Math.max(1, n), r };
    });
  };
  const inner = stars.filter((s) => s.kind === "sponsorship");
  const outer = stars.filter((s) => s.kind !== "sponsorship");
  place(inner, radii.inner, 0);
  // the outer ring starts half a step on, so its stars never line up behind the inner ones
  place(outer, radii.outer, outer.length > 0 ? Math.PI / Math.max(2, outer.length) : 0);
  return out;
}
