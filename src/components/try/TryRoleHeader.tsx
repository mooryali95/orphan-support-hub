import { ChevronDown, FlaskConical, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/try/TryRoleHeader", {
  ar: {
    eyebrow: "العرض التفاعلي",
    real: "في الحقيقة:",
    // نصّ شارة البيانات النموذجية نفسه في `src/lib/hall/live.ts`
    sample: "بيانات نموذجية",
    more: "التفاصيل",
  },
  en: {
    eyebrow: "Interactive demo",
    real: "On the live platform:",
    sample: "Sample data",
    more: "Details",
  },
});

/**
 * تنبيهٌ واحد للبيانات النموذجية في كلّ شاشة دور: ما هو نموذجيّ، وما يختلف في المنصّة
 * الحقيقية، معاً. على الهاتف يُطوى في سطرٍ واحد فتصل المؤشّرات إلى أوّل الشاشة.
 */
export function TrySampleNotice({ lead, real }: { lead: string; real: string }) {
  const t = useCopy(COPY);
  const body = (
    <>
      <span>{lead}</span>{" "}
      <span className="text-muted-foreground">
        {t.real} {real}
      </span>
    </>
  );
  const box = "border-bridge/60 bg-bridge/10 rounded-2xl border text-sm leading-7";
  return (
    <div role="note" data-try-sample-notice="" className="mt-4">
      <details className={`group sm:hidden ${box}`}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 [&::-webkit-details-marker]:hidden">
          <FlaskConical className="text-bridge-ink size-4 shrink-0" aria-hidden="true" />
          <strong className="flex-1">{t.sample}</strong>
          <span className="text-muted-foreground text-xs">{t.more}</span>
          <ChevronDown
            className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <p className="px-4 pb-3 text-pretty">{body}</p>
      </details>
      <div className={`hidden items-start gap-3 px-4 py-3 sm:flex ${box}`}>
        <FlaskConical className="text-bridge-ink mt-1 size-5 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-pretty">
          <strong>{t.sample}</strong>: {body}
        </p>
      </div>
    </div>
  );
}

/**
 * رأس واجهات الأدوار في العرض التفاعلي، بطرازٍ واحد: الدور، والعنوان، وما يجرّبه الحاضر،
 * وشارة «في الحقيقة» تقول ما يختلف في المنصّة الحقيقية، فلا يُظنّ العرض هو المنصّة.
 * إن مُرّر `sample` اجتمعت الشارة وتنبيه البيانات النموذجية في تنبيهٍ واحد.
 */
export function TryRoleHeader({
  role,
  title,
  lead,
  real,
  sample,
  children,
}: {
  role: string;
  title: string;
  lead: string;
  real: string;
  sample?: string;
  children?: ReactNode;
}) {
  const t = useCopy(COPY);
  return (
    <header className="try-rise flex flex-wrap items-end justify-between gap-4">
      <div className={sample === undefined ? "min-w-0" : "min-w-0 flex-1"}>
        <p className="eyebrow">
          {t.eyebrow} · {role}
        </p>
        <h1 className="mt-2 text-2xl leading-[1.4] font-bold sm:mt-3 sm:text-4xl sm:leading-[1.3]">{title}</h1>
        <p className="mt-1 max-w-2xl text-sm leading-7 text-muted-foreground sm:mt-2 sm:text-base sm:leading-8">{lead}</p>
        {children}
        {sample !== undefined && <TrySampleNotice lead={sample} real={real} />}
      </div>
      {sample === undefined && (
        <span className="inline-flex max-w-sm items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs leading-6 font-bold text-muted-foreground">
          <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
          {t.real} {real}
        </span>
      )}
    </header>
  );
}
