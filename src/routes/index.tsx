import { OwnerEndorsementBand } from "@/components/brand/OwnerMoments";
import { SectionJump } from "@/components/kit/SectionJump";
import { MatchInvite } from "@/components/match/MatchInvite";
import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useQuery } from "@tanstack/react-query";
import {
  Building2,
  ArrowLeft,
  ChevronDown,
  FlaskConical,
  FileCheck2,
  Stamp,
  LineChart,
  ScrollText,
  HeartHandshake,
  Sprout,
  Package,
  type LucideIcon,
  Box,
} from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { MobileSponsorCta } from "@/components/mobile/MobileSponsorCta";
import { Button } from "@/components/ui/button";
import { getPlatformStats } from "@/lib/orphans.functions";
import { PROGRAM_COPY } from "@/lib/program-copy";
import { listPrograms, type PublicProgram } from "@/lib/programs.functions";
import { formatMoney, formatMoneyTotals, undash } from "@/lib/format";
import type { PlatformStats } from "@/lib/orphans.functions";
import { SimilarReadyChildren } from "@/components/orphans/SimilarReadyChildren";
import { SampleJourneyPreview } from "@/components/home/SampleJourneyPreview";
import { CrossingStrip } from "@/components/home/CrossingStrip";
// تنسيق البطل والعبور رابطاً في رأس هذا المسار وحده (كما في /hall): يصل مع المستند ولا تحمله صفحاتٌ أخرى
import homeCss from "@/components/home/home.css?url";
import { TrustLine } from "@/components/brand/TrustLine";
import { hallEntryHref, isTrial, showTrialLink, SPONSOR_ENTRY } from "@/config/platform";
import { TRIAL_ENABLED, trialRoute } from "@/lib/trial-gate";
import { enterDemo } from "@/lib/demo-mode";
import { brandFor } from "@/config/brand";
import { copyOf, defineCopy, useCopy, useLocale } from "@/lib/locale";
import { KahataynMark } from "@/components/brand/KahataynMark";
import { CountUp } from "@/components/motion/CountUp";
import { useInView } from "@/lib/motion/use-in-view";
import { type MapLayer, parseLayer } from "@/components/map/layers";
import type { MapSelection } from "@/components/map/WorldMap";
import { LazyWorldMap } from "@/components/map/LazyWorldMap";
import { MapActions } from "@/components/map/MapActions";
import { useMapStats } from "@/components/map/useMapStats";
import { geoQuery } from "@/lib/geo";
import { kindCounts, networkPaint } from "@/components/map/network-layer";

// دول الشبكة الظاهرة للزوّار — نفسها قائمة دعم التأهيل (countries.in_network).
const HOME_SUPPORTABLE: ReadonlySet<string> = new Set(networkPaint("network").keys());
import { GIVING_TRACKS, type GivingTrack, useGivingCopy } from "@/config/giving-tracks";
import { useAuth } from "@/hooks/useAuth";

/**
 * الصفحة الأولى تفتح على شبكة الندوة الحقيقية (بيانات بحثية بمصادرها) بدل
 * المكاتب التجريبية؛ وطبقات أعداد المنصّة على بُعد ضغطة.
 */
const HOME_LAYER: MapLayer = "network";

/**
 * أعداد المنصّة وبرامجها لا تؤخّر الصفحة: تُرسم الصفحة فوراً (العنوان والوصف من `head`
 * بلا قاعدة) ويُحجز للأرقام هيكلٌ بمقاسها نفسه، ثم تُجلب في المتصفّح بعد أوّل رسم.
 * الخادم لا يجلبها أصلاً، فلا انتظار ولا اختلاف ترطيب (docs/performance.ar.md).
 */
const homeQuery = queryOptions({
  queryKey: ["home"],
  queryFn: async () => {
    const [stats, catalogue] = await Promise.all([getPlatformStats(), listPrograms()]);
    return { stats, programs: catalogue.programs as PublicProgram[] };
  },
});

/** البطل النبيذي: لون الهوية يملأ أوّل شاشة، والحبر فوقه من `.hero-deep-ink`. */
const HERO_DEEP = true;
const INK = HERO_DEEP ? "hero-deep-ink" : undefined;
const PROOF_NUM = HERO_DEEP
  ? "numeral order-first text-5xl text-gold-soft md:text-6xl"
  : "numeral order-first text-5xl text-primary md:text-6xl";
const HERO_OUTLINE = HERO_DEEP
  ? "h-auto min-h-11 whitespace-normal border-ivory/45 bg-transparent py-2 text-center text-ivory shadow-none hover:bg-ivory/10 hover:text-ivory"
  : "h-auto min-h-11 whitespace-normal bg-background/70 py-2 text-center";

/** قسمٌ مطويّ: عنوانه ظاهر ومحتواه كاملٌ داخله (details أصليّ، بلا سكربت). */
const FOLD_SUMMARY =
  "flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden";
const FOLD_CHEVRON =
  "size-5 shrink-0 text-muted-foreground transition-transform duration-(--dur-2) ease-(--ease-out) group-open:rotate-180";

/** لا ملفّ يُستثنى من الاقتراح في الصفحة الأولى */
const NO_CHILD = "00000000-0000-0000-0000-000000000000";

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/index.head", {
  ar: {
    title: (brand: string) => `${brand} · عبورٌ باليتيم من شطّ الفقد إلى شطّ العمران`,
    description:
      "لا نقدّم رعايةً مؤقّتة بل نبني نظم عمران: ملفٌّ يوثّقه مكتبٌ للندوة أو شريكٌ ميداني لها، واعتمادٌ إداري، وثلاثة مساراتٍ للعطاء، كلّ دفعةٍ فيها بإيصالها.",
  },
  en: {
    title: (brand: string) =>
      `${brand} · Carrying the orphan from the shore of loss to the shore of thriving`,
    description:
      "We don't offer temporary care; we build systems that let children thrive. A file documented by a WAMY office or field partner, administrative approval, and need-based support where every payment has its receipt.",
  },
});

const COPY = defineCopy("routes/index", {
  ar: {
    ...COPY_HEAD.ar,
    readyTitle: "أطفالٌ ينتظرون كافلاً",
    readyLead: "ملفّاتٌ حقيقية راجعتها الإدارة وتقبل كفالةً جديدة الآن.",
    readyEmpty:
      "لا يوجد الآن ملفٌّ جاهز يقبل كفالةً جديدة. نضيف الملفّات بعد مراجعتها، فعُد قريباً أو تصفّح الدليل.",
    readyFailed: "تعذّر عرض الأطفال الآن. الدليل كاملاً متاحٌ لك.",
    readyAll: "تصفّح كلّ الأطفال",
    ladder: [
      [
        "الدراية",
        "أن ترى الصورة",
        "ملفّ يوثّقه مكتبٌ للندوة أو شريكٌ ميداني لها يختصر أزمة كاملة في صورة واحدة تصدمك وتخلق إطاراً ذهنياً جديداً.",
      ],
      [
        "الميقات",
        "اللحظة الفاصلة",
        "اللحظة التي يجتمع فيها الزمان والمكان والفاعل، فتختار من تكفل وينزل المفهوم إلى الواقع.",
      ],
      [
        "التعقل",
        "الالتزام بالنظام",
        "لا تبرّع عابر بل كفالة شهرية شفافة: تعهّد مستمر تراه في كل دفعة وكل تقرير.",
      ],
      [
        "العمران",
        "من الهامش إلى المركز",
        "تقارير أثر معتمدة عن التعليم والصحة والمعيشة، حتى يصبح اليتيم قوة فاعلة في مجتمعه.",
      ],
    ],
    crossing: [
      [
        "شطّ الفقد",
        "طفلٌ فقد عائله. لا ينقصه العطف بل ينقصه نظامٌ يحمله: مدرسة تُدفع رسومها، وعلاج يُتابَع، وبيت لا يُهدَّد.",
      ],
      [
        "المضيق",
        "هنا تعمل المنصّة. مكاتب الندوة وشركاؤها الميدانيون يوثّقون الملفّ، والإدارة تعتمده، ثم كفالة شهرية تُصرَف على احتياج الطفل المعلَن، ويُسجَّل تسليمها بمستندٍ تحفظه الإدارة.",
      ],
      [
        "شطّ العمران",
        "شابٌّ يقرأ ويتعلّم حرفة ويعمل. لم يعد متلقّياً بل صار قادراً، وهذا وحده مقياس نجاحنا.",
      ],
    ],
    custody: [
      [
        "مكاتب الندوة وشركاؤها الميدانيون",
        "لا يُنشئ الملفَّ فردٌ، بل جهة ميدانية تعمل تحت مظلّة الندوة: تراجعها إدارة المنصّة وتعتمدها أولاً، وتبقى مسؤولةً عن صحّة البيانات وتحديثها.",
      ],
      [
        "وثائق تُرفَع وتُدقَّق",
        "شهادة الوفاة وإثبات الولاية والسجلّ الدراسي والتقرير الطبّي. كل وثيقة تُوسم مدقَّقةً باسم من دقّقها ووقتِه.",
      ],
      [
        "اعتماد إداري صريح",
        "لا يُنشر ملفّ إلا بقرار اعتماد. والرفض يحمل سبباً مُرمَّزاً، فالقرار مُساءَل لا مُبهَم.",
      ],
      [
        "أثرٌ يُنشر بعد مراجعته",
        "تقارير عن التعليم والصحة والمعيشة تمرّ بمراجعة الإدارة قبل نشرها للكافل.",
      ],
    ],
    // أرقام هندية عربية: خلطُها بالأرقام اللاتينية في نصٍّ عربي شذوذٌ بصري.
    ordinals: ["1", "2", "3", "4"],
    categories: {
      education: "تعليم",
      rehabilitation: "تأهيل",
      psychosocial: "دعم نفسي",
      health: "صحّة",
      essentials: "معيشة",
    } as Record<string, string>,
    logo: (brand: string) => `شعار ${brand}`,
    h1a: "لا نقدّم رعايةً مؤقّتة،",
    h1b: "بل نبني نظم عمران",
    lead: "اختر طفلاً من الدليل واكفله شهرياً: عطاؤك يُصرف على احتياج الطفل المعلَن، ولك إيصالٌ بكلّ ما دفعته.",
    supportNow: "ادعم الآن",
    hallEyebrow: "قاعة الأثر · ثلاثية الأبعاد",
    hallH: "العالم كما يتحرّك به عطاؤك",
    hallP:
      "اختر دولةً من شبكة الندوة، ثم نوع العطاء ومقداره، وشاهد الأثر يتغيّر أمامك حتى الطفل، المكان نفسه الذي على الخريطة، بمنظرٍ آخر.",
    hallCta: "ادخل القاعة",
    hallNote: "تجربةٌ ببياناتٍ نموذجية، بلا حسابٍ ولا خصم.",
    hallNoteLive: "شبكة الندوة حقيقية، وأرقام الدعم فيها محاكاة، بلا حسابٍ ولا خصم.",
    tryIt: "جرّب بلا حساب ولا خصم",
    sponsor: "اكفل يتيمًا",
    hadithMeaning: null as string | null,
    hadithSource: "رواه البخاري (6005) عن سهل بن سعد رضي الله عنه",
    moneyFunded: "مبالغ الكفالة الشهرية",
    moneyNeed: "الاحتياج الشهري الكلي",
    impactH: "إلى أين يمضي عطاؤك",
    impactP:
      "إيصال كلّ دفعةٍ في «أثري»، وكلّ تسليمٍ يُسجَّل بمستندٍ تحفظه الإدارة. وما تكتبه الجهة عن التعليم والصحة والمعيشة تراجعه الإدارة قبل نشره.",
    closeH: "من هنا جاء الاسم",
    startReal: "ابدأ من ملفٍّ حقيقي",
    partners: "مكاتب الندوة وشركاؤها الميدانيون",
    proofH: "المنصّة اليوم",
    proofCaption: "شبكة الندوة التي تعمل المنصّة من خلالها",
    proofOffices: "دولةً فيها مكتبٌ للندوة، مع المقرّ",
    proofField: "دولةً بنشاطٍ ميداني للندوة بلا مكتب",
    proofFiles: "ملفات معتمدة على المنصّة",
    proofFull: "مكفولون بالكامل",
    launchingNote: "أعداد الملفات المعتمدة والمكفولين بالكامل تُنشر هنا عند الإطلاق.",
    proofSource:
      "مكاتب الندوة ونشاطها الميداني هنا من مصادر عامّة موثّقة (من 2024 إلى 2026) بانتظار السجلّ الرسمي، وأعداد الملفات محسوبة لحظة فتحك الصفحة.",
    mapH: "أين نعمل",
    jump: {
      label: "أقسام الصفحة",
      tracks: "اختر أثرك",
      custody: "كيف نوثّق",
      impact: "أين يمضي عطاؤك",
      map: "أين نعمل",
      close: "قصّة الاسم",
    },
    mapP: "شبكة الندوة؛ مواقع مكاتبها هنا من مصادر عامّة بانتظار السجلّ الرسمي. بدّل الطبقة لترى من ينتظر كافلاً، أو أين تحتاج الندوة مكتباً.",
    crossingH: "شطّان ومضيق",
    childH: "اليتيم عندنا شخصٌ لا «حالة»",
    childP1:
      "الملفّ في المنصّة ليس نداء استعطاف. هو سجلٌّ مُراجَع لطفلٍ له اسم ومدرسة ومدينة واحتياج مُحدَّد بالرقم، لأن ما لا يُقاس لا يُتابَع، وما لا يُتابَع لا يتغيّر.",
    childP2:
      "ولذلك نكتب الاحتياج الشهري صريحاً، ونعرض ما غُطّي منه وما بقي، ونُسمّي البرنامج الذي يُصرَف عليه المال. الكافل شريكٌ في نظام، لا متبرّعٌ في صندوق.",
    dignityH: "الكرامة قيدٌ في الكود لا وعدٌ في الصفحة",
    dignity: [
      "لا تُنشر صورة وجهٍ لملفٍّ في حالة الاحتياج ما لم تُوثَّق موافقة مصوّرة على النشر.",
      "الصور المؤلمة تُعالَج أحاديةَ اللون بلا وجه، والصور الملهمة وحدها تُعرض بلونها الكامل، والسجلّ يُشتقّ من حالة الملفّ آلياً، لا يختاره من يرفع الصورة.",
      "البيانات الحسّاسة (الوثائق والعناوين) لا يراها الزائر أبداً.",
    ],
    ladderH: "مراتب الوعي: من الدراية إلى العمران",
    ladderP:
      "رحلة الكافل ليست خطوات إجرائية، بل انتقالات في الوعي، من رؤية الصورة إلى الالتزام بالنظام.",
    programsH: "الكفالة بناء أهلية، لا سدُّ احتياج",
    programsP:
      "ننقل العمل من منطق الرعاية إلى منطق البناء: لا نسدّ حاجة شهر، بل نكوّن قابليةً تُنتج الفعل ذاتياً بعد أن ينتهي تدخّلنا.",
    eqLabel: "الأهلية = القدرة على",
    eqA: "تفهّم الخطاب",
    eqB: "اكتساب الفعل",
    eqCaption:
      "تفهّم الخطاب: أن يدرك ما يُطلب منه ومسؤوليته تجاهه. واكتساب الفعل: أن يصير قادراً على إنتاج أفعالٍ جديدة متزايدة، لا أن يؤدّي فعلاً مرّة.",
    programsP2: [
      "ولذلك يبدأ كل برنامج من ",
      "المفهوم",
      " لا من النشاط: يُعلَّم المفهوم فيُشغّل ",
      "سمةً",
      "، فتُنتج السمة أفعالاً، ثم يُقاس التحوّل. والخدمات أدناه مدخلاتٌ في هذا النظام لا غاياتٍ بذاتها.",
    ],
    qualification: "بناء أهلية",
    perMonth: " / شهرياً",
    months: (n: number) => `${n} شهراً`,
    custodyH: "كيف يصير الملفّ جديراً بالثقة",
    custodyP:
      "الثقة لا تُطلب بالكلام. هذه السلسلة مفروضة في قاعدة البيانات نفسها: ما لا يجتازها لا يُنشر.",
  },
  en: {
    ...COPY_HEAD.en,
    readyTitle: "Children waiting for a sponsor",
    readyLead: "Real files reviewed by the administration that accept a new sponsorship now.",
    readyEmpty:
      "No file is ready for a new sponsorship right now. Files are added after review, so check back soon or browse the directory.",
    readyFailed: "We couldn't show the children right now. The full directory is open to you.",
    readyAll: "Browse all children",
    ladder: [
      [
        "Awareness",
        "Seeing the picture",
        "A file documented by a WAMY office or field partner captures a whole crisis in one picture; it moves you and reframes how you see it.",
      ],
      [
        "The moment",
        "The decisive moment",
        "When time, place and person meet: you choose whom to sponsor, and the idea becomes real.",
      ],
      [
        "Reasoned commitment",
        "Committing to a system",
        "Not a passing donation but a transparent monthly sponsorship: an ongoing commitment you can see in every payment and every report.",
      ],
      [
        "Thriving",
        "From the margins to the center",
        "Approved impact reports on education, health and living conditions, until the orphan becomes an active force in their community.",
      ],
    ],
    crossing: [
      [
        "The shore of loss",
        "A child who has lost their provider. What they lack isn't compassion but a system to carry them: school fees paid, treatment followed up, a home that isn't under threat.",
      ],
      [
        "The strait",
        "This is where the platform works. WAMY's offices and field partners document the file, the administration approves it, then a monthly sponsorship is spent on the child's stated needs, and each delivery is recorded with a document the administration keeps.",
      ],
      [
        "The shore of thriving",
        "A young person who reads, learns a trade and works. No longer a recipient but capable, and that alone is how we measure success.",
      ],
    ],
    custody: [
      [
        "WAMY's offices and field partners",
        "No individual creates a file. A field organization working under WAMY's umbrella does: the platform's administration reviews and approves it first, and it stays responsible for the data being accurate and up to date.",
      ],
      [
        "Documents uploaded and checked",
        "Death certificate, proof of guardianship, school record and medical report. Each document is marked as checked, with who checked it and when.",
      ],
      [
        "Explicit administrative approval",
        "No file is published without an approval decision. A rejection carries a coded reason, so every decision is accountable.",
      ],
      [
        "Impact published after review",
        "Reports on education, health and living conditions are reviewed by the administration before sponsors see them.",
      ],
    ],
    ordinals: ["1", "2", "3", "4"],
    categories: {
      education: "Education",
      rehabilitation: "Rehabilitation",
      psychosocial: "Psychosocial support",
      health: "Health",
      essentials: "Essentials",
    } as Record<string, string>,
    logo: (brand: string) => `${brand} logo`,
    h1a: "We don't offer temporary care:",
    h1b: "we build systems for thriving",
    lead: "Choose a child from the directory and sponsor them monthly: your gift is spent on the child's stated needs, and you get a receipt for everything you pay.",
    supportNow: "Support now",
    hallEyebrow: "The impact hall · 3D",
    hallH: "The world as your giving moves it",
    hallP:
      "Enter the hall, choose a country in WAMY's network, then the kind and amount of giving, and watch the impact change on the country, the region, the group and the child. The same place as on the map, from another view.",
    hallCta: "Enter the hall",
    hallNote: "A walkthrough on sample data, with no account and nothing charged.",
    hallNoteLive:
      "WAMY's network is real; the support figures inside are simulated, with no account and nothing charged.",
    tryIt: "Try it: no account, no charge",
    sponsor: "Sponsor a child",
    hadithMeaning:
      "“I and the one who sponsors an orphan will be in Paradise like this,” and he showed this with his index and middle fingers.",
    hadithSource: "Sahih al-Bukhari 6005, narrated by Sahl ibn Sa‘d",
    moneyFunded: "Monthly sponsorship",
    moneyNeed: "Total monthly need",
    impactH: "Where your giving goes",
    impactP:
      "The receipt of every payment is in “My impact”, and each delivery is recorded with a document the administration keeps. What the field organization writes about education, health and living conditions is reviewed by the administration before it is published.",
    closeH: "Where the name comes from",
    startReal: "Start with a real file",
    partners: "WAMY's offices and field partners",
    proofH: "The platform today",
    proofCaption: "The WAMY network the platform works through",
    proofOffices: "countries with a WAMY office, headquarters included",
    proofField: "countries with WAMY field activity and no office",
    proofFiles: "approved files on the platform",
    proofFull: "fully sponsored",
    launchingNote: "Counts of approved files and fully sponsored children appear here at launch.",
    proofSource:
      "WAMY's offices and field activity shown here come from cited public sources (from 2024 to 2026), pending the official register; file counts are calculated the moment you open this page.",
    mapH: "Where we work",
    jump: {
      label: "Page sections",
      tracks: "Choose your impact",
      custody: "How we verify",
      impact: "Where giving goes",
      map: "Where we work",
      close: "The name",
    },
    mapP: "The WAMY network; office locations shown are from public sources pending the official register. Switch the layer to see who is waiting for a sponsor, or where WAMY needs an office.",
    crossingH: "Two shores and a strait",
    childH: "Here, an orphan is a person, not a “case”",
    childP1:
      "A file on the platform isn't an appeal for pity. It's a reviewed record of a child with a name, a school, a city and a need stated in numbers; because what isn't measured isn't followed, and what isn't followed doesn't change.",
    childP2:
      "That's why we state the monthly need plainly, show what has been covered and what remains, and name the program the money is spent on. A sponsor is a partner in a system, not a donor to a fund.",
    dignityH: "Dignity is a rule in the code, not a promise on the page",
    dignity: [
      "No face photo is published for a child in need unless written consent to publish has been documented.",
      "Painful photos are shown in monochrome without faces, and only uplifting photos appear in full color; that choice is derived automatically from the file's status, not picked by whoever uploads the photo.",
      "Sensitive data, such as documents and addresses, is never visible to visitors.",
    ],
    ladderH: "Stages of awareness: from seeing to thriving",
    ladderP:
      "A sponsor's journey isn't a set of procedural steps but shifts in awareness, from seeing the picture to committing to the system.",
    programsH: "Sponsorship builds capability, not just covers needs",
    programsP:
      "We move from a logic of care to a logic of building: not covering one month's need, but forming a capability that keeps producing action after our intervention ends.",
    eqLabel: "Capability = the ability to",
    eqA: "understand what is asked",
    eqB: "acquire action",
    eqCaption:
      "Understanding what is asked: grasping what is expected and one's responsibility toward it. Acquiring action: becoming able to produce new and growing actions, not performing an action once.",
    programsP2: [
      "So every program starts from a ",
      "concept",
      ", not an activity: the concept is taught, it activates a ",
      "trait",
      ", the trait produces actions, and then the change is measured. The services below are inputs to this system, not ends in themselves.",
    ],
    qualification: "Capability building",
    perMonth: " / month",
    months: (n: number) => `${n} months`,
    custodyH: "How a file earns trust",
    custodyP:
      "Trust isn't asked for with words. This chain is enforced in the database itself: whatever doesn't pass it isn't published.",
  },
});

const layerSearchOf = (raw: unknown): { layer?: MapLayer } => {
  const layer = parseLayer(raw);
  return layer ? { layer } : {};
};

export const Route = createFileRoute("/")({
  // موضع الخريطة في الرابط: يُشارَك، ويعيده زرّ الرجوع.
  validateSearch: (raw: Record<string, unknown>): { c?: string; r?: string; layer?: MapLayer } => ({
    ...(typeof raw["c"] === "string" && /^[A-Z]{2}$/.test(raw["c"]) ? { c: raw["c"] } : {}),
    ...(typeof raw["r"] === "string" && raw["r"] ? { r: raw["r"] } : {}),
    ...layerSearchOf(raw["layer"]),
  }),
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    const c = copyOf(COPY_HEAD, l);
    return {
      meta: [
        { title: c.title(brandFor(l).name) },
        { name: "description", content: c.description },
        { property: "og:title", content: c.title(brandFor(l).name) },
        { property: "og:description", content: c.description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "stylesheet", href: homeCss }],
    };
  },
  loader: async ({ context }) => {
    // يبدأ جلب أعداد الخريطة مبكراً ولا يُنتظر: إلى أن تصل يُرسم هيكلٌ بلا
    // أرقام (لا أرقامٌ تجريبية — ARC-11).
    void context.queryClient.prefetchQuery(geoQuery);
    // في التنقّل داخل المتصفّح يبدأ الجلب مبكراً بلا انتظار؛ والخادم لا ينتظر القاعدة.
    if (typeof window !== "undefined") void context.queryClient.prefetchQuery(homeQuery);
  },
  component: HomePage,
});

// Tailwind يستخرج الأصناف نصياً من المصدر، فأي صنف يُركَّب في وقت التشغيل
// (`bg-${tone}`) لا يُولَّد. لذلك تُذكر الأصناف كاملةً هنا لكل مرتبة. اللون نقطةٌ صغيرة
// بجانب اسم المرتبة لا شريطٌ ولا أرضية: المعنى يبقى، والصفحة تبقى محايدة.
/**
 * مراتب الوعي — سلّم المانح كما تعرّفه الاستراتيجية البصرية للعمران:
 * «الانتقال بالمانح من مجرد الدراية (رؤية الصورة) إلى التعقل (الالتزام بالنظام)».
 * فالمراحل ليست خطوات إجرائية بل انتقالات في وعي الكافل.
 */
const AWARENESS_LADDER = [
  { dot: "bg-shore-need" },
  { dot: "bg-bridge-bright" },
  { dot: "bg-bridge" },
  { dot: "bg-shore-thrive" },
];

/** «اختر أثرك» — الأيقونة والوجهة لكل مسار؛ الأسماء في config/giving-tracks. */
const TRACK_DOOR: Record<
  GivingTrack,
  { icon: LucideIcon; tone: string; kind?: "qualification" | "in_kind" }
> = {
  qualification: { icon: Sprout, tone: "text-shore-thrive", kind: "qualification" },
  // الكفالة تبدأ من طفلٍ بعينه في الدليل؛ والمساران الآخران من «ادعم» بنوعهما.
  monthly: { icon: HeartHandshake, tone: "text-primary" },
  in_kind: { icon: Package, tone: "text-bridge-ink", kind: "in_kind" },
};

/**
 * حضور الندوة من بياناتها البحثية (data/wamy-network) لا رقماً مكتوباً: دولٌ
 * فيها مكتبٌ مؤكَّد (والمقرّ منها)، ودولٌ بنشاطٍ ميداني بلا مكتب. غير المؤكَّد
 * لا يُعدّ.
 */
const NETWORK_COUNTS = (() => {
  const k = kindCounts(networkPaint("network"));
  return { offices: k.hq + k.office, field: k.field };
})();

/** الشطّان والمضيق — الاستعارة الحاكمة للهوية، لا صورة بلاغية. */
const CROSSING = [{ dot: "bg-shore-need" }, { dot: "bg-bridge" }, { dot: "bg-shore-thrive" }];

/** كيف يصير الملفّ منشوراً — سلسلة التوثيق كما تفرضها القاعدة لا كما تُوصف. */
const CUSTODY = [Building2, FileCheck2, Stamp, LineChart];

function HomePage() {
  const home = useQuery(homeQuery);
  // قبل وصول الأعداد: هيكلٌ بمقاسها (لا أصفار ولا أرقامٌ مختلَقة)؛ وعند التعذّر لا تُعرض.
  const pending = home.isPending;
  const data = home.data ?? { stats: null, programs: [] as PublicProgram[] };
  const locale = useLocale();
  const c = useCopy(COPY);
  const programText = useCopy(PROGRAM_COPY);
  const brand = brandFor(locale);
  const sp = Route.useSearch();
  const navigate = Route.useNavigate();
  const selection: MapSelection = { country: sp.c ?? null, region: sp.r ?? null };
  const { stats, demo, status } = useMapStats();
  const { isAdmin } = useAuth();
  // الطبقة تبقى في الرابط عبر التنقّل، والافتراضية لا تُكتب فيه.
  const layerSearch = sp.layer && sp.layer !== HOME_LAYER ? { layer: sp.layer } : {};
  const onSelect = (s: MapSelection) =>
    void navigate({
      search: {
        ...(s.country ? { c: s.country } : {}),
        ...(s.region ? { r: s.region } : {}),
        ...layerSearch,
      },
      resetScroll: false,
      viewTransition: false,
    });
  const onLayer = (layer: MapLayer) =>
    void navigate({
      search: (prev) => {
        const { layer: _old, ...rest } = prev;
        return layer === HOME_LAYER ? rest : { ...rest, layer };
      },
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });

  const g = useGivingCopy();
  // كلّ مجموعةٍ تدخل مرّةً واحدة، عنصراً بعد عنصر (mo-reveal)؛ وبلا سكربت تبقى ظاهرة.
  const [doorsRef, doorsIn] = useInView<HTMLDivElement>();
  const [chainRef, chainIn] = useInView<HTMLOListElement>();
  const [crossRef, crossIn] = useInView<HTMLOListElement>();
  const [ladderRef, ladderIn] = useInView<HTMLOListElement>();
  // قبل أوّل ملفٍّ معتمد لا تُعرض أصفار: «قيد الإطلاق» صادقةٌ ولا توحي بمنصّةٍ مهجورة.
  const launching = data.stats?.totalOrphans === 0;
  const proof: Array<{ value: number; label: string; skeleton?: boolean }> = [
    { value: NETWORK_COUNTS.offices, label: c.proofOffices },
    { value: NETWORK_COUNTS.field, label: c.proofField },
    // أعداد المنصّة الحيّة: إن تعذّرت لا تُعرض، فلا «صفر» ولا رقمٌ مختلَق.
    // before launch the band keeps only real numerals; the pending counts become a quiet caption
    ...(data.stats && !launching
      ? [
          { value: data.stats.totalOrphans, label: c.proofFiles },
          { value: data.stats.fullySponsored, label: c.proofFull },
        ]
      : pending && !data.stats
        ? [
            { value: 0, label: c.proofFiles, skeleton: true },
            { value: 0, label: c.proofFull, skeleton: true },
          ]
        : []),
  ];
  const funded = moneyLine(data.stats, "monthlyFunded", locale);
  const need = moneyLine(data.stats, "monthlyNeed", locale);
  // قبل الإطلاق تبقى المبالغ صفراً، فلا تُعرض؛ يكفي سطر «تُنشر عند الإطلاق».
  const money =
    funded && need && !launching
      ? [
          { label: c.moneyFunded, value: funded },
          { label: c.moneyNeed, value: need },
        ]
      : null;

  return (
    <div className="min-h-dvh">
      <SiteHeader />

      <main id="main" tabIndex={-1}>
        {/* ── 1 · من نحن ومع مَن: الهوية، والوعد، والفعلان، والشريك، والدليل بالأرقام ── */}
        <section
          data-tone={HERO_DEEP ? "deep" : "light"}
          className={
            HERO_DEEP
              ? "relative overflow-hidden bg-wine"
              : "surface-crossing relative overflow-hidden border-b border-border/70"
          }
        >
          {HERO_DEEP && (
            <div
              aria-hidden="true"
              className="hero-deep-wash pointer-events-none absolute inset-0"
            />
          )}
          <div className="relative mx-auto max-w-6xl px-4 pt-8 pb-8 text-center md:pt-12 md:pb-10 lg:pt-14">
            <div className="lg:grid lg:grid-cols-[1.25fr_0.75fr] lg:items-center lg:gap-x-16 lg:gap-y-10 lg:text-start">
              <div className={`lg:col-start-1 lg:row-start-1 ${INK ?? ""}`}>
                {/* the lockup is already in the header just above; here the tagline alone opens the page */}
                <p className="eyebrow">{brand.tagline}</p>
                {/* whose platform this is, from the one brand source */}
                <p className="mt-2 text-sm font-semibold text-muted-foreground" data-brand-owner>
                  {brand.ownerLine}
                </p>
                <h1 className="mx-auto mt-4 max-w-4xl text-display font-bold lg:mx-0">
                  {c.h1a}
                  <br />
                  {c.h1b}
                </h1>
                <p className="mx-auto mt-4 max-w-2xl text-base leading-8 text-muted-foreground md:text-lg md:leading-9 lg:mx-0">
                  {c.lead}
                </p>
                {/* الفعل الأوّل كفالة طفلٍ من الدليل؛ والتجربة بابٌ ثانٍ ما دامت مفعّلة (src/config/platform.ts). */}
                {/* two buttons only: more acts competed for the first decision */}
                <div className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 lg:justify-start">
                  {/* the one primary act is sponsoring a real child; the trial stays a secondary door
                      (behind TRIAL_ENABLED through trialRoute, so trial removal drops it) */}
                  <Button
                    asChild
                    size="lg"
                    className={
                      HERO_DEEP ? "bg-ivory bg-none text-wine-ink hover:bg-ivory" : undefined
                    }
                  >
                    <Link to={SPONSOR_ENTRY} data-hero-action>
                      {c.sponsor}
                      <ArrowLeft className="size-4 ltr:-scale-x-100" />
                    </Link>
                  </Button>
                  {/* at most two acts (HERO_ACTIONS): the trial when it is on, else supporting now.
                      The hall keeps its own section further down the page. */}
                  {isTrial() || showTrialLink() ? (
                    <Button asChild size="lg" variant="outline" className={HERO_OUTLINE}>
                      <Link to={trialRoute("/try")} onClick={enterDemo} data-hero-action>
                        <FlaskConical className="size-4" aria-hidden="true" />
                        {c.tryIt}
                      </Link>
                    </Button>
                  ) : (
                    <Button asChild size="lg" variant="outline" className={HERO_OUTLINE}>
                      <Link to="/support" data-hero-action>
                        {c.supportNow}
                      </Link>
                    </Button>
                  )}
                  {/* who checks and how the gift arrives, kept right under the act it qualifies */}
                  <TrustLine
                    seal={!(isTrial() || showTrialLink())}
                    className="basis-full pt-1 lg:text-start"
                  />
                </div>
              </div>
              {/* العبور مرسوماً: الرحلة كلّها في خطٍّ واحد قبل أيّ قراءة؛ على الجوال يسبق البطاقة */}
              <CrossingStrip
                deep={HERO_DEEP}
                className={`mt-8 lg:col-span-2 lg:row-start-2 lg:mt-0 ${INK ?? ""}`}
              />
              {/* ownership is stated once (header lockup and the owner line above); the side card previews the journey as a labelled sample */}
              {/* below md the tab bar sits over the hero's foot: the card keeps a tab bar's height clear under it */}
              <SampleJourneyPreview className="mx-auto mt-8 w-full max-w-sm text-foreground lg:col-start-2 lg:row-start-1 lg:mx-0 lg:mt-0 lg:justify-self-end" />
            </div>

            {/* شريط الدليل: أرقامٌ حقيقية فقط — بيانات الندوة البحثية وأعداد المنصّة الحيّة. */}
            {/* a ledger line, not a card: two hairlines and large display numerals */}
            <div className={INK}>
              <section
                aria-labelledby="proof-heading"
                className="mt-14 w-full md:mt-20"
                data-proof-band
                data-home-proof
              >
                <h2 id="proof-heading" className="sr-only">
                  {c.proofH}
                </h2>
                {/* الرقمان عن مكاتب الندوة لا عن الأيتام: يقولها سطرٌ ظاهر فوقهما */}
                <p className="eyebrow mb-4" data-home-proof-caption>
                  {c.proofCaption}
                </p>
                <dl
                  className={
                    proof.length === 4
                      ? "grid grid-cols-2 border-y border-border md:grid-cols-4"
                      : "grid grid-cols-2 border-y border-border"
                  }
                >
                  {proof.map((item, i) => (
                    <div
                      key={item.label}
                      className={
                        "flex flex-col items-center gap-2 px-4 py-5 text-center md:py-6 " +
                        (i % 2 === 1 ? "border-s border-border " : "") +
                        (i >= 2 ? "border-t border-border md:border-t-0 " : "") +
                        (i === 2 && proof.length === 4 ? "md:border-s" : "")
                      }
                    >
                      <dt className="max-w-[14rem] text-sm leading-6 text-muted-foreground">
                        {item.label}
                      </dt>
                      {item.skeleton ? (
                        <dd className={PROOF_NUM}>
                          <span
                            aria-hidden="true"
                            data-home-skeleton
                            className="inline-block w-[2ch] animate-pulse rounded-lg bg-muted"
                          >
                            &nbsp;
                          </span>
                        </dd>
                      ) : (
                        <dd className={PROOF_NUM}>
                          <CountUp value={item.value} />
                        </dd>
                      )}
                    </div>
                  ))}
                </dl>
                {launching && (
                  <p
                    className="mx-auto mt-4 max-w-3xl text-center text-sm leading-6 text-foreground/80"
                    data-home-launching
                  >
                    {c.launchingNote}
                  </p>
                )}
                {/* المبالغ لكلّ عملةٍ على حدة (UX-07): سطرٌ هادئ تحت الشريط، ولا يُعرض إن تعذّرت الأعداد. */}
                {pending && (
                  <div
                    aria-hidden="true"
                    className="mx-auto mt-5 flex max-w-3xl justify-center text-sm"
                  >
                    <span className="inline-block w-64 max-w-full animate-pulse rounded bg-muted">
                      &nbsp;
                    </span>
                  </div>
                )}
                {money && (
                  <dl className="mx-auto mt-5 flex max-w-3xl flex-wrap items-baseline justify-center gap-x-8 gap-y-2 text-sm">
                    {money.map((m) => (
                      <div key={m.label} className="flex flex-wrap items-baseline gap-x-2">
                        <dt className="text-muted-foreground">{m.label}</dt>
                        <dd className="font-bold tabular-nums">{m.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <p
                  className="mx-auto mt-4 max-w-2xl text-caption leading-6 text-foreground/80"
                  data-home-proof-source
                >
                  {c.proofSource}
                </p>
              </section>
            </div>
          </div>
        </section>

        {/* هوية الندوة: شريط التزكية بعد البطل (docs/design/wamy-identity.ar.md) */}
        <OwnerEndorsementBand />

        {/* ثلاثة أسئلة ترشّح طفلاً: لمن لا يعرف من أين يبدأ (`/orphans/match`) */}
        <MatchInvite />

        {/* فهرس الصفحة: الأقسام كلّها باقية، وهذا طريقٌ مختصر إليها يلتصق تحت الرأس */}
        <SectionJump
          fixed
          label={c.jump.label}
          items={[
            { id: "tracks-heading", label: c.jump.tracks },
            { id: "custody-heading", label: c.jump.custody },
            { id: "impact-heading", label: c.jump.impact },
            { id: "map-heading", label: c.jump.map },
            { id: "close-heading", label: c.jump.close },
          ]}
        />

        {/* أطفالٌ ينتظرون: بطاقتان عامّتان حقيقيتان من الاقتراح نفسه (يحترم قبول الكفالة الجديدة)،
            في الوضع الحقيقي وحده؛ وحين لا ملفّ يقولها صراحةً لا بطاقةً نموذجية. */}
        {!isTrial() && (
          <section
            className="mx-auto max-w-3xl px-4 py-12"
            aria-label={c.readyTitle}
            data-home-ready
          >
            <SimilarReadyChildren
              orphanId={NO_CHILD}
              amount={0}
              limit={2}
              focusOnly
              title={c.readyTitle}
              lead={c.readyLead}
              empty={<p className="text-sm leading-7 text-pretty">{c.readyEmpty}</p>}
              failed={
                <p role="status" className="text-sm leading-7 text-pretty">
                  {c.readyFailed}
                </p>
              }
            />
            <Link
              to="/orphans"
              className="mt-3 inline-flex min-h-11 items-center text-sm font-bold text-primary underline-offset-4 hover:underline"
            >
              {c.readyAll}
            </Link>
          </section>
        )}

        {/* ── 2 · طرق العطاء: المسارات الثلاثة بأسمائها من config/giving-tracks، ثم ما يشتريه العطاء ── */}
        <section
          className="reveal-scroll mx-auto max-w-6xl px-4 py-20 md:py-28"
          aria-labelledby="tracks-heading"
        >
          <h2 id="tracks-heading" className="heading-section">
            {g.heading}
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-8 text-muted-foreground">{g.lead}</p>
          {/* three doors in one frame, parted by hairlines: equal weight, no card stack */}
          <div
            ref={doorsRef}
            data-inview={doorsIn}
            className="mt-10 grid divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-soft md:grid-cols-3 md:divide-x md:divide-y-0"
          >
            {GIVING_TRACKS.map((key, i) => {
              const door = TRACK_DOOR[key];
              const t = g.tracks[key];
              return (
                <Link
                  key={key}
                  {...(door.kind
                    ? { to: "/support" as const, search: { kind: door.kind } }
                    : { to: "/orphans" as const })}
                  className="group flex flex-col p-5 transition-colors duration-200 hover:bg-secondary/50 focus-visible:bg-secondary/50 focus-visible:outline-none md:p-9"
                >
                  <span
                    className="mo-reveal grid size-14 place-items-center rounded-2xl bg-secondary"
                    data-inview={doorsIn}
                    style={{ ["--i" as string]: i }}
                  >
                    <door.icon
                      className={`size-7 ${door.tone}`}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </span>
                  <h3 className="mt-4 text-xl font-bold">{t.name}</h3>
                  <p className="mt-2 flex-1 text-base leading-8 text-muted-foreground">
                    {t.promise}
                  </p>
                  <span className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-base font-bold text-primary">
                    {t.cta}
                    <ArrowLeft className="size-4 transition-transform duration-200 group-hover:-translate-x-1 ltr:-scale-x-100 ltr:group-hover:translate-x-1" />
                  </span>
                </Link>
              );
            })}
          </div>

          {/* ما يشتريه الكافل: البرامج — تحت الأبواب لأنها جواب «على ماذا يُصرَف؟» */}
          {data.programs.length > 0 && (
            <div className="mt-12 border-t border-border pt-10 md:mt-20 md:pt-14">
              <h3 id="programs-heading" className="heading-sub">
                {c.programsH}
              </h3>
              <p className="mt-3 max-w-2xl text-base leading-8 text-muted-foreground">
                {c.programsP}
              </p>

              <details className="group mt-6 border-y border-border" data-home-fold>
                <summary className={FOLD_SUMMARY}>
                  <span className="text-title font-semibold">
                    {c.eqLabel} {c.eqA} + {c.eqB}
                  </span>
                  <ChevronDown className={FOLD_CHEVRON} aria-hidden="true" />
                </summary>
                <div className="pb-8">
                  <figure className=" max-w-2xl border-s-2 border-primary/30 ps-6">
                    <blockquote className="text-base leading-9 font-bold md:text-lg">
                      {c.eqLabel} <span className="text-shore-need">{c.eqA}</span> +{" "}
                      <span className="text-shore-thrive">{c.eqB}</span>
                    </blockquote>
                    <figcaption className="mt-2 text-sm leading-7 text-muted-foreground">
                      {c.eqCaption}
                    </figcaption>
                  </figure>

                  <p className="mt-6 max-w-2xl text-sm leading-7 text-muted-foreground">
                    {c.programsP2[0]}
                    <strong>{c.programsP2[1]}</strong>
                    {c.programsP2[2]}
                    <strong>{c.programsP2[3]}</strong>
                    {c.programsP2[4]}
                  </p>
                </div>
              </details>
              <ul
                className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                aria-labelledby="programs-heading"
              >
                {data.programs.map((program) => {
                  // the catalog row holds Arabic only: a known slug reads its own language's copy,
                  // and an untranslated row keeps its Arabic marked as such
                  const t = programText.programs[program.slug];
                  const text = t ?? program;
                  const lang = t ? undefined : "ar";
                  return (
                    <li
                      key={program.id}
                      className={
                        program.kind === "qualification"
                          ? "flex flex-col rounded-2xl border border-shore-thrive/50 bg-card p-5 md:p-6"
                          : "flex flex-col rounded-2xl border border-border bg-card p-5 md:p-6"
                      }
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h4 className="font-bold" lang={lang}>
                          {undash(text.title)}
                        </h4>
                        {/* the category is a neutral hairline chip; only «بناء أهلية» keeps its green */}
                        <span
                          className={
                            program.kind === "qualification"
                              ? "shrink-0 rounded-full border border-shore-thrive/45 px-2.5 py-1 text-xs font-semibold text-shore-thrive"
                              : "shrink-0 rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground"
                          }
                        >
                          {program.kind === "qualification"
                            ? c.qualification
                            : (c.categories[program.category] ?? program.category)}
                        </span>
                      </div>
                      {text.summary && (
                        <p className="mt-2 text-sm leading-7 text-muted-foreground" lang={lang}>
                          {text.summary}
                        </p>
                      )}
                      <ul
                        className="mt-3 space-y-1.5 text-xs leading-6 text-muted-foreground"
                        lang={lang}
                      >
                        {text.deliverables.map((item) => (
                          <li key={item} className="flex gap-2">
                            <span
                              className="mt-2 size-1 shrink-0 rounded-full bg-bridge"
                              aria-hidden="true"
                            />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-4 border-t border-border/70 pt-3 text-sm font-bold text-primary">
                        {formatMoney(program.monthly_price, program.currency, locale)}
                        <span className="font-normal text-muted-foreground">{c.perMonth}</span>
                        {program.duration_months && (
                          <span className="font-normal text-muted-foreground">
                            {" "}
                            · {c.months(program.duration_months)}
                          </span>
                        )}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        {/* ── 3 · الثقة: سلسلة التوثيق، ثم ما يعنيه الملفّ وقيود الكرامة ── */}
        <section className="reveal-scroll border-y border-border/70 bg-secondary/30">
          <div className="mx-auto max-w-6xl px-4 py-20 md:py-24" aria-labelledby="custody-heading">
            <h2 id="custody-heading" className="heading-section">
              {c.custodyH}
            </h2>
            <p className="mt-4 max-w-2xl text-base leading-8 text-muted-foreground">{c.custodyP}</p>
            {/* a chain: one continuous hairline with a node at each link */}
            <ol ref={chainRef} className="mt-12 grid gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {CUSTODY.map((Icon, i) => (
                <li
                  key={i}
                  className="mo-reveal relative border-t border-border pe-8 pt-7"
                  data-inview={chainIn}
                  style={{ ["--i" as string]: i }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute -top-[5px] start-0 size-[9px] rounded-full bg-primary"
                  />
                  <span className="flex items-center gap-3">
                    <span className="numeral text-3xl text-primary">{c.ordinals[i]}</span>
                    <Icon
                      className="size-5 text-muted-foreground"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </span>
                  <h3 className="mt-4 text-lg font-bold">{c.custody[i]![0]}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">{c.custody[i]![1]}</p>
                </li>
              ))}
            </ol>

            <details className="group mt-14 border-y border-border md:mt-16" data-home-fold>
              <summary className={FOLD_SUMMARY}>
                <h3 className="heading-sub">{c.childH}</h3>
                <ChevronDown className={FOLD_CHEVRON} aria-hidden="true" />
              </summary>
              <div className="grid gap-12 pb-10 md:grid-cols-[1fr_0.85fr] md:gap-16">
                <div>
                  <div className="space-y-4 text-base leading-8 text-muted-foreground">
                    <p>{c.childP1}</p>
                    <p>{c.childP2}</p>
                  </div>
                  <Link
                    to="/organizations"
                    className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-primary underline decoration-primary/30 underline-offset-[6px] transition-colors hover:decoration-primary"
                  >
                    {c.partners}
                    <ArrowLeft className="size-4 ltr:-scale-x-100" aria-hidden="true" />
                  </Link>
                </div>

                <aside className="self-start rounded-2xl border border-border bg-card p-7 md:p-8">
                  <ScrollText
                    className="size-6 text-primary"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <h3 className="mt-5 text-lg font-bold">{c.dignityH}</h3>
                  <ul className="mt-4 divide-y divide-border text-sm leading-7 text-muted-foreground">
                    {c.dignity.map((line) => (
                      <li key={line} className="py-3 first:pt-0 last:pb-0">
                        {line}
                      </li>
                    ))}
                  </ul>
                </aside>
              </div>
            </details>
          </div>
        </section>

        {/* ── 4 · ما يعود إلى المانح: العبور الذي يموّله، ومراتبه هو من الدراية إلى العمران ── */}
        <section
          className="reveal-scroll mx-auto max-w-6xl px-4 py-20 md:py-24"
          aria-labelledby="impact-heading"
        >
          <h2 id="impact-heading" className="heading-section">
            {c.impactH}
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-8 text-muted-foreground">{c.impactP}</p>

          {/* one band parted by hairlines; the colour of each shore is its dot, the words stay ink */}
          <h3 className="heading-sub mt-12">{c.crossingH}</h3>
          <ol
            ref={crossRef}
            data-inview={crossIn}
            className="relative mt-5 grid divide-y divide-border border-b border-border pt-1 md:grid-cols-3 md:divide-x md:divide-y-0"
          >
            {/* خطّ العبور: لون شطّ الفقد يصير لون شطّ العمران، ويمتدّ مرّةً حين يُرى */}
            <li
              aria-hidden="true"
              className="crossing-bar absolute inset-x-0 top-0 h-1 rounded-full"
            />
            {CROSSING.map((stage, i) => (
              <li key={i} className="py-7 md:px-9 md:py-9 md:nth-2:ps-0 md:last:pe-0">
                <span className="flex items-center gap-2.5">
                  <span className={`size-2.5 rounded-full ${stage.dot}`} aria-hidden="true" />
                  <span className="text-lg font-bold">{c.crossing[i]![0]}</span>
                </span>
                <p className="mt-3 text-small leading-8 text-muted-foreground">
                  {c.crossing[i]![1]}
                </p>
              </li>
            ))}
          </ol>

          {/* القسم كلّه باقٍ، مطويّاً: عنوانه ظاهر ومن أراد القراءة فتحه، فتقصر الصفحة ولا يُحذف شيء */}
          <details className="group mt-12 border-y border-border md:mt-16" data-home-fold>
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              <h3 className="heading-sub">{c.ladderH}</h3>
              <ChevronDown
                className="size-5 shrink-0 text-muted-foreground transition-transform duration-(--dur-2) ease-(--ease-out) group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div className="pb-10">
              <p className="max-w-2xl text-base leading-8 text-muted-foreground">{c.ladderP}</p>
              {/* numbered columns on a hairline: the display numeral does the work the icon chips did */}
              <ol
                ref={ladderRef}
                className="mt-10 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4"
              >
                {AWARENESS_LADDER.map((step, i) => (
                  <li
                    key={i}
                    className="mo-reveal border-t border-border pt-6"
                    data-inview={ladderIn}
                    style={{ ["--i" as string]: i }}
                  >
                    <span className="numeral block text-5xl text-primary/30" aria-hidden="true">
                      {c.ordinals[i]}
                    </span>
                    <p className="mt-6 flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                      <span className={`size-2 rounded-full ${step.dot}`} aria-hidden="true" />
                      {c.ladder[i]![0]}
                    </p>
                    <h4 className="mt-1.5 text-lg font-bold">{c.ladder[i]![1]}</h4>
                    <p className="mt-2 text-sm leading-7 text-muted-foreground">
                      {c.ladder[i]![2]}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </details>
        </section>

        {/* ── دعوة القاعة: لوحةٌ بالألوان ولقطةٌ ثابتة من القاعة ترسمها home.css (لا المشهد نفسه)؛ القاعة تُحمَّل عند الدخول ── */}
        <section aria-labelledby="hall-invite" className="border-t border-border/70">
          <div className="mx-auto max-w-6xl px-4 py-14">
            <div className="hall-invite relative overflow-hidden rounded-[2rem] bg-primary px-6 py-12 text-primary-foreground shadow-soft sm:px-12">
              <div
                aria-hidden="true"
                className="hall-invite-arches pointer-events-none absolute inset-0"
              />
              <div className="relative max-w-2xl">
                <p className="text-sm font-bold tracking-wide text-bridge-bright">
                  {c.hallEyebrow}
                </p>
                <h2
                  id="hall-invite"
                  className="mt-3 font-serif text-3xl leading-[1.35] font-bold sm:text-4xl"
                >
                  {c.hallH}
                </h2>
                <p className="mt-4 text-base leading-8 opacity-90">{c.hallP}</p>
                <div className="mt-7 flex flex-wrap items-center gap-4">
                  <a
                    href={hallEntryHref()}
                    data-to-hall
                    className="inline-flex min-h-12 items-center gap-2 rounded-full bg-background px-7 text-base font-bold text-primary shadow-soft transition-transform active:scale-[0.97]"
                  >
                    <Box className="size-5" aria-hidden="true" />
                    {c.hallCta}
                  </a>
                  <span className="text-sm opacity-75">
                    {TRIAL_ENABLED ? c.hallNote : c.hallNoteLive}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── 5 · أين: الخريطة، «الشبكة» افتراضياً ── */}
        <section
          id="map"
          aria-labelledby="map-heading"
          className="scroll-mt-16 border-t border-border/70"
        >
          <div className="mx-auto max-w-6xl px-4 pt-20 pb-6 md:pt-24">
            <h2 id="map-heading" className="heading-section">
              {c.mapH}
            </h2>
            <p className="mt-4 max-w-2xl text-base leading-8 text-muted-foreground">{c.mapP}</p>
          </div>
          {/* أعداد المنصّة من مصدر الجغرافيا الواحد (geo_stats): هيكلٌ أثناء التحميل و«غير متاحة» عند التعذّر. */}
          <LazyWorldMap
            eager={Boolean(sp.c)}
            stats={stats}
            selection={selection}
            onSelect={onSelect}
            layer={sp.layer ?? HOME_LAYER}
            onLayer={onLayer}
            demo={demo}
            status={status}
            showUnconfirmed={isAdmin}
            supportable={HOME_SUPPORTABLE}
            listFirstOnPhone
            action={(ctx) => <MapActions ctx={ctx} />}
            className="h-[min(78dvh,760px)] min-h-[30rem]"
          />
        </section>

        {/* ── 6 · الختام: الحديث الذي منه الاسم — مرّةً واحدة في الصفحة — وفعلٌ واحد ── */}
        <section
          className="reveal-scroll border-t border-border/70"
          aria-labelledby="close-heading"
        >
          <div className="mx-auto max-w-5xl px-4 py-20 text-center md:py-28">
            <DrawnMark />
            <h2
              id="close-heading"
              className="eyebrow mt-7 after:h-px after:w-8 after:flex-none after:bg-bridge"
            >
              {c.closeH}
            </h2>
            {/* «هكذا» اسم إشارة إلى حركة يد؛ حذفُها يترك اللفظ بلا مشارٍ إليه. */}
            <blockquote className="mt-7">
              {/* النصّ النبوي بلفظه العربي دائماً، ومعناه بالإنجليزية تحته. */}
              <p
                className="font-quran text-[1.75rem] leading-[1.9] text-balance text-foreground md:text-[2.25rem] md:leading-[1.8]"
                lang="ar"
                dir="rtl"
              >
                «أنا وكافلُ اليتيمِ في الجنّةِ هكذا» وقال بإصبعَيه السبّابةِ والوسطى.
              </p>
              {c.hadithMeaning && (
                <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-muted-foreground">
                  {c.hadithMeaning}
                </p>
              )}
              <cite className="mt-4 block text-xs text-muted-foreground not-italic">
                {c.hadithSource}
              </cite>
            </blockquote>
            <span aria-hidden="true" className="rule-champagne mx-auto mt-10 block w-40" />
            {/* فعلٌ واحد، بحسب وضع المنصّة: التجربة قبل الاعتماد، والدليل بعده. */}
            <div className="mt-10">
              {/* the page's one primary act stays sponsoring a real child; here it repeats as a
                  quiet outline, and the trial remains the secondary door behind TRIAL_ENABLED */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button asChild size="lg" variant="outline">
                  <Link to="/orphans">
                    {c.startReal}
                    <ArrowLeft className="size-4 ltr:-scale-x-100" />
                  </Link>
                </Button>
                {TRIAL_ENABLED && (
                  <Button
                    asChild
                    size="lg"
                    variant="ghost"
                    className="h-auto min-h-11 whitespace-normal py-2 text-center"
                  >
                    <Link to={trialRoute("/try")}>
                      <FlaskConical className="size-4" aria-hidden="true" />
                      {c.tryIt}
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <MobileSponsorCta />
      <SiteFooter hadith={false} />
    </div>
  );
}

/** علامة المنتج فوق الحديث الذي منه اسمها: حلقتها ترسم نفسها مرّةً حين تُرى (‎.mo-draw). */
function DrawnMark() {
  const [ref, inView] = useInView<HTMLSpanElement>();
  return (
    <span ref={ref} className="mx-auto block size-16 md:size-20">
      <KahataynMark draw={inView} />
    </span>
  );
}

/** المبلغ لكلّ عملةٍ على حدة (UX-07)؛ وبلا تقسيمٍ بالعملة لا يُعرض شيء — لا رقمٌ بعملةٍ مفترضة. */
function moneyLine(
  stats: PlatformStats | null,
  key: "monthlyFunded" | "monthlyNeed",
  locale: string,
) {
  if (!stats || stats.byCurrency.length === 0) return null;
  return formatMoneyTotals(
    stats.byCurrency.map((r) => ({ currency: r.currency, amount: r[key] })),
    stats.byCurrency[0]!.currency,
    locale,
  );
}
