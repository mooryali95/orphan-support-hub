import { useEffect, useState } from "react";

/** ورقةٌ أو حوارٌ مفتوح (Radix/vaul يضعان `role="dialog"` و`data-state="open"`). */
export const OPEN_OVERLAY_SELECTOR =
  '[role="dialog"][data-state="open"], [data-vaul-drawer][data-state="open"]';

export function overlayOpenIn(root: ParentNode): boolean {
  return root.querySelector(OPEN_OVERLAY_SELECTOR) !== null;
}

/**
 * يتابع فتح أيّ ورقة أو حوار في الصفحة، فيختفي الزرّ اللاصق ولا يطفو فوق ورقة الدعم.
 */
export function useOverlayOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const check = () => setOpen(overlayOpenIn(document.body));
    check();
    const mo = new MutationObserver(check);
    mo.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-state"],
    });
    return () => mo.disconnect();
  }, []);
  return open;
}
