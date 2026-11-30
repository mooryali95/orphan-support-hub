import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import {
  Baby,
  ClipboardCheck,
  HandHeart,
  Home,
  LogIn,
  Sun,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";
import { defineCopy, useCopy } from "@/lib/locale";
import { activeTab, showsTabBar, tabsForRoles, type TabKey } from "@/lib/mobile-tabs";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/mobile/MobileTabBar", {
  ar: {
    nav: "التنقّل الرئيسي",
    tabs: {
      home: "الرئيسية",
      children: "الأطفال",
      support: "ادعم",
      today: "اليوم",
      account: "حسابي",
      review: "المراجعة",
      family: "أسرتي",
      signin: "الدخول",
    } satisfies Record<TabKey, string>,
  },
  en: {
    nav: "Main navigation",
    tabs: {
      home: "Home",
      children: "Children",
      support: "Support",
      today: "Today",
      account: "Account",
      review: "Review",
      family: "My family",
      signin: "Sign in",
    } satisfies Record<TabKey, string>,
  },
});

const ICONS: Record<TabKey, LucideIcon> = {
  home: Home,
  children: Baby,
  support: HandHeart,
  today: Sun,
  account: UserRound,
  review: ClipboardCheck,
  family: Users,
  signin: LogIn,
};

/**
 * الحقل المركَّز على الهاتف يبقى فوق الشريط ولوحة المفاتيح: بعد أن تفتح اللوحة يُمرَّر إلى
 * أقرب موضع، و`scroll-padding-bottom` (من --tabbar-h) يحسب الشريط. يعيد دالّة الإزالة.
 */
export function keepFocusedFieldAboveTabBar(): () => void {
  let timer: number | undefined;
  const onFocus = (e: FocusEvent) => {
    const el = e.target;
    if (!(el instanceof HTMLElement) || !el.matches("input, textarea, select, [contenteditable]"))
      return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => el.scrollIntoView({ block: "nearest" }), 300);
  };
  document.addEventListener("focusin", onFocus);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("focusin", onFocus);
  };
}

/**
 * شريطٌ سفلي للهاتف وحده (`md:hidden`): أهداف ٤٤ بكسل على الأقل، وحشوة المنطقة الآمنة،
 * وبلا زخرفة «//» لأنّ الهاتف لا يحمل الزخرفة تصميماً.
 */
export function MobileTabBar() {
  const c = useCopy(COPY);
  const { user, roles, loading } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const shown = showsTabBar(pathname);
  useEffect(() => {
    if (!shown) return;
    return keepFocusedFieldAboveTabBar();
  }, [shown]);
  if (!shown) return null;
  const tabs = tabsForRoles(roles, !loading && !!user);
  const active = activeTab(tabs, pathname);
  return (
    <>
      <nav
        aria-label={c.nav}
        data-testid="mobile-tab-bar"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 shadow-[0_-1px_3px_rgb(0_0_0/0.08)] dark:shadow-[0_-1px_0_rgb(255_255_255/0.06)] pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden print:hidden"
      >
        <ul className="mx-auto flex max-w-md items-stretch justify-around px-2">
          {tabs.map((t) => {
            const Icon = ICONS[t.key];
            const on = t.key === active;
            return (
              <li key={t.key} className="flex-1">
                <Link
                  to={t.to}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex h-[var(--tabbar-h)] min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 py-2 text-[13px] leading-4 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    on ? "font-semibold text-primary" : "text-muted-foreground",
                  )}
                >
                  <Icon aria-hidden="true" className="size-5" />
                  <span>{c.tabs[t.key]}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
