import { VerifiedSeal } from "@/components/brand/VerifiedSeal";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/brand/TrustLine", {
  ar: {
    line: "لا يُنشر ملفّ قبل أن تعتمده الإدارة، وحال التحقّق منه في صفحته، ويُسلَّم عطاؤك بمستندٍ تحفظه الإدارة.",
    pending: "لم تكتمل مراجعة بيانات الملف ومطابقتها بعد. ويُسلَّم عطاؤك بمستندٍ تحفظه الإدارة.",
  },
  en: {
    line: "No file is published before the administration approves it, its page shows how far it has been checked, and your gift is delivered with a document the administration keeps.",
    pending:
      "The review and matching of this file's details is not complete yet. Your gift is delivered with a document the administration keeps.",
  },
});

/**
 * سطر الثقة بجوار الزر الرئيسي: من يتحقّق وكيف يصل المال، بالختم في مقاسه السطري. يصف قواعد المنصّة
 * لا اعتماداً ولا تدقيقاً خارجياً، والختم زخرفيّ لأن النص يحمل المعنى.
 * وبجوار ملفٍّ «قيد التحقق» يقول ما تعنيه درجته وحده، بلا ختمٍ ولا وعدٍ ينقضه ما فوقه.
 */
export function TrustLine({
  className,
  subject,
  seal = true,
  pending = false,
}: {
  className?: string;
  /** false beside a link into sample data: a seal never sits on a sample */
  seal?: boolean;
  /** the record the line sits on: a sample or empty one shows no seal */
  subject?: string | null;
  /** the file's public level is still under_review: the line says that and nothing against it */
  pending?: boolean;
}) {
  const c = useCopy(COPY);
  const cls = cn(
    "text-center text-caption leading-6 text-balance text-muted-foreground",
    className,
  );
  if (pending)
    return (
      <p data-trust-line="pending" className={cls}>
        {c.pending}
      </p>
    );
  return (
    <p data-trust-line className={cls}>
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
