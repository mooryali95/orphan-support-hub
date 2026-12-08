import { defineCopy } from "@/lib/locale";

/** نصوص «الإعدادات» في عرض الإدارة: يقرؤها رأس الصفحة دون أن يحمّل اللوحة نفسها. */
export type SettingsKey = "country_sources" | "languages" | "integrations" | "health" | "golive";

export const TRY_SETTINGS_COPY = defineCopy("components/try/TryAdminSettings", {
  ar: {
    labels: {
      country_sources: "مصادر الدول",
      languages: "اللغات",
      integrations: "التكاملات",
      health: "صحة النظام",
      golive: "جاهزية الإطلاق",
    } satisfies Record<SettingsKey, string>,
    simulated: "محاكاة",
    readOnly: "للقراءة وحدها في العرض.",
    sourcesLead: "منصّة مكتبٍ لكل دولة، وحالتها، وما بقي من خطوات ربطها.",
    status: { onboarding: "قيد الإعداد", trial: "تجريبية", active: "مفعّلة", paused: "موقوفة" },
    steps: (done: number, all: number) => `${done} من ${all} خطوات`,
    mirrored: (n: number) => `${n} ملفّاً منسوخاً`,
    localesLead: "لغات الدول المقترحة، وما رُوجع منها وما نُشر.",
    live: "منشورة",
    draft: "مسودّة",
    counts: (r: number, p: number) => `${r} مراجَعة · ${p} منشورة`,
    empty: "لا عناصر في العيّنة.",
    emptyNext: "افتح «اليوم» لتجرّب الحسم.",
    cards: {
      integrations: "مفاتيح المنصّات ومن يستعملها تظهر هنا في المنصّة الحقيقية.",
      health: "حالة الخدمات والمهامّ المجدولة تظهر هنا في المنصّة الحقيقية.",
      golive: "قائمة ما يلزم قبل الإطلاق تظهر هنا في المنصّة الحقيقية.",
    },
    noStatus: "لا حالة حيّة في العرض.",
  },
  en: {
    labels: {
      country_sources: "Country sources",
      languages: "Languages",
      integrations: "Integrations",
      health: "System health",
      golive: "Go-live readiness",
    } satisfies Record<SettingsKey, string>,
    simulated: "Simulated",
    readOnly: "Read only in the demo.",
    sourcesLead: "One office platform per country, its status and the linking steps left.",
    status: { onboarding: "Onboarding", trial: "Trial", active: "Active", paused: "Paused" },
    steps: (done: number, all: number) => `${done} of ${all} steps`,
    mirrored: (n: number) => `${n} files mirrored`,
    localesLead: "Languages proposed by the countries, and how much is reviewed and published.",
    live: "Published",
    draft: "Draft",
    counts: (r: number, p: number) => `${r} reviewed · ${p} published`,
    empty: "No items in the sample.",
    emptyNext: "Open Today to try settling.",
    cards: {
      integrations: "Platform keys and who uses them appear here in the live platform.",
      health: "Service status and scheduled jobs appear here in the live platform.",
      golive: "The checklist before launch appears here in the live platform.",
    },
    noStatus: "No live status in the demo.",
  },
});
