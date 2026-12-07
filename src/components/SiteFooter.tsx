import type { ComponentProps, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { InstitutionLockup, OwnerLine } from "@/components/brand/OwnerLockup";
import { LanguageSwitch } from "@/components/kit/LanguageSwitch";
import { ThemeSwitch } from "@/components/kit/ThemeSwitch";
import { brandFor } from "@/config/brand";
import { useAuth } from "@/hooks/useAuth";
import { profilePdfFor } from "@/lib/profile-pdf";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/SiteFooter", {
  ar: {
    about:
      "منصّةٌ تصل الداعم باليتيم عبر ملفّاتٍ توثّقها مكاتب الندوة وشركاؤها الميدانيون، بمتابعةٍ شهرية وتقارير أثرٍ موثّقة.",
    nav: "روابط التذييل",
    platform: "المنصّة",
    supportGroup: "الدعم",
    trust: "الثقة والخصوصية",
    reach: "تواصل",
    reachText: "سؤالٌ عن كفالة أو دفعة أو ملفّ؟ يصل الفريقَ عبر نموذج التواصل.",
    prefs: "اللغة والمظهر",
    orphans: "دليل الأيتام",
    support: "ادعم",
    traits: "نموذج السمات",
    how: "كيف تعمل الكفالة",
    orgs: "مكاتب الندوة وشركاؤها الميدانيون",
    account: "الحساب",
    signIn: "الدخول",
    dashboard: "لوحتي",
    transparency: "الشفافية",
    privacy: "سياسة الخصوصية",
    terms: "شروط الاستخدام",
    faq: "الأسئلة الشائعة",
    safeguarding: "الإبلاغ عن قلقٍ على طفل",
    contact: "تواصل معنا",
    developers: "للمطوّرين",
    profile: (kb: number) => `الملف التعريفي (PDF، ${kb} كيلوبايت)`,
    rights: "جميع الحقوق محفوظة",
    hadithNote: null as string | null,
  },
  en: {
    about:
      "A platform that connects sponsors with orphans through files documented by WAMY's offices and field partners, with monthly follow-up and transparent impact reports.",
    nav: "Footer links",
    platform: "Platform",
    supportGroup: "Support",
    trust: "Trust and privacy",
    reach: "Contact",
    reachText:
      "A question about a sponsorship, a payment or a file? The team reads every message sent through the contact form.",
    prefs: "Language and appearance",
    orphans: "Children",
    support: "Support",
    traits: "Trait model",
    how: "How sponsorship works",
    orgs: "Offices and field partners",
    account: "Account",
    signIn: "Sign in",
    dashboard: "My dashboard",
    transparency: "Transparency",
    privacy: "Privacy policy",
    terms: "Terms of use",
    faq: "FAQ",
    safeguarding: "Report a child protection concern",
    contact: "Contact us",
    developers: "Developers",
    profile: (kb: number) => `Introductory profile (PDF, ${kb} KB)`,
    rights: "All rights reserved",
    hadithNote:
      "“I and the one who sponsors an orphan will be in Paradise like this,” and he showed this with his index and middle fingers.",
  },
});

/** One footer link: 44px tall, a visible focus ring, colour only on hover. */
function FooterLink({
  to,
  children,
}: {
  to: NonNullable<ComponentProps<typeof Link>["to"]>;
  children: ReactNode;
}) {
  return (
    <li>
      <Link
        to={to}
        className="inline-flex min-h-11 min-w-11 items-center rounded-md text-muted-foreground underline-offset-4 transition-colors duration-150 hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
      >
        {children}
      </Link>
    </li>
  );
}

function FooterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <h2 className="text-small font-bold text-foreground">{title}</h2>
      <ul className="mt-2 text-small">{children}</ul>
    </div>
  );
}

/** `hadith={false}` where the page already sets the hadith in its body: once per page. */
export function SiteFooter({ hadith = true }: { hadith?: boolean } = {}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const brand = brandFor(locale);
  const profile = profilePdfFor(locale);
  // a visitor who is not signed in sees «الدخول» (Sign in), never «لوحتي» (My dashboard)
  const { user } = useAuth();
  return (
    <footer className="relative mt-16 overflow-hidden border-t border-border bg-secondary/40 print:hidden">
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-10 px-4 py-12 md:py-16 lg:grid-cols-12 lg:gap-12">
        <div className="min-w-0 lg:col-span-4">
          <div className="flex flex-wrap items-center gap-4">
            <InstitutionLockup />
            <OwnerLine className="basis-full text-pretty whitespace-normal" />
          </div>
          <p className="mt-4 max-w-md text-small text-muted-foreground text-pretty">{c.about}</p>
          <p className="mt-3 max-w-md text-caption text-muted-foreground" data-brand-rights>
            {brand.ownerRights}
          </p>
        </div>

        <nav
          aria-label={c.nav}
          className="grid min-w-0 grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4 lg:col-span-8"
        >
          <FooterGroup title={c.platform}>
            <FooterLink to="/orphans">{c.orphans}</FooterLink>
            <FooterLink to="/how-it-works">{c.how}</FooterLink>
            <FooterLink to="/organizations">{c.orgs}</FooterLink>
            <FooterLink to="/traits">{c.traits}</FooterLink>
            <FooterLink to="/developers">{c.developers}</FooterLink>
            <li>
              <a
                href={profile.href}
                download
                className="inline-flex min-h-11 min-w-11 items-center rounded-md text-muted-foreground underline-offset-4 transition-colors duration-150 hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
              >
                {c.profile(profile.kb)}
              </a>
            </li>
          </FooterGroup>
          <FooterGroup title={c.supportGroup}>
            <FooterLink to="/support">{c.support}</FooterLink>
            {user ? (
              <FooterLink to="/dashboard">{c.dashboard}</FooterLink>
            ) : (
              <FooterLink to="/auth">{c.signIn}</FooterLink>
            )}
          </FooterGroup>
          <FooterGroup title={c.trust}>
            <FooterLink to="/legal/privacy">{c.privacy}</FooterLink>
            <FooterLink to="/legal/terms">{c.terms}</FooterLink>
            <FooterLink to="/legal/faq">{c.faq}</FooterLink>
            <FooterLink to="/safeguarding">{c.safeguarding}</FooterLink>
          </FooterGroup>
          <FooterGroup title={c.reach}>
            <FooterLink to="/contact">{c.contact}</FooterLink>
            <li className="mt-1 text-caption text-muted-foreground text-pretty">{c.reachText}</li>
          </FooterGroup>
        </nav>

        {hadith && (
          /* «هكذا» اسم إشارة إلى حركة يدٍ، فحذفُها يترك اللفظ معلّقاً بلا مشار إليه. */
          <blockquote className="border-t border-border pt-6 text-foreground lg:col-span-12">
            {/* النصّ النبوي يبقى بلفظه العربي، والإنجليزية ترجمةٌ لمعناه تحته. */}
            <p className="font-quran text-title leading-9 text-balance" lang="ar" dir="rtl">
              «أنا وكافلُ اليتيمِ في الجنّةِ هكذا» وقال بإصبعَيه السبّابةِ والوسطى.
            </p>
            {c.hadithNote && (
              <p className="mt-1 max-w-2xl text-caption text-muted-foreground">{c.hadithNote}</p>
            )}
            <cite className="mt-1 block text-caption not-italic text-muted-foreground">
              {c.hadithNote
                ? "Sahih al-Bukhari 6005, narrated by Sahl ibn Sa‘d"
                : "رواه البخاري (6005) عن سهل بن سعد رضي الله عنه"}
            </cite>
          </blockquote>
        )}
      </div>
      <div className="border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-5 text-caption text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold text-foreground/80" data-brand-owner>
              {brand.ownerLine}
            </p>
            {/* the year is the only clock here: server and browser may sit either side of midnight
                on 31 December, so it alone may differ without breaking hydration */}
            <p className="mt-0.5">
              © <span suppressHydrationWarning>{new Date().getFullYear()}</span> {brand.name}.{" "}
              {c.rights}
            </p>
          </div>
          {/* phone: the header holds one action only, so language and appearance sit here */}
          <div
            className="flex items-center gap-1 sm:hidden"
            data-phone-prefs
            role="group"
            aria-label={c.prefs}
          >
            <LanguageSwitch className="justify-start" />
            <ThemeSwitch withLabel />
          </div>
        </div>
      </div>
    </footer>
  );
}
