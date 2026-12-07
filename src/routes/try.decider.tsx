import { createFileRoute } from "@tanstack/react-router";

import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy } from "@/lib/locale";

// المكوّن في try.decider.lazy.tsx: يُحمَّل حين تُفتح الصفحة وحدها.
/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const TITLE_HEAD = defineCopy("routes/try.decider.title.head", {
  ar: {
    title: "صاحب القرار: عرض تفاعلي",
  },
  en: {
    title: "Decision-maker: interactive demo",
  },
});

const TITLE = defineCopy("routes/try.decider.title", {
  ar: {
    ...TITLE_HEAD.ar,
  },
  en: {
    ...TITLE_HEAD.en,
  },
});

export const Route = createFileRoute("/try/decider")({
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
