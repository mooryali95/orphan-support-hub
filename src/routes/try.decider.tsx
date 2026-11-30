import { createFileRoute } from "@tanstack/react-router";

import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy } from "@/lib/locale";

// المكوّن في try.decider.lazy.tsx: يُحمَّل حين تُفتح الصفحة وحدها.
const TITLE = defineCopy("routes/try.decider.title", {
  ar: { title: "صاحب القرار: عرض تفاعلي" },
  en: { title: "Decision-maker: interactive demo" },
});

export const Route = createFileRoute("/try/decider")({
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
