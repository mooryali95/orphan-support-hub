import { defineCopy } from "@/lib/locale";
import type { ViewMode } from "@/lib/view-mode";

/** Mode names without the dropdown, so the supporter gate does not pull the menu in. */
export const MODE_COPY = defineCopy("components/ModeSwitcher", {
  ar: {
    label: "وضع العرض",
    switch: "تبديل الوضع",
    hint: "كلّ وضعٍ يعرض أبواب دوره وحده.",
    modes: {
      admin: "الإدارة",
      protection: "مسؤول الحماية",
      accountant: "المحاسب",
      supporter: "داعم",
      org: "جهة ميدانية",
      guardian: "وليّ",
      supervisor: "مشرف",
      country: "فريق الدولة",
      office: "مكتب",
      donor: "جهة مانحة",
      translator: "مراجع ترجمة",
    } satisfies Record<ViewMode, string>,
  },
  en: {
    label: "View mode",
    switch: "Switch mode",
    hint: "Each mode shows its own role's pages only.",
    modes: {
      admin: "Administration",
      protection: "Safeguarding officer",
      accountant: "Accountant",
      supporter: "Supporter",
      org: "Field organization",
      guardian: "Guardian",
      supervisor: "Supervisor",
      country: "Country team",
      office: "Office",
      donor: "Donor entity",
      translator: "Translation reviewer",
    } satisfies Record<ViewMode, string>,
  },
});
