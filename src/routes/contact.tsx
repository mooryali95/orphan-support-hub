import { createFileRoute } from "@tanstack/react-router";
import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy } from "@/lib/locale";

const HEAD = defineCopy("routes/contact", {
  ar: {
    section: "تواصل معنا",
    description: "أرسل سؤالك أو بلاغك إلى فريق المنصّة، ويصلك الرد بالبريد.",
  },
  en: {
    section: "Contact us",
    description:
      "Send your question or report to the platform team, and the reply reaches you by email.",
  },
});

// المكوّن في contact.lazy.tsx: النموذج وcaptcha يُحمَّلان عند فتح الصفحة وحدها.
export const Route = createFileRoute("/contact")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    const c = copyOf(HEAD, l);
    const title = pageTitle(c.section, true, l);
    return {
      meta: [
        { title },
        { name: "description", content: c.description },
        { property: "og:title", content: title },
        { property: "og:description", content: c.description },
      ],
    };
  },
});
