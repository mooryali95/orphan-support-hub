import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Clock, Hourglass, Loader2, RefreshCw } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";

import { SampleBadge } from "@/components/impact/SupportImpactParts";
import { DedicationLine } from "@/components/support/DedicationLine";
import { Button } from "@/components/ui/button";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { formatMoneyPaid } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { getMyPaymentReturn } from "@/lib/payment-return.functions";
import { POLL_DELAYS_MS, type PaymentReturnState } from "@/lib/payment-return";

/** لمن لم تبدأ كفالته وحده */
const RequestLine = lazy(() =>
  import("@/components/sponsorship/RequestState").then((m) => ({ default: m.RequestLine })),
);

const COPY = defineCopy("components/payment/PaymentReturnView", {
  ar: {
    loading: "نقرأ حال دفعتك من سجلّنا…",
    loadError: "تعذّرت قراءة حال الدفعة. أعد المحاولة بعد قليل.",
    retry: "أعد المحاولة",
    refresh: "حدّث الحال الآن",
    checking: "نتحقّق…",
    stopped: "ما زالت معلّقة. توقّفنا عن التحديث التلقائي؛ حدّثها متى شئت.",
    reference: "مرجع الدفعة",
    child: (n: string) => `الكفالة: ${n}`,
    nextTrial: "اذهب إلى صفحة أثري",
    simulated: "هذه عودةٌ محاكاة من بوابة دفعٍ تجريبية. لم يُدفع شيء.",
    oneTimeText: "سُجّلت الدفعة في سجلّنا عطاءً لمرّة واحدة، ولا يُحصَّل منك شيءٌ بعدها.",
    paid: (a: string) => `دُفع: ${a} لمرّة واحدة`,
    paidMonthly: (a: string) => `دُفع: ${a} شهرياً`,
    states: {
      success: {
        title: "استلمنا دفعتك",
        label: "تمّت",
        text: "سُجّلت الدفعة في سجلّنا. تجد إيصالها في «أثري».",
        next: "اذهب إلى كفالاتي",
      },
      pending: {
        title: "دفعتك قيد التأكيد",
        label: "قيد التأكيد",
        text: "عدت من صفحة الدفع ولم يصلنا تأكيدها بعد. نحدّث الحال هنا تلقائياً، ولك أن تحدّثها بنفسك.",
        next: "اذهب إلى كفالاتي",
      },
      failed: {
        title: "لم تتمّ الدفعة",
        label: "لم تتمّ",
        text: "إن خُصم منك مبلغ فسيظهر هنا.",
        next: "أكمل الدفع من كفالاتي",
      },
      expired: {
        title: "انتهت جلسة الدفع",
        label: "منتهية",
        text: "لم نجد دفعةً قائمة لهذه الكفالة، أو انتهت مهلتها. وإن خُصم منك مبلغ فسيظهر هنا.",
        next: "ابدأ من كفالاتي",
      },
      arrived: {
        title: "وصل مبلغك ولم تبدأ الكفالة",
        label: "وصل المبلغ",
        text: "",
        next: "اذهب إلى كفالاتي",
      },
    } satisfies Record<PaymentReturnState, Record<string, string>>,
    after: {
      title: "وصل مبلغك بعد أن انتهت الكفالة",
      review: "وصل مبلغك ونراجعه",
      checking: (a: string) => `وصل ${a} بغير عملة كفالتك ونراجعه، فلا تدفع مرّةً أخرى.`,
      returning: (a: string) => `سنردّ إليك ${a}، ولا شيء مطلوب منك.`,
      returned: (a: string) => `رُدّ إليك ${a}.`,
    },
  },
  en: {
    loading: "Reading your payment status from our records…",
    loadError: "Could not read the payment status. Try again shortly.",
    retry: "Try again",
    refresh: "Refresh status now",
    checking: "Checking…",
    stopped: "Still pending. Automatic refresh has stopped; refresh whenever you like.",
    reference: "Payment reference",
    child: (n: string) => `Sponsorship: ${n}`,
    nextTrial: "Go to my impact page",
    simulated: "This is a simulated return from a sample payment gateway. Nothing was paid.",
    oneTimeText: "The payment is recorded as a one-off gift, and nothing more is charged after it.",
    paid: (a: string) => `Paid: ${a} once`,
    paidMonthly: (a: string) => `Paid: ${a} a month`,
    states: {
      success: {
        title: "We received your payment",
        label: "Completed",
        text: 'The payment is recorded. Its receipt is in "My impact".',
        next: "Go to my sponsorships",
      },
      pending: {
        title: "Your payment is being confirmed",
        label: "Being confirmed",
        text: "You are back from the payment page and its confirmation has not reached us yet. The status here refreshes on its own, and you can refresh it yourself.",
        next: "Go to my sponsorships",
      },
      failed: {
        title: "The payment did not go through",
        label: "Not completed",
        text: "If you were charged, it will show here.",
        next: "Complete payment from my sponsorships",
      },
      expired: {
        title: "The payment session ended",
        label: "Ended",
        text: "We found no open payment for this sponsorship, or its time ran out. If you were charged, it will show here.",
        next: "Start again from my sponsorships",
      },
      arrived: {
        title: "Your payment arrived, and the sponsorship did not start",
        label: "Payment arrived",
        text: "",
        next: "Go to my sponsorships",
      },
    } satisfies Record<PaymentReturnState, Record<string, string>>,
    after: {
      title: "Your payment arrived after the sponsorship ended",
      review: "Your payment arrived and we are reviewing it",
      checking: (a: string) =>
        `${a} arrived in a different currency from your sponsorship and we are reviewing it, so do not pay again.`,
      returning: (a: string) => `We will return ${a} to you, and nothing is needed from you.`,
      returned: (a: string) => `${a} was returned to you.`,
    },
  },
});

const ICON: Record<PaymentReturnState, ReactNode> = {
  success: <CircleCheck className="size-6" aria-hidden="true" />,
  pending: <Clock className="size-6" aria-hidden="true" />,
  failed: <CircleAlert className="size-6" aria-hidden="true" />,
  expired: <Hourglass className="size-6" aria-hidden="true" />,
  arrived: <Clock className="size-6" aria-hidden="true" />,
};

const TONE: Record<PaymentReturnState, string> = {
  success: "bg-primary/10 text-primary",
  pending: "bg-bridge/10 text-bridge-ink",
  failed: "bg-destructive/10 text-destructive",
  expired: "bg-secondary text-foreground",
  arrived: "bg-bridge/10 text-bridge-ink",
};

/**
 * صفحة العودة من الدفع: الحال من الخادم لدفعة المتّصل نفسه، لا من الرابط. في التجربة
 * تأتي الحال من نسختها التجريبية عبر منفذ البيانات، وتحمل علامة «بيانات نموذجية».
 */
export function PaymentReturnView({
  sponsorshipId,
  nextTo,
  nextSearch,
  sample = false,
}: {
  sponsorshipId: string;
  /** وجهة الخطوة التالية: «كفالاتي» في المنصّة، و«أثري» في التجربة */
  nextTo: "/dashboard" | "/";
  nextSearch?: Record<string, string>;
  sample?: boolean;
}) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const read = useDataFn("payments.return", getMyPaymentReturn);
  const [tries, setTries] = useState(0);
  const q = useQuery({
    queryKey: useDataKey(["payment-return", sponsorshipId]),
    queryFn: () => read({ data: { sponsorshipId } }),
    retry: 1,
    staleTime: 0,
  });

  const state = q.data?.state;
  // المعلّقة تُقرأ من جديد بفتراتٍ تتضاعف، ثم تتوقّف ويبقى زرّ التحديث.
  const exhausted = tries >= POLL_DELAYS_MS.length;
  useEffect(() => {
    if (state !== "pending" || exhausted || q.isFetching) return;
    const id = window.setTimeout(() => {
      setTries((n) => n + 1);
      void q.refetch();
    }, POLL_DELAYS_MS[tries]);
    return () => window.clearTimeout(id);
  }, [state, tries, exhausted, q]);

  // تغيّر الحال يركّز عنوانها، فيسمعه قارئ الشاشة ويراه المبصر في موضعه.
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef<PaymentReturnState | undefined>(undefined);
  useEffect(() => {
    if (state && shown.current && shown.current !== state) heading.current?.focus();
    shown.current = state;
  }, [state]);

  if (q.isPending) {
    return (
      <p role="status" className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {t.loading}
      </p>
    );
  }
  if (q.isError || !q.data) {
    return (
      <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5">
        <p className="leading-7">{t.loadError}</p>
        <Button variant="outline" className="mt-3 min-h-11" onClick={() => void q.refetch()}>
          {t.retry}
        </Button>
      </div>
    );
  }

  const s = t.states[q.data.state];
  const d = q.data;
  // والتي نتحقّق منها تقول ذلك وحده: ربّما دفعها قبل لحظة.
  const request = d.state === "pending" ? undefined : d.request;
  return (
    <section
      aria-labelledby="pay-return-h"
      className="rounded-3xl bg-card p-6 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] sm:p-8"
    >
      {sample && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <SampleBadge />
          <p className="min-w-0 flex-1 basis-56 text-sm leading-6 text-muted-foreground">
            {t.simulated}
          </p>
        </div>
      )}
      <div aria-live="polite" aria-atomic="true">
        <span
          className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold ${TONE[d.state]}`}
        >
          {ICON[d.state]}
          {s.label}
        </span>
        <h2
          id="pay-return-h"
          ref={heading}
          tabIndex={-1}
          className="mt-4 text-2xl leading-[1.3] font-bold outline-none md:text-3xl"
        >
          {d.after ? (d.after.state === "checking" ? t.after.review : t.after.title) : s.title}
        </h2>
        <p className="mt-3 max-w-prose text-base leading-8 text-muted-foreground">
          {d.after
            ? t.after[d.after.state](
                formatMoneyPaid(Number(d.after.amount), d.after.currency, locale),
              )
            : d.state === "success" && d.cadence === "one_time"
              ? t.oneTimeText
              : s.text}{" "}
          {request && (
            <Suspense fallback={null}>
              <RequestLine request={request} />
            </Suspense>
          )}
        </p>
      </div>

      {(d.childName || d.reference || d.amount != null) && (
        <div className="mt-5 space-y-1 text-sm">
          {d.childName && <p className="font-semibold">{t.child(d.childName)}</p>}
          {d.amount != null && d.currency && d.state !== "arrived" && (
            <p data-paid-amount>
              {d.state !== "success"
                ? formatMoneyPaid(d.amount, d.currency, locale)
                : d.cadence === "one_time"
                  ? t.paid(formatMoneyPaid(d.amount, d.currency, locale))
                  : d.cadence === "monthly"
                    ? t.paidMonthly(formatMoneyPaid(d.amount, d.currency, locale))
                    : formatMoneyPaid(d.amount, d.currency, locale)}
            </p>
          )}
          {d.state === "success" && <DedicationLine relation={d.dedication} />}
          {d.displayLine && (
            <p className="text-muted-foreground" data-fx-receipt>
              {locale === "ar" ? d.displayLine.ar : d.displayLine.en}
            </p>
          )}
          {d.reference && (
            <p className="flex flex-wrap gap-2">
              <span className="text-muted-foreground">{t.reference}</span>
              <bdi dir="ltr" className="font-mono">
                {d.reference}
              </bdi>
            </p>
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button asChild size="lg" className="min-h-12">
          <Link to={nextTo} search={(nextSearch ?? {}) as never}>
            {sample
              ? t.nextTrial
              : request && request.state !== "may_pay"
                ? t.states.arrived.next
                : s.next}
          </Link>
        </Button>
        {d.state === "pending" && (
          <Button
            variant="outline"
            className="min-h-11"
            disabled={q.isFetching}
            onClick={() => {
              setTries(0);
              void q.refetch();
            }}
          >
            {q.isFetching ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-4" aria-hidden="true" />
            )}
            {q.isFetching ? t.checking : t.refresh}
          </Button>
        )}
      </div>
      {d.state === "pending" && exhausted && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {t.stopped}
        </p>
      )}
    </section>
  );
}
