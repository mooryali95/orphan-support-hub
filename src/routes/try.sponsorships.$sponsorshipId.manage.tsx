import { createFileRoute, notFound } from "@tanstack/react-router";

import { ManageSponsorship } from "@/components/sponsorship/ManageSponsorship";
import { SampleBadge } from "@/components/impact/SupportImpactParts";
import { pageTitle } from "@/config/brand";
import { isTrySponsorshipId } from "@/lib/try-ids";
import { copyOf, defineCopy, useCopy } from "@/lib/locale";

/**
 * «إدارة الكفالة» في التجربة: الشاشة الحقيقية نفسها (`ManageSponsorship`) على كفالات الجلسة.
 * الإيقاف والاستئناف والمبلغ والإنهاء تُحاكى بقواعد المنصّة (`try-sponsor-center`)، ولا
 * يُحصَّل شيءٌ ولا يُلغى شيءٌ حقيقي.
 */
export const Route = createFileRoute("/try/sponsorships/$sponsorshipId/manage")({
  // نسخ المنفذ تُسجَّل في `beforeLoad` لـ`/try`؛ وهذا احتياطٌ لرابطٍ يُفتح مباشرةً.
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
  component: TryManagePage,
});

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/try.sponsorships.manage.head", {
  ar: {
    pageTitle: "إدارة الكفالة · جرّب المنصّة",
  },
  en: {
    pageTitle: "Manage sponsorship · Try the platform",
  },
});

const COPY = defineCopy("routes/try.sponsorships.manage", {
  ar: {
    ...COPY_HEAD.ar,
    title: "إدارة الكفالة",
    lead: "إيقافٌ مؤقّت، أو استئناف، أو مبلغٌ جديد، أو إنهاء، بتأكيدٍ واضحٍ لكلّ خطوة. في التجربة يُحاكى كلّ ذلك في متصفّحك وحده.",
  },
  en: {
    ...COPY_HEAD.en,
    title: "Manage sponsorship",
    lead: "Pause, resume, a new amount, or end it, with a clear confirmation for each step. In the trial, all of it is simulated in your browser only.",
  },
});

function TryManagePage() {
  const { sponsorshipId } = Route.useParams();
  const c = useCopy(COPY);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-h1 font-bold">{c.title}</h1>
        <SampleBadge />
      </div>
      <p className="mt-2 max-w-prose text-base leading-8 text-muted-foreground">{c.lead}</p>
      <div className="mt-8">
        <ManageSponsorship sponsorshipId={sponsorshipId} />
      </div>
    </>
  );
}
