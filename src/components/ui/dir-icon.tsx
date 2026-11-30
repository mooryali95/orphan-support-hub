import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, type LucideProps } from "lucide-react";

import { dirOf, useLocale } from "@/lib/locale";

/**
 * أيقونة اتجاهٍ بمعنى القراءة لا بجهة الشاشة: «forward» إلى الأمام و«back» إلى الخلف.
 * تُختار من لغة الواجهة لا من محدِّد `rtl:`، لأنّ لوحةً إنجليزية قد تُعرض في غلافٍ عربي.
 */
export type DirSense = "forward" | "back";

export function dirIconFor(sense: DirSense, dir: "rtl" | "ltr", kind: "chevron" | "arrow") {
  const towardLeft = (sense === "forward") === (dir === "rtl");
  if (kind === "arrow") return towardLeft ? ArrowLeft : ArrowRight;
  return towardLeft ? ChevronLeft : ChevronRight;
}

export function DirIcon({
  sense,
  kind = "chevron",
  locale,
  ...props
}: { sense: DirSense; kind?: "chevron" | "arrow"; locale?: string } & LucideProps) {
  const current = useLocale();
  const Icon = dirIconFor(sense, dirOf(locale ?? current), kind);
  return <Icon aria-hidden="true" strokeWidth={2} {...props} />;
}
