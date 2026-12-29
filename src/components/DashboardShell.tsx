import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RoleBand, type BandFigure } from "@/components/kit/RoleBand";
import { SiteHeader } from "@/components/SiteHeader";
import { ThemeSwitch } from "@/components/kit/ThemeSwitch";
import { supabase } from "@/integrations/supabase/client";
import { wipeBrowserUserData } from "@/lib/client-state";
import { useAuth } from "@/hooks/useAuth";
import { ModeSwitcher } from "@/components/ModeSwitcher";
import { useViewMode } from "@/hooks/useViewMode";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/DashboardShell", {
  ar: {
    nav: "التنقّل",
    sponsorships: "أثري",
    org: "الجهة الميدانية",
    guardian: "من أرعاهم",
    admin: "الإدارة",
    directory: "دليل الأيتام",
    support: "ادعم",
    protection: "بلاغات الحماية",
    accountant: "الحسابات",
    supervisor: "الإشراف",
    countryData: "بيانات الدولة",
    translate: "الترجمة",
    notifications: "الإشعارات",
    account: "حسابي",
    signOut: "خروج",
    about: "عن هذه اللوحة",
    figures: "ملخّص اللوحة",
  },
  en: {
    nav: "Navigation",
    sponsorships: "My impact",
    org: "Field organization",
    guardian: "In my care",
    admin: "Administration",
    directory: "Children's directory",
    support: "Support",
    protection: "Safeguarding reports",
    accountant: "Accounts",
    supervisor: "Supervision",
    countryData: "Country data",
    translate: "Translation",
    notifications: "Notifications",
    account: "My account",
    signOut: "Sign out",
    about: "About this screen",
    figures: "Summary",
  },
});

export function DashboardShell({
  title,
  description,
  children,
  embedded = false,
  band,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  /**
   * رأس اللوحة الموحّد (`RoleBand`) بدل العنوان العاري: اسم الدور ورمزه وأرقام الملخّص.
   * العنوان يبقى h1 الصفحة الوحيد.
   */
  band?: {
    role?: string | undefined;
    icon?: ReactNode | undefined;
    figures?: readonly BandFigure[] | undefined;
  };
  /** داخل صفحةٍ لها رأسها (عرض الإدارة في الوضع التجريبي): بلا رأس الموقع الثاني. */
  embedded?: boolean;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const t = useCopy(COPY);
  const { mode, workspaces } = useViewMode();

  async function signOut() {
    // يُمحى ما في المتصفّح قبل الخروج نفسه: الجهاز قد يكون مشتركاً (UX-05).
    wipeBrowserUserData();
    await supabase.auth.signOut();
    navigate({ to: "/" });
  }

  if (embedded) {
    // داخل صفحةٍ لها رأسها وعنوانها (الوضع التجريبي): لا رأس ثانٍ ولا «main» ثانٍ ولا عنوان مكرّر
    return <div>{children}</div>;
  }

  // رأسٌ واحد للموقع كلّه (SiteHeader الملتصق، وفيه الجرس والبوابات)، وتحته كتلة عنوان الصفحة
  // غير الملتصقة: ألسنة البوابة، ثم العنوان والوصف. لا رأس مستقلاً للوحة التحكم.
  return (
    <div className="min-h-dvh bg-secondary/30">
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        <div className="border-b border-border bg-background">
          {/* ألسنة البوابة لوضع العرض الفعّال وحده: لا تختلط أبواب الإدارة بأبواب الداعم
            (انظر src/lib/view-mode.ts). تُمرَّر أفقياً على الجوال. */}
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5">
            <nav
              aria-label={t.nav}
              className="-mx-1 flex min-w-0 flex-1 basis-full items-center gap-1 overflow-x-auto px-1 text-sm whitespace-nowrap [scrollbar-width:none] sm:basis-auto"
            >
              {mode === "admin" && <NavLink to="/admin">{t.admin}</NavLink>}
              {mode === "supporter" && (
                <>
                  <NavLink to="/dashboard">{t.sponsorships}</NavLink>
                  <NavLink to="/orphans">{t.directory}</NavLink>
                  <NavLink to="/support">{t.support}</NavLink>
                </>
              )}
              {mode === "protection" && <NavLink to="/protection">{t.protection}</NavLink>}
              {mode === "accountant" && <NavLink to="/accountant">{t.accountant}</NavLink>}
              {mode === "org" && <NavLink to="/org">{t.org}</NavLink>}
              {mode === "guardian" && <NavLink to="/guardian">{t.guardian}</NavLink>}
              {mode === "supervisor" && <NavLink to="/supervisor">{t.supervisor}</NavLink>}
              {mode === "country" && <NavLink to="/country-data">{t.countryData}</NavLink>}
              {mode === "office" &&
                workspaces?.offices.map((o) => (
                  <Link
                    key={o.id}
                    to="/office/$officeId"
                    params={{ officeId: o.id }}
                    className={NAV_CLASS}
                    activeProps={{ className: "bg-secondary text-foreground" }}
                  >
                    {o.name}
                  </Link>
                ))}
              {mode === "donor" &&
                workspaces?.donor_entities.map((e) => (
                  <Link
                    key={e.id}
                    to="/donor/$entityId"
                    params={{ entityId: e.id }}
                    className={NAV_CLASS}
                    activeProps={{ className: "bg-secondary text-foreground" }}
                  >
                    {e.name}
                  </Link>
                ))}
              {mode === "translator" &&
                workspaces?.translator_locales?.map((l) => (
                  <Link
                    key={l.code}
                    to="/translate/$locale"
                    params={{ locale: l.code }}
                    className={NAV_CLASS}
                    activeProps={{ className: "bg-secondary text-foreground" }}
                  >
                    {t.translate} · {l.name}
                  </Link>
                ))}
              {/* التفضيلات ليست إعداداً ثانوياً: بلا مدخلٍ ظاهر إليها يصير
                إلغاء الاشتراك حكراً على من وصلته رسالة. */}
              <NavLink to="/settings/notifications">{t.notifications}</NavLink>
              <NavLink to="/account">{t.account}</NavLink>
            </nav>

            <div className="ms-auto flex items-center gap-2">
              <p className="hidden text-xs font-semibold text-muted-foreground md:block">
                {user?.email}
              </p>
              <ModeSwitcher />
              {/* no footer here: from lg to xl neither the header's bar nor its menu carries it */}
              <ThemeSwitch className="hidden lg:max-xl:inline-grid" />
              <Button variant="ghost" size="sm" className="min-h-11" onClick={signOut}>
                <LogOut className="size-4" aria-hidden="true" />
                {t.signOut}
              </Button>
            </div>
          </div>
        </div>

        <div className={cn("mx-auto max-w-6xl px-4", band ? "py-5 sm:py-8" : "py-10")}>
          {band ? (
            <RoleBand
              eyebrow={band.role}
              title={title}
              lead={description}
              aboutLabel={t.about}
              icon={band.icon}
              figures={band.figures}
              figuresLabel={t.figures}
            />
          ) : (
            <>
              <h1 className="text-h1 font-bold">{title}</h1>
              {description && (
                <p className="mt-2 max-w-2xl text-base leading-8 text-muted-foreground">
                  {description}
                </p>
              )}
            </>
          )}
          <div className={band ? "mt-5 sm:mt-8" : "mt-8"}>{children}</div>
        </div>
      </main>
    </div>
  );
}

const NAV_CLASS =
  "inline-flex min-h-11 items-center rounded-lg px-3 text-muted-foreground hover:bg-secondary hover:text-foreground";

function NavLink({
  to,
  children,
}: {
  to:
    | "/admin"
    | "/protection"
    | "/accountant"
    | "/dashboard"
    | "/orphans"
    | "/support"
    | "/org"
    | "/guardian"
    | "/supervisor"
    | "/country-data"
    | "/settings/notifications"
    | "/account";
  children: ReactNode;
}) {
  return (
    <Link to={to} className={NAV_CLASS} activeProps={{ className: "bg-secondary text-foreground" }}>
      {children}
    </Link>
  );
}
