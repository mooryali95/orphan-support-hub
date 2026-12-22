import { dedicationLine } from "@/lib/gift-dedication";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/support/DedicationLine", {
  ar: { lost: "لم تُحفظ إجابتك عن «عمّن هذا العطاء؟». يمكنك إضافتها من «أثري»." },
  en: {
    lost: "Your answer to “On whose behalf is this gift?” was not saved. You can add it from My impact.",
  },
});

/**
 * «هذا العطاء عن والدتك»: سطرٌ واحد للمتبرّع عن عطائه، حيث يرى إيصاله. `lost`: اختاره ولم يُحفظ،
 * فيُقال ذلك بدل أن يُظنّ أنه حُفظ. بلا صلةٍ لا يُرسم شيء.
 */
export function DedicationLine({
  relation,
  className,
}: {
  /** الصلة كما حُفظت، وما لا يُعرف يسقط */
  relation: string | null | undefined;
  className?: string;
}) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const text = relation === "lost" ? t.lost : dedicationLine(relation, locale);
  if (!text) return null;
  return (
    <p data-dedication-line className={cn("text-small", className)}>
      {text}
    </p>
  );
}
