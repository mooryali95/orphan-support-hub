import { useServerFn } from "@tanstack/react-start";
import { useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

import type { PayChoice } from "@/components/payments/PayRoutePanel";
import { Button } from "@/components/ui/button";
import { keepClaim } from "@/lib/kept-claim";
import { deviceId } from "@/lib/device-id";
import type { GiftRelation } from "@/lib/gift-dedication";
import { startGuestChildCheckout } from "@/lib/payments.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { refusalText } from "@/lib/refusal-text";

const COPY = defineCopy("components/support/GuestChildMonthly", {
  ar: {
    title: "كفالة شهرية بلا حساب",
    lead: "ادفع الشهر الأوّل الآن، ثم سجّل برمزٍ يصل بريدك لتتعرّف على من تكفله. لن نحصّل الشهر الثاني قبل أن تسجّل، ويمكنك الإلغاء بنقرة.",
    start: "ادفع الشهر الأوّل",
    failed: "تعذّر بدء الدفع، حاول لاحقاً.",
    unsent:
      "الرسالة وإخفاء الاسم يحتاجان حساباً، ولا يُرسلان مع الدفع بلا حساب. ليُحفظا، سجّل الدخول أوّلاً من الزرّ أسفله.",
  },
  en: {
    title: "Sponsor monthly without an account",
    lead: "Pay the first month now, then sign up with a code sent to your email to meet who you sponsor. We will not charge the second month until you sign up, and you can cancel with one click.",
    start: "Pay the first month",
    failed: "Could not start the payment. Try again later.",
    unsent:
      "A message and staying anonymous need an account, and are not sent when you pay without one. To keep them, sign in first with the button below.",
  },
});

/**
 * كفالة طفلٍ شهرية للضيف (docs/design/guest-monthly-child.ar.md). لوحة الطرق تأتي من
 * الصفحة (`panel`) فتُحمَّل مرّةً واحدة عند الطلب. الطرق المعروضة منشورةٌ وتدعم التكرار
 * وحدها (`audience="guest"`, `recurring`)، ولا تحويل يدوي.
 */
export function GuestChildMonthly({
  orphanId,
  amount,
  currency,
  unsent = false,
  dedication = null,
  onRefused,
  panel,
}: {
  orphanId: string;
  amount: number;
  currency: string;
  /** كتب الزائر رسالةً أو طلب إخفاء اسمه: لا يسافران مع هذا الدفع، فيُقال له قبل أن يدفع. */
  unsent?: boolean;
  /** «عمّن هذا العطاء؟» كما اختير في الصفحة: يسافر مع هذا الدفع، وبعد المطالبة إلى الحساب */
  dedication?: GiftRelation | null;
  /** رُفض: تعرض الصفحة حال الطفل الآن وتضع التركيز على ما يفعله بعدها. */
  onRefused?: () => void;
  /** لوحة الطرق للضيف، شهرياً: تستدعي `onMethod` و`onState`. */
  panel: (
    onMethod: (choice: PayChoice | null) => void,
    onState: (state: { loaded: boolean; online: boolean; manual: boolean }) => void,
  ) => ReactNode;
}) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const start = useServerFn(startGuestChildCheckout);
  const [choice, setChoice] = useState<PayChoice | null>(null);
  const [routes, setRoutes] = useState({ loaded: false, online: false, manual: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const whole = Number.isInteger(amount) && amount >= 5;

  async function pay() {
    if (!choice || !whole) return;
    setBusy(true);
    setError(null);
    try {
      const res = await start({
        data: {
          orphanId,
          amount,
          currency,
          device: deviceId(),
          provider: choice.provider,
          method: choice.method,
          payerCountry: choice.payerCountry,
          shownCountry: choice.shownCountry ?? null,
          shownQuote: choice.shownQuote ?? null,
          ...(dedication ? { dedication } : {}),
        },
      });
      if (!res.ok) {
        setError((await refusalText(res, locale)) ?? t.failed);
        setBusy(false);
        onRefused?.();
        return;
      }
      keepClaim(res.guestId, res.token);
      window.location.assign(res.checkoutUrl);
    } catch {
      setError(t.failed);
      setBusy(false);
    }
  }

  return (
    <section className="mt-3 rounded-xl border bg-card p-4" data-guest-child-monthly>
      <h3 className="font-bold">{t.title}</h3>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{t.lead}</p>
      <div className="mt-3">{panel(setChoice, setRoutes)}</div>
      {routes.online && unsent && (
        <p role="status" data-guest-unsent className="mt-3 text-sm leading-6 text-foreground">
          {t.unsent}
        </p>
      )}
      {routes.online && (
        <Button
          className="mt-3 w-full"
          size="lg"
          data-start
          disabled={busy || !choice || !whole}
          onClick={() => void pay()}
        >
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {t.start}
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
