import { createFileRoute } from "@tanstack/react-router";

import { pageTitle } from "@/config/brand";
import { parseMatchSearch } from "@/lib/child-match-search";

/**
 * «ثلاثة أسئلة ترشّح طفلاً»: البلد، فالعمر، فنوع الدعم، ثم بطاقة طفلٍ واحد من الدليل العامّ.
 * الإجابات في الرابط وحده (`src/lib/child-match.ts`)، ولا يُحفظ عن الزائر شيء.
 *
 * المكوّن في orphans.match.lazy.tsx: يُحمَّل عند فتح الصفحة وحدها. العنوان وحده هنا، بلا وحدة
 * اللغة، فلا تثقل حزمة الدخول المشتركة (ميزانية الصفحات).
 */
export const Route = createFileRoute("/orphans/match")({
  validateSearch: parseMatchSearch,
  head: ({ match }) => {
    const en = match.context.locale === "en";
    const title = pageTitle(
      en ? "Three questions that suggest a child" : "ثلاثة أسئلة ترشّح لك طفلاً",
      true,
      en ? "en" : "ar",
    );
    return { meta: [{ title }, { property: "og:title", content: title }] };
  },
});
