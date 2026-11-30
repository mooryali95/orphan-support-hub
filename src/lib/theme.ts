/**
 * المظهر (فاتح/داكن) — ككعكة اللغة: الخادم يقرؤها فيخرج <html> بصنفه الصحيح
 * قبل أوّل رسم، فلا وميض ولا سكربت مضمَّن (CSP بلا unsafe-inline).
 * ألوان الوضعين كلاهما في src/config/brand.json.
 */
import { createIsomorphicFn } from "@tanstack/react-start";

export type Theme = "light" | "dark";
export const THEME_COOKIE = "kh_theme";

/** ما اختاره الزائر، أو `auto` إن لم يختر: يتبع `prefers-color-scheme` بالـ CSS وحدها. */
export type ThemePref = Theme | "auto";

/** صنف <html> حين لا اختيار: ألوان الداكن تحت `@media (prefers-color-scheme: dark)`. */
export const THEME_AUTO_CLASS = "theme-auto";

export function parseTheme(cookieHeader: string | null | undefined): ThemePref {
  const m = /(?:^|;\s*)kh_theme=(light|dark)(?:;|$)/.exec(cookieHeader ?? "");
  return m?.[1] === "dark" ? "dark" : m?.[1] === "light" ? "light" : "auto";
}

/** صنف <html> ونظام ألوانه من التفضيل، على الخادم قبل أوّل رسم فلا وميض. */
export function themeRootAttrs(pref: ThemePref): { className?: string; colorScheme: string } {
  if (pref === "dark") return { className: "dark", colorScheme: "dark" };
  if (pref === "light") return { colorScheme: "light" };
  return { className: THEME_AUTO_CLASS, colorScheme: "light dark" };
}

/** المظهر الظاهر الآن في المتصفّح (للزرّ): الصنف، أو تفضيل النظام في وضع `auto`. */
export function currentTheme(): Theme {
  const root = document.documentElement;
  if (root.classList.contains("dark")) return "dark";
  if (root.classList.contains(THEME_AUTO_CLASS))
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  return "light";
}

export const readTheme = createIsomorphicFn()
  .server(async () => {
    const { getRequest } = await import("@tanstack/react-start/server");
    return parseTheme(getRequest().headers.get("cookie"));
  })
  .client(async () => parseTheme(document.cookie));

/** يبدّل المظهر في مكانه بلا إعادة تحميل، ويوقف الانتقالات لحظةً فلا تتدرّج الصفحة كلّها. */
export function applyTheme(next: Theme) {
  document.cookie = `${THEME_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
  const root = document.documentElement;
  root.classList.add("theme-switching");
  root.classList.remove(THEME_AUTO_CLASS);
  root.classList.toggle("dark", next === "dark");
  root.style.colorScheme = next;
  window.setTimeout(() => root.classList.remove("theme-switching"), 60);
}

/** سمة <html> التي تفتح انتقالات الألوان بعد الترطيب (styles.css يعطّلها قبلها). */
export const HYDRATED_ATTR = "data-hydrated";

/**
 * يعلن اكتمال الترطيب بعد إطار رسمٍ واحد، فتبدأ انتقالات الألوان بعده فقط: قبلها
 * كان الترطيب يبدّل ألوان المظهر فيلتقط فحص التباين لوناً وسيطاً.
 */
export function markHydrated(root: HTMLElement = document.documentElement): () => void {
  const id = requestAnimationFrame(() => root.setAttribute(HYDRATED_ATTR, ""));
  return () => cancelAnimationFrame(id);
}
