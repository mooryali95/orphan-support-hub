import { KahataynMark } from "@/components/brand/KahataynMark";
import { brandFor } from "@/config/brand";
import { useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

/**
 * سطر الملكية بجوار علامة المنصّة: «منصّةٌ من الندوة العالمية للشباب الإسلامي». نصٌّ لا صورة،
 * يُقرأ من brand.json (`owner`) عبر brandFor، فيتبع اللغة ويبقى حادّاً على كل شاشة.
 * `compact` للشاشات الضيّقة: «منصّةٌ من الندوة» / «A WAMY platform» نصّاً مقروءاً يحفظ بيان الملكية،
 * والسطر كاملاً لقارئ الشاشة.
 */
export function OwnerLine({
  className,
  compact = false,
  onDark = false,
}: {
  className?: string;
  compact?: boolean;
  onDark?: boolean;
}) {
  const b = brandFor(useLocale());
  if (compact) {
    return (
      <span
        className={cn(
          "text-start text-[0.6875rem] leading-4 font-bold whitespace-nowrap sm:text-xs",
          onDark ? "text-white" : "text-foreground",
          className,
        )}
        data-brand-owner
      >
        <span aria-hidden="true">{b.ownerLockupShort}</span>
        <span className="sr-only">{b.ownerLockup}</span>
      </span>
    );
  }
  return (
    <span
      className={cn(
        "text-start text-[0.6875rem] leading-5 font-semibold whitespace-nowrap sm:text-xs",
        onDark ? "text-white/85" : "text-foreground",
        className,
      )}
      data-brand-owner
    >
      {b.ownerLockup}
    </span>
  );
}

/**
 * شعار الندوة: الصورة النقطية المأخوذة من محاضر الندوة (public/brand/wamy-logo.png)، على لوحٍ فاتح
 * دائماً حتى يصل ملفٌّ متّجهٌ رسمي. لا نسخة بيضاء ولا حرفٌ مقصوص: الشعار كاملاً أو الاسم نصّاً.
 * صورةٌ واحدة لها اسمٌ مقروء، فلا يُعلَن الشعار مرّتين.
 */
export function WamyLogo({ className }: { className?: string }) {
  const b = brandFor(useLocale());
  return (
    <img
      src="/brand/wamy-logo.png"
      alt={b.ownerLogoAlt}
      width={640}
      height={179}
      decoding="async"
      className={cn("w-auto", className)}
    />
  );
}

/** شعار الندوة على لوحه العاجيّ بحافّةٍ ذهبية: الطريقة الوحيدة لعرض الشعار على أيّ سطح. */
export function OwnerLogoPlate({
  className,
  logoClassName,
}: {
  className?: string;
  logoClassName?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-md border border-[color:var(--gold)]/25 bg-white px-3 py-2",
        className,
      )}
    >
      <WamyLogo className={cn("h-auto w-full max-w-[16rem]", logoClassName)} />
    </span>
  );
}

/**
 * العلامة المؤسسية: شعار الندوة أولاً (المالك)، ثم خطٌّ شعريّ ذهبيّ في وسط فراغٍ متساوٍ، ثم علامة
 * كهاتين اسماً للمنتَج بارتفاع 0.8 من شعار الندوة. الترتيب نفسه في كل مكان (الرأس والتذييل والدخول
 * والكشف ولوحة الصفحة الأولى). `size="sm"` لرأس الصفحة: ما دون sm يظهر اسم المالك نصّاً، فلا يُصغَّر
 * الشعار بنصّيه إلى ما لا يُقرأ.
 */
export function InstitutionLockup({
  className,
  size = "md",
  onDark = false,
}: {
  className?: string;
  size?: "sm" | "md";
  onDark?: boolean;
}) {
  const b = brandFor(useLocale());
  const sm = size === "sm";
  return (
    <span
      className={cn("flex items-center", sm ? "gap-2 sm:gap-3" : "gap-2.5 sm:gap-3.5", className)}
    >
      {/* below sm the small lockup is the owner's name as text (OwnerLine), never a plate scaled
          into a cropped glyph; from sm up the full plate, gold hairline and product mark */}
      {sm && <OwnerLine compact onDark={onDark} className="sm:hidden" />}
      <OwnerLogoPlate
        className={cn("shrink-0", sm ? "px-2 py-1 max-sm:hidden" : "px-2 py-1")}
        logoClassName={sm ? "h-8 w-auto max-w-none" : "h-8 w-auto max-w-none sm:h-10"}
      />
      <span
        aria-hidden="true"
        className={cn(
          sm ? "mx-1 h-7 w-px shrink-0 max-sm:hidden" : "mx-1 h-7 w-px shrink-0",
          onDark ? "bg-white/40" : "bg-[color:var(--gold)]/60",
        )}
      />
      <KahataynMark
        compact
        tone={onDark ? "white" : "color"}
        className={cn("w-auto shrink-0", sm ? "h-7 max-sm:hidden" : "h-7 sm:h-8")}
      />
      <span
        className={cn(
          "font-serif leading-none font-bold",
          sm ? "text-xl max-sm:hidden" : "text-xl sm:text-2xl",
          onDark ? "text-white" : "text-primary",
        )}
      >
        {b.name}
      </span>
    </span>
  );
}

/**
 * لوحة الملكية في الصفحة الأولى، بترتيب الرأس نفسه: «منصّةٌ من» ثم شعار الندوة على لوحه الفاتح، ثم خطٌّ ذهبيّ، ثم علامة كهاتين على قرصها واسم المنصّة. شعار الندوة بعرض 0.7 من
 * عرض اللوحة الداخلي، والقرص أصغر منه، فلا تتنافس العلامتان.
 */
export function OwnerPlate({ className }: { className?: string }) {
  const b = brandFor(useLocale());
  return (
    <figure
      className={cn(
        "mural-placeholder relative overflow-hidden rounded-[1.75rem] px-6 py-9 text-center shadow-lift lg:py-11",
        className,
      )}
    >
      <span className="relative block text-xs font-semibold text-white/80" data-brand-owner>
        {b.ownerLockup}
      </span>
      <span
        aria-hidden="true"
        className="relative mx-auto my-6 block h-px w-16"
        style={{ background: "var(--bridge-bright)" }}
      />
      <span
        className="relative mx-auto grid size-20 place-items-center rounded-full bg-white shadow-[0_18px_40px_-18px_rgb(0_0_0/0.55)] lg:size-24"
        // the disc sits on white in both modes, so it keeps the light wine instead of dark mode's ivory
        style={{ "--primary": "var(--logo)" } as React.CSSProperties}
      >
        <KahataynMark compact className="h-[62%] w-auto" />
      </span>
      <figcaption className="relative mt-4 font-display text-2xl font-bold text-white">
        {b.name}
      </figcaption>
    </figure>
  );
}
