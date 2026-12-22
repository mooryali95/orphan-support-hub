import { Link } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { EmptyState } from "@/components/kit/EmptyState";
import { Button } from "@/components/ui/button";
import { defineCopy, useCopy } from "@/lib/locale";

// the ready children load with this state, not with the page that may show it
const SimilarReadyChildren = lazy(() =>
  import("@/components/orphans/SimilarReadyChildren").then((m) => ({
    default: m.SimilarReadyChildren,
  })),
);

const COPY = defineCopy("components/sponsorship/NoSponsorships", {
  ar: {
    title: "لم تبدأ أيّ كفالة بعد",
    text: "اختر ملفاً موثّقاً وابدأ كفالتك الأولى، أو ادعم مجموعةً أو منطقة.",
    pendingTitle: "لا كفالة جارية بعد",
    pendingText: "حين يُؤكَّد دفع الكفالة في «يحتاج إجراءك» تظهر هنا بخطّها وأثرها.",
    browse: "تصفّح الملفات",
    ready: "ملفّاتٌ موثّقة تقبل كفالةً جديدة الآن.",
  },
  en: {
    title: "You haven't started a sponsorship yet",
    text: "Choose a verified file and start your first sponsorship, or support a group or a region.",
    pendingTitle: "No ongoing sponsorship yet",
    pendingText:
      "Once the payment under “Needs your action” is confirmed, the sponsorship appears here with its steps and impact.",
    browse: "Browse files",
    ready: "Verified files that accept a new sponsorship now.",
  },
});

/** no file to exclude: the suggestion only needs a valid id that matches no child */
const NO_CHILD = "00000000-0000-0000-0000-000000000000";

/**
 * لا كفالة بعد: حالةٌ فارغة واضحة (غير حالة التعذّر)، ومعها حتى ثلاثة أطفالٍ جاهزين يقبلون
 * كفالةً جديدة (`golden_accepts_new_support`، عبر `sponsor.readySimilar`).
 */
export function NoSponsorships({
  pendingOnly = false,
  browseTo = "/orphans",
  amount = 50,
}: {
  pendingOnly?: boolean;
  browseTo?: string;
  amount?: number;
}) {
  const c = useCopy(COPY);
  return (
    <div className="space-y-6">
      <EmptyState
        title={pendingOnly ? c.pendingTitle : c.title}
        text={pendingOnly ? c.pendingText : c.text}
        action={
          <Button asChild className="min-h-11">
            <Link to={browseTo as "/"}>{c.browse}</Link>
          </Button>
        }
      />
      {!pendingOnly && (
        <Suspense fallback={null}>
          <SimilarReadyChildren orphanId={NO_CHILD} amount={amount} lead={c.ready} />
        </Suspense>
      )}
    </div>
  );
}
