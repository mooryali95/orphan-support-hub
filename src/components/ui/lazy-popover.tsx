import {
  cloneElement,
  lazy,
  Suspense,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";

import type { PopoverContent } from "@/components/ui/popover";

const Impl = lazy(() => import("@/components/ui/lazy-popover-impl"));

type TriggerProps = {
  onClick?: (e: unknown) => void;
  "aria-expanded"?: boolean;
  "aria-haspopup"?: "dialog";
};

/**
 * A popover whose Radix code (popper, focus scope, scroll lock) loads on the first press of its
 * trigger, not with the page: the trigger renders as itself until then (page budget, the shared
 * trial header). `trigger` is one button element; `open`/`onOpenChange` may control it.
 */
export function LazyPopover({
  trigger,
  children,
  open: controlled,
  onOpenChange,
  content,
}: {
  trigger: ReactElement<TriggerProps>;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  content?: Omit<ComponentProps<typeof PopoverContent>, "children">;
}) {
  const [own, setOwn] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const open = controlled ?? own;
  const setOpen = (v: boolean) => {
    setOwn(v);
    onOpenChange?.(v);
  };
  const idle = cloneElement(trigger, {
    "aria-expanded": false,
    "aria-haspopup": "dialog",
    onClick: () => {
      setLoaded(true);
      setOpen(true);
    },
  });
  if (!loaded && !open) return idle;
  return (
    <Suspense fallback={idle}>
      <Impl trigger={trigger} open={open} onOpenChange={setOpen} content={content ?? {}}>
        {children}
      </Impl>
    </Suspense>
  );
}
