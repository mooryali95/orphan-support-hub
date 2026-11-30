import { displayCode } from "@/lib/demo-label";
import { useLocale } from "@/lib/locale";

/** a file code as a person may see it: a sample's internal DEMO- code becomes «ملف نموذجي» */
export function DemoCode({ code }: { code: string | null | undefined }) {
  return <>{displayCode(code, useLocale())}</>;
}
