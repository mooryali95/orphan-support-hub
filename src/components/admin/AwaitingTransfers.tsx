import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useRef, useState } from "react";
import { PanelSkeleton, PanelState } from "@/components/admin/PanelState";
import { useQuietWhenEmpty } from "@/components/admin/QuietPanels";
import { defineCopy, useCopy } from "@/lib/locale";
import { Button } from "@/components/ui/button";
import { listAwaitingTransfers } from "@/lib/manual-payments.functions";
import { focusFirst } from "@/lib/focus-first";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import { Name } from "@/components/kit/Name";

const TransferReconcile = lazy(() =>
  import("@/components/admin/TransferReconcile").then((m) => ({ default: m.TransferReconcile })),
);

/**
 * تحويلات بانتظار التأكيد.
 *
 * بلا هذه الشاشة تبقى كفالة التحويل البنكي عالقة عند «بانتظار الدفع»
 * وإن وصل المال، لأن المزوّد اليدوي لا يرسل webhook يُفعّلها. والتفعيل
 * مطابقةٌ بما وصل لا ضغطة (UX-15): `TransferReconcile`.
 */
const COPY = defineCopy("components/admin/AwaitingTransfers", {
  ar: {
    empty: "لا توجد كفالات عالقة بانتظار الدفع.",
    next: "حين يختار كافلٌ التحويل البنكي تظهر كفالته هنا لتطابقها بما وصل.",
    name: "تحويلات بانتظار التأكيد",
    title: (n: number) => `تحويلات بانتظار التأكيد (${n})`,
    monthly: "شهرياً",
    once: "لمرة واحدة",
    reference: (ref: string) => `مرجع ${ref}`,
    mark: {
      recorded: "سُجّل من كشف البنك، وينتظر مديراً ثانياً",
      announced: "أخذ صاحبه بيانات التحويل",
      asked: "لم يأخذ بيانات التحويل بعد",
    },
    close: "إغلاق",
    reconcile: "مطابقة التحويل",
  },
  en: {
    empty: "No sponsorships are waiting for payment.",
    next: "When a sponsor chooses bank transfer, the sponsorship appears here for you to match.",
    name: "Transfers awaiting confirmation",
    title: (n: number) => `Transfers awaiting confirmation (${n})`,
    monthly: "monthly",
    once: "one time",
    reference: (ref: string) => `Reference ${ref}`,
    mark: {
      recorded: "Recorded from the bank statement, waits for a second admin",
      announced: "The sponsor took the bank details",
      asked: "Bank details not taken yet",
    },
    close: "Close",
    reconcile: "Match transfer",
  },
});

export function AwaitingTransfers() {
  const t = useCopy(COPY);
  const fetchRows = useServerFn(listAwaitingTransfers);
  const [open, setOpen] = useState<string | null>(null);
  // بعد التسجيل أو التأكيد يُطوى النموذج أو يسقط سطره: يعود التركيز إلى العنوان وفيه ما بقي.
  const title = useRef<HTMLHeadingElement>(null);

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["awaiting-transfers"],
    queryFn: () => fetchRows(),
  });

  const rows = (data?.allowed && data.rows) || [];
  const quiet = useQuietWhenEmpty(t.name, data?.allowed === true && !isError && rows.length === 0);
  if (quiet) return null;

  return (
    <section>
      <h2 ref={title} tabIndex={-1} className="text-lg font-bold focus:outline-none">
        {t.title(data?.allowed ? data.total : 0)}
      </h2>
      <div className="mt-4 space-y-3">
        <PanelState
          pending={isPending}
          failed={isError}
          onRetry={() => void refetch()}
          empty={rows.length === 0}
          emptyTitle={t.empty}
          emptyNext={t.next}
        >
          {null}
        </PanelState>
        {rows.map((r) => (
          <div
            key={r.id}
            data-awaiting={r.id}
            className="border-border bg-card flex flex-wrap items-center gap-3 rounded-2xl border p-4"
          >
            <div className="flex-1">
              <p className="font-bold">
                <Name>{r.name}</Name>
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                {[
                  r.code,
                  `${formatMoneyPaid(r.amount, r.currency)} ${r.type === "monthly" ? t.monthly : t.once}`,
                  // المرجع الذي يراه الكافل في صفحة التحويل
                  t.reference(r.id.slice(0, 8).toUpperCase()),
                  formatDate(r.created_at),
                ].join(" · ")}
              </p>
              <p
                className={r.mark === "recorded" ? "mt-1 text-small font-bold" : "mt-1 text-small"}
              >
                {t.mark[r.mark]}
              </p>
            </div>
            <Button
              size="sm"
              variant={open === r.id ? "outline" : "default"}
              aria-expanded={open === r.id}
              onClick={() => setOpen(open === r.id ? null : r.id)}
            >
              {open === r.id ? t.close : t.reconcile}
            </Button>
            {open === r.id && (
              <div className="basis-full">
                <Suspense fallback={<PanelSkeleton shape="block" />}>
                  <TransferReconcile
                    sponsorshipId={r.id}
                    onDone={() => {
                      setOpen(null);
                      focusFirst(() => [title.current, document.getElementById("transfers-title")]);
                    }}
                  />
                </Suspense>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
