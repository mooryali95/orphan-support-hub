/**
 * الشريط السفلي على الهاتف: خمس وجهات على الأكثر لكل دور (رحلات الأدوار، المرحلة الثانية).
 * الدعم العامّ مسارٌ داخل رحلة الكافل لا دورٌ منفصل، فيظهر تبويب «ادعم» للكافل والزائر.
 * لا رابط هنا إلى التجربة: التجربة تصل شاشاتها عبر `trialRoute` وحده.
 */
import type { AppRole } from "@/hooks/useAuth";

export type TabKey =
  "home" | "children" | "support" | "today" | "account" | "review" | "family" | "signin";

export type MobileTab = { key: TabKey; to: string };

export const MAX_TABS = 5;

/** ارتفاع الشريط مع المنطقة الآمنة: كل شريطٍ لاصقٍ أسفل الهاتف يقف فوقه فلا يُغطّى زرّ الكفالة. */
export const TAB_BAR_HEIGHT = "calc(4rem + env(safe-area-inset-bottom))";
export const ABOVE_TAB_BAR = "bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-0";

/** الدور الأعلى يحدّد الرحلة: الإدارة ثم الجهة ثم الوليّ ثم الكافل. */
export function primaryRole(roles: readonly AppRole[]): AppRole | null {
  for (const r of ["admin", "care_org", "guardian", "sponsor"] as const) {
    if (roles.includes(r)) return r;
  }
  return null;
}

export function tabsForRoles(roles: readonly AppRole[], signedIn: boolean): MobileTab[] {
  if (!signedIn) {
    return [
      { key: "home", to: "/" },
      { key: "children", to: "/orphans" },
      { key: "support", to: "/support" },
      { key: "signin", to: "/auth" },
    ];
  }
  switch (primaryRole(roles)) {
    case "admin":
      return [
        { key: "today", to: "/today" },
        { key: "review", to: "/admin" },
        { key: "children", to: "/orphans" },
        { key: "account", to: "/account" },
      ];
    case "care_org":
      return [
        { key: "today", to: "/org" },
        { key: "children", to: "/orphans" },
        { key: "account", to: "/account" },
      ];
    case "guardian":
      return [
        { key: "family", to: "/guardian" },
        { key: "account", to: "/account" },
      ];
    default:
      return [
        { key: "today", to: "/today" },
        { key: "children", to: "/orphans" },
        { key: "support", to: "/support" },
        { key: "account", to: "/account" },
      ];
  }
}

/**
 * الشريط يختفي في التجربة (لها تنقّلها) وفي شاشتي الدخول، وفي قاعة الأثر: تملأ الشاشة فوقه،
 * فلا يصل إليه مفتاح Tab وهو مغطّى.
 */
export function showsTabBar(pathname: string): boolean {
  return !/^\/(try|auth|sso|hall)(\/|$)/.test(pathname);
}

/** التبويب النشط: أطول مسارٍ يطابق بداية العنوان. */
export function activeTab(tabs: readonly MobileTab[], pathname: string): TabKey | null {
  let best: MobileTab | null = null;
  for (const t of tabs) {
    const hit =
      t.to === "/" ? pathname === "/" : pathname === t.to || pathname.startsWith(t.to + "/");
    if (hit && (!best || t.to.length > best.to.length)) best = t;
  }
  return best?.key ?? null;
}

/**
 * لوحة الإدارة على الهاتف: لا زرّ «اكفل يتيمًا» العامّ ولا رأسٌ ملتصق يطفو فوق جداولها،
 * فالمساحة الضيّقة لعمل المشرف. على الشاشات الأوسع يبقى الرأس كما هو.
 */
export function isAdminWorkPath(pathname: string): boolean {
  return /^\/(en\/)?admin(\/|$)/.test(pathname);
}

/** المسارات العامة التي يحمل فيها الهاتف زرّ «اكفل طفلًا» اللاصق (صفحة الطفل لها شريطها). */
export function showsSponsorCta(pathname: string): boolean {
  if (isAdminWorkPath(pathname)) return false;
  return /^\/(en\/)?(support)?\/?$/.test(pathname);
}
