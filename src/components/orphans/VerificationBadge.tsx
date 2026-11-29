import { VerifiedSeal } from "@/components/brand/VerifiedSeal";
import { usePublicVerification } from "@/components/orphans/public-verification";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/orphans/VerificationBadge", {
  ar: {
    two_sources: "موثّق من مصدرين",
    primary_source: "موثّق من الندوة",
    under_review: "قيد التحقق",
    hintTwo: "طابقت المنصّة بيانات الملف بين الندوة ومكتبها في الدولة.",
    hintPrimary: "طابقت المنصّة بيانات الملف مع سجلّ الندوة.",
    hintReview: "يُراجَع الملف الآن قبل استقبال كفالةٍ جديدة.",
  },
  en: {
    two_sources: "Verified by two sources",
    primary_source: "Verified by WAMY",
    under_review: "Under verification",
    hintTwo: "The platform matched this file between WAMY and its country office.",
    hintPrimary: "The platform matched this file against WAMY's record.",
    hintReview: "This file is being reviewed before it takes a new sponsorship.",
  },
});

const SEAL = {
  two_sources: "two",
  primary_source: "primary",
  under_review: "pending",
} as const;

/**
 * شارة الثقة للكافل: درجةٌ من ثلاث وشهر آخر تحقّق. لا تذكر سبب تنبيهٍ ولا
 * حقلاً من الملف؛ تلك للإدارة وحدها. تغيب إن لم تُعرف.
 */
export function VerificationBadge({ orphanId }: { orphanId: string }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const { data } = usePublicVerification(orphanId);
  if (!data) return null;
  const hint =
    data.level === "two_sources"
      ? c.hintTwo
      : data.level === "primary_source"
        ? c.hintPrimary
        : c.hintReview;
  // «نوفمبر 2026» بلغة الواجهة، لا «2026-11».
  const month = data.verified_month
    ? new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(
        new Date(`${data.verified_month}-01T00:00:00Z`),
      )
    : null;
  return (
    <span
      className={cn(
        "inline-flex min-h-7 items-center gap-1.5 rounded-full border ps-1 pe-2.5 text-xs font-semibold",
        data.level === "two_sources" &&
          "border-[color:var(--seal-ring)] bg-[color:var(--seal-ground)] text-foreground",
        data.level === "primary_source" &&
          "border-[color:var(--seal-ring)] bg-secondary text-foreground",
        data.level === "under_review" && "border-dashed border-border text-muted-foreground",
      )}
    >
      {/* the seal drawn from WAMY's W: two strokes for two sources, one for WAMY, dashed while pending */}
      <VerifiedSeal
        level={SEAL[data.level]}
        sheen={data.level === "two_sources"}
        className="size-5"
      />
      {c[data.level]}
      {month && <span className="font-normal">· {month}</span>}
      {/* الشرح لقارئ الشاشة واللمس كذلك، لا في تلميحٍ يظهر بالمؤشّر وحده */}
      <span className="sr-only">. {hint}</span>
    </span>
  );
}
