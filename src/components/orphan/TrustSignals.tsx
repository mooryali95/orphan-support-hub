import { Camera, FileCheck2, Hammer, type LucideIcon } from "lucide-react";

import { defineCopy, pluralOf, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

export const PROFILE_SECTIONS_TOTAL = 6;

const COPY = defineCopy("components/orphan/TrustSignals", {
  ar: {
    label: "ما نعرفه عن هذا الطفل",
    profile: (n: number, t: number) => `${n} من ${t} أقسام الملف مكتملة`,
    profileShort: (n: number, t: number) => `${n}/${t}`,
    photo: "موافقةُ صورةٍ موثّقة",
    noPhoto: "لا موافقة صورة",
    building: "برنامج تأهيلٍ قائم",
    noBuilding: "لم يبدأ برنامج التأهيل بعد",
    report: "تقريرٌ معتمد آخر 90 يوماً",
    noReport: "لا تقرير حديث",
    dotsLabel: (n: number, t: number) => `اكتمال الملف: ${n} من ${t}`,
    missing: "الناقص:",
    listSep: "، ",
    complete: "الملف مكتمل",
  },
  en: {
    label: "What we know about this child",
    profile: pluralOf({
      one: "{0} of {1} profile sections filled in",
      other: "{0} of {1} profile sections filled in",
    }),
    profileShort: (n: number, t: number) => `${n}/${t}`,
    photo: "Documented photo consent",
    noPhoto: "No photo consent",
    building: "Qualification program under way",
    noBuilding: "Qualification program not started yet",
    report: "Approved report in the last 90 days",
    noReport: "No recent report",
    dotsLabel: pluralOf({
      one: "Profile completeness: {0} of {1}",
      other: "Profile completeness: {0} of {1}",
    }),
    missing: "Missing:",
    listSep: ", ",
    complete: "Profile complete",
  },
});

/**
 * ستّ نقاط — واحدةٌ لكل قسمٍ من الملف. نقاطٌ لا نسبة: النسبة توحي
 * بتنافسٍ بين الأطفال، والنقاط تقول «هذا ما عُبّئ» فحسب.
 */
export function ProfileDots({
  filled,
  total = PROFILE_SECTIONS_TOTAL,
  size = "sm",
  className,
}: {
  filled: number;
  total?: number;
  size?: "sm" | "md";
  className?: string;
}) {
  const t = useCopy(COPY);
  const n = Math.max(0, Math.min(total, filled));
  return (
    <span
      role="img"
      aria-label={t.dotsLabel(n, total)}
      className={cn("inline-flex items-center gap-1", className)}
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={cn(
            "rounded-full transition-colors",
            size === "md" ? "size-2.5" : "size-1.5",
            i < n ? "bg-primary" : "bg-border",
          )}
        />
      ))}
    </span>
  );
}

/**
 * أربع إشاراتٍ تبني الثقة. في صفحة الطفل ما غاب يُعرض خافتاً لا مخفيّاً، فلا يُظنّ أنّ
 * الإشارة غير موجودة؛ وفي البطاقة (`compact`) ما يوجد وحده.
 */
export function TrustSignals({
  profileSections,
  consentDocumented,
  building,
  recentReport,
  compact = false,
  className,
}: {
  profileSections: number | undefined;
  consentDocumented: boolean | undefined;
  building: boolean;
  recentReport: boolean | undefined;
  compact?: boolean;
  className?: string;
}) {
  const t = useCopy(COPY);
  const n = profileSections ?? 0;
  const all: Array<{ key: string; on: boolean; icon?: LucideIcon; text: string; dots?: true }> = [
    {
      key: "profile",
      on: n > 0,
      text: t.profile(n, PROFILE_SECTIONS_TOTAL),
      dots: true,
    },
    {
      key: "photo",
      on: Boolean(consentDocumented),
      icon: Camera,
      text: consentDocumented ? t.photo : t.noPhoto,
    },
    { key: "building", on: building, icon: Hammer, text: building ? t.building : t.noBuilding },
    {
      key: "report",
      on: Boolean(recentReport),
      icon: FileCheck2,
      text: recentReport ? t.report : t.noReport,
    },
  ];
  // في البطاقة ما يوجد وحده، بكلماته: أيقونةٌ بلا كلمةٍ لا تُقرأ، وما ينقص يُقال في صفحة الطفل
  const items = compact ? all.filter((i) => i.on && i.key !== "photo") : all;
  return (
    <ul
      aria-label={t.label}
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs", className)}
    >
      {/* في الصفحة الشارات الأربع دائماً: الحاضرة بلونها والغائبة خافتة، فيُقرأ «ما ينقص» بقدر «ما يوجد». */}
      {items.map(({ key, on, icon: Icon, text, dots }) => (
        <li
          key={key}
          className={cn(
            "inline-flex items-center gap-1.5",
            on
              ? key === "building"
                ? "text-shore-thrive"
                : "text-foreground"
              : "text-muted-foreground",
          )}
        >
          {dots ? (
            <ProfileDots filled={n} />
          ) : (
            Icon && <Icon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
}

/** عنوانٌ صغير للدائرة: النقاط، وأسماء الأقسام الناقصة. */
export function CompletenessLine({
  filled,
  missing,
  labels,
  className,
}: {
  filled: number;
  missing: string[];
  labels: Record<string, string>;
  className?: string;
}) {
  const t = useCopy(COPY);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-xs", className)}>
      <ProfileDots filled={filled} size="md" />
      <span className="tabular-nums font-semibold">
        {t.profileShort(filled, PROFILE_SECTIONS_TOTAL)}
      </span>
      {missing.length === 0 ? (
        <span className="text-primary">{t.complete}</span>
      ) : (
        <span className="text-muted-foreground">
          {t.missing} {missing.map((m) => labels[m] ?? m).join(t.listSep)}
        </span>
      )}
    </div>
  );
}
