import { createFileRoute } from "@tanstack/react-router";

import { OwnerLetterhead } from "@/components/brand/OwnerMoments";
import { TryReceiptNote } from "@/components/try/TryOwnerNote";
import { PaymentReturnView } from "@/components/payment/PaymentReturnView";
import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy, useCopy } from "@/lib/locale";
import { registerPaymentReturnDemo } from "@/lib/try-payment-return";
import { trialRoute } from "@/lib/trial-gate";

// صريحٌ لا استيرادٌ مجرّد: الحزمة معلنة بلا آثار جانبية.
registerPaymentReturnDemo();

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/try.pay.return.head", {
  ar: {
    pageTitle: "حال الدفعة · جرّب المنصّة",
  },
  en: {
    pageTitle: "Payment status · Try the platform",
  },
});

const COPY = defineCopy("routes/try.pay.return", {
  ar: {
    ...COPY_HEAD.ar,
    title: "حال الدفعة",
  },
  en: {
    ...COPY_HEAD.en,
    title: "Payment status",
  },
});

export const Route = createFileRoute("/try/pay_/return")({
  validateSearch: (raw: Record<string, unknown>): { child: string } => ({
    child: typeof raw["child"] === "string" ? raw["child"].slice(0, 40) : "",
  }),
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return { meta: [{ title: pageTitle(copyOf(COPY_HEAD, l).pageTitle, false, l) }] };
  },
  component: TryPaymentReturn,
});

function TryPaymentReturn() {
  const { child } = Route.useSearch();
  const c = useCopy(COPY);
  return (
    <div className="mx-auto max-w-2xl">
      {/* the owner is real, the receipt is not: the letterhead never carries the trust line here */}
      <OwnerLetterhead className="mb-6">
        <h1 className="text-h1 font-bold">{c.title}</h1>
        <TryReceiptNote className="mt-2" />
      </OwnerLetterhead>
      <PaymentReturnView
        sponsorshipId={child}
        nextTo={trialRoute("/try/impact")}
        nextSearch={{ done: child }}
        sample
      />
    </div>
  );
}
