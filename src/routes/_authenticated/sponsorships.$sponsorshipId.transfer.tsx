import { createFileRoute } from "@tanstack/react-router";

import { DashboardShell } from "@/components/DashboardShell";
import { TransferInstructions } from "@/components/sponsorship/TransferInstructions";
import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy, useCopy } from "@/lib/locale";

/**
 * تعليمات التحويل البنكي.
 *
 * مزوّد الدفع اليدوي يحوّل الكافل إلى هنا، فبغياب هذه الصفحة يقع على
 * 404 وتبقى كفالته معلّقة بلا طريق للدفع.
 */
/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/sponsorships.transfer.head", {
  ar: {
    pageTitle: "تعليمات التحويل",
    description: "أكمل كفالتك بتحويل بنكي، وتُفعَّل فور تأكيد الإدارة استلام المبلغ.",
  },
  en: {
    pageTitle: "Transfer instructions",
    description:
      "Complete your sponsorship by bank transfer. It is activated once the administration confirms receipt.",
  },
});

const COPY = defineCopy("routes/sponsorships.transfer", {
  ar: {
    ...COPY_HEAD.ar,
    title: "تعليمات التحويل البنكي",
  },
  en: {
    ...COPY_HEAD.en,
    title: "Bank transfer instructions",
  },
});

export const Route = createFileRoute("/_authenticated/sponsorships/$sponsorshipId/transfer")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    const t = copyOf(COPY_HEAD, l);
    return {
      meta: [
        { title: pageTitle(t.pageTitle, false, l) },
        { name: "description", content: t.description },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: TransferPage,
});

function TransferPage() {
  const { sponsorshipId } = Route.useParams();
  const t = useCopy(COPY);
  return (
    <DashboardShell title={t.title} description={t.description}>
      <TransferInstructions sponsorshipId={sponsorshipId} />
    </DashboardShell>
  );
}
