import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import DedicationChoice from "@/components/support/DedicationChoice";
import {
  GIFT_DEDICATIONS_KEY,
  type GiftDedicationsAnswer,
} from "@/components/support/use-gift-dedications";
import { Button } from "@/components/ui/button";
import { useDataFn, useDataKey } from "@/lib/data-port";
import type { GiftRelation, GiftSource } from "@/lib/gift-dedication";
import { setMyGiftDedication } from "@/lib/gift-dedication.functions";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/support/DedicationEditor", {
  ar: {
    save: "احفظ",
    saving: "يُحفظ…",
    cancel: "إلغاء",
    failed: "لم يُحفظ اختيارك. أعد المحاولة.",
  },
  en: {
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    failed: "Your choice was not saved. Try again.",
  },
});

/** أزرار «عمّن هذا العطاء؟» في «أثري» مع «احفظ» و«إلغاء». تُحمَّل عند الضغط على «أضف» أو «عدّل». */
export default function DedicationEditor({
  source,
  id,
  saved,
  onClose,
}: {
  source: GiftSource;
  id: string;
  saved: GiftRelation | null;
  /** `kept`: حُفظ الاختيار، وتقوله البطاقات كلّها من الذاكرة المشتركة */
  onClose: (kept: boolean) => void;
}) {
  const t = useCopy(COPY);
  const client = useQueryClient();
  const key = useDataKey(GIFT_DEDICATIONS_KEY);
  const set = useDataFn("gifts.setDedication", setMyGiftDedication);
  const [relation, setRelation] = useState(saved);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const root = useRef<HTMLDivElement>(null);
  // the keyboard moves into the choice that opened
  useEffect(() => {
    root.current?.querySelector<HTMLElement>("input:checked")?.focus();
  }, []);

  async function submit() {
    if (state === "busy") return;
    setState("busy");
    const res = await set({ data: { source, id, relation } }).catch(() => null);
    if (!res?.ok) return setState("failed");
    client.setQueryData<GiftDedicationsAnswer>(key, (old) => {
      if (!old) return old;
      const at = source === "sponsorship" ? "sponsorships" : "pledges";
      const rest = old.items[at].filter((row) => row.id !== id);
      return {
        ...old,
        items: { ...old.items, [at]: relation ? [...rest, { id, relation }] : rest },
      };
    });
    onClose(true);
  }

  return (
    <div
      ref={root}
      className="rounded-xl border border-border bg-card p-3"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || state === "busy") return;
        e.stopPropagation();
        onClose(false);
      }}
    >
      <DedicationChoice open value={relation} onChange={setRelation} />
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
          onClick={() => onClose(false)}
        >
          {t.cancel}
        </Button>
      </div>
    </div>
  );
}
