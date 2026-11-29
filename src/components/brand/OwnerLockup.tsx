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
        className={cn("text-sm font-bold", onDark ? "text-white" : "text-foreground", className)}
        data-brand-owner
      >
        <span aria-hidden="true">{b.ownerShort}</span>
        <span className="sr-only">{b.ownerLockup}</span>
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
 * شعار الندوة متّجهاً، مرسوماً من شعار موقعها الرسمي (مؤقّت حتى يصل الملف الأم). نصٌّ كحلي على
 * الفاتح، ونصٌّ أبيض على الداكن بلا لوح؛ والحرف W سماويٌّ في الحالين. ملفّات SVG عبر <img> فتُخزَّن
 * ولا تدخل حزمة الصفحة. `tone`: `auto` يتبع المظهر، `light` للأسطح الفاتحة دائماً، `dark` للداكنة.
 * `symbol` يعرض حرف W وحده (للرأس على الجوال وما دون 40px)؛ الشعار الكامل بنصّيه لـ40px فأكثر.
 */
export function WamyLogo({
  className,
  tone = "auto",
  symbol = false,
}: {
  className?: string;
  tone?: "auto" | "light" | "dark";
  symbol?: boolean;
}) {
  const b = brandFor(useLocale());
  if (symbol) {
    return (
      <img
        src="/brand/wamy-w.svg"
        alt={b.ownerLogoAlt}
        width={290}
        height={186}
        decoding="async"
        className={cn("w-auto", className)}
      />
    );
  }
  // auto: both files are candidates, and lazy keeps the hidden (display:none) one from downloading
  const img = (src: string, cls?: string, alt = b.ownerLogoAlt) => (
    <img
      src={src}
      alt={alt}
      width={1431}
      height={402}
      decoding="async"
      loading={tone === "auto" ? "lazy" : undefined}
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

/** شعار الندوة بالألوان على لوحٍ عاجيّ بحافّةٍ ذهبية، لسطحٍ لا يناسبه الشعار الأبيض. */
export function OwnerLogoPlate({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-2xl border border-[color:var(--gold)]/40 bg-[color:var(--seal-ground)] px-5 py-4",
        className,
      )}
    >
      <WamyLogo tone="light" className="h-auto w-full max-w-[16rem]" />
    </span>
  );
}

/**
 * العلامة المؤسسية: شعار الندوة أولاً (المالك)، ثم خطٌّ شعريّ ذهبيّ في وسط فراغٍ متساوٍ، ثم علامة
 * كهاتين اسماً للمنتَج بارتفاع 0.8 من شعار الندوة. الترتيب نفسه في كل مكان (الرأس والتذييل والدخول
 * والكشف ولوحة الصفحة الأولى). `size="sm"` لرأس الصفحة: ما دون sm يظهر حرف W وحده، فلا يُصغَّر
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
    <span className={cn("flex items-center", sm ? "gap-2.5 sm:gap-3" : "gap-3.5", className)}>
      {sm && <WamyLogo symbol className="h-6 shrink-0 sm:hidden" />}
      {/* the wrapper hides the full logo on phones: the theme rule sets display on the img itself */}
      <span className={cn("shrink-0", sm && "hidden sm:inline-flex")}>
        <WamyLogo tone={onDark ? "dark" : "auto"} className={sm ? "h-9" : "h-10"} />
      </span>
      <span
        aria-hidden="true"
        className={cn("h-7 w-px shrink-0", onDark ? "bg-white/40" : "bg-[color:var(--gold)]/60")}
      />
      <KahataynMark
        compact
        tone={onDark ? "white" : "color"}
        className={cn("w-auto shrink-0", sm ? "h-7" : "h-8")}
      />
      <span
        className={cn(
          "font-serif leading-none font-bold",
          sm ? "text-xl max-sm:hidden" : "text-2xl",
          onDark ? "text-white" : "text-primary",
        )}
      >
        {b.name}
      </span>
    </span>
  );
}

/**
 * لوحة الملكية في الصفحة الأولى، بترتيب الرأس نفسه: «منصّةٌ من» ثم شعار الندوة أبيضَ على الحقل
 * النبيذي بلا لوح، ثم خطٌّ ذهبيّ، ثم علامة كهاتين على قرصها واسم المنصّة. شعار الندوة بعرض 0.6 من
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
      <BrandHalo className="-start-[22%] -top-[12%] h-[125%] text-[color:var(--bridge-bright)] opacity-25" />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-2.5 rounded-[1.25rem] border"
        style={{ borderColor: "color-mix(in oklch, var(--bridge-bright) 38%, transparent)" }}
      />
      <span className="relative block text-xs font-semibold text-white/80" data-brand-owner>
        {b.ownerLockup}
      </span>
      <WamyLogo tone="dark" className="relative mx-auto mt-3 h-auto w-[60%] max-w-[13rem]" />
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
