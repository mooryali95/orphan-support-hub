import { useId } from "react";

import { useDemo } from "@/lib/demo-mode";
import { isSampleId } from "@/lib/sample-id";
import { cn } from "@/lib/utils";

/**
 * ختم المنصّة للتوثيق: حلقةٌ مفتوحة بلا قرصٍ ممتلئ، فيها علامة صحّ ونقطتان لدرجة التحقق، بألوان
 * كهاتين (نبيذيّ وذهبيّ). يختلف عن علامة كهاتين («//» على قرصٍ ممتلئ) شكلاً، فلا يُقرأ الختم شعاراً
 * ولا الشعار ختماً، ولا يأخذ شيئاً من شعار الندوة. معناه «موثّق على المنصّة وفق قواعدها»، لا
 * اعتمادٌ ولا تدقيقٌ خارجي. تُعرف الدرجات بالشكل لا باللون وحده:
 *  - `two`: علامة الصحّ ونقطتان ممتلئتان (مصدران متطابقان).
 *  - `primary`: علامة الصحّ ونقطةٌ ممتلئة وأخرى محيطٌ فقط (سجلّ الندوة).
 *  - `pending`: حلقةٌ متقطّعة ونقطتان محيطتان بلا علامة صحّ (قيد التحقق).
 * المقاسات: xs 16 (سطري)، sm 20 (الشارات)، md 32 (البطاقات)، lg 40 (الكشف ومركز الثقة). في xs وsm
 * تغلظ الخطوط ليبقى الفرق بين الدرجات مقروءاً.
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
  subject,
}: {
  level?: SealLevel;
  size?: SealSize;
  className?: string;
  label?: string;
  sheen?: boolean;
  /** the record the seal speaks for; a sample (DEMO-…, try-…) or empty record is never sealed */
  subject?: string | null;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  // every record of a trial session is a sample, and a sample is never sealed
  const demo = useDemo();
  if (demo) return null;
  if (subject !== undefined && (!subject || isSampleId(subject))) return null;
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
      data-verified-seal=""
      focusable="false"
      {...a11y}
    >
      <circle
        cx="16"
        cy="16"
        r={small ? 14.2 : 14.6}
        fill="none"
        stroke="var(--seal-ring)"
        strokeWidth={small ? 2 : 1.4}
        strokeDasharray={pending ? (small ? "3.2 2.4" : "2.2 1.8") : undefined}
        {...(pending ? {} : { pathLength: 1 })}
      />
      {!pending && (
        <path
          d="M9.6 15.6 14 20l8.4-9"
          fill="none"
          stroke="var(--seal-ink)"
          strokeWidth={small ? 3.2 : 2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {/* the level pips: two filled, one filled, or none, so the level reads without colour */}
      {[12.6, 19.4].map((cx, i) => {
        const filled = level === "two" || (level === "primary" && i === 0);
        return (
          <circle
            key={cx}
            cx={cx}
            cy={pending ? 16 : 25}
            r={small ? 2.1 : 1.7}
            fill={filled ? "var(--seal-gold)" : "none"}
            stroke="var(--seal-gold)"
            strokeWidth={filled ? 0 : line}
          />
        );
      })}
      {sheen && !pending && !small && (
        <g clipPath={`url(#clip-${id})`}>
          <defs>
            <clipPath id={`clip-${id}`}>
              <circle cx="16" cy="16" r="15.4" />
            </clipPath>
          </defs>
          <rect className="verified-seal-glint" x="-10" y="-4" width="5" height="40" fill="white" />
        </g>
      )}
    </svg>
  );
}
