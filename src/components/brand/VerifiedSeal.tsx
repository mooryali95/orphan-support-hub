import { useId } from "react";

import { cn } from "@/lib/utils";

/**
 * ختم المنصّة للتوثيق: خطّان مائلان متوازيان من هندسة حرف W في شعار الندوة، مرسومان بألوان كهاتين
 * (نبيذيّ وذهبيّ على عاجيّ)؛ ألوان الندوة تبقى داخل شعارها وحده. معناه «موثّق على المنصّة وفق
 * قواعدها»، لا اعتمادٌ ولا تدقيقٌ خارجي. تُعرف الدرجات بالشكل لا باللون وحده:
 *  - `two`: الخطّان ممتلئان (مصدران متطابقان).
 *  - `primary`: الخطّ النبيذي ممتلئ والذهبي محيطٌ فقط (سجلّ الندوة).
 *  - `pending`: الخطّان والحلقة متقطّعة (قيد التحقق).
 * المقاسات: xs 16 (سطري)، sm 20 (الشارات)، md 32 (البطاقات)، lg 40 (الكشف ومركز الثقة). في xs وsm
 * تسقط الحلقة الداخلية وتغلظ الخطوط ليبقى الفرق بين الدرجات مقروءاً.
 * زخرفيٌّ افتراضياً؛ مرّر `label` ليصير صورةً لها اسمٌ لقارئ الشاشة.
 */
export type SealLevel = "two" | "primary" | "pending";
export type SealSize = "xs" | "sm" | "md" | "lg";

const SIZE: Record<SealSize, string> = {
  xs: "size-4",
  sm: "size-5",
  md: "size-8",
  lg: "size-10",
};

export function VerifiedSeal({
  level = "two",
  size = "sm",
  className,
  label,
  sheen = false,
}: {
  level?: SealLevel;
  size?: SealSize;
  className?: string;
  label?: string;
  sheen?: boolean;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const pending = level === "pending";
  const small = size === "xs" || size === "sm";
  const line = small ? 1.6 : 0.9;
  const a11y = label
    ? ({ role: "img", "aria-label": label } as const)
    : ({ "aria-hidden": true } as const);
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn(
        "verified-seal shrink-0",
        SIZE[size],
        sheen && !pending && !small && "verified-seal-sheen",
        className,
      )}
      data-seal={level}
      focusable="false"
      {...a11y}
    >
      <defs>
        <linearGradient id={`gold-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--seal-gold-hi)" />
          <stop offset="1" stopColor="var(--seal-gold)" />
        </linearGradient>
        <clipPath id={`clip-${id}`}>
          <circle cx="16" cy="16" r="13.2" />
        </clipPath>
      </defs>
      <circle
        cx="16"
        cy="16"
        r={small ? 14.4 : 14.75}
        fill="var(--seal-ground)"
        stroke="var(--seal-ring)"
        strokeWidth={small ? 1.6 : 1.1}
        strokeDasharray={pending ? (small ? "3.2 2.4" : "2.2 1.8") : undefined}
      />
      {!small && (
        <circle
          cx="16"
          cy="16"
          r="12.6"
          fill="none"
          stroke="var(--seal-ring)"
          strokeWidth="0.4"
          opacity="0.6"
        />
      )}
      <g clipPath={`url(#clip-${id})`}>
        {/* the wine stroke behind, the gold stroke beside it: the two slants of WAMY's W */}
        <path
          d="M8.6 22.6 13.4 9.4h3.2l-4.8 13.2Z"
          fill={pending ? "none" : "var(--seal-ink)"}
          stroke="var(--seal-ink)"
          strokeWidth={pending ? line : 0}
          strokeDasharray={pending ? "1.6 1.2" : undefined}
          strokeLinejoin="round"
        />
        <path
          d="M15.4 22.6 20.2 9.4h3.2l-4.8 13.2Z"
          fill={level === "two" ? `url(#gold-${id})` : "none"}
          stroke="var(--seal-gold)"
          strokeWidth={level === "two" ? 0 : line}
          strokeDasharray={pending ? "1.6 1.2" : undefined}
          strokeLinejoin="round"
        />
        {sheen && !pending && !small && (
          <rect className="verified-seal-glint" x="-10" y="-4" width="5" height="40" fill="white" />
        )}
      </g>
    </svg>
  );
}
