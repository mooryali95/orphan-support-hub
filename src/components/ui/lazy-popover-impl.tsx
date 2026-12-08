import type { ComponentProps, ReactElement, ReactNode } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** the loaded half of `LazyPopover`: the Radix popover itself, opened by the first press */
export default function LazyPopoverImpl({
  trigger,
  children,
  open,
  onOpenChange,
  content,
}: {
  trigger: ReactElement;
  children: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  content: Omit<ComponentProps<typeof PopoverContent>, "children">;
}) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent {...content}>{children}</PopoverContent>
    </Popover>
  );
}
