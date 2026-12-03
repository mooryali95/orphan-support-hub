import { useGivingCopy, type GivingTrack } from "@/config/giving-tracks";
import { CHILD_TRACKS } from "@/lib/child-support";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/support/ChildTrackTabs", {
  ar: { label: "نوع الدعم" },
  en: { label: "Type of support" },
});

/**
 * أبواب دعم الطفل الثلاثة على صفحته، حقيقيةً وتجريبية: تبديلها يغيّر اللوحة تحتها وحدها،
 * فلا انتقال ولا خريطة، ويبقى الطفل نفسه هو المدعوم.
 */
export function ChildTrackTabs({
  value,
  onChange,
  className,
}: {
  value: GivingTrack;
  onChange: (track: GivingTrack) => void;
  className?: string;
}) {
  const t = useCopy(COPY);
  const g = useGivingCopy();
  return (
    <div
      role="tablist"
      aria-label={t.label}
      data-child-tracks
      className={cn(
        "grid grid-cols-3 gap-1 rounded-2xl border border-border bg-card p-1",
        className,
      )}
    >
      {CHILD_TRACKS.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          data-kind={key}
          onClick={() => onChange(key)}
          className={cn(
            "min-h-11 rounded-xl px-2 py-2 text-sm font-semibold transition-colors",
            value === key
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {g.tracks[key].name}
        </button>
      ))}
    </div>
  );
}
