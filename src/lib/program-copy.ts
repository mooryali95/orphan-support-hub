import { defineCopy } from "@/lib/locale";

type ProgramText = { title: string; summary: string; deliverables: string[] };

/**
 * نصوص البرامج المعروفة بكلّ لغة، بمفتاح `slug`. القاعدة تحفظ العربية وحدها، فالواجهة الإنجليزية
 * تقرأ ترجمتها من هنا؛ وبرنامجٌ لا ترجمة له يبقى بعربيّته مع `lang="ar"` فلا يُقرأ خطأً.
 */
export const PROGRAM_COPY = defineCopy("lib/program-copy", {
  ar: {
    programs: {
      "basic-education-support": {
        title: "الدعم الدراسي الأساسي",
        summary: "متابعة دراسية أسبوعية ومواد تعليمية ورسوم مدرسية.",
        deliverables: ["حصّتان أسبوعياً مع معلّم متابع", "كتب ومستلزمات الفصل", "تقرير تحصيل شهري"],
      },
      "digital-skills": {
        title: "مهارات رقمية",
        summary: "مسار تدريبي في الحاسوب والإنترنت الآمن ومهارات المستقبل.",
        deliverables: ["منهج مسجّل ومباشر", "جلسة تطبيقية أسبوعية", "شهادة إتمام"],
      },
      "vocational-track": {
        title: "تأهيل مهني",
        summary: "تدريب على حرفة تُدرّ دخلاً، للفئة العمرية الأكبر.",
        deliverables: [
          "تدريب عملي لدى منشأة شريكة",
          "عدّة العمل الأساسية",
          "متابعة توظيف بعد التخرّج",
        ],
      },
      "psychosocial-care": {
        title: "دعم نفسي واجتماعي",
        summary: "جلسات إرشادية منتظمة لمعالجة أثر الفقد.",
        deliverables: ["جلستان شهرياً مع مختصّ", "متابعة مع الأسرة", "تقرير حالة ربع سنوي"],
      },
      "health-followup": {
        title: "المتابعة الصحّية",
        summary: "فحوص دورية وعلاج وتغطية دوائية.",
        deliverables: [
          "فحص دوري كل ثلاثة أشهر",
          "تغطية الأدوية الأساسية",
          "تحويل للتخصّص عند الحاجة",
        ],
      },
      "daily-essentials": {
        title: "الاحتياج المعيشي",
        summary: "غذاء وملبس ومستلزمات شهرية مُدارة عبر الجهة الميدانية.",
        deliverables: ["سلّة غذائية شهرية", "كسوة فصلية", "إيصالات صرف موثّقة"],
      },
      "ahliyyah-foundational": {
        title: "بناء الأهلية: المستوى التأسيسي",
        summary: "ستّ ورش يتعلّم فيها الطفل أن يخطّط وينجز بنفسه.",
        deliverables: [
          "عملٌ ينجزه الطفل في كلّ ورشة",
          "مبادرةٌ نافعة ينفّذها في محيطه",
          "قياسٌ قبل البرنامج وبعده",
          "تقريرٌ ختامي يوقّعه المشرف",
        ],
      },
    } as Record<string, ProgramText>,
  },
  en: {
    programs: {
      "basic-education-support": {
        title: "Basic school support",
        summary: "Weekly study follow-up, learning materials and school fees.",
        deliverables: [
          "Two weekly sessions with a follow-up teacher",
          "Books and classroom supplies",
          "A monthly progress report",
        ],
      },
      "digital-skills": {
        title: "Digital skills",
        summary: "A training track in computing, safe internet use and skills for the future.",
        deliverables: [
          "Recorded and live lessons",
          "A weekly practical session",
          "A completion certificate",
        ],
      },
      "vocational-track": {
        title: "Vocational training",
        summary: "Training in a trade that earns an income, for older children.",
        deliverables: [
          "Hands-on training with a partner business",
          "A basic set of work tools",
          "Job follow-up after graduation",
        ],
      },
      "psychosocial-care": {
        title: "Psychosocial support",
        summary: "Regular counselling sessions to address the effects of loss.",
        deliverables: [
          "Two sessions a month with a specialist",
          "Follow-up with the family",
          "A quarterly case report",
        ],
      },
      "health-followup": {
        title: "Health follow-up",
        summary: "Regular check-ups, treatment and medicine cover.",
        deliverables: [
          "A check-up every three months",
          "Cover for essential medicines",
          "Referral to a specialist when needed",
        ],
      },
      "daily-essentials": {
        title: "Daily essentials",
        summary: "Food, clothing and monthly supplies managed through the field organisation.",
        deliverables: [
          "A monthly food basket",
          "Seasonal clothing",
          "Documented spending receipts",
        ],
      },
      "ahliyyah-foundational": {
        title: "Building capability: foundation level",
        summary: "Six workshops where the child learns to plan and carry work through.",
        deliverables: [
          "A piece of work finished in each workshop",
          "A useful initiative carried out nearby",
          "A measure before the program and after it",
          "A closing report signed by the supervisor",
        ],
      },
    } as Record<string, ProgramText>,
  },
});
