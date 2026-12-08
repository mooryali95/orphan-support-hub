import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useWorkErr } from "@/components/admin/data/work-errors";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { resolveAlert, resolveConflict } from "@/lib/golden-record.functions";

/* حسم «اليوم» المباشر، بلا لوح القرار الجانبي (يُحمَّل حين يُفتح). */
export type SettleInput =
  | {
      kind: "alert";
      id: string;
      status: "reviewed" | "false_positive" | "confirmed";
      note?: string;
    }
  | {
      kind: "conflict";
      id: string;
      choice: "accept" | "keep" | "use_wamy" | "use_office";
    };

/** الحسم بأبواب «مصادر التحقق» نفسها: القاعدة ترفض ما لا يحقّ، والخطأ يُقرأ بلغة الواجهة. */
export function useSettle() {
  const qc = useQueryClient();
  const dk = useDataKey([]);
  const err = useWorkErr();
  const alert = useDataFn("golden.resolveAlert", resolveAlert);
  const conflict = useDataFn("golden.resolveConflict", resolveConflict);
  return useMutation({
    mutationFn: async (v: SettleInput) => {
      const res =
        v.kind === "alert"
          ? await alert({
              data: { id: v.id, status: v.status, ...(v.note ? { note: v.note } : {}) },
            })
          : await conflict({ data: { id: v.id, choice: v.choice } });
      return res as { ok: boolean; error?: string };
    },
    onSuccess: (res) => {
      if (!res.ok) return void toast.error(err(res.error));
      for (const k of [
        "golden-alerts",
        "golden-conflicts",
        "data-health",
        "child-file",
        "queue-counts",
        "today-strip",
        "decision-log",
      ])
        void qc.invalidateQueries({ queryKey: [...dk, k] });
      for (const k of ["trust-overview", "trust-aging"])
        void qc.invalidateQueries({ queryKey: [...dk, k] });
    },
  });
}
