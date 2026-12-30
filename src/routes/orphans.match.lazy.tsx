import { createLazyFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";

import { ChildMatcher } from "@/components/match/ChildMatcher";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { parseMatchSearch } from "@/lib/child-match-search";

export const Route = createLazyFileRoute("/orphans/match")({ component: MatchPage });

function MatchPage() {
  // ما في الرابط يُفحص هنا: لا يصل المكوّنَ إلا بلدٌ وعمرٌ ونوعُ دعمٍ ورقمٌ صحيحة
  const raw = Route.useSearch();
  const search = useMemo(() => parseMatchSearch(raw), [raw]);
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
