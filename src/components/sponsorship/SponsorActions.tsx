import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { ActionStrip } from "@/components/sponsorship/ActionStrip";
import { JustResumed } from "@/components/sponsorship/JustResumed";
import { QuietRequests } from "@/components/sponsorship/RequestState";
import { useDataFn } from "@/lib/data-port";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { getPaymentMode, startCheckout } from "@/lib/payments.functions";
import { refusalText } from "@/lib/refusal-text";
import { mayPay } from "@/lib/sponsor-center";
import type { MySponsorship } from "@/lib/sponsorships.functions";

const COPY = defineCopy("components/sponsorship/SponsorActions", {
  ar: {
    payFailed: "تعذّر بدء الدفع",
    unexpected: "حدث خطأ غير متوقع",
    needsOnline: "أكمل الدفع لتبدأ الكفالة؛ لا يُعلَن الطفل مكفولاً قبل تأكيده.",
    needsTransfer: "تُستكمل الكفالة بتحويلٍ بنكي تؤكّده الإدارة، وتُفعّل فور تأكيد الاستلام.",
    onHold: "التحصيل الإلكتروني موقوف مؤقتاً.",
    onHoldUntil:
      "وحتى ذلك الحين تُستكمل الكفالة بتحويل بنكي تؤكّده الإدارة، وتُفعّل فور تأكيد الاستلام.",
    completePayment: "أكمل الدفع",
    transferSteps: "تعليمات التحويل",
  },
  en: {
    payFailed: "Couldn't start the payment",
    unexpected: "Something went wrong",
    needsOnline:
      "Complete the payment to start the sponsorship; the child isn't shown as sponsored until it's confirmed.",
    needsTransfer:
      "The sponsorship is completed by a bank transfer that the administration confirms, and starts as soon as receipt is confirmed.",
    onHold: "Online payment is paused for now.",
    onHoldUntil:
      "Until then, sponsorships are completed by a bank transfer that the administration confirms, and start as soon as receipt is confirmed.",
    completePayment: "Complete payment",
    transferSteps: "Transfer instructions",
  },
});

/**
 * «يحتاج إجراءك» بزرّ دفعه، وحال التحصيل معه: صندوقٌ واحد في «اليوم» و«أثري»، فلا يقول أحدهما
 * ما يسكت عنه الآخر.
 */
export function SponsorActions({ list }: { list: readonly MySponsorship[] }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const qc = useQueryClient();
  const pay = useDataFn("sponsor.pay", startCheckout);
  const fetchMode = useServerFn(getPaymentMode);
  const { data: mode } = useQuery({ queryKey: ["payment-mode"], queryFn: () => fetchMode() });
  const [paying, setPaying] = useState<string | null>(null);
  const pending = list.some(mayPay);

  async function onPay(id: string) {
    setPaying(id);
    try {
      const res = await pay({
        data: {
          sponsorshipId: id,
          storedCountry: (await import("@/lib/payer-country")).readStoredPayerCountry(),
          allowManual: !mode?.online,
        },
      });
      if (!res.ok) {
        toast.error((await refusalText(res, locale)) ?? c.payFailed);
        // سبقه غيره بعد أن فُتحت الصفحة: تقوله القائمة كذلك.
        await qc.invalidateQueries({ queryKey: ["my-sponsorships"] });
        return;
      }
      // التحويل اليدوي صفحة داخلية، وبوابة الدفع عنوان خارجي.
      window.location.href = res.checkoutUrl;
    } catch {
      toast.error(c.unexpected);
    } finally {
      setPaying(null);
    }
  }

  return (
    <>
      <div className="mb-6 empty:hidden">
        {list.map((s) => (
          <JustResumed key={s.id} id={s.id} name={s.orphan?.display_name ?? ""} />
        ))}
        <ActionStrip
          list={list}
          onPay={onPay}
          paying={paying}
          payLabel={mode?.online ? c.completePayment : c.transferSteps}
        >
          {pending && (
            <p className="mt-1 text-small text-muted-foreground">
              {mode?.online ? c.needsOnline : c.needsTransfer}
            </p>
          )}
          {pending && mode?.onHold && (
            <p className="mt-2 text-small">
              <strong>{c.onHold}</strong> {mode.holdReason}
            </p>
          )}
        </ActionStrip>
        <QuietRequests list={list} />
      </div>
      {mode?.onHold && !pending && (
        <p className="mb-6 rounded-2xl border border-bridge/30 bg-bridge/8 p-4 text-small text-foreground">
          <strong>{c.onHold}</strong> {mode.holdReason} {c.onHoldUntil}
        </p>
      )}
    </>
  );
}
