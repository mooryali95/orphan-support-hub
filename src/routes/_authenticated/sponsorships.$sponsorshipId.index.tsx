import { createFileRoute } from "@tanstack/react-router";

import { DashboardShell } from "@/components/DashboardShell";
import { SponsorshipChildPage } from "@/components/sponsorship/SponsorshipChildPage";
import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy, useCopy } from "@/lib/locale";

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/_authenticated/sponsorships.index.head", {
  ar: {
    title: "كفالتي",
  },
  en: {
    title: "My sponsorship",
  },
});

const COPY = defineCopy("routes/_authenticated/sponsorships.index", {
  ar: {
    ...COPY_HEAD.ar,
  },
  en: {
    ...COPY_HEAD.en,
  },
});

export const Route = createFileRoute("/_authenticated/sponsorships/$sponsorshipId/")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(COPY_HEAD, l).title, false, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: SponsorshipPage,
});

/** صفحة الطفل للكافل: المكوّن نفسه تعرضه التجربة على كفالات الجلسة (`/try/sponsorships/…`). */
function SponsorshipPage() {
  const { sponsorshipId } = Route.useParams();
  const c = useCopy(COPY);
  return (
    <DashboardShell title={c.title}>
      <SponsorshipChildPage sponsorshipId={sponsorshipId} />
    </DashboardShell>
  );
}
