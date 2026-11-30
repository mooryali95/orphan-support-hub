"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/ui/bottom-sheet", {
  ar: { close: "إغلاق" },
  en: { close: "Close" },
});

/**
 * أصناف الورقة: على الهاتف ورقةٌ سفلية بحافّةٍ علوية مستديرة ومقبض، وعلى الشاشة الأعرض
 * حوارٌ في الوسط. ومع `keepTarget` تبقى الورقة في ثلاثة أخماس الشاشة بلا تعتيم، فيظلّ
 * ما فُتحت عليه (الطفل، المكان، الكفالة) ظاهراً فوقها.
 */
export function bottomSheetClasses(keepTarget: boolean) {
  return {
    overlay: cn(
      "fixed inset-0 z-50 mo-overlay",
      keepTarget
        ? "bg-transparent sm:bg-foreground/25 sm:backdrop-blur-[3px]"
        : "bg-foreground/25 backdrop-blur-[3px]",
    ),
    content: cn(
      "fixed inset-x-0 bottom-0 z-50 grid w-full gap-4 overflow-y-auto overscroll-contain rounded-t-2xl border border-b-0 bg-background p-6 pt-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-16px_48px_-16px_rgb(0_0_0/0.35)] mo-sheet",
      keepTarget ? "max-h-[60dvh]" : "max-h-[90dvh]",
      "sm:inset-x-auto sm:bottom-auto sm:left-[50%] sm:top-[50%] sm:max-h-[85dvh] sm:max-w-lg sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-lg sm:border-b sm:pb-6 sm:pt-6",
    ),
  };
}

export const BottomSheet = DialogPrimitive.Root;
export const BottomSheetTrigger = DialogPrimitive.Trigger;
export const BottomSheetClose = DialogPrimitive.Close;

type ContentProps = React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  /** تُبقي ما فُتحت عليه الورقة ظاهراً على الهاتف، وتُعيد إليه التركيز عند الإغلاق. */
  keepTarget?: boolean;
  /** العنصر الذي فُتحت منه الورقة، ليعود إليه التركيز. */
  returnFocusTo?: React.RefObject<HTMLElement | null>;
};

export const BottomSheetContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  ContentProps
>(({ className, children, keepTarget = false, returnFocusTo, onCloseAutoFocus, ...props }, ref) => {
  const t = useCopy(COPY);
  const cls = bottomSheetClasses(keepTarget);
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={cls.overlay} />
      <DialogPrimitive.Content
        ref={ref}
        data-side="bottom"
        data-keep-target={keepTarget ? "" : undefined}
        className={cn(cls.content, className)}
        onCloseAutoFocus={(e) => {
          onCloseAutoFocus?.(e);
          const el = returnFocusTo?.current;
          if (!e.defaultPrevented && el?.isConnected) {
            e.preventDefault();
            el.focus();
          }
        }}
        {...props}
      >
        <span
          aria-hidden="true"
          className="absolute top-2.5 left-1/2 h-1.5 w-12 -translate-x-1/2 rounded-full bg-muted sm:hidden"
        />
        {children}
        <DialogPrimitive.Close className="absolute end-2.5 top-2.5 grid size-11 cursor-pointer place-items-center rounded-full opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-none">
          <X className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">{t.close}</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
});
BottomSheetContent.displayName = "BottomSheetContent";
