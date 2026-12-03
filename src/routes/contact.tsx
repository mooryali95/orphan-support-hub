import { createFileRoute } from "@tanstack/react-router";
import { pageTitle } from "@/config/brand";

// المكوّن في contact.lazy.tsx: النموذج وcaptcha يُحمَّلان عند فتح الصفحة وحدها.
// العنوان وحده هنا، بلا وحدة اللغة، فالصفحة في حزمة الدخول المشتركة وميزانيتها 388KB.
export const Route = createFileRoute("/contact")({
  head: ({ match }) => {
    const en = match.context.locale === "en";
    return {
      meta: [{ title: pageTitle(en ? "Contact us" : "تواصل معنا", true, en ? "en" : "ar") }],
    };
  },
});
