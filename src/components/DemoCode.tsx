import { displayCode, isDemoCode, type CodeKind } from "@/lib/demo-label";
import { useLocale } from "@/lib/locale";

/**
 * a code as a person may see it: a sample's internal DEMO- code becomes «ملف نموذجي» (or a sample
 * receipt or invoice), and any real code stays isolated left to right inside <bdi>.
 */
export function DemoCode({
  code,
  kind = "file",
}: {
  code: string | null | undefined;
  kind?: CodeKind;
}) {
  const locale = useLocale();
  if (!code) return null;
  const sample = isDemoCode(code);
  return (
    <bdi dir={sample ? "auto" : "ltr"} data-demo-code={sample ? "" : undefined}>
      {displayCode(code, locale, kind)}
    </bdi>
  );
}
