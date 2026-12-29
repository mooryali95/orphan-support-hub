import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, Repeat } from "lucide-react";
import { cloneElement, lazy, Suspense, useState } from "react";

import { MODE_COPY } from "@/components/ModeSwitcher.copy";
import { useViewMode } from "@/hooks/useViewMode";
import { useCopy } from "@/lib/locale";
import type { ViewMode } from "@/lib/view-mode";

// رمز القائمة (Radix وموضعها) يُحمَّل مع أوّل ضغطة، لا مع كلّ صفحةٍ بعد الدخول
const ModeMenu = lazy(() => import("@/components/ModeMenu"));

/**
 * قائمة التبديل بين أدوار الحساب — بدل «بواباتي». حسابٌ بدورٍ واحد لا يرى
 * القائمة أصلاً، بل اسم وضعه وحده.
 */
export function ModeSwitcher() {
  const t = useCopy(MODE_COPY);
  const navigate = useNavigate();
  const { mode, modes, setMode, workspaces, known } = useViewMode();
  const [loaded, setLoaded] = useState(false);

  function go(next: ViewMode) {
    setMode(next);
    const office = workspaces?.offices[0]?.id;
    const donor = workspaces?.donor_entities[0]?.id;
    const locale = workspaces?.translator_locales?.[0]?.code;
    switch (next) {
      case "admin":
        return void navigate({ to: "/admin" });
      case "protection":
        return void navigate({ to: "/protection" });
      case "accountant":
        return void navigate({ to: "/accountant" });
      case "supporter":
        return void navigate({ to: "/dashboard" });
      case "org":
        return void navigate({ to: "/org" });
      case "guardian":
        return void navigate({ to: "/guardian" });
      case "supervisor":
        return void navigate({ to: "/supervisor" });
      case "country":
        return void navigate({ to: "/country-data" });
      case "office":
        return office
          ? void navigate({ to: "/office/$officeId", params: { officeId: office } })
          : void navigate({ to: "/workspaces" });
      case "donor":
        return donor
          ? void navigate({ to: "/donor/$entityId", params: { entityId: donor } })
          : void navigate({ to: "/workspaces" });
      case "translator":
        return locale
          ? void navigate({ to: "/translate/$locale", params: { locale } })
          : void navigate({ to: "/workspaces" });
    }
  }

  const badge = (
    <span className="border-bridge/50 bg-bridge/10 text-foreground inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-bold">
      <span className="bg-bridge size-1.5 rounded-full" aria-hidden="true" />
      {t.modes[mode]}
    </span>
  );

  // «داعم» حالُ من لا دور له: لا يُقال عمّن لم تُقرأ أدواره بعد أو تعذّرت قراءتها.
  if (modes.length < 2) return known ? badge : null;

  const trigger = (
    <button
      type="button"
      aria-label={`${t.switch}: ${t.modes[mode]}`}
      className="border-bridge/50 bg-bridge/10 hover:bg-bridge/20 focus-visible:ring-ring inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:outline-none"
    >
      <Repeat className="size-3.5" aria-hidden="true" />
      {t.modes[mode]}
      <ChevronDown className="size-3.5 opacity-70" aria-hidden="true" />
    </button>
  );
  const idle = cloneElement(trigger, {
    "aria-haspopup": "menu",
    "aria-expanded": false,
    onClick: () => setLoaded(true),
  });
  if (!loaded) return idle;
  return (
    <Suspense fallback={idle}>
      <ModeMenu trigger={trigger} mode={mode} modes={modes} onPick={go} />
    </Suspense>
  );
}
