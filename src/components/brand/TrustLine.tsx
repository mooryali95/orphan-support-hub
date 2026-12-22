import { VerifiedSeal } from "@/components/brand/VerifiedSeal";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/brand/TrustLine", {
  ar: {
    line: "لا يُنشر ملف قبل أن يتحقّق منه مكتب الندوة، ويُسلَّم عطاؤك بمستندٍ تحفظه الإدارة.",
  },
  en: {
    line: "No file is published before a WAMY office checks it, and your gift is delivered with a document the administration keeps.",
  },
});

/**
 * سطر الثقة بجوار الزر الرئيسي: من يتحقّق وكيف يصل المال، بالختم في مقاسه السطري. يصف قواعد المنصّة
 * لا اعتماداً ولا تدقيقاً خارجياً، والختم زخرفيّ لأن النص يحمل المعنى.
 */
export function TrustLine({
  className,
  subject,
  seal = true,
}: {
  className?: string;
  /** false beside a link into sample data: a seal never sits on a sample */
  seal?: boolean;
  /** the record the line sits on: a sample or empty one shows no seal */
  subject?: string | null;
}) {
  const c = useCopy(COPY);
  return (
    <p
      data-trust-line
      className={cn(
        "text-center text-caption leading-6 text-balance text-muted-foreground",
        className,
      )}
    >
      {/* inline so a wrapped line keeps the seal against its first word */}
      {seal && (
        <VerifiedSeal
          level="primary"
          size="xs"
          {...(subject !== undefined ? { subject } : {})}
          className="me-1.5 inline-block align-[-0.25em]"
        />
      )}
      {c.line}
    </p>
  );
}
