import { defineCopy } from "@/lib/locale";

/** نصوص «الإعدادات» في عرض الإدارة: يقرؤها رأس الصفحة دون أن يحمّل اللوحة نفسها، ونصوص اللوحة في `TryAdminSettings.panel.copy.ts`. */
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
  },
  en: {
    labels: {
      country_sources: "Country sources",
      languages: "Languages",
      integrations: "Integrations",
      health: "System health",
      golive: "Go-live readiness",
    } satisfies Record<SettingsKey, string>,
  },
});
