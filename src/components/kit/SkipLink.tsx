import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/kit/SkipLink", {
  ar: { skip: "تخطّي إلى المحتوى" },
  en: { skip: "Skip to content" },
});

/** رابط التخطّي المشترك: أوّل ما يبلغه التبويب، يقفز إلى `#main`. */
export function SkipLink() {
  const c = useCopy(COPY);
  return (
    <a
      href="#main"
      className="bg-primary text-primary-foreground sr-only z-50 min-h-11 min-w-11 items-center focus:min-h-11 rounded-b-lg px-4 py-2 text-sm font-semibold focus:not-sr-only focus:absolute focus:inline-flex focus:inset-x-0 focus:mx-auto focus:w-fit"
    >
      {c.skip}
    </a>
  );
}
