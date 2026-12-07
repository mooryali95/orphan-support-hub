import { brandFor } from "@/config/brand";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

/*
 * هوية الندوة في التجربة (docs/design/wamy-identity.ar.md): الملكية حقيقية فتظهر كما هي، وكل ما
 * عداها عيّنة. يملأ `TryShell` بهذه القطع منفذَي `ownerNote` و`markChip` في trial-slots، فلا
 * تستورد الشاشات الحقيقية ملفّ تجربة.
 */
const COPY = defineCopy("components/try/TryOwnerNote", {
  ar: {
    banner: "تجربة بأمثلة متخيَّلة: الأطفال والمبالغ والتقارير ليست حقيقية",
    chip: "عيّنة",
    receipt: "إيصال تجريبي، لم يُحصَّل أي مبلغ",
  },
  en: {
    banner: "A trial with imagined examples: the children, amounts and reports are not real",
    chip: "Sample",
    receipt: "Trial receipt: no amount was charged",
  },
});

/** الشريط الثابت: نصٌّ واحد لا يتغيّر، ومعه ما يقوله مكتب الندوة مكان السجلّ المتخيَّل. */
export function TryOwnerNote({ className }: { className?: string }) {
  const c = useCopy(COPY);
  const b = brandFor(useLocale());
  return (
    <p
      role="note"
      data-try-owner-note
      className={cn(
        "rounded-lg border border-border bg-secondary/40 px-3 py-2 text-small text-muted-foreground text-pretty",
        className,
      )}
    >
      <span className="font-semibold text-foreground">{c.banner}</span>
      <span className="sr-only">. </span>
      <span className="block text-caption">{b.ownerTrialNote}</span>
    </p>
  );
}

/** رقاقة «عيّنة» بجوار علامة كهاتين وحدها، لا بجوار شعار الندوة. */
export function TrySampleChip() {
  const c = useCopy(COPY);
  return (
    <span className="inline-flex items-center rounded-full border border-border bg-secondary px-2 py-0.5 text-caption leading-4 font-semibold text-foreground">
      {c.chip}
    </span>
  );
}

/** سطر إيصال التجربة: لا يُشبه إيصالاً حقيقياً، ولم يُحصَّل شيء. */
export function TryReceiptNote({ className }: { className?: string }) {
  const c = useCopy(COPY);
  return (
    <p
      role="note"
      data-try-receipt-note
      className={cn("text-body font-semibold text-foreground", className)}
    >
      {c.receipt}
    </p>
  );
}
