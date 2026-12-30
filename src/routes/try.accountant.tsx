import { createFileRoute } from "@tanstack/react-router";

import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy } from "@/lib/locale";

// المكوّن في try.accountant.lazy.tsx: يُحمَّل حين تُفتح الصفحة وحدها.
/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const TITLE_HEAD = defineCopy("routes/try.accountant.title.head", {
  ar: {
    title: "المحاسب: عرض تفاعلي",
  },
  en: {
    title: "Accountant: interactive demo",
  },
});

export const Route = createFileRoute("/try/accountant")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(TITLE_HEAD, l).title, true, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
});
