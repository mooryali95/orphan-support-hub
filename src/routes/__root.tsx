import type { ErrorComponentProps } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { warmHallWhenIdle } from "@/lib/hall/idle-warm";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { onAuthEvent } from "@/lib/client-state";
import { BRAND_CSS } from "@/config/brand-colors";
import { markHydrated, readTheme, themeRootAttrs } from "@/lib/theme";
import { BRAND, brandFor } from "@/config/brand";
import { jsonLdScript, siteJsonLd } from "@/lib/json-ld";
import {
  copyOf,
  defineCopy,
  dirOf,
  LocaleProvider,
  readLocale,
  setMessages,
  type Locale,
  useCopy,
  useLocale,
} from "@/lib/locale";
import { getUiState, type UiState } from "@/lib/ui-i18n.functions";
import { PreviewBridge } from "@/components/i18n/PreviewBridge";
import { fontFaceCss, fontPreloads } from "@/lib/fonts";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { MobileTabBar } from "@/components/mobile/MobileTabBar";
import { KahataynMark } from "@/components/brand/KahataynMark";
import { isRootOnlyMatch, pageTitle } from "@/lib/not-found";
import { withTimeout } from "@/lib/fetch-timeout";
import { isNoindexRoute, pageUrlTags, readSiteOrigin } from "@/lib/site-meta";

// في المتصفّح: حال اللغة مرّةً للجلسة، لا نداءً مع كل تنقّل.
const uiOnClient = new Map<string, UiState>();
let uiDownUntil = 0;
async function loadUi(wanted: Locale): Promise<UiState> {
  const hit = typeof window !== "undefined" ? uiOnClient.get(wanted) : undefined;
  if (hit) return hit;
  const fallback: UiState = { locale: wanted === "ar" ? "ar" : "en", locales: [], messages: null };
  // خادمٌ تعذّر قبل قليل: لا ينتظره كلّ طلب حتى الحدّ، بل يُسأل ثانيةً بعد نصف دقيقة.
  if (Date.now() < uiDownUntil) return fallback;
  try {
    // قراءة اللغات دالّةٌ (POST) لا يحدّها `limitedFetch`: الحدّ هنا كي لا تتعلّق كلّ صفحة.
    const ui = await withTimeout(getUiState({ data: { locale: wanted } }), () => {
      throw new Error("ui timeout");
    });
    if (typeof window !== "undefined") uiOnClient.set(wanted, ui);
    return ui;
  } catch {
    // تعذّر الخادم: العربية والإنجليزية في الكود تكفيان، وغيرهما يرجع للإنجليزية.
    uiDownUntil = Date.now() + 30_000;
    return fallback;
  }
}

// 404 title only; the body (copy and links) is a lazy chunk, src/components/NotFoundBody.tsx
const NOT_FOUND = defineCopy("routes/__root/not_found", {
  ar: { title: "هذه الصفحة غير موجودة" },
  en: { title: "This page does not exist" },
});
const ERROR = defineCopy("routes/__root/error", {
  ar: {
    title: "تعذّر تحميل الصفحة",
    text: "حدث خلل غير متوقع. يمكنك المحاولة مجدداً أو العودة للرئيسية.",
    retry: "إعادة المحاولة",
    home: "الرئيسية",
    browse: "تصفّح الأطفال",
    ref: "رمز المرجع",
  },
  en: {
    title: "The page could not load",
    text: "Something unexpected went wrong. Try again, or go back home.",
    retry: "Try again",
    home: "Home",
    browse: "Browse children",
    ref: "Reference code",
  },
});

const ACTION =
  "inline-flex h-11 min-w-11 items-center justify-center rounded-md px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const PRIMARY = `${ACTION} bg-primary text-primary-foreground hover:bg-primary/90`;
const SECONDARY = `${ACTION} border border-input bg-background text-foreground hover:bg-accent`;

const notFoundTitle = (l: Locale) => pageTitle(copyOf(NOT_FOUND, l).title, brandFor(l).name);

const NotFoundBody = lazy(() => import("@/components/NotFoundBody"));

function NotFoundComponent() {
  const locale = useLocale();
  useEffect(() => {
    document.title = notFoundTitle(locale);
  }, [locale]);
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <SiteHeader />
      <main id="main" className="flex flex-1 items-center justify-center px-4 py-16">
        <Suspense fallback={<div className="min-h-40" />}>
          <NotFoundBody />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}

/** رمزٌ معتم للدعم: وقتٌ مضغوط فقط، بلا معرّفات ولا تفاصيل خطأ. */
function referenceCode(): string {
  return Date.now().toString(36).toUpperCase();
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const c = useCopy(ERROR);
  const [ref] = useState(referenceCode);
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex h-16 items-center border-b px-4">
        <a href="/" className="inline-flex h-11 items-center" aria-label={c.home}>
          <KahataynMark className="size-9" />
        </a>
      </header>
      <main id="main" className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="max-w-md text-center">
          <h1 className="text-h1 font-semibold text-foreground">{c.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{c.text}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                router.invalidate();
                reset();
              }}
              className={PRIMARY}
            >
              {c.retry}
            </button>
            <a href="/" className={SECONDARY}>
              {c.home}
            </a>
            <a href="/orphans" className={SECONDARY}>
              {c.browse}
            </a>
          </div>
          <p className="mt-6 text-xs text-muted-foreground">
            {c.ref}:{" "}
            <span className="font-mono" dir="ltr">
              {ref}
            </span>
          </p>
        </div>
      </main>
    </div>
  );
}

/**
 * مؤشّر التنقّل. المُحمِّلات (loaders) تنتظر البيانات قبل رسم الصفحة الجديدة،
 * فيبقى المستخدم على الصفحة القديمة بلا أي إشارة أن نقرته سُجّلت — وهذا أول
 * ما تنصّ عليه إرشادات نيلسن: إظهار حالة النظام. الشريط يظهر بعد التأخير
 * المحدَّد في `defaultPendingMs` فلا يومض في التنقّلات السريعة، ويُعلَن نصّياً
 * لقارئ الشاشة لأن الشريط وحده لا يُقرأ.
 */
const LOADING = defineCopy("routes/__root/loading", {
  ar: { text: "جارٍ تحميل الصفحة" },
  en: { text: "Loading page" },
});

function NavigationProgress() {
  const pending = useRouterState({ select: (s) => s.status === "pending" });
  // الخادم يرسم الجذر وحالة الموجّه «pending» دائماً، فلو أعلنّا التحميل أثناء
  // التوليد لاختلف HTML الخادم عن أول رسم في المتصفّح وأعاد React بناء الشجرة
  // كاملة. المؤشّر شأن عميل خالص: لا يظهر إلا بعد التركيب.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isLoading = mounted && pending;
  const loading = useCopy(LOADING);

  return (
    <>
      <div
        aria-hidden="true"
        className={cn(
          "fixed inset-x-0 top-0 z-[100] h-0.5 origin-right transition-opacity duration-200 motion-reduce:transition-none",
          "brand-rule",
          isLoading ? "animate-pulse opacity-100" : "opacity-0",
        )}
      />
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {isLoading ? loading.text : ""}
      </div>
    </>
  );
}

const titleFor = (l: Locale) => `${brandFor(l).name} · ${brandFor(l).slogan}`;
const ogLocale = (l: Locale) => (l === "ar" ? "ar_SA" : l === "en" ? "en_US" : l);

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // اللغة قبل أي رسم: الخادم يقرؤها من الكعكة فيخرج <html> باتجاهه الصحيح.
  // والترجمة المنشورة معها، فلا تُرسم الصفحة بالإنجليزية ثم تتبدّل.
  beforeLoad: async () => {
    const [ui, theme, origin] = await Promise.all([
      readLocale().then(loadUi),
      readTheme(),
      readSiteOrigin().catch(() => ""),
    ]);
    // قبل العناوين: دوالّ head تقرأ الترجمة من المخزن قبل أن يُرسم أي مكوّن.
    if (ui.messages) setMessages(ui.locale, ui.messages);
    return { locale: ui.locale, ui, theme, origin };
  },
  head: ({ match, matches }) => {
    // canonical, og:url and hreflang per page, absolute from the configured base URL
    const urls = pageUrlTags(
      match.context.origin ?? "",
      matches[matches.length - 1]?.pathname ?? "/",
      match.context.locale ?? "ar",
      // a 404 or a noindex page advertises no canonical and no hreflang alternates
      !isRootOnlyMatch(matches) && !matches.some((m) => isNoindexRoute(m.routeId)),
    );
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
        {
          // لا يطابق مسارٌ غير معروف إلا الجذر وحده: فعنوانه عنوان 404 لا عنوان المنصّة.
          title: isRootOnlyMatch(matches)
            ? notFoundTitle(match.context.locale ?? "ar")
            : titleFor(match.context.locale ?? "ar"),
        },
        {
          name: "description",
          content: brandFor(match.context.locale ?? "ar").description,
        },
        { property: "og:title", content: titleFor(match.context.locale ?? "ar") },
        {
          property: "og:description",
          content: brandFor(match.context.locale ?? "ar").description,
        },
        { property: "og:type", content: "website" },
        { property: "og:locale", content: ogLocale(match.context.locale ?? "ar") },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "theme-color", content: BRAND.themeColor },
        { name: "author", content: brandFor(match.context.locale ?? "ar").ownerName },
        { property: "og:site_name", content: brandFor(match.context.locale ?? "ar").name },
        ...urls.meta,
      ],
      // whose platform this is, for search engines: the platform as a site, published by its owner
      scripts: [jsonLdScript(siteJsonLd(match.context.locale ?? "ar"))],
      links: [
        // preload first so the main stylesheet is fetched before any script and no page paints unstyled
        { rel: "preload", href: appCss, as: "style" },
        { rel: "stylesheet", href: appCss },
        // الخطوط من أصلنا (src/lib/fonts.ts): تعريفاتها مضمَّنة في RootShell وتحميلها
        // المسبق هناك بحسب اتجاه اللغة؛ لا ورقة أنماطٍ خارجية تحجب الرسم.
        // العلامة المضغوطة: مقطع «IO» بالطفل في الفراغ السالب — يصمد عند 16px
        // لأنه كتلتان لونيتان لا تفاصيل خطية.
        { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
        { rel: "alternate icon", href: "/favicon.png", type: "image/png", sizes: "64x64" },
        { rel: "apple-touch-icon", href: "/brand/app-192.png", sizes: "192x192" },
        { rel: "icon", href: "/brand/app-512.png", type: "image/png", sizes: "512x512" },
        ...urls.links,
      ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  const { locale, ui, theme } = Route.useRouteContext();
  const themeAttrs = themeRootAttrs(theme);
  return (
    <html
      lang={locale}
      dir={dirOf(locale)}
      className={themeAttrs.className}
      style={{ colorScheme: themeAttrs.colorScheme }}
      suppressHydrationWarning
    >
      <head>
        {fontPreloads(dirOf(locale)).map((href) => (
          <link
            key={href}
            rel="preload"
            as="font"
            type="font/woff2"
            href={href}
            crossOrigin="anonymous"
          />
        ))}
        <style dangerouslySetInnerHTML={{ __html: fontFaceCss(dirOf(locale)) }} />
        <HeadContent />
        {/* ألوان الهوية من brand.json — قبل أوّل رسم فلا وميض. */}
        <style dangerouslySetInnerHTML={{ __html: BRAND_CSS }} />
      </head>
      <body>
        <LocaleProvider locale={locale} messages={ui.messages ?? undefined} available={ui.locales}>
          {children}
        </LocaleProvider>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const locale = useLocale();
  const router = useRouter();

  useEffect(() => {
    // متصفّحٌ يحجب التخزين يرمي عند إنشاء عميل الدخول: الصفحات العامّة والوضع التجريبي
    // لا تحتاج دخولاً، فتبقى تعمل بزائرٍ غير داخل بدل صفحة خطأ.
    try {
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        // الخروج، أو دخول مستخدمٍ غير من ترك بياناته على الجهاز: تُمحى مسودّات
        // العمل من المتصفّح وذاكرة الاستعلامات معها، فلا يرى الثاني ما للأوّل (UX-05).
        onAuthEvent(event, session?.user?.id ?? null, () => queryClient.clear());
        if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
        router.invalidate();
        if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
      });
      return () => data.subscription.unsubscribe();
    } catch {
      return;
    }
  }, [router, queryClient]);

  // انتقالات الألوان معطّلةٌ حتى يكتمل الترطيب (styles.css، html:not([data-hydrated])).
  useEffect(() => markHydrated(), []);

  // تحميلٌ هادئ لقاعة الأثر في الخلفية بعد استقرار الصفحة الأولى، فلا يشعر الزائر بثقلٍ عند وصولها
  useEffect(() => warmHallWhenIdle(() => router.preloadRoute({ to: "/hall" })), [router]);

  return (
    <QueryClientProvider client={queryClient}>
      <NavigationProgress />
      <PreviewBridge>
        <Outlet />
        <MobileTabBar />
      </PreviewBridge>
      <Toaster position="top-center" richColors dir={dirOf(locale)} />
    </QueryClientProvider>
  );
}
