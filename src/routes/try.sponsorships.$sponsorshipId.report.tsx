import { createFileRoute, notFound } from "@tanstack/react-router";

import { SponsorshipReport } from "@/components/sponsorship/SponsorshipReport";
import { pageTitle } from "@/config/brand";
import { isTrySponsorshipId } from "@/lib/try-ids";
import { copyOf, defineCopy } from "@/lib/locale";

/**
 * «تقرير الكفالة» في التجربة: الشاشة الحقيقية نفسها على سجلّ الجلسة النموذجي
 * (`sponsor.ledger` من `try-sponsor-center`)، بعلامة «بيانات نموذجية» وعلامةٍ مائية.
 */
export const Route = createFileRoute("/try/sponsorships/$sponsorshipId/report")({
  // صريحٌ لا استيرادٌ مجرّد: الحزمة معلنة بلا آثار جانبية.
  loader: ({ params }) => {
    if (!isTrySponsorshipId(params.sponsorshipId)) throw notFound();
    return import("@/lib/try-sponsor-center").then((m) => {
      m.registerSponsorCenterDemos();
      return null;
    });
  },
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(COPY_HEAD, l).pageTitle, false, l) },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: TryReportPage,
});

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/try.sponsorships.report.head", {
  ar: {
    pageTitle: "تقرير الكفالة · جرّب المنصّة",
  },
  en: {
    pageTitle: "Sponsorship report · Try the platform",
  },
});

const COPY = defineCopy("routes/try.sponsorships.report", {
  ar: {
    ...COPY_HEAD.ar,
  },
  en: {
    ...COPY_HEAD.en,
  },
});

function TryReportPage() {
  const { sponsorshipId } = Route.useParams();
  return <SponsorshipReport sponsorshipId={sponsorshipId} />;
}
