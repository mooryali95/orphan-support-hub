import { createFileRoute } from "@tanstack/react-router";

import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy } from "@/lib/locale";

// المكوّن في try.office.lazy.tsx: يُحمَّل حين تُفتح الصفحة وحدها.
export const TITLE = defineCopy("routes/try.office.title", {
  ar: { title: "المكتب الميداني: عرض تفاعلي" },
  en: { title: "Field office: interactive demo" },
});

export const Route = createFileRoute("/try/office")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(TITLE, l).title, true, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
});
