import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export type JumpItem = {
  /** id of the heading or section the chip scrolls to */
  id: string;
  label: string;
};

/**
 * فهرس الصفحة الطويلة: شريطٌ ملتصق تحت الرأس، رقاقةٌ لكلّ قسمٍ موجود فعلاً في الصفحة، والرقاقة
 * التي يقرأ الزائر قسمها الآن مميَّزة. روابط مراسٍ عادية: تعمل بلا سكربت، ويقفز بها قارئ الشاشة
 * ولوحة المفاتيح. لا يحذف شيئاً ولا يطوي قسماً، يختصر الطريق إليه فقط.
 *
 * `fixed`: الأقسام كلّها في الصفحة من الخادم (الرئيسية)، فتُرسم الرقاقات من أول إطار. بلا `fixed`
 * (لوحةٌ تصل بياناتها لاحقاً) تظهر الرقاقة حين يظهر قسمها، والارتفاع محجوزٌ فلا يقفز ما تحته.
 */
export function SectionJump({
  items,
  label,
  fixed = false,
  className,
}: {
  items: JumpItem[];
  label: string;
  fixed?: boolean;
  className?: string;
}) {
  const [present, setPresent] = useState<string[]>(() => (fixed ? items.map((i) => i.id) : []));
  const [active, setActive] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const ids = items.map((i) => i.id).join("|");

  // which sections exist: lazy panels arrive after the first paint, so the list is re-read when
  // the page's tree changes (one frame at most per burst).
  useEffect(() => {
    if (fixed) return;
    const wanted = ids.split("|");
    let frame = 0;
    const read = () => {
      frame = 0;
      const found = wanted.filter((id) => document.getElementById(id));
      setPresent((prev) => (prev.join("|") === found.join("|") ? prev : found));
    };
    read();
    const root = document.getElementById("main") ?? document.body;
    const seen = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(read);
    });
    seen.observe(root, { childList: true, subtree: true });
    return () => {
      seen.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ids, fixed]);

  // the bar's height joins the header's in the anchor offset (styles.css `scroll-padding-top`)
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const root = document.documentElement;
    const write = () => root.style.setProperty("--jump-h", `${nav.offsetHeight}px`);
    write();
    const sized = new ResizeObserver(write);
    sized.observe(nav);
    return () => {
      sized.disconnect();
      root.style.removeProperty("--jump-h");
    };
  }, []);

  // scroll spy: the last section whose top has passed under the sticky bars
  const shown = present.join("|");
  useEffect(() => {
    const list = shown ? shown.split("|") : [];
    if (list.length === 0) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const line = (navRef.current?.getBoundingClientRect().bottom ?? 0) + 24;
      let current: string | null = null;
      for (const id of list) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [shown]);

  // keep the active chip in view inside the bar, without moving the page
  useEffect(() => {
    const list = listRef.current;
    if (!list || !active) return;
    const chip = list.querySelector<HTMLElement>(`[data-jump="${CSS.escape(active)}"]`);
    if (!chip) return;
    const box = list.getBoundingClientRect();
    const at = chip.getBoundingClientRect();
    if (at.left < box.left + 16 || at.right > box.right - 16) {
      list.scrollBy({ left: at.left - box.left - (box.width - at.width) / 2 });
    }
  }, [active]);

  const chips = items.filter((i) => present.includes(i.id));

  return (
    <nav
      ref={navRef}
      aria-label={label}
      data-section-jump
      className={cn(
        "sticky top-[var(--header-h,0px)] z-40 min-h-13 border-b border-border/70 bg-background/90 backdrop-blur print:hidden",
        chips.length < 2 && "invisible",
        className,
      )}
    >
      <ul
        ref={listRef}
        className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-3 [scrollbar-width:none]"
      >
        {chips.map((i) => {
          const on = active === i.id;
          return (
            <li key={i.id} className="shrink-0">
              <a
                href={`#${i.id}`}
                data-jump={i.id}
                aria-current={on ? "location" : undefined}
                className="group inline-flex min-h-13 items-center px-1 text-small font-semibold whitespace-nowrap"
              >
                <span
                  className={cn(
                    "inline-flex min-h-9 items-center rounded-full px-3.5 transition-[background-color,color] duration-[var(--dur-1)] motion-reduce:transition-none",
                    on
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground group-hover:bg-secondary group-hover:text-foreground",
                  )}
                >
                  {i.label}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
