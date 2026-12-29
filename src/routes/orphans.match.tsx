import { createFileRoute } from "@tanstack/react-router";

import { ChildMatcher } from "@/components/match/ChildMatcher";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { brandFor, pageTitle } from "@/config/brand";
import { parseMatchSearch } from "@/lib/child-match";
import { copyOf, defineCopy } from "@/lib/locale";

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/orphans.match.head", {
  ar: {
    title: "ثلاثة أسئلة ترشّح لك طفلاً",
  },
  en: {
    title: "Three questions that suggest a child",
  },
});

/**
 * «ثلاثة أسئلة ترشّح طفلاً»: البلد، فالعمر، فنوع الدعم، ثم بطاقة طفلٍ واحد من الدليل العامّ.
 * الإجابات في الرابط وحده (`src/lib/child-match.ts`)، ولا يُحفظ عن الزائر شيء.
 */
export const Route = createFileRoute("/orphans/match")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    const title = pageTitle(copyOf(COPY_HEAD, l).title, true, l);
    const description = brandFor(l).description;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
      ],
    };
  },
  validateSearch: parseMatchSearch,
  component: MatchPage,
});

function MatchPage() {
  const search = Route.useSearch();
  return (
    <div className="min-h-dvh bg-background">
      <SiteHeader />
      <main id="main" tabIndex={-1} className="outline-none">
        <ChildMatcher search={search} />
      </main>
      <SiteFooter />
    </div>
  );
}
