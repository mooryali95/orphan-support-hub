import type { ReactNode } from "react";

/**
 * وصول ملف الكفالة، مشتركٌ بين الصفحة الحقيقية وصفحة التجربة: العنوان سطرٌ كامل يظهر ويرتفع
 * 8px مرّةً واحدة (CSS وحده، `mo-arrive`)، وحلقة الختم ترسم نفسها. الختم لا يتحرّك على نموذج
 * (`sample`)، فالحركة لا تمنح بيانات العرض ثقةً ليست لها. لا عنصر لكلّ حرف، ومن طلب تقليل
 * الحركة يرى الحالة الأخيرة من أوّل رسم.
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
