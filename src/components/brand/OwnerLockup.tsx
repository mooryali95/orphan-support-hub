import type { ReactNode } from "react";

import { KahataynMark } from "@/components/brand/KahataynMark";
import { brandFor } from "@/config/brand";
import { useLocale } from "@/lib/locale";
import { profilePdfFor } from "@/lib/profile-pdf";
import { cn } from "@/lib/utils";

/*
 * هوية الندوة في «كهاتين» (docs/design/wamy-identity.ar.md): علامةٌ مؤيَّدة. «كهاتين» اسم المنتج،
 * والندوة المالك الظاهر في كل لحظة ثقة. هذا الملفّ وحده يشير إلى شعار الندوة؛ وكل النصوص من
 * brand.json (`owner`) عبر brandFor. لا اعتماد ولا إشراف ولا شراكة ولا تدقيق: ملكيةٌ فقط.
 */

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
          "text-start text-caption leading-4 font-bold whitespace-nowrap",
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
        "text-start text-caption leading-5 font-semibold whitespace-nowrap sm:text-small",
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
 * دائماً حتى يصل ملفٌّ متّجهٌ رسمي. لا نسخة بيضاء ولا حرفٌ مقصوص ولا إعادة تلوين: الشعار كاملاً أو
 * الاسم نصّاً. `decorative` حين يجاوره اسم المالك نصّاً، فلا يُعلَن مرّتين. `priority` لما فوق الطيّ
 * (الرأس والترويسة)، و`priority={false}` يؤجّله لما تحته.
 */
export function WamyLogo({
  className,
  decorative = false,
  priority,
}: {
  className?: string;
  decorative?: boolean;
  priority?: boolean;
}) {
  const b = brandFor(useLocale());
  return (
    <img
      src="/brand/wamy-logo.png"
      alt={decorative ? "" : b.ownerLogoAlt}
      width={640}
      height={179}
      decoding="async"
      {...(priority === true ? { loading: "eager" as const, fetchPriority: "high" as const } : {})}
      {...(priority === false ? { loading: "lazy" as const } : {})}
      className={cn("w-auto", className)}
    />
  );
}

/**
 * مقاسات اللوح: مساحةٌ خالية حول الشعار تساوي ثلث ارتفاعه، وأدنى ارتفاعٍ للشعار 28px.
 * `band` و`footer` بعرضٍ ثابت على الهاتف (160 و200) وبارتفاعٍ ثابت من sm (40 و48).
 */
const PLATE = {
  header: { plate: "p-2.5", logo: "h-7 max-w-none" },
  band: { plate: "p-4 sm:p-3.5", logo: "h-auto w-40 max-w-none sm:h-10 sm:w-auto" },
  footer: { plate: "p-5 sm:p-4", logo: "h-auto w-50 max-w-none sm:h-12 sm:w-auto" },
  letterhead: { plate: "p-3.5", logo: "h-10 max-w-none" },
} as const;
export type OwnerPlateVariant = keyof typeof PLATE;

/**
 * شعار الندوة على لوحه الأبيض بحافّةٍ ذهبية: الطريقة الوحيدة لعرض الشعار على أيّ سطح. اللوح
 * أبيض في كل مظهر (`owner-plate` في styles.css: forced-color-adjust none، وإطار CanvasText في
 * الألوان القسرية، وحافّةٌ ذهبية أقوى في الداكن)، ولا حركة عليه.
 */
export function OwnerLogoPlate({
  className,
  logoClassName,
  variant,
  decorative = false,
  priority,
}: {
  className?: string;
  logoClassName?: string;
  variant?: OwnerPlateVariant;
  decorative?: boolean;
  priority?: boolean;
}) {
  const v = variant ? PLATE[variant] : null;
  return (
    <span
      data-owner-plate
      className={cn(
        "owner-plate inline-flex items-center justify-center rounded-md border bg-white",
        v ? v.plate : "px-3 py-2",
        className,
      )}
    >
      <WamyLogo
        decorative={decorative}
        {...(priority !== undefined ? { priority } : {})}
        className={cn(v ? v.logo : "h-auto w-full max-w-64", logoClassName)}
      />
    </span>
  );
}

/** «منصّةٌ من» بخطٍّ أصغر، ثم اسم المالك؛ وفي غير العربية الاسم الكامل ثم (WAMY) أوّل مرّة. */
export function OwnerName({ large = false }: { large?: boolean }) {
  const locale = useLocale();
  const b = brandFor(locale);
  return (
    <span data-brand-owner>
      <span className="text-caption font-normal text-muted-foreground">{b.ownerLockupPrefix}</span>{" "}
      <span className={cn("font-semibold text-foreground", large ? "text-body" : "text-small")}>
        {b.ownerName}
        {locale !== "ar" && (
          <>
            {" ("}
            <bdi>{b.ownerShort}</bdi>
            {")"}
          </>
        )}
      </span>
    </span>
  );
}

/**
 * the owner's English line in two lines on a phone, beside the sponsor button (`cta`) or the bell too
 * (`bell`): under the width where it stops fitting it is as wide as its own words, so the mark stays
 * beside it. The Arabic line fits whole at 320.
 */
const WRAP = { cta: "max-[323px]:max-w-18", bell: "max-[397px]:max-w-18" } as const;

/**
 * العلامة المؤسسية: شعار الندوة أولاً (المالك)، ثم خطٌّ شعريّ ذهبيّ في وسط فراغٍ متساوٍ، ثم علامة
 * كهاتين اسماً للمنتَج. الترتيب نفسه في كل مكان. `variant="header"` (أو `size="sm"`) لرأس الصفحة:
 * ما دون sm يظهر اسم المالك نصّاً، فلا يُصغَّر الشعار بنصّيه إلى ما لا يُقرأ. `kind="sample"` في
 * التجربة: رقاقة «عيّنة» بجوار علامة كهاتين وحدها، لا بجوار شعار الندوة (الملكية حقيقية).
 */
export function InstitutionLockup({
  className,
  size = "md",
  variant,
  kind = "real",
  sampleChip,
  priority,
  onDark = false,
  wrap,
}: {
  className?: string;
  size?: "sm" | "md";
  variant?: "header" | "page";
  kind?: "real" | "sample";
  /** the trial's «عيّنة» chip (trial-slots `markChip`), passed in by the header */
  sampleChip?: ReactNode;
  priority?: boolean;
  onDark?: boolean;
  /** beside other controls on a phone: the owner's line may take two lines, only when one does not fit */
  wrap?: keyof typeof WRAP | undefined;
}) {
  const locale = useLocale();
  const b = brandFor(locale);
  const sm = (variant ?? (size === "sm" ? "header" : "page")) === "header";
  return (
    <span
      className={cn(
        "flex items-center",
        sm ? "gap-2 max-[359px]:gap-1.5 sm:gap-3" : "gap-2.5 sm:gap-3.5",
        className,
      )}
    >
      {/* below sm the small lockup is the owner's name as text (OwnerLine), never a plate scaled
          into a cropped glyph; from sm up the full plate, gold hairline and product mark */}
      {sm && (
        <OwnerLine
          compact
          onDark={onDark}
          // the trial bar also holds the mark, the pill and its one button: on narrow phones the
          // owner line takes two lines inside the 44px bar instead of pushing the button out
          className={cn(
            "sm:hidden",
            kind === "sample" && "max-[419px]:max-w-24 max-[419px]:whitespace-normal",
            wrap && cn("whitespace-normal", locale !== "ar" && WRAP[wrap]),
          )}
        />
      )}
      <OwnerLogoPlate
        variant="header"
        className={cn("shrink-0", sm && "max-sm:hidden")}
        {...(priority !== undefined ? { priority } : {})}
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
        className={cn(
          "w-auto shrink-0",
          // phones (real and trial headers, owner approved): the product mark (h-6) beside the
          // owner's name, so the page is visibly Kahatayn's; the WAMY logo is never scaled or
          // cropped for it
          sm ? "h-6 sm:h-7" : "h-7 sm:h-8",
        )}
      />
      <span
        className={cn(
          "font-serif text-h3 leading-none font-bold",
          sm ? "max-sm:hidden" : "sm:text-h2",
          onDark ? "text-white" : "text-primary",
        )}
      >
        {b.name}
      </span>
      {kind === "sample" && sampleChip && (
        <span className={cn("shrink-0", sm && "max-sm:hidden")} data-sample-chip>
          {sampleChip}
        </span>
      )}
    </span>
  );
}

/**
 * توقيع التذييل: اللوح (200px على الهاتف، 48px من sm)، ثم علامة كهاتين، وجملة الملكية، وسطر
 * الترخيص، ورابط الملف التعريفي من md. في التجربة رقاقة «عيّنة» بجوار علامة كهاتين وحدها.
 */
export function OwnerFooterSignature({
  children,
  profileLabel,
  sampleChip,
}: {
  children?: ReactNode;
  /** the trial's «عيّنة» chip, by the Kahatayn mark only */
  sampleChip?: ReactNode;
  /** the footer's own «الملف التعريفي (PDF، … كيلوبايت)» label, so the copy lives once */
  profileLabel: (kb: number) => string;
}) {
  const locale = useLocale();
  const b = brandFor(locale);
  const profile = profilePdfFor(locale);
  return (
    <div data-owner-signature className="min-w-0">
      <div className="flex flex-wrap items-center gap-3">
        <OwnerLogoPlate variant="footer" decorative priority={false} />
        <span aria-hidden="true" className="h-8 w-px shrink-0 bg-[color:var(--gold)]/60" />
        <KahataynMark compact className="h-7 w-auto shrink-0" />
        <span className="font-serif text-h3 leading-none font-bold text-primary">{b.name}</span>
        {sampleChip && <span data-sample-chip>{sampleChip}</span>}
      </div>
      <p className="mt-3 text-pretty">
        <OwnerName large />
      </p>
      {children}
      <p className="mt-3 max-w-md text-caption text-muted-foreground" data-brand-rights>
        {b.ownerRights}
      </p>
      <a
        href={profile.href}
        download
        data-owner-profile
        className="mt-1 hidden min-h-11 items-center rounded-md text-small text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:inline-flex"
      >
        {profileLabel(profile.kb)}
      </a>
    </div>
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
      <span className="relative block text-caption font-semibold text-white/80" data-brand-owner>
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
      <figcaption className="relative mt-4 font-display text-h2 font-bold text-white">
        {b.name}
      </figcaption>
    </figure>
  );
}
