import { VerifiedSeal } from "@/components/brand/VerifiedSeal";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/brand/TrustLine", {
  ar: {
    line: "يتحقّق مكتب الندوة من كل ملف، ويُسلَّم عطاؤك بمستندٍ تراه.",
  },
  en: {
    line: "A WAMY office checks every file, and your gift is delivered with a document you can see.",
  },
});

/**
 * سطر الثقة بجوار الزر الرئيسي: من يتحقّق وكيف يصل المال، بالختم في مقاسه السطري. يصف قواعد المنصّة
 * لا اعتماداً ولا تدقيقاً خارجياً، والختم زخرفيّ لأن النص يحمل المعنى.
 */
export function TrustLine({ className }: { className?: string }) {
  const c = useCopy(COPY);
  return (
    <p
      data-trust-line
      className={cn("text-center text-xs leading-5 text-balance text-muted-foreground", className)}
    >
      {/* inline so a wrapped line keeps the seal against its first word */}
      <VerifiedSeal level="primary" size="xs" className="me-1.5 inline-block align-[-0.25em]" />
      {c.line}
    </p>
  );
}
