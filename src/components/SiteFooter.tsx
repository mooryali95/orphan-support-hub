import { Link } from "@tanstack/react-router";
import { InstitutionLockup, OwnerLine } from "@/components/brand/OwnerLockup";
import { LanguageSwitch } from "@/components/kit/LanguageSwitch";
import { ThemeSwitch } from "@/components/kit/ThemeSwitch";
import { brandFor } from "@/config/brand";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/SiteFooter", {
  ar: {
    about:
      "منصّةٌ تصل الداعم باليتيم عبر ملفّاتٍ توثّقها مكاتب الندوة وشركاؤها الميدانيون، بمتابعةٍ شهرية وتقارير أثرٍ موثّقة.",
    platform: "المنصّة",
    orphans: "دليل الأيتام",
    support: "ادعم",
    traits: "نموذج السمات",
    how: "كيف تعمل الكفالة",
    orgs: "مكاتب الندوة وشركاؤها الميدانيون",
    account: "الحساب",
    signIn: "تسجيل الدخول",
    dashboard: "لوحتي",
    transparency: "الشفافية",
    privacy: "سياسة الخصوصية",
    terms: "شروط الاستخدام",
    faq: "الأسئلة الشائعة",
    safeguarding: "الإبلاغ عن قلقٍ على طفل",
    contact: "تواصل معنا",
    developers: "للمطوّرين",
    rights: "جميع الحقوق محفوظة",
    hadithNote: null as string | null,
  },
  en: {
    about:
      "A platform that connects sponsors with orphans through files documented by WAMY's offices and field partners, with monthly follow-up and transparent impact reports.",
    platform: "Platform",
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
    rights: "All rights reserved",
    hadithNote:
      "“I and the one who sponsors an orphan will be in Paradise like this,” and he showed this with his index and middle fingers.",
  },
});

/** `hadith={false}` where the page already sets the hadith in its body: once per page. */
export function SiteFooter({ hadith = true }: { hadith?: boolean } = {}) {
  const c = useCopy(COPY);
  const brand = brandFor(useLocale());
  return (
    <footer className="relative mt-16 overflow-hidden bg-secondary/40 print:hidden">
      <div className="brand-rule h-[3px] w-full" aria-hidden="true" />
      <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-14 md:grid-cols-5 md:py-16">
        <div className="md:col-span-2">
          <div className="flex flex-wrap items-center gap-4">
            <InstitutionLockup />
            <OwnerLine className="basis-full" />
          </div>
          <p className="mt-4 max-w-md text-sm leading-7 text-muted-foreground">{c.about}</p>
          {/* phone: the header holds one action only, so language and appearance sit here */}
          <div className="mt-3 flex items-center gap-1 sm:hidden" data-phone-prefs>
            <LanguageSwitch className="justify-start" />
            <ThemeSwitch withLabel />
          </div>
          <p className="mt-2 max-w-md text-xs leading-6 text-muted-foreground" data-brand-rights>
            {brand.ownerRights}
          </p>
          {hadith && (
            <>
              {/* «هكذا» اسم إشارة إلى حركة يدٍ، فحذفُها يترك اللفظ معلّقاً بلا مشار إليه. */}
              <blockquote className="mt-6 max-w-md border-t border-border pt-5 text-foreground">
                {/* النصّ النبوي يبقى بلفظه العربي، والإنجليزية ترجمةٌ لمعناه تحته. */}
                <p className="font-quran text-lg leading-9 text-balance" lang="ar" dir="rtl">
                  «أنا وكافلُ اليتيمِ في الجنّةِ هكذا» وقال بإصبعَيه السبّابةِ والوسطى.
                </p>
                {c.hadithNote && (
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">{c.hadithNote}</p>
                )}
                <cite className="mt-1 block text-xs not-italic text-muted-foreground">
                  {c.hadithNote
                    ? "Sahih al-Bukhari 6005, narrated by Sahl ibn Sa‘d"
                    : "رواه البخاري (6005) عن سهل بن سعد رضي الله عنه"}
                </cite>
              </blockquote>
            </>
          )}
        </div>
        <div>
          <h2 className="text-sm font-bold">{c.platform}</h2>
          <ul className="mt-3 text-sm text-muted-foreground">
            <li>
              <Link
                to="/orphans"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.orphans}
              </Link>
            </li>
            <li>
              <Link
                to="/support"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.support}
              </Link>
            </li>
            <li>
              <Link
                to="/how-it-works"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.how}
              </Link>
            </li>
            <li>
              <Link
                to="/organizations"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.orgs}
              </Link>
            </li>
            <li>
              <Link
                to="/traits"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.traits}
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-bold">{c.account}</h2>
          <ul className="mt-3 text-sm text-muted-foreground">
            <li>
              <Link
                to="/auth"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.signIn}
              </Link>
            </li>
            <li>
              <Link
                to="/dashboard"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.dashboard}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-sm font-bold">{c.transparency}</h2>
          <ul className="mt-3 text-sm text-muted-foreground">
            <li>
              <Link
                to="/legal/privacy"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.privacy}
              </Link>
            </li>
            <li>
              <Link
                to="/legal/terms"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.terms}
              </Link>
            </li>
            <li>
              <Link
                to="/legal/faq"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.faq}
              </Link>
            </li>
            <li>
              <Link
                to="/contact"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.contact}
              </Link>
            </li>
            <li>
              <Link
                to="/safeguarding"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.safeguarding}
              </Link>
            </li>
            <li>
              <Link
                to="/developers"
                className="inline-flex min-h-11 items-center transition-colors hover:text-foreground"
              >
                {c.developers}
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="relative border-t border-border/70 py-5 text-center text-xs text-muted-foreground">
        <p className="mb-1.5 font-semibold text-foreground/80" data-brand-owner>
          {brand.ownerLine}
        </p>
        {/* the year is the only clock here: server and browser may sit either side of midnight
            on 31 December, so it alone may differ without breaking hydration */}
        © <span suppressHydrationWarning>{new Date().getFullYear()}</span> {brand.name}. {c.rights}
      </div>
    </footer>
  );
}
