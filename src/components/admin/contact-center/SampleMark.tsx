import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { PanelState } from "@/components/ui/panel-state";
import { Textarea } from "@/components/ui/textarea";
import {
  SAMPLE_REASON_MAX,
  SAMPLE_REASON_MIN,
  derivedOnly,
  samplePanel,
  sampleReasonOk,
  type SampleError,
} from "@/lib/contact-center/sample";
import { getSampleState, markSample } from "@/lib/contact-center/sample.functions";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/SampleMark", {
  ar: {
    title: "جهة عيّنة",
    lead: "جهة العيّنة أو التجربة لا تدخل شريحة ولا حملة. الوسم للمدير وحده، بسبب مكتوب يُسجَّل في التدقيق.",
    isSample: "هذه الجهة موسومة عيّنة.",
    notSample: "هذه الجهة ليست عيّنة.",
    derived: "هذه الجهة عيّنة لأنها مرتبطة بدفع على المزوّد التجريبي، ويبقى ذلك ولو رُفعت العلامة.",
    reason: (n: number) => `السبب (${n} أحرف على الأقل)`,
    mark: "اوسمها عيّنة",
    unmark: "ارفع علامة العيّنة",
    done: "حُفظت العلامة وسُجّلت في التدقيق.",
    errors: {
      forbidden: "الوسم للمدير وحده.",
      reason_required: "اكتب سبباً واضحاً.",
      not_found: "غير موجود.",
      failed: "تعذّر الطلب.",
    } as Record<SampleError, string>,
  },
  en: {
    title: "Sample contact",
    lead: "A sample or trial contact never enters a segment or a campaign. Only an admin marks it, with a written reason recorded in the audit log.",
    isSample: "This contact is marked as a sample.",
    notSample: "This contact is not a sample.",
    derived:
      "This contact is a sample because it is linked to a payment on the test provider, and stays one even if the mark is lifted.",
    reason: (n: number) => `Reason (at least ${n} characters)`,
    mark: "Mark as sample",
    unmark: "Lift the sample mark",
    done: "The mark was saved and recorded in the audit log.",
    errors: {
      forbidden: "Only an admin can mark a contact.",
      reason_required: "Write a clear reason.",
      not_found: "Not found.",
      failed: "The request failed.",
    } as Record<SampleError, string>,
  },
});

/** وسم الجهة عيّنة داخل بطاقة الجهة في «التواصل». القاعدة تفحص المدير وتدقّق. */
export function SampleMark({ id }: { id: string }) {
  const t = useCopy(COPY);
  const qc = useQueryClient();
  const read = useServerFn(getSampleState);
  const mark = useServerFn(markSample);
  const key = ["cc-sample", id];
  const state = useQuery({ queryKey: key, queryFn: () => read({ data: { id } }) });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  // غير المدير لا يرى اللوحة (القاعدة ترفض بـ forbidden)؛ التحميل والتعذّر يظهران للمدير.
  const view = samplePanel(state);
  if (view === "hidden") return null;
  if (view !== "ready" || !state.data?.ok)
    return (
      <section className="mt-6" aria-label={t.title} data-sample-mark={view}>
        <PanelState
          pending={view === "loading"}
          failed={view === "failed"}
          onRetry={() => void state.refetch()}
        >
          {null}
        </PanelState>
      </section>
    );
  const s = state.data.data;

  const onToggle = async () => {
    setBusy(true);
    try {
      const r = await mark({ data: { id, sample: !s.marked, reason } });
      if (!r.ok) return void toast.error(t.errors[r.error]);
      toast.success(t.done);
      setReason("");
    } catch {
      toast.error(t.errors.failed);
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ["cc-timeline", id] });
    }
  };

  return (
    <section
      className="mt-6 rounded-2xl border border-border p-4"
      aria-labelledby={`sample-${id}`}
      data-sample-mark
    >
      <h3 id={`sample-${id}`} className="font-bold">
        {t.title}
      </h3>
      <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">{t.lead}</p>
      <p className="mt-2 text-sm font-bold" role="status">
        {s.marked ? t.isSample : t.notSample}
      </p>
      {derivedOnly(s) && <p className="mt-1 max-w-prose text-sm leading-6">{t.derived}</p>}
      <label className="mt-3 block text-sm">
        <span>{t.reason(SAMPLE_REASON_MIN)}</span>
        <Textarea
          className="mt-1"
          value={reason}
          maxLength={SAMPLE_REASON_MAX}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <Button
        type="button"
        variant="outline"
        className="mt-3"
        disabled={!sampleReasonOk(reason) || busy}
        onClick={onToggle}
      >
        {s.marked ? t.unmark : t.mark}
      </Button>
    </section>
  );
}
