import type { ReactNode } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** نافذة الجرس، تُحمَّل كسولةً عند أوّل نقرة وتُفتح مباشرةً (انظر `Inbox`). */
export default function InboxPopover({
  label,
  className,
  trigger,
  onClose,
  children,
}: {
  label: string;
  className: string;
  trigger: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Popover defaultOpen onOpenChange={(o) => !o && onClose()}>
      <PopoverTrigger aria-label={label} className={className}>
        {trigger}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="theme-light w-[min(92vw,24rem)] bg-white p-0 text-foreground"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
