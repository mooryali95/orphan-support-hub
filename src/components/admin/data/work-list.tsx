import { Search, X } from "lucide-react";
import { useRef, type KeyboardEvent, type RefObject } from "react";

import { useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

import { SELECT } from "./shared";
import { WORK_COPY } from "./work-copy";

export { useWorkErr } from "./work-errors";
export { ROW_FOCUS } from "./shared";

// أدوات قوائم الألسنة: البحث والمرشّحات ولوحة المفاتيح، دون ملف الطفل،
// فلا تجرّ القوائمُ اللوحةَ الجانبية وسجلّ القرارات (ميزانية الصفحات).
type Choice = { value: string; label: string };

/** شريط البحث والمرشّحات داخل كل لسان. «/» يركّز البحث من أي مكانٍ في اللسان. */
export function FilterBar({
  query,
  setQuery,
  placeholder,
  inputRef,
  filters,
  shown,
  total,
}: {
  query: string;
  setQuery: (q: string) => void;
  placeholder: string;
  inputRef: RefObject<HTMLInputElement | null>;
  filters: Array<{
    id: string;
    label: string;
    value: string;
    set: (v: string) => void;
    all: string;
    options: Choice[];
  }>;
  shown: number;
  total: number;
}) {
  const w = useCopy(WORK_COPY);
  return (
    <div className="mt-4 space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                setQuery("");
              }
            }}
            placeholder={placeholder}
            aria-label={placeholder}
            className={cn(SELECT, "ps-9 pe-11")}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label={w.clear}
              className="absolute end-0 top-0 inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
        {filters.map((f) => (
          <select
            key={f.id}
            aria-label={f.label}
            value={f.value}
            onChange={(e) => f.set(e.target.value)}
            className={cn(SELECT, "sm:w-44")}
          >
            <option value="">{f.all}</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ))}
      </div>
      <p
        className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground"
        aria-live="polite"
      >
        <span className="tabular-nums">{w.shown(shown, total)}</span>
        <span className="hidden gap-3 md:inline-flex">
          {(
            [
              ["j k", w.keysMove],
              ["Enter", w.keysOpen],
              ["x", w.keysPick],
              ["/", w.keysFind],
            ] as const
          ).map(([k, label]) => (
            <span key={k} className="inline-flex items-center gap-1">
              <kbd dir="ltr" className="rounded border border-border px-1 font-mono text-caption">
                {k}
              </kbd>
              {label}
            </span>
          ))}
        </span>
      </p>
    </div>
  );
}

/**
 * تنقّلٌ بلوحة المفاتيح بين صفوف قائمة (`[data-row]`): j/k والأسهم، Enter يفتح،
 * x يحدّد، و«/» يركّز البحث. لا شيء يتحرّك: التركيز وحده ينتقل.
 */
export function useListKeys(opts: {
  search: RefObject<HTMLInputElement | null>;
  onOpen: (idx: number) => void;
  onToggle?: ((idx: number) => void) | undefined;
}) {
  const root = useRef<HTMLDivElement>(null);
  function rows() {
    return Array.from(root.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []);
  }
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const t = e.target as HTMLElement;
    const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT";
    if (e.key === "/" && !typing) {
      e.preventDefault();
      opts.search.current?.focus();
      return;
    }
    if (typing || e.altKey || e.ctrlKey || e.metaKey) return;
    const list = rows();
    const row = t.closest<HTMLElement>("[data-row]");
    const at = row ? list.indexOf(row) : -1;
    if (e.key === "j" || e.key === "ArrowDown" || e.key === "k" || e.key === "ArrowUp") {
      if (row && t !== row) return; // الأسهم داخل زرٍّ في الصف تبقى للزرّ
      e.preventDefault();
      const down = e.key === "j" || e.key === "ArrowDown";
      const next = list[Math.min(Math.max(at + (down ? 1 : -1), 0), list.length - 1)];
      next?.focus();
      next?.scrollIntoView({ block: "nearest" });
    } else if (row && t === row && e.key === "Enter") {
      e.preventDefault();
      opts.onOpen(at);
    } else if (row && opts.onToggle && (e.key === "x" || (e.key === " " && t === row))) {
      e.preventDefault();
      opts.onToggle(at);
    }
  }
  return { root, onKeyDown };
}
