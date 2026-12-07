import { createFileRoute } from "@tanstack/react-router";

import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy } from "@/lib/locale";

// المكوّن في try.cycle.lazy.tsx: يُحمَّل حين تُفتح الصفحة وحدها، فلا يثقل حزمة بقية الصفحات.
/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const TITLE_HEAD = defineCopy("routes/try.cycle.title.head", {
  ar: {
    title: "الدورة الكاملة",
  },
  en: {
    title: "The full cycle",
  },
});

const TITLE = defineCopy("routes/try.cycle.title", {
  ar: {
    ...TITLE_HEAD.ar,
  },
  en: {
    ...TITLE_HEAD.en,
  },
});

export const Route = createFileRoute("/try/cycle")({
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
