import type { ReactNode } from "react";

import { OwnerLogoPlate, OwnerName } from "@/components/brand/OwnerLockup";
import { StrokeRule } from "@/components/brand/StrokeMotif";
import { cn } from "@/lib/utils";

/*
 * لحظات الملكية خارج الرأس والتذييل (docs/design/wamy-identity.ar.md): شريط التزكية بعد البطل،
 * والترويسة الرسمية للإيصال وصفحة الشكر. في وحدةٍ مستقلّة عن OwnerLockup كي لا يحملها مدخل كل
 * صفحة؛ والشعار نفسه من OwnerLogoPlate وحده.
 */

/** الخيط الذهبي بين اللوح وما يجاوره، لا يُقرأ. */
function GoldHairline({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("h-8 w-px shrink-0 bg-[color:var(--gold)]/60", className)}
    />
  );
}

/**
 * شريط التزكية بعد البطل (الرئيسية، /how-it-works، /support): على الهاتف الشعار بعرض 160px فوق
 * جملة الملكية، ومن sm الشعار 40px وجملة الملكية في سطر. الاسم بجواره نصّاً، فالشعار زخرفيّ.
 */
export function OwnerEndorsementBand({ className }: { className?: string }) {
  return (
    <div data-owner-band className={cn("border-y border-border/70 bg-secondary/30", className)}>
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 py-6 text-center sm:flex-row sm:justify-center sm:gap-4 sm:text-start">
        <OwnerLogoPlate variant="band" decorative priority={false} />
        <GoldHairline className="max-sm:hidden" />
        <p className="text-pretty">
          <OwnerName large />
        </p>
      </div>
    </div>
  );
}

/**
 * الترويسة الرسمية للإيصال وصفحة الشكر: الشعار على لوحه، ثم «//» فاصلاً، ثم العنوان. سطر الثقة
 * («جزاك الله خيرًا. استلمت الندوة دعمك…») يُمرَّر في `trust`، والمستدعي لا يعطيه إلا لدفعٍ مؤكَّد.
 */
export function OwnerLetterhead({
  children,
  trust,
  className,
}: {
  children: ReactNode;
  trust?: string | null | undefined;
  className?: string;
}) {
  return (
    <div data-owner-letterhead className={cn("text-center", className)}>
      <OwnerLogoPlate variant="letterhead" priority />
      <div className="relative my-4">
        <span aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-border" />
        <StrokeRule className="relative" />
      </div>
      {children}
      {trust && (
        <p className="mt-3 text-body text-foreground text-pretty" data-owner-trust>
          {/* رقم الإيصال كلمةٌ واحدة: لا ينكسر عند شرطته على الهاتف */}
          {trust.split(/(G-[\w-]+)/).map((part, i) =>
            i % 2 ? (
              <bdi key={i} dir="ltr" className="whitespace-nowrap">
                {part}
              </bdi>
            ) : (
              part
            ),
          )}
        </p>
      )}
    </div>
  );
}
