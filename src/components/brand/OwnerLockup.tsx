import { BrandHalo } from "@/components/brand/BrandPattern";
import { KahataynMark } from "@/components/brand/KahataynMark";
import { brandFor } from "@/config/brand";
import { useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

/**
 * سطر الملكية بجوار علامة المنصّة: «منصّةٌ من الندوة العالمية للشباب الإسلامي». نصٌّ لا صورة،
 * يُقرأ من brand.json (`owner`) عبر brandFor، فيتبع اللغة ويبقى حادّاً على كل شاشة.
 * `compact` يُبقي الاسم المختصر (الندوة / WAMY) للشاشات الضيّقة، والسطر كاملاً في `title`.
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
        title={b.ownerLockup}
        className={cn("text-sm font-bold", onDark ? "text-white" : "text-foreground", className)}
        data-brand-owner
      >
        {b.ownerShort}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "max-w-[15rem] text-start text-xs leading-5 font-semibold text-balance",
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
 * شعار الندوة متّجهاً، مرسوماً من شعار موقعها الرسمي (يُستبدل بالملف الأم حين يصل). نصٌّ كحلي على
 * الفاتح، ونصٌّ أبيض على الداكن بلا لوح؛ والحرف W سماويٌّ في الحالين. ملفّا SVG عبر <img> فيُخزَّنان
 * ولا يدخلان حزمة الصفحة. `tone`: `auto` يتبع المظهر، `light` للأسطح الفاتحة دائماً، `dark` للداكنة.
 */
export function WamyLogo({
  className,
  tone = "auto",
}: {
  className?: string;
  tone?: "auto" | "light" | "dark";
}) {
  const b = brandFor(useLocale());
  const img = (src: string, cls?: string, alt = b.ownerLogoAlt) => (
    <img
      src={src}
      alt={alt}
      width={1431}
      height={402}
      decoding="async"
      className={cn("w-auto", cls, className)}
    />
  );
  if (tone === "light") return img("/brand/wamy-logo.svg");
  if (tone === "dark") return img("/brand/wamy-logo-white.svg");
  return (
    <>
      {img("/brand/wamy-logo.svg", "wamy-on-light")}
      {img("/brand/wamy-logo-white.svg", "wamy-on-dark", "")}
    </>
  );
}

/** شعار الندوة كبيراً على لوحٍ فاتح (لوحة الصفحة الأولى). */
export function OwnerLogoPlate({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-2xl bg-white px-5 py-4 shadow-[0_18px_40px_-22px_rgb(0_0_0/0.5)]",
        className,
      )}
    >
      <WamyLogo tone="light" className="h-auto w-full max-w-[16rem]" />
    </span>
  );
}

/**
 * العلامة المؤسسية: شعار الندوة أولاً (العلامة الأولى)، ثم خطٌّ شعريّ، ثم علامة كهاتين اسماً
 * للمنتَج. `size="sm"` لرأس الصفحة على الجوال حتى لا يتجاوز ارتفاعه.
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
  return (
    <span className={cn("flex items-center", size === "sm" ? "gap-1.5 sm:gap-2" : "gap-3", className)}>
      <WamyLogo
        tone={onDark ? "dark" : "auto"}
        className={cn("shrink-0", size === "sm" ? "h-6 sm:h-8" : "h-9")}
      />
      <span
        aria-hidden="true"
        className={cn("h-6 w-px shrink-0", onDark ? "bg-white/35" : "bg-border")}
      />
      <KahataynMark
        compact
        tone={onDark ? "white" : "color"}
        className={cn("w-auto shrink-0", size === "sm" ? "h-6 sm:h-7" : "h-8")}
      />
      <span
        className={cn(
          "font-serif leading-none font-bold",
          size === "sm" ? "hidden text-lg lg:inline" : "text-xl",
          onDark ? "text-white" : "text-primary",
        )}
      >
        {b.name}
      </span>
    </span>
  );
}

/**
 * لوحة الملكية في الصفحة الأولى: علامة كهاتين على قرصٍ أبيض فوق الحقل النبيذي، ثم اسم المنصّة
 * وسطر «منصّةٌ من الندوة»، ثم شعار الندوة على لوحه الفاتح. تقول لمن المنصّة قبل أي كلام.
 */
export function OwnerPlate({ className }: { className?: string }) {
  const b = brandFor(useLocale());
  return (
    <figure
      className={cn(
        "mural-placeholder relative overflow-hidden rounded-[1.75rem] px-6 py-9 text-center shadow-lift lg:py-12",
        className,
      )}
    >
      <BrandHalo className="-start-[22%] -top-[12%] h-[125%] text-[color:var(--bridge-bright)] opacity-25" />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-2.5 rounded-[1.25rem] border"
        style={{ borderColor: "color-mix(in oklch, var(--bridge-bright) 38%, transparent)" }}
      />
      <span
        className="relative mx-auto grid size-28 place-items-center rounded-full bg-white shadow-[0_18px_40px_-18px_rgb(0_0_0/0.55)] lg:size-36"
        // the disc sits on white in both modes, so it keeps the light wine instead of dark mode's ivory
        style={{ "--primary": "var(--logo)" } as React.CSSProperties}
      >
        <KahataynMark compact className="h-[62%] w-auto" />
      </span>
      <figcaption className="relative mt-5 text-white">
        <span className="block font-display text-2xl font-bold">{b.name}</span>
        <span className="mt-1 block text-sm text-white/85" data-brand-owner>
          {b.ownerLockup}
        </span>
      </figcaption>
      <OwnerLogoPlate className="relative mt-6 w-full max-w-[15rem] px-4 py-3" />
    </figure>
  );
}
