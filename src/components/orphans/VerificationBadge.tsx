import { VerifiedSeal } from "@/components/brand/VerifiedSeal";
import { usePublicVerification } from "@/components/orphans/public-verification";
import { useDemo } from "@/lib/demo-mode";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { isSampleId } from "@/lib/sample-id";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/orphans/VerificationBadge", {
  ar: {
    two_sources: "موثّق من مصدرين",
    primary_source: "موثّق من الندوة",
    under_review: "قيد التحقق",
    hintTwo: "طابقت المنصّة بيانات الملف بين الندوة ومكتبها في الدولة.",
    hintPrimary: "طابقت المنصّة بيانات الملف مع سجلّ الندوة.",
    hintReview: "لم تكتمل مراجعة بيانات الملف ومطابقتها بعد.",
    notAudit: "هذا ختم المنصّة وفق قواعدها، وليس تدقيقاً خارجياً ولا اعتماداً من جهةٍ أخرى.",
    explain: "ما معنى هذا الختم؟",
    sample: "بيانات نموذجية · بلا ختم",
    levelsH: "درجات التحقّق الثلاث",
    monthNote: "الشهر تحت الدرجة هو آخر شهرٍ تحقّقت فيه المنصّة من الملف.",
  },
  en: {
    two_sources: "Verified by two sources",
    primary_source: "Verified by WAMY",
    under_review: "Under verification",
    hintTwo: "The platform matched this file between WAMY and its country office.",
    hintPrimary: "The platform matched this file against WAMY's record.",
    hintReview: "The review and matching of this file's details is not complete yet.",
    notAudit:
      "This is the platform's own seal under its rules. It is not an external audit or another body's accreditation.",
    explain: "What does this seal mean?",
    sample: "Sample data · not sealed",
    levelsH: "The three verification levels",
    monthNote: "The month under the level is the last month the platform checked this file.",
  },
});

const SEAL = {
  two_sources: "two",
  primary_source: "primary",
  under_review: "pending",
} as const;

export const LEVELS = [
  ["two_sources", "hintTwo"],
  ["primary_source", "hintPrimary"],
  ["under_review", "hintReview"],
] as const;

/**
 * شارة الثقة للكافل: درجةٌ من ثلاث وشهر آخر تحقّق. لا تذكر سبب تنبيهٍ ولا
 * حقلاً من الملف؛ تلك للإدارة وحدها. تغيب إن لم تُعرف.
 */
export function VerificationBadge({ orphanId, draw }: { orphanId: string; draw?: boolean }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const { data } = usePublicVerification(orphanId);
  const demo = useDemo();
  // a sample record carries the sample chip in place of the seal
  if (demo || isSampleId(orphanId))
    return (
      <span
        data-sample-chip
        className="inline-block rounded-full border border-dashed border-border px-2.5 py-0.5 text-xs font-semibold text-muted-foreground"
      >
        {c.sample}
      </span>
    );
  if (!data) return null;
  const hint =
    data.level === "two_sources"
      ? c.hintTwo
      : data.level === "primary_source"
        ? c.hintPrimary
        : c.hintReview;
  // «نوفمبر 2026» بلغة الواجهة، لا «2026-11».
  const month = data.verified_month
    ? new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
        numberingSystem: "latn",
      }).format(new Date(`${data.verified_month}-01T00:00:00Z`))
    : null;
  return (
    <details className="group/seal relative inline-block max-w-full text-xs">
      <summary
        title={c.explain}
        className={cn(
          "inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-full border py-0.5 ps-1 pe-3 [&::-webkit-details-marker]:hidden",
          "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          data.level === "two_sources" &&
            "border-[color:var(--seal-ring)] bg-[color:var(--seal-ground)] text-foreground",
          data.level === "primary_source" &&
            "border-[color:var(--seal-ring)] bg-secondary text-foreground",
          data.level === "under_review" && "border-dashed border-border text-muted-foreground",
        )}
      >
        {/* the platform seal in the W's geometry: two strokes for two sources, one for WAMY, dashed while pending */}
        <VerifiedSeal
          level={SEAL[data.level]}
          sheen={false}
          size="sm"
          subject={orphanId}
          {...(draw ? { className: "mo-seal-draw" } : {})}
        />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="font-semibold whitespace-nowrap">{c[data.level]}</span>
          {month && <span className="text-caption text-muted-foreground">{month}</span>}
        </span>
        <span className="sr-only">. {c.explain}</span>
      </summary>
      {/* الشرح باللمس ولوحة المفاتيح وقارئ الشاشة، لا في تلميحٍ يظهر بالمؤشّر وحده */}
      <span className="mt-1.5 block max-w-xs rounded-xl border border-border bg-card p-3 leading-6 text-pretty text-foreground shadow-sm">
        {hint}
        <span className="mt-2 block font-semibold">{c.levelsH}</span>
        <ul data-seal-levels className="mt-1 space-y-1">
          {LEVELS.map(([level, levelHint]) => (
            <li key={level} aria-current={level === data.level ? "true" : undefined}>
              <span className={cn(level === data.level && "font-semibold")}>{c[level]}</span>
              {": "}
              <span className="text-muted-foreground">{c[levelHint]}</span>
            </li>
          ))}
        </ul>
        <span className="mt-2 block">{c.monthNote}</span>
        <span className="mt-2 block">{c.notAudit}</span>
      </span>
    </details>
  );
}
