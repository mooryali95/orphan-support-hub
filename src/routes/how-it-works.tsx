import { OwnerEndorsementBand } from "@/components/brand/OwnerMoments";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { TRIAL_ENABLED, trialRoute } from "@/lib/trial-gate";
import { Button } from "@/components/ui/button";
import { BRAND, brandFor, pageTitle } from "@/config/brand";
import { profilePdfFor } from "@/lib/profile-pdf";
import { copyOf, defineCopy, useCopy, useLocale } from "@/lib/locale";

export const Route = createFileRoute("/how-it-works")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    const title = pageTitle(copyOf(COPY_HEAD, l).title, true, l);
    const description = brandFor(l).description;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
      ],
    };
  },
  component: HowItWorks,
});

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/how-it-works.head", {
  ar: {
    title: "كيف تعمل الكفالة",
  },
  en: {
    title: "How sponsorship works",
  },
});

const COPY = defineCopy("routes/how-it-works", {
  ar: {
    ...COPY_HEAD.ar,
    profile: (kb: number) => `الملف التعريفي (PDF، ${kb} كيلوبايت)`,
    h1: (brand: string) => `كيف تعمل الكفالة في «${brand}»`,
    stepsH: "كيف أكفل في ثلاث خطوات",
    steps: [
      ["اختر طفلًا", "تصفّح ملفات الأطفال المعتمدة واختر طفلًا بعينه.", "تصفّح الأطفال"],
      [
        "ادفع بعملة بلدك",
        "تُعرض عملة بلدك حين يتوفّر مسار دفعٍ منشور لها، وتدفع بحسابٍ أو دونه.",
        "طرق الدعم",
      ],
      [
        "تابع أثرك كل شهر",
        "مستندٌ لكل شهر وتقارير ميدانية في «أثري» حين ترفعها الجهة وتعتمدها الإدارة.",
        "أثري",
      ],
    ],
    lead: "منصّة الندوة تنظّم العلاقة بين أربعة أطراف داخل مسار واحد موثّق، فلا يصل ملفٌّ إلى الداعم قبل التحقّق منه واعتماده.",
    actors: [
      [
        "الجهة الميدانية",
        "مكتبٌ للندوة أو شريكٌ ميداني لها يسجّل في المنصّة، فتراجعه الإدارة وتعتمده، ثم يرفع ملفات الأيتام مع المستندات ويحدّث بياناتهم دورياً.",
      ],
      [
        "ولي الأمر",
        "يزوّد الجهة الميدانية بالبيانات ويوثّق صلة القرابة، ويطّلع على حالة الملفّ والكفالة.",
      ],
      [
        "الكافل",
        "يتصفّح الملفات المعتمدة، يختار اليتيم والمبلغ الشهري، ويكمل الدفع ثم يتابع الأثر.",
      ],
      [
        "الإدارة",
        "تراجع الجهات والملفات، تعتمد أو ترفض مع سبب، وتشرف على الكفالات والمدفوعات والتكاملات.",
      ],
    ],
    stagesH: "مراحل المسار",
    stages: [
      [
        "1",
        "تسجيل الجهة الميدانية واعتمادها",
        "تراجع الإدارة بيانات تسجيل الجهة ووثائقها قبل السماح برفع الملفات.",
      ],
      [
        "2",
        "إنشاء ملفّ اليتيم",
        "بيانات عامة تُعرض للجمهور، وبيانات حسّاسة تبقى محجوبة في سجل خاص.",
      ],
      ["3", "مراجعة الإدارة", "اعتماد الملفّ أو رفضه مع سبب واضح، ثم نشره في الدليل العام."],
      ["4", "اختيار الكافل والدفع", "كفالة شهرية أو دعم لمرة واحدة، مع تحديث نسبة التغطية آلياً."],
      [
        "5",
        "المتابعة والتقارير",
        "تقارير عن التعليم والصحة حين ترفعها الجهة وتعتمدها الإدارة. وتُنهي الكفالة متى شئت فتنتهي بعد آخر شهرٍ مدفوع؛ وكفالة التحويل البنكي تُوقَف مؤقّتاً أو يُعدَّل مبلغها من لوحتك.",
      ],
      ["6", "التكامل الخارجي", "استيراد ملفات الأيتام من منصات داخلية عبر واجهة API موقّعة."],
    ],
    ctaH: "كن سنداً ليتيم",
    ctaP: "اختر ملفّاً معتمداً، وابدأ عطاءك بأحد المسارات الثلاثة.",
    cta: "تصفّح الملفات",
    faq: "أسئلة الكافل الشائعة: هل الطفل حقيقي، العملة، الإلغاء، الحساب",
    tryIt: "جرّب الرحلة أولاً",
  },
  en: {
    ...COPY_HEAD.en,
    profile: (kb: number) => `Introductory profile (PDF, ${kb} KB)`,
    h1: (brand: string) => `How sponsorship works on ${brand}`,
    stepsH: "How to sponsor in three steps",
    steps: [
      ["Choose a child", "Browse approved files and choose one specific child.", "Browse children"],
      [
        "Pay in your currency",
        "Your country's currency is shown when a published payment route offers it, with or without an account.",
        "Ways to support",
      ],
      [
        "Follow your impact monthly",
        "A document for each month and field reports in My impact, as the field office files them and the administration approves them.",
        "My impact",
      ],
    ],
    lead: "WAMY's platform organizes the relationship between four parties in one documented path, so no file reaches a sponsor before it has been verified and approved.",
    actors: [
      [
        "Field organization",
        "A WAMY office or field partner registers on the platform, is reviewed and approved by the administration, then uploads children's files with their documents and keeps their data up to date.",
      ],
      [
        "Guardian",
        "Provides the field organization with the data, documents the family relationship, and can see the status of the file and the sponsorship.",
      ],
      [
        "Sponsor",
        "Browses approved files, chooses a child and a monthly amount, completes payment, then follows the impact.",
      ],
      [
        "Administration",
        "Reviews organizations and files, approves or rejects them with a reason, and oversees sponsorships, payments and integrations.",
      ],
    ],
    stagesH: "The path, stage by stage",
    stages: [
      [
        "1",
        "Registering and approving the field organization",
        "The administration reviews the organization's registration details and documents before it may upload files.",
      ],
      [
        "2",
        "Creating the child's file",
        "Public data shown to visitors; sensitive data kept hidden in a private record.",
      ],
      [
        "3",
        "Administrative review",
        "The file is approved or rejected with a clear reason, then published in the public directory.",
      ],
      [
        "4",
        "The sponsor chooses and pays",
        "A monthly sponsorship or one-time support, with the coverage percentage updated automatically.",
      ],
      [
        "5",
        "Follow-up and reports",
        "Education and health reports as the field organization files them and the administration approves them. End the sponsorship whenever you like and it stops after the last paid month; a bank-transfer sponsorship can also be paused or have its amount changed from your dashboard.",
      ],
      [
        "6",
        "External integration",
        "Children's files imported from internal platforms through a signed API.",
      ],
    ],
    ctaH: "Ready to stand by an orphan?",
    ctaP: "Choose an approved file and start your monthly sponsorship today.",
    cta: "Browse files",
    faq: "Sponsor questions: is the child real, currency, cancelling, accounts",
    tryIt: "Try the journey first",
  },
});

/** روابط الخطوات الثلاث إلى مسارات حقيقية (لا التجربة). */
export const STEP_ROUTES = ["/orphans", "/support", "/dashboard"] as const;

function HowItWorks() {
  const c = useCopy(COPY);
  const locale = useLocale();
  const profile = profilePdfFor(locale);
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-12">
        {/* عمود القراءة يبدأ من حافة الشعار نفسها (UI-13). */}
        <div className="max-w-4xl">
          <h1 className="text-h1 font-bold">{c.h1(brandFor(locale).name)}</h1>
          <p className="mt-3 leading-8 text-muted-foreground">{c.lead}</p>
          <p className="mt-3 text-small">
            <a
              href={profile.href}
              download
              className="inline-flex min-h-11 items-center rounded-md font-semibold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {c.profile(profile.kb)}
            </a>
          </p>
          <OwnerEndorsementBand className="mt-8 rounded-xl border" />

          <section data-three-steps aria-labelledby="three-steps-h" className="mt-10">
            <h2 id="three-steps-h" className="text-h2 font-bold">
              {c.stepsH}
            </h2>
            <ol className="mt-6 grid gap-4 sm:grid-cols-3">
              {c.steps.map(([title, text, link], i) => (
                <li
                  key={title}
                  className="flex flex-col rounded-2xl border border-border bg-card p-5"
                >
                  <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 font-bold text-primary">
                    {i + 1}
                  </span>
                  <h3 className="mt-3 font-bold">{title}</h3>
                  <p className="mt-1 flex-1 text-small leading-7 text-muted-foreground">{text}</p>
                  <Link
                    to={STEP_ROUTES[i] ?? "/orphans"}
                    className="mt-3 inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {link}
                  </Link>
                </li>
              ))}
            </ol>
          </section>

          <section className="mt-10 grid gap-4 sm:grid-cols-2">
            {c.actors.map(([role, text]) => (
              <div key={role} className="rounded-2xl border border-border bg-card p-5">
                <h2 className="font-bold text-primary">{role}</h2>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">{text}</p>
              </div>
            ))}
          </section>

          <section className="mt-12">
            <h2 className="text-2xl font-bold">{c.stagesH}</h2>
            <ol className="mt-6 space-y-4">
              {c.stages.map(([num, title, text]) => (
                <li key={num} className="flex gap-4 rounded-2xl border border-border bg-card p-5">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 font-bold text-primary">
                    {num}
                  </span>
                  <div>
                    <h3 className="font-bold">{title}</h3>
                    <p className="mt-1 text-sm leading-7 text-muted-foreground">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="surface-warm mt-12 rounded-3xl border border-border p-8 text-center">
            <h2 className="text-xl font-bold">{c.ctaH}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{c.ctaP}</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button asChild size="lg">
                <Link to="/orphans">{c.cta}</Link>
              </Button>
              {TRIAL_ENABLED && (
                <Button asChild size="lg" variant="outline">
                  <Link to={trialRoute("/try")}>{c.tryIt}</Link>
                </Button>
              )}
            </div>
            <Link
              to="/legal/faq"
              className="mt-4 inline-flex min-h-11 items-center text-sm font-bold text-primary underline-offset-4 hover:underline"
              data-how-faq
            >
              {c.faq}
            </Link>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
