import { defineCopy } from "@/lib/locale";

/** Copy that light modules need, apart from TRY_SETTINGS_COPY (page budget). */
export const TRY_SETTINGS_PANEL_COPY = defineCopy("components/try/TryAdminSettings.panel", {
  ar: {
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
