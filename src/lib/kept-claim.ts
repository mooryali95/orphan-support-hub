import { claimStorageKey } from "@/lib/claim-token";
import { CLAIM_LINK_VALID_DAYS } from "@/lib/claim-validity";

/**
 * رمز إيصال من دفع بلا حساب، على جهازه هو: كان في تخزين الجلسة وحده، فمن أغلق الصفحة قبل أن يسجّل
 * فقد إيصاله وطريقه إلى التسجيل والإلغاء معاً، والبريد قد يكون موقوفاً. يبقى الآن بقدر صلاحية الرمز
 * نفسها، ويزول بالربط، وبالخروج من أيّ حسابٍ على الجهاز (`client-state.ts`: الأجهزة قد تكون مشتركة).
 */
const PREFIX = claimStorageKey("");
type Kept = { t: string; until: number };

function local(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
function session(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}
function parse(raw: string | null): Kept | null {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<Kept> | null;
    return v && typeof v.t === "string" && typeof v.until === "number" ? (v as Kept) : null;
  } catch {
    return null;
  }
}

/** يحفظ الرمز ويقول هل سيبقى بعد إغلاق الصفحة؛ والتخزين المحجوب يترك هذا التبويب وحده. */
export function keepClaim(guestId: string, token: string, now = Date.now()): boolean {
  const key = claimStorageKey(guestId);
  try {
    session()?.setItem(key, token);
  } catch {
    /* محجوب */
  }
  try {
    const store = local();
    if (!store) return false;
    const old = parse(store.getItem(key));
    // العودة إلى الصفحة لا تمدّ المدّة: تُحسب من أوّل حفظ
    if (old?.t === token && old.until > now) return true;
    store.setItem(
      key,
      JSON.stringify({ t: token, until: now + CLAIM_LINK_VALID_DAYS * 86_400_000 }),
    );
    return true;
  } catch {
    return false;
  }
}

export function readClaim(guestId: string, now = Date.now()): string | null {
  const key = claimStorageKey(guestId);
  try {
    const kept = parse(local()?.getItem(key) ?? null);
    if (kept && kept.until > now) return kept.t;
    if (kept) local()?.removeItem(key);
  } catch {
    /* محجوب */
  }
  try {
    return session()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function forgetClaim(guestId: string): void {
  for (const store of [local(), session()]) {
    try {
      store?.removeItem(claimStorageKey(guestId));
    } catch {
      /* محجوب: لم يُحفظ شيء */
    }
  }
}

/** أحدث إيصالٍ محفوظ على هذا الجهاز، فيُعاد إليه من «ادعم» أو من `/claim` بلا رابط. */
export function latestKeptClaim(now = Date.now()): string | null {
  const store = local();
  let best: { id: string; until: number } | null = null;
  try {
    for (let i = 0; store && i < store.length; i++) {
      const key = store.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      const kept = parse(store.getItem(key));
      if (kept && kept.until > now && (!best || kept.until > best.until))
        best = { id: key.slice(PREFIX.length), until: kept.until };
    }
  } catch {
    return null;
  }
  return best?.id ?? null;
}
