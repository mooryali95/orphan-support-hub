import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2, PackageCheck, PackageOpen } from "lucide-react";

import { PanelSkeleton } from "@/components/admin/PanelState";
import { Failed } from "@/components/admin/overview/parts";
import { FilePicker } from "@/components/kit/FilePicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { formatDate, formatMoney } from "@/lib/format";
import { FUND_COPY } from "@/lib/fund-levels";
import {
  getOfficeOpenPledges,
  recordPledgeDelivery,
  type OpenPledge,
  useWorkspaceLabels,
} from "@/lib/workspaces.functions";
import { EmptyState } from "@/components/kit/EmptyState";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/offices/OfficePledges", {
  ar: {
    title: "تعهّدات بانتظار التسليم",
    emptyTitle: "لا تعهّدات مفتوحة",
    emptyText: "حين يدعم أحدٌ منطقة المكتب أو مجموعاتها يظهر هنا لتجهيزه وتسليمه.",
    uploadFailed: "تعذّر رفع المستند",
    recordFailed: "تعذّر التسجيل",
    delivered: "سُجّل التسليم وأُبلغ الداعم",
    preparing: "بدأ التجهيز وأُبلغ الداعم",
    preparingBadge: "قيد التجهيز",
    startPreparing: "بدء التجهيز",
    proof: "مستند التسليم",
    confirm: "تأكيد التسليم",
    pickProof: "أرفق مستند التسليم",
    failed: "تعذّرت قراءة التعهّدات",
    failedText: "قد تنتظرك تعهّدات لا تظهر الآن.",
    retry: "أعد المحاولة",
    named: (v: string, n: string) => `${v}: ${n}`,
  },
  en: {
    title: "Pledges awaiting delivery",
    emptyTitle: "No open pledges",
    emptyText:
      "When someone supports the office's area or its groups, it appears here to prepare and deliver.",
    uploadFailed: "The document could not be uploaded",
    recordFailed: "It could not be recorded",
    delivered: "Delivery recorded and the supporter notified",
    preparing: "Preparation started and the supporter notified",
    preparingBadge: "Being prepared",
    startPreparing: "Start preparing",
    proof: "Delivery document",
    confirm: "Confirm delivery",
    pickProof: "Attach the delivery document",
    failed: "The pledges could not be read",
    failedText: "Pledges may be waiting that do not show right now.",
    retry: "Try again",
    named: (v: string, n: string) => `${v}: ${n}`,
  },
});

/** القراءة نفسها لمن يعرض التعهّدات ولمن يعدّها في رأس اللوحة: مفتاحٌ واحد وطلبٌ واحد. */
export function useOfficePledges(officeId: string, enabled = true) {
  const fetchOpen = useServerFn(getOfficeOpenPledges);
  return useQuery({
    queryKey: ["office-pledges", officeId],
    queryFn: () => fetchOpen({ data: { officeId } }),
    enabled,
  });
}

/**
 * تعهّدات منطقة المكتب: يُعلَن التجهيز، ثم يُثبَت التسليم بمستند،
 * فيُبلَّغ الداعم في الحالتين.
 */
export function OfficePledges({
  officeId,
  canWrite,
  totals = [],
}: {
  officeId: string;
  canWrite: boolean;
  /** مجموع كلّ نوعٍ كما تعيده لوحة المكتب: يُقرأ بجانب ما ينتظر التسليم منه */
  totals?: Array<{ label: string; value: string }>;
}) {
  const t = useCopy(COPY);
  const { data: pledges = [], isPending, isError, refetch } = useOfficePledges(officeId);

  return (
    <section aria-labelledby="office-pledges">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="office-pledges" className="text-lg font-bold">
          {t.title}
        </h2>
        {totals.length > 0 && (
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {totals.map((x) => (
              <div key={x.label} className="flex items-baseline gap-1.5">
                <dt className="text-muted-foreground">{x.label}</dt>
                <dd className="font-bold tabular-nums">{x.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {isError ? (
        <Failed
          title={t.failed}
          text={t.failedText}
          retry={t.retry}
          onRetry={() => void refetch()}
        />
      ) : isPending ? (
        <PanelSkeleton shape="rows" count={3} className="mt-3" />
      ) : pledges.length === 0 ? (
        <EmptyState className="mt-3" title={t.emptyTitle} text={t.emptyText} />
      ) : (
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
          {pledges.map((p) => (
            <Row key={p.id} p={p} officeId={officeId} canWrite={canWrite} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Row({ p, officeId, canWrite }: { p: OpenPledge; officeId: string; canWrite: boolean }) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const labels = useWorkspaceLabels();
  const levels = useCopy(FUND_COPY).level;
  const record = useServerFn(recordPledgeDelivery);
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const name = p.target ?? labels.target[p.target_type] ?? "";

  async function act(stage: "preparing" | "delivered") {
    setBusy(true);
    try {
      let proofPath: string | undefined;
      if (stage === "delivered") {
        if (!file) return;
        const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
        proofPath = `${officeId}/pledge-${p.id}-${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage.from("office-media").upload(proofPath, file);
        if (error) {
          toast.error(t.uploadFailed);
          return;
        }
      }
      const res = await record({
        data: { pledgeId: p.id, officeId, stage, ...(proofPath ? { proofPath } : {}) },
      });
      if (!res.ok) {
        toast.error(t.recordFailed);
        return;
      }
      toast.success(stage === "delivered" ? t.delivered : t.preparing);
      await qc.invalidateQueries({ queryKey: ["office-pledges", officeId] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="grid gap-3 p-4 sm:p-5">
      <div>
        <p className="font-semibold">
          {name}{" "}
          <span className="text-xs text-muted-foreground">
            · {labels.kind[p.kind]} ·{" "}
            {p.level === "office" || p.level === "wamy_general"
              ? levels[p.level]
              : labels.target[p.target_type]}
          </span>
        </p>
        <p className="text-xs text-muted-foreground">
          {formatMoney(p.amount, p.currency, locale)} · {formatDate(p.created_at, locale)}
          {p.last_stage === "preparing" && (
            <Badge variant="secondary" className="ms-2">
              {t.preparingBadge}
            </Badge>
          )}
        </p>
      </div>
      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          {p.last_stage !== "preparing" && (
            <Button
              className="min-h-11"
              variant="outline"
              disabled={busy}
              aria-label={t.named(t.startPreparing, name)}
              onClick={() => act("preparing")}
            >
              <PackageOpen className="size-4" /> {t.startPreparing}
            </Button>
          )}
          <FilePicker
            large
            label={t.pickProof}
            accessibleLabel={t.named(t.proof, name)}
            capture="environment"
            showName={file !== null}
            disabled={busy}
            onPick={setFile}
          />
          <Button
            className="min-h-11"
            disabled={busy || !file}
            aria-label={t.named(t.confirm, name)}
            onClick={() => act("delivered")}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <PackageCheck className="size-4" />
            )}
            {t.confirm}
          </Button>
        </div>
      )}
    </li>
  );
}
