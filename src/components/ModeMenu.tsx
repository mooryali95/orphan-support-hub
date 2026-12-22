import { Check } from "lucide-react";
import type { ReactElement } from "react";

import { MODE_COPY } from "@/components/ModeSwitcher.copy";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCopy } from "@/lib/locale";
import type { ViewMode } from "@/lib/view-mode";

/** قائمة `ModeSwitcher` المحمَّلة: تفتح بالضغطة التي حمّلتها، ثم تعمل كأيّ قائمة. */
export default function ModeMenu({
  trigger,
  mode,
  modes,
  onPick,
}: {
  trigger: ReactElement;
  mode: ViewMode;
  modes: readonly ViewMode[];
  onPick: (next: ViewMode) => void;
}) {
  const t = useCopy(MODE_COPY);
  return (
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel className="text-muted-foreground text-xs font-semibold">
          {t.label}
        </DropdownMenuLabel>
        {modes.map((m) => (
          <DropdownMenuItem key={m} onSelect={() => onPick(m)} className="justify-between gap-3">
            <span className={m === mode ? "font-bold" : ""}>{t.modes[m]}</span>
            {m === mode && <Check className="text-primary size-4" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <p className="text-muted-foreground px-2 py-1.5 text-xs leading-5">{t.hint}</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
