import { createFileRoute } from "@tanstack/react-router";

import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy } from "@/lib/locale";

// المكوّن في try.country.lazy.tsx: يُحمَّل حين تُفتح الصفحة وحدها.
/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const TITLE_HEAD = defineCopy("routes/try.country.title.head", {
  ar: {
    title: "فريق الدولة: عرض تفاعلي",
  },
  en: {
    title: "Country team: interactive demo",
  },
});

const TITLE = defineCopy("routes/try.country.title", {
  ar: {
    ...TITLE_HEAD.ar,
  },
  en: {
    ...TITLE_HEAD.en,
  },
});

export const Route = createFileRoute("/try/country")({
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
