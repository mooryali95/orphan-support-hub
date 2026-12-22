import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";

/**
 * The bar's controls that do not fit a phone's one row (the figure view, the language, «أثري»),
 * behind one labelled button. On wide screens the button is not drawn and the same controls
 * stand in the bar itself (`.hall-menu` in hall.css), so each control exists once.
 *
 * It opens by touch and keyboard, and closes on Escape, on a press outside, when the focus moves
 * on past it, and once one of its controls is used. Escape and a used control give the focus back
 * to the button. That Escape and that press are the menu's alone: the hall takes no step back, and
 * the shade under the sheet keeps the press (its click too) from the scene behind it.
 */
export function HallMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Node && !box.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div ref={box} className="hall-menu">
      {open && (
        <div className="hall-menu-shade" aria-hidden="true" onClick={() => setOpen(false)} />
      )}
      <button
        ref={button}
        type="button"
        className="chip hall-menu-btn"
        aria-label={label}
        aria-expanded={open}
        aria-controls="hallMenu"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
      </button>
      <div
        id="hallMenu"
        className="hall-menu-list"
        data-open={open ? "" : undefined}
        onClick={(e) => {
          if (!open || !(e.target as Element).closest("button, a")) return;
          setOpen(false);
          button.current?.focus();
        }}
      >
        {children}
      </div>
    </div>
  );
}
