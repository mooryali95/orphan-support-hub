import { createFileRoute, notFound } from "@tanstack/react-router";

import { SampleBadge } from "@/components/impact/SupportImpactParts";
import { TransferInstructions } from "@/components/sponsorship/TransferInstructions";
import { pageTitle } from "@/config/brand";
import { isTrySponsorshipId } from "@/lib/try-ids";
import { copyOf, defineCopy, useCopy } from "@/lib/locale";

/**
 * «تعليمات التحويل» في التجربة: الشاشة الحقيقية نفسها على كفالات الجلسة النموذجية
 * (`sponsor.manage.list` من `try-sponsor-center`). لا تُسوّى فيها دفعةٌ ولا تُفعَّل كفالة.
 */
export const Route = createFileRoute("/try/sponsorships/$sponsorshipId/transfer")({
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
  component: TryTransferPage,
});

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/try.sponsorships.transfer.head", {
  ar: {
    pageTitle: "تعليمات التحويل · جرّب المنصّة",
  },
  en: {
    pageTitle: "Transfer instructions · Try the platform",
  },
});

const COPY = defineCopy("routes/try.sponsorships.transfer", {
  ar: {
    ...COPY_HEAD.ar,
    title: "تعليمات التحويل البنكي",
    lead: "هكذا يرى الكافل خطوات التحويل البنكي حين يكون الدفع يدوياً. كلّها هنا محاكاة.",
  },
  en: {
    ...COPY_HEAD.en,
    title: "Bank transfer instructions",
    lead: "This is how a sponsor sees the bank transfer steps when payment is manual. Everything here is simulated.",
  },
});

function TryTransferPage() {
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
        <TransferInstructions sponsorshipId={sponsorshipId} />
      </div>
    </>
  );
}
