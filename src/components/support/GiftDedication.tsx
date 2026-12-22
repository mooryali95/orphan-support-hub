import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { DedicationLine } from "@/components/support/DedicationLine";
import { useGiftDedications } from "@/components/support/use-gift-dedications";
import { relationOf, type GiftSource } from "@/lib/gift-dedication";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

// the radios load on the first press: «أثري» shows a line and a door, nothing more (page budget)
const DedicationEditor = lazy(() => import("@/components/support/DedicationEditor"));

const COPY = defineCopy("components/support/GiftDedication", {
  ar: {
    add: "أضف: هذا العطاء عن…",
    edit: "عدّل",
    editLabel: "عدّل عمّن هذا العطاء",
    saved: "حُفظ اختيارك.",
  },
  en: {
    add: "Add: on whose behalf",
    edit: "Edit",
    editLabel: "Edit on whose behalf this gift is",
    saved: "Your choice is saved.",
  },
});

/**
 * «هذا العطاء عن والدتك» في «أثري»: السطر وزرّ «عدّل»، أو بابٌ هادئ لإضافته. يراه صاحب العطاء
 * وحده. لا يُرسم شيءٌ حتى تُقرأ اختياراته، فلا يُعرض «أضف» على عطاءٍ له صلةٌ محفوظة.
 */
export function GiftDedication({
  source,
  id,
  className,
}: {
  source: GiftSource;
  id: string;
  className?: string;
}) {
  const t = useCopy(COPY);
  const all = useGiftDedications();
  const [state, setState] = useState<"shown" | "editing" | "closed" | "saved">("shown");
  const door = useRef<HTMLButtonElement>(null);
  // closing returns the keyboard to the door it left from
  useEffect(() => {
    if (state === "closed" || state === "saved") door.current?.focus();
  }, [state]);

  if (!all) return null;
  const relation = relationOf(all, source, id);

  return (
    <div data-gift-dedication={source} className={cn("print:hidden", className)}>
      {state === "editing" ? (
        <Suspense fallback={<div aria-busy="true" className="min-h-11" />}>
          <DedicationEditor
            source={source}
            id={id}
            saved={relation}
            onClose={(kept) => setState(kept ? "saved" : "closed")}
          />
        </Suspense>
      ) : (
        <div
          className={cn(
            "flex flex-wrap items-center gap-x-2 text-muted-foreground",
            // under a child's card: in line with the card's own text
            source === "sponsorship" && "px-3",
          )}
        >
          <DedicationLine relation={relation} />
          <button
            ref={door}
            type="button"
            data-dedication-edit
            aria-label={relation ? t.editLabel : undefined}
            onClick={() => setState("editing")}
            className="inline-flex min-h-11 items-center text-small underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {relation ? t.edit : t.add}
          </button>
        </div>
      )}
      <p role="status" className="sr-only">
        {state === "saved" ? t.saved : ""}
      </p>
    </div>
  );
}
