import { useId } from "react";

import { cn } from "@/lib/utils";

/**
 * ختم التوثيق: خطّان مائلان متوازيان مأخوذان من حرف W في شعار الندوة، السماوي فوق الكحلي، داخل
 * حلقةٍ رفيعة. رسمٌ متّجه صغير لا الصورة النقطيّة. معناه «موثّق على المنصّة وفق قواعدها»، لا
 * اعتمادٌ ولا تدقيقٌ خارجي.
 *  - `two`: الخطّان ممتلئان (مصدران متطابقان).
 *  - `primary`: الخطّ الكحلي ممتلئ والسماوي محيطٌ فقط (سجلّ الندوة).
 *  - `pending`: الخطّان والحلقة متقطّعة (قيد التحقق).
 * زخرفيٌّ افتراضياً؛ مرّر `label` ليصير صورةً لها اسمٌ لقارئ الشاشة.
 */
export type SealLevel = "two" | "primary" | "pending";

export function VerifiedSeal({
  level = "two",
  className,
  label,
  sheen = false,
}: {
  level?: SealLevel;
  className?: string;
  label?: string;
  sheen?: boolean;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const pending = level === "pending";
  const a11y = label
    ? ({ role: "img", "aria-label": label } as const)
    : ({ "aria-hidden": true } as const);
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn(
        "verified-seal shrink-0",
        sheen && !pending && "verified-seal-sheen",
        className,
      )}
      data-seal={level}
      focusable="false"
      {...a11y}
    >
      <defs>
        <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--seal-sky-hi)" />
          <stop offset="1" stopColor="var(--seal-sky)" />
        </linearGradient>
        <clipPath id={`clip-${id}`}>
          <circle cx="16" cy="16" r="13.2" />
        </clipPath>
      </defs>
      <circle
        cx="16"
        cy="16"
        r="14.75"
        fill="var(--seal-ground)"
        stroke="var(--seal-ring)"
        strokeWidth="0.9"
        strokeDasharray={pending ? "2.2 1.8" : undefined}
      />
      <circle
        cx="16"
        cy="16"
        r="12.6"
        fill="none"
        stroke="var(--seal-ring)"
        strokeWidth="0.35"
        opacity="0.55"
      />
      <g clipPath={`url(#clip-${id})`}>
        {/* the navy stroke behind, the sky stroke beside it: the two slants of WAMY's W */}
        <path
          d="M8.6 22.6 13.4 9.4h3.2l-4.8 13.2Z"
          fill={pending ? "none" : "var(--seal-navy)"}
          stroke="var(--seal-navy)"
          strokeWidth={pending ? 0.8 : 0}
          strokeDasharray={pending ? "1.6 1.2" : undefined}
        />
        <path
          d="M15.4 22.6 20.2 9.4h3.2l-4.8 13.2Z"
          fill={level === "two" ? `url(#sky-${id})` : "none"}
          stroke="var(--seal-sky)"
          strokeWidth={level === "two" ? 0 : 0.8}
          strokeDasharray={pending ? "1.6 1.2" : undefined}
        />
        {sheen && !pending && (
          <rect className="verified-seal-glint" x="-10" y="-4" width="5" height="40" fill="white" />
        )}
      </g>
    </svg>
  );
}
