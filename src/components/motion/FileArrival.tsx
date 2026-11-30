import type { ReactNode } from "react";

/**
 * الحركة كلّها تحت no-preference، فمن طلب تقليل الحركة يرى الحالة الأخيرة من أوّل رسم.
 * تعيش هنا لا في CSS المشتركة: تُنزَّل مع ملف الكفالة وحده، فلا تمسّ ميزانية صفحات الرؤية.
 */
export const ARRIVAL_CSS = `@media screen and (prefers-reduced-motion:no-preference){@keyframes mo-arrive{from{opacity:0;translate:0 8px}}@keyframes mo-ring{from{stroke-dashoffset:1}}.mo-arrive{animation:mo-arrive var(--dur-3) var(--ease-out) both}.mo-seal-draw:not([data-seal=pending]) circle:first-of-type{stroke-dasharray:1;animation:mo-ring var(--dur-4) var(--ease-calm) 120ms both}}`;

/**
 * وصول ملف الكفالة، مشتركٌ بين الصفحة الحقيقية وصفحة التجربة: العنوان سطرٌ كامل يظهر ويرتفع
 * 8px مرّةً واحدة (CSS وحده)، وحلقة الختم ترسم نفسها. الختم لا يتحرّك على نموذج (`sample`)،
 * فالحركة لا تمنح بيانات العرض ثقةً ليست لها. لا عنصر لكلّ حرف.
 */
export function FileArrival({
  heading,
  seal,
  sample,
  children,
}: {
  heading: ReactNode;
  seal: (draw: boolean) => ReactNode;
  sample: boolean;
  children?: ReactNode;
}) {
  return (
    <>
      <style href="mo-file-arrival" precedence="default">
        {ARRIVAL_CSS}
      </style>
      <h1 className="mo-arrive text-3xl leading-tight font-bold text-balance" data-file-arrival>
        {heading}
      </h1>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {children}
        {seal(!sample)}
      </div>
    </>
  );
}
