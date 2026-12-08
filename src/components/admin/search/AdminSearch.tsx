import { Search } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { SearchHit } from "@/lib/admin-tools";
import { useCopy } from "@/lib/locale";

import { SEARCH_COPY as COPY, searchLabels, type SearchScope } from "./AdminSearch.copy";

export { searchFieldLabel, searchLabels, type SearchScope } from "./AdminSearch.copy";

const Panel = lazy(() => import("./AdminSearchPanel").then((m) => ({ default: m.SearchPanel })));

/**
 * البحث الموحّد للإدارة: حقلٌ في رأس اللوحة، وCtrl/⌘+K من أيّ مكان. النتائج من
 * `admin_search` (الإدارة كاملة، وفريق الدولة أطفال دوله وحدهم) بحقول القوائم وحدها.
 * الاختيار يُسلَّم للمضيف (`onPick`) ليفتح الشاشة المناسبة.
 */
export function AdminSearch({
  onPick,
  scope = "all",
}: {
  onPick: (hit: SearchHit) => void;
  /** `country`: a country team searches its own country's files, so the label says so. */
  scope?: SearchScope;
}) {
  const t = useCopy(COPY);
  const label = searchLabels(t, scope);
  const [open, setOpen] = useState(false);
  const [mac, setMac] = useState(false);
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        className="border-border bg-card text-muted-foreground hover:border-primary/50 focus-visible:ring-ring flex min-h-11 w-full items-center gap-2 rounded-xl border px-3 text-start text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none sm:max-w-md"
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{label.field}</span>
        <kbd className="border-border bg-secondary hidden rounded-md border px-1.5 py-0.5 font-mono text-caption sm:inline">
          <bdi dir="ltr">{mac ? "⌘K" : "Ctrl K"}</bdi>
        </kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[12%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0">
          {open && (
            <Suspense fallback={<DialogTitle className="sr-only">{label.title}</DialogTitle>}>
              <Panel
                scope={scope}
                onPick={(h) => {
                  setOpen(false);
                  onPick(h);
                }}
              />
            </Suspense>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
