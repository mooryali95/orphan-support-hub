import { Link, useRouterState } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SPONSOR_ENTRY } from "@/config/platform";
import { Button } from "@/components/ui/button";
import { InstitutionLockup } from "@/components/brand/OwnerLockup";
import { useAuth } from "@/hooks/useAuth";
import { PendingPaymentBar } from "@/components/support/PendingPaymentBar";
import { NotificationBell } from "@/components/NotificationBell";
import { cn } from "@/lib/utils";
import { brandFor } from "@/config/brand";
import { AuthDialog } from "@/components/auth/AuthDialog";
import { LanguageSwitch } from "@/components/kit/LanguageSwitch";
import { ThemeSwitch } from "@/components/kit/ThemeSwitch";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { SkipLink } from "@/components/kit/SkipLink";
import { isTrialPath } from "@/lib/trial-gate";
import { isAdminWorkPath, showsTabBar } from "@/lib/mobile-tabs";
import { useTrialHeader } from "@/lib/trial-slots";

// three doors for a donor: whom, how to give, how it works. Home is the lockup; the trait model
// and the field organizations live in the footer (SiteFooter).
const ROUTES = ["/orphans", "/support", "/how-it-works", "/ask"] as const;
const COPY = defineCopy("components/SiteHeader", {
  ar: {
    nav: ["دليل الأيتام", "ادعم", "كيف تعمل", "اسأل"],
    home: "الصفحة الرئيسية",
    portals: "بواباتي",
    signIn: "الدخول",
    sponsor: "اكفل يتيمًا",
    menu: "القائمة",
    mainNav: "التنقّل الرئيسي",
  },
  en: {
    nav: ["Children", "Support", "How it works", "Ask"],
    home: "Home page",
    portals: "My portals",
    signIn: "Sign in",
    sponsor: "Sponsor a child",
    menu: "Menu",
    mainNav: "Main navigation",
  },
});

/** the open menu's links and buttons that show at this width, in order: what Tab can reach */
const shownIn = (menu: HTMLElement | null) =>
  [...(menu?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? [])].filter(
    (el) => el.getClientRects().length > 0,
  );

export function SiteHeader() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  // the open menu holds focus: the first link takes it, Tab cycles through the menu and its
  // button, and Esc closes it and hands focus back to the button
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("a, button")?.focus();
  }, [open]);
  const c = useCopy(COPY);
  const brand = brandFor(useLocale());
  const NAV = ROUTES.map((to, i) => ({ to, label: c.nav[i] }));
  // الوضع التجريبي من المسار وحده، ومنافذه من غلاف التجربة (trial-slots)؛ لا ملفّ تجربة هنا.
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const slots = useTrialHeader();
  const trial = isTrialPath(pathname) ? slots : null;
  const tabBar = showsTabBar(pathname);
  const adminWork = isAdminWorkPath(pathname);
  // the real account's bell, and the sponsor button beside it
  const crowded = Boolean(user && !trial);
  // the links stand in the bar only where all of it fits beside them: from `lg`; in the trial from
  // `xl`, since its chip, pill and door take their room, and never beside the longer door of a
  // signed in visitor. Everywhere else the menu button carries them, so no width scrolls sideways.
  const [navAt, menuAt] = !trial
    ? ["lg:flex", "lg:hidden"]
    : user
      ? ["", ""]
      : ["xl:flex", "xl:hidden"];
  // ارتفاع الرأس الملتصق الفعلي (يزيد بشريط الدفع المنتظر أو القائمة المفتوحة) في `--header-h`:
  // يلتصق تحته ما يلتصق (ألسنة الرؤية)، ومنه `scroll-padding-top` فلا يختفي العنصر المركَّز تحته.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const set = () => root.style.setProperty("--header-h", `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--header-h");
    };
  }, []);

  return (
    <>
      <header
        ref={ref}
        className={cn(
          "sticky top-0 z-50 bg-background/85 backdrop-blur print:hidden",
          // لوحة الإدارة على الهاتف: الرأس يمرّ مع الصفحة ولا يطفو فوق جداولها.
          adminWork && "max-sm:static",
        )}
        style={{ viewTransitionName: "site-header" }}
      >
        {/* رابط التخطّي أول ما يبلغه التبويب: يقفز بمستخدم لوحة المفاتيح فوق التنقّل. */}
        <SkipLink />
        <div
          data-header-bar
          className={cn(
            "mx-auto flex max-w-6xl items-center gap-2 px-4 sm:h-16 md:gap-4",
            trial?.compact ? "h-11" : "h-16",
          )}
        >
          <Link
            to="/"
            aria-label={`${brand.name}: ${c.home}`}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap",
              // a narrow phone, or one holding the bell too: the owner's line takes two lines when
              // one does not fit beside the sponsor button, and is never cut
              !trial && "max-sm:min-w-0 max-sm:shrink",
            )}
          >
            <InstitutionLockup
              size="sm"
              priority
              kind={trial?.markChip ? "sample" : "real"}
              sampleChip={trial?.markChip}
              wrap={trial ? undefined : crowded ? "bell" : "cta"}
            />
          </Link>
          {trial?.modePill}
          {trial?.compact && (
            <div
              data-trial-compact
              className="flex min-w-0 flex-1 items-center justify-end gap-2 overflow-hidden sm:hidden"
            >
              {trial.compact}
            </div>
          )}

          <nav
            aria-label={c.mainNav}
            className={cn(
              "hidden flex-1 items-center gap-1",
              trial ? "ltr:gap-0 rtl:ps-2" : "xl:ps-2",
              navAt,
            )}
          >
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
                  // beside the trial's chip and pill the longer left to right labels stay close
                  trial ? "rtl:px-3" : "xl:px-3",
                )}
                activeProps={{ className: "bg-secondary text-foreground" }}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
            {/* narrower, the appearance is in the menu, the footer and the account pages' own row
                (DashboardShell), and the language is its icon */}
            <ThemeSwitch className="hidden xl:inline-grid" />
            <LanguageSwitch compact className="hidden md:inline-flex" />
            {/* the bell is the real account's: it waits outside the trial with the real journey */}
            {crowded && <NotificationBell />}
            {trial ? (
              // داخل التجربة زرٌّ واحد إلى الرحلة الحقيقية، لا «اكفل يتيمًا» ولا «تسجيل الدخول»
              // بجوار دفعٍ محاكى، فلا يلتبس على المتبرّع أيّ المال حقيقي.
              trial.cta
            ) : user ? (
              <>
                <Button asChild variant="ghost" size="sm" className="hidden h-11 md:inline-flex">
                  <Link to="/workspaces">{c.portals}</Link>
                </Button>
                {/* the way to give stays in reach after signing in */}
                <Button
                  asChild
                  className={cn(
                    "max-sm:px-3 max-[359px]:!px-2 max-[359px]:text-small",
                    adminWork && "max-sm:hidden",
                  )}
                >
                  <Link to={SPONSOR_ENTRY}>{c.sponsor}</Link>
                </Button>
              </>
            ) : (
              <>
                <AuthDialog
                  trigger={(open) => (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="hidden h-11 sm:inline-flex"
                      onClick={open}
                    >
                      {c.signIn}
                    </Button>
                  )}
                />
                <Button asChild className="max-sm:px-3 max-[359px]:!px-2 max-[359px]:text-small">
                  <Link to={SPONSOR_ENTRY}>{c.sponsor}</Link>
                </Button>
              </>
            )}
            <button
              type="button"
              ref={menuButton}
              onClick={() => setOpen((v) => !v)}
              onKeyDown={(e) => {
                if (!open) return;
                if (e.key === "Escape") setOpen(false);
                if (e.key === "Tab" && e.shiftKey) {
                  const last = shownIn(menu.current).at(-1);
                  if (last) {
                    e.preventDefault();
                    last.focus();
                  }
                }
              }}
              aria-label={c.menu}
              aria-expanded={open}
              aria-controls="site-mobile-nav"
              className={cn(
                "inline-flex size-11 items-center justify-center rounded-lg border border-border",
                menuAt,
                // phone with the bottom tab bar: the bar carries navigation, so the 360px header
                // holds the owner line and one primary action only
                tabBar && "max-sm:hidden",
              )}
            >
              <Menu className="size-4" />
            </button>
          </div>
        </div>

        <div
          id="site-mobile-nav"
          ref={menu}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              menuButton.current?.focus();
              return;
            }
            if (e.key !== "Tab" || !menu.current || !menuButton.current) return;
            const items = [menuButton.current, ...shownIn(menu.current)];
            const at = items.indexOf(document.activeElement as HTMLElement);
            const next = e.shiftKey ? at - 1 : at + 1;
            if (next < 0 || next >= items.length) {
              e.preventDefault();
              items[next < 0 ? items.length - 1 : 0]?.focus();
            }
          }}
          className={cn(
            "border-t border-border/70",
            menuAt,
            open ? "block" : "hidden",
            tabBar && "max-sm:hidden",
          )}
        >
          <nav aria-label={c.menu} className="mx-auto flex max-w-6xl flex-col p-2">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                {item.label}
              </Link>
            ))}
            {crowded && (
              <Link
                to="/workspaces"
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground md:hidden"
              >
                {c.portals}
              </Link>
            )}
            {/* what the bar does not show at this width */}
            <div className="flex items-center gap-1 xl:hidden">
              <LanguageSwitch className="justify-start md:hidden" />
              <ThemeSwitch withLabel />
            </div>
            {!user && !trial && (
              <AuthDialog
                trigger={(openAuth) => (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      openAuth();
                    }}
                    className="min-h-11 rounded-lg px-3 text-start text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    {c.signIn}
                  </button>
                )}
              />
            )}
            {/* whose platform this is: in the drawer, where it does not crowd the 360px bar */}
            <p
              className="border-t border-border/70 px-3 pt-3 pb-1 text-xs text-muted-foreground"
              data-brand-owner
            >
              {brand.ownerLine}
            </p>
          </nav>
        </div>
        <div className="brand-rule h-[3px] w-full" aria-hidden="true" />
        {user && <PendingPaymentBar />}
      </header>
      {trial?.subrow}
      {/* the trial's fixed sample note (ownerNote slot): ownership is real, everything else a sample */}
      {trial?.ownerNote && (
        <div className="mx-auto max-w-6xl px-4 pt-3 print:hidden">{trial.ownerNote}</div>
      )}
    </>
  );
}
