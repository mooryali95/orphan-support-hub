import { useEffect, useRef, useState } from "react";

import DedicationChoice from "@/components/support/DedicationChoice";
import { DedicationLine } from "@/components/support/DedicationLine";
import {
  useGiftDedications,
  useSetGiftDedication,
} from "@/components/support/use-gift-dedications";
import { Button } from "@/components/ui/button";
import { relationOf, type GiftRelation, type GiftSource } from "@/lib/gift-dedication";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/support/GiftDedication", {
  ar: {
    add: "أضف: هذا العطاء عن…",
    edit: "عدّل",
    editLabel: "عدّل عمّن هذا العطاء",
    save: "احفظ",
    saving: "يُحفظ…",
    cancel: "إلغاء",
    failed: "لم يُحفظ اختيارك. أعد المحاولة.",
    saved: "حُفظ اختيارك.",
  },
  en: {
    add: "Add: on whose behalf",
    edit: "Edit",
    editLabel: "Edit on whose behalf this gift is",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    failed: "Your choice was not saved. Try again.",
    saved: "Your choice is saved.",
  },
});

/**
 * «هذا العطاء عن والدتك» في «أثري»: السطر وزرّ «عدّل»، أو بابٌ هادئ لإضافته. يراه صاحب العطاء
 * وحده. لا يُرسم شيءٌ حتى تُقرأ اختياراته، فلا يُعرض «أضف» على عطاءٍ له صلةٌ محفوظة.
 */
export default function GiftDedication({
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
  const save = useSetGiftDedication();
  const saved = relationOf(all, source, id);
  const [draft, setDraft] = useState<{ relation: GiftRelation | null } | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed" | "saved">("idle");
  const root = useRef<HTMLDivElement>(null);
  const editing = draft !== null;
  // the keyboard stays where the visitor is: into the radios on opening, back to the door on closing
  const was = useRef(false);
  useEffect(() => {
    if (was.current === editing) return;
    was.current = editing;
    root.current
      ?.querySelector<HTMLElement>(editing ? "input:checked" : "[data-dedication-edit]")
      ?.focus();
  }, [editing]);

  if (!all) return null;

  async function submit() {
    if (!draft || state === "busy") return;
    setState("busy");
    const ok = await save(source, id, draft.relation);
    setState(ok ? "saved" : "failed");
    if (ok) setDraft(null);
  }

  return (
    <div
      ref={root}
      data-gift-dedication={source}
      className={cn("print:hidden", className)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && editing) {
          e.stopPropagation();
          setState("idle");
          setDraft(null);
        }
      }}
    >
      {editing ? (
        <div className="rounded-xl border border-border bg-card p-3">
          <DedicationChoice
            open
            value={draft.relation}
            onChange={(relation) => setDraft({ relation })}
          />
          {state === "failed" && (
            <p role="alert" className="mt-2 text-small text-destructive">
              {t.failed}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11"
              aria-busy={state === "busy"}
              disabled={state === "busy"}
              onClick={() => void submit()}
              data-dedication-save
            >
              {state === "busy" ? t.saving : t.save}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={state === "busy"}
              onClick={() => {
                setState("idle");
                setDraft(null);
              }}
            >
              {t.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
          <DedicationLine relation={saved} />
          <button
            type="button"
            data-dedication-edit
            aria-label={saved ? t.editLabel : undefined}
            onClick={() => {
              setState("idle");
              setDraft({ relation: saved });
            }}
            className="inline-flex min-h-11 items-center text-small underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {saved ? t.edit : t.add}
          </button>
        </div>
      )}
      <p role="status" className="sr-only">
        {state === "saved" ? t.saved : ""}
      </p>
    </div>
  );
}
