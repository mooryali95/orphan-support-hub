import { ChevronDown, FlaskConical } from "lucide-react";
import type { ReactNode } from "react";

import { RoleBand, type BandFigure } from "@/components/kit/RoleBand";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/try/TryRoleHeader", {
  ar: {
    eyebrow: "العرض التفاعلي",
    sampleLead: "بياناتٌ نموذجية بأسماءٍ مستعارة، ولا يُخصم شيء.",
    real: "في الحقيقة:",
    about: "عن هذه اللوحة",
    figures: "ملخّص اللوحة",
    sampleMark: "محاكاة",
  },
  en: {
    eyebrow: "Interactive demo",
    sampleLead: "Sample data with fictional names, and nothing is charged.",
    real: "On the live platform:",
    about: "About this screen",
    figures: "Summary",
    sampleMark: "Simulated",
  },
});

/**
 * تنبيهٌ واحد للبيانات النموذجية في كلّ شاشة دور: جملةٌ واحدة بوزنٍ واحد، و«في الحقيقة»
 * إفصاحٌ مطويّ يُفتح عند الطلب، فلا تدفع اللوحةُ أوّل البيانات تحت الطيّ على الهاتف.
 */
export function TrySampleNotice({ lead, real }: { lead: string; real: string }) {
  const t = useCopy(COPY);
  return (
    <div
      role="note"
      data-try-sample-notice=""
      data-try-sample-panel
      className="mt-3 max-w-2xl rounded-xl border border-bridge/60 bg-bridge/10 px-3 py-2 text-sm leading-6"
    >
      <p className="flex items-start gap-2">
        <FlaskConical className="mt-1 size-4 shrink-0 text-bridge-ink" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-pretty">{lead}</span>
      </p>
      <details data-try-real className="group mt-1">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          <ChevronDown
            className="size-4 shrink-0 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
          {t.real.replace(/[:：]$/, "")}
        </summary>
        <p className="ps-6 pb-1 text-muted-foreground">
          {t.real} {real}
        </p>
      </details>
    </div>
  );
}

/**
 * رأس واجهات الأدوار في العرض التفاعلي، بطرازٍ واحد: الشريط الموحّد (`RoleBand`) بالدور والعنوان
 * وأرقام الملخّص إن وُجدت، ثم تنبيهٌ واحد للبيانات النموذجية (يُخصَّص بـ `sample`)، فلا يُظنّ
 * العرض هو المنصّة.
 */
export function TryRoleHeader({
  role,
  title,
  lead,
  real,
  sample,
  icon,
  figures,
  children,
}: {
  role: string;
  title: string;
  lead: string;
  real: string;
  sample?: string;
  icon?: ReactNode | undefined;
  figures?: readonly BandFigure[] | undefined;
  children?: ReactNode;
}) {
  const t = useCopy(COPY);
  return (
    <header className="try-rise">
      <RoleBand
        eyebrow={`${t.eyebrow} · ${role}`}
        title={title}
        lead={lead}
        aboutLabel={t.about}
        icon={icon}
        figures={figures?.map((f) => ({ ...f, sample: f.sample ?? t.sampleMark }))}
        figuresLabel={t.figures}
      />
      {children && <div className="mt-3">{children}</div>}
      <TrySampleNotice lead={sample ?? t.sampleLead} real={real} />
    </header>
  );
}
