import { ChevronDown, FlaskConical, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/try/TryRoleHeader", {
  ar: {
    eyebrow: "العرض التفاعلي",
    sample: "بيانات نموذجية:",
    sampleLead: "أسماءٌ مستعارة، وكلّ فعلٍ محاكاةٌ في جلستك، فلا يُخصم شيء.",
    real: "في الحقيقة",
  },
  en: {
    eyebrow: "Interactive demo",
    sample: "Sample data:",
    sampleLead:
      "Fictional names, and every action is simulated in your session, so nothing is charged.",
    real: "On the live platform",
  },
});

/**
 * رأس واجهات الأدوار في العرض التفاعلي، بطرازٍ واحد: الدور، والعنوان، وما يجرّبه الحاضر،
 * ولوحة «بيانات نموذجية» بكلامٍ واضح تطوي «في الحقيقة» إفصاحاً يُفتح عند الطلب، فلا يُظنّ
 * العرض هو المنصّة ولا تدفع الشارةُ أوّل البيانات تحت الطيّ على الهاتف.
 */
export function TryRoleHeader({
  role,
  title,
  lead,
  real,
  children,
}: {
  role: string;
  title: string;
  lead: string;
  real: string;
  children?: ReactNode;
}) {
  const t = useCopy(COPY);
  return (
    <header className="try-rise">
      <p className="eyebrow">
        {t.eyebrow} · {role}
      </p>
      <h1 className="mt-2 text-2xl leading-[1.4] font-bold sm:mt-3 sm:text-4xl sm:leading-[1.3]">
        {title}
      </h1>
      <p className="mt-1 max-w-2xl text-sm leading-7 text-muted-foreground sm:mt-2 sm:text-base sm:leading-8">
        {lead}
      </p>
      {children}
      <div
        role="note"
        data-try-sample-panel
        className="mt-3 max-w-2xl rounded-xl border border-bridge/60 bg-bridge/10 px-3 py-2 text-sm leading-6"
      >
        <p className="flex items-start gap-2">
          <FlaskConical className="mt-1 size-4 shrink-0 text-bridge-ink" aria-hidden="true" />
          <span className="min-w-0 flex-1 text-pretty">
            <strong>{t.sample}</strong> {t.sampleLead}
          </span>
        </p>
        <details data-try-real className="group mt-1">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg font-bold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring sm:min-h-8 [&::-webkit-details-marker]:hidden">
            <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
            {t.real}
            <ChevronDown
              className="size-4 shrink-0 transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <p className="ps-6 pb-1 text-muted-foreground">{real}</p>
        </details>
      </div>
    </header>
  );
}
