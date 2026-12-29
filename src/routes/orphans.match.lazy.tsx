import { createLazyFileRoute } from "@tanstack/react-router";

import { ChildMatcher } from "@/components/match/ChildMatcher";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const Route = createLazyFileRoute("/orphans/match")({ component: MatchPage });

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
