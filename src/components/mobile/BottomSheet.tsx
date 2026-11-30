import type { ReactNode } from "react";
import { X } from "lucide-react";

import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/mobile/BottomSheet", {
  ar: { close: "إغلاق" },
  en: { close: "Close" },
});

/**
 * ورقةٌ سفلية (vaul) للتدفّقات الأساسية على الهاتف: الدعم والمراجعة والإدخال السريع.
 * أعلاها ٩٠٪ من الشاشة، وتذييلها فوق المنطقة الآمنة، وزرّ الإغلاق ٤٤ بكسل.
 */
export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  footer,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const c = useCopy(COPY);
  return (
    <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
      <DrawerContent data-testid="bottom-sheet" className="max-h-[90dvh]">
        <DrawerHeader className="relative pe-14 text-start">
          <DrawerTitle>{title}</DrawerTitle>
          {description ? <DrawerDescription>{description}</DrawerDescription> : null}
          <DrawerClose
            aria-label={c.close}
            className="absolute end-2 top-2 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X aria-hidden="true" className="size-5" />
          </DrawerClose>
        </DrawerHeader>
        <div className="overflow-y-auto overscroll-contain px-4">{children}</div>
        {footer ? (
          <DrawerFooter className="pb-[calc(1rem+env(safe-area-inset-bottom))] [&_a]:min-h-11 [&_button]:min-h-11">
            {footer}
          </DrawerFooter>
        ) : (
          <div aria-hidden="true" className="h-[env(safe-area-inset-bottom)]" />
        )}
      </DrawerContent>
    </Drawer>
  );
}
