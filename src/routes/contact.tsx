import { createFileRoute } from "@tanstack/react-router";
import { pageTitle } from "@/config/brand";

// المكوّن في contact.lazy.tsx: النموذج وcaptcha يُحمَّلان عند فتح الصفحة وحدها.
// العنوان وحده هنا، بلا وحدة اللغة، فالصفحة في حزمة الدخول المشتركة وميزانيتها 388KB.
export const Route = createFileRoute("/contact")({
  /** من شاشةٍ تذكر مالاً: الموضوع «دفع»، ورقم الإيصال في العنوان */
  validateSearch: (raw: Record<string, unknown>): { about?: "payment"; ref?: string } => {
    const ref = raw["ref"];
    return {
      ...(raw["about"] === "payment" ? { about: "payment" as const } : {}),
      ...(typeof ref === "string" && /^[A-Za-z0-9-]{4,40}$/.test(ref) ? { ref } : {}),
    };
  },
  head: ({ match }) => {
    const en = match.context.locale === "en";
    return {
      meta: [{ title: pageTitle(en ? "Contact us" : "تواصل معنا", true, en ? "en" : "ar") }],
    };
  },
});
