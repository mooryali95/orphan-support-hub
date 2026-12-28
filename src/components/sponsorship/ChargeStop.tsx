import { useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Loader2, Pause } from "lucide-react";
import { useId, useRef, useState } from "react";

import { Name } from "@/components/kit/Name";
import { markResumed, useChargeStates, useContinueBy } from "@/components/sponsorship/giving-state";
import { BottomSheet, BottomSheetContent } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { resumeMyCharge } from "@/lib/billing.functions";
import { ContactLine } from "@/components/support/ContactLine";
import { useDataFn } from "@/lib/data-port";
import { formatDate, isolate } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { startCheckout } from "@/lib/payments.functions";
import { refusalText } from "@/lib/refusal-text";

/**
 * خصمٌ شهريّ أوقفته المنصّة: يُقال كما هو، بلا سبب ولا وعد. لا يعود إلا بضغطة صاحبه، والنصّ
 * يقول قبلها إن البطاقة قد تُخصم الآن. يُحمَّل لمن كفالته موقوفة بلا موعد وحده.
 *
 * ومن دفع أوّل شهرٍ بلا حساب ثم ربطه بعد أن أُلغي اشتراكه (`late`): لا اشتراك يعود، فزرّه يفتح
 * صفحة الدفع، ويُقال له إلى متى.
 */
const COPY = defineCopy("components/sponsorship/ChargeStop", {
  ar: {
    stopped: {
      title: "أوقفنا الخصم الشهري لهذه الكفالة",
      text: "لا يُخصم منك شيء، ولا شيء مطلوب منك الآن، وما دفعته محفوظ في سجلّك. وحين يمكنك المتابعة تجد زرّها هنا.",
    },
    released: {
      title: "يمكنك الآن متابعة هذه الكفالة",
      text: "الخصم الشهري ما زال متوقفًا، ولن يعود إلا إن ضغطت «تابع الكفالة».",
    },
    late: {
      title: "الخصم الشهري لهذه الكفالة متوقّف",
      text: (day: string) =>
        `الطفل محفوظ لك حتى ${day}. إن لم تُتابَع الكفالة قبل ذلك انتهت. وما دفعته محفوظ في سجلّك.`,
    },
    // موقوفةٌ بلا موعد ولم نوقفها نحن: من صفحة مزوّد الدفع أو لوحته
    on: { title: "هذه الكفالة موقوفة الآن", text: "لا شيء مطلوب منك." },
    button: "تابع الكفالة",
    confirmTitle: (name: string) => `متابعة كفالة ${name}`,
    confirmText: (amount: string) =>
      `يعود الخصم الشهري بمبلغ ${amount}، وقد تُخصم بطاقتك الآن. ويمكنك إنهاء الكفالة متى شئت.`,
    confirmLate: (amount: string) =>
      `تفتح لك صفحة الدفع، ويُخصم ${amount} حين تُكملها ثم كلّ شهر. ويمكنك إنهاء الكفالة متى شئت.`,
    confirm: "نعم، تابعها",
    keep: "ليس الآن",
    refused: {
      try_later: "تعذّر ذلك الآن. حاول بعد قليل.",
      rate_limited: "ضغطت مرات كثيرة. انتظر خمس دقائق ثم حاول.",
      busy: "أرسلنا طلبك ولم يصلنا جواب مزوّد الدفع بعد. افتح هذه الصفحة بعد دقيقة.",
      contact: "لا يمكن متابعتها من هنا. راسلنا لنساعدك.",
    },
    contact: "راسلنا",
  },
  en: {
    stopped: {
      title: "We stopped the monthly charge for this sponsorship",
      text: "Nothing is charged, nothing is needed from you now, and what you paid is kept in your record. When you can continue, the button for it is here.",
    },
    released: {
      title: "You can now continue this sponsorship",
      text: "The monthly charge is still stopped. It returns only if you press “Continue the sponsorship”.",
    },
    late: {
      title: "The monthly charge for this sponsorship is stopped",
      text: (day: string) =>
        `The child is kept for you until ${day}. If the sponsorship is not continued before then, it ends. What you paid is kept in your record.`,
    },
    on: { title: "This sponsorship is paused now", text: "Nothing is needed from you." },
    button: "Continue the sponsorship",
    confirmTitle: (name: string) => `Continue sponsoring ${name}`,
    confirmText: (amount: string) =>
      `The monthly charge of ${amount} returns, and your card may be charged now. You can end the sponsorship whenever you like.`,
    confirmLate: (amount: string) =>
      `The payment page opens. ${amount} is charged when you complete it, then every month. You can end the sponsorship whenever you like.`,
    confirm: "Yes, continue",
    keep: "Not now",
    refused: {
      try_later: "This could not be done now. Try again shortly.",
      rate_limited: "You pressed many times. Wait five minutes and try again.",
      busy: "We sent your request and the payment provider has not answered yet. Open this page again in a minute.",
      contact: "It cannot be continued from here. Write to us and we will help.",
    },
    contact: "Contact us",
  },
});

type Refused = keyof (typeof COPY)["ar"]["refused"];
type Words = { title: string; text: string };

/** ما يُقال لكفالةٍ موقوفة بلا موعد، ولا شيء قبل أن تُعرف حالها. */
function useStopWords(
  sponsorshipId: string,
): { words: Words; released: boolean; late?: true } | null {
  const c = useCopy(COPY);
  const locale = useLocale();
  const states = useChargeStates();
  const day = useContinueBy(sponsorshipId);
  if (!states) return null;
  const state = states[sponsorshipId] ?? "on";
  if (state !== "late") return { words: c[state], released: state === "released" };
  const text = c.late.text(formatDate(day, locale));
  return { words: { title: c.late.title, text }, released: true, late: true };
}

/** نصٌّ في بطاقة الطفل: الحال بلا زرّ، والزرّ في «يحتاج إجراءك» وفي صفحة الكفالة. */
export function ChargeStopLine({ sponsorshipId }: { sponsorshipId: string }) {
  const stop = useStopWords(sponsorshipId);
  return stop && `${stop.words.title}. ${stop.words.text}`;
}

type Subject = { sponsorshipId: string; name: string; amount: string };

/** فوق صفحة الكفالة وصفحة إدارتها: ما حدث، والزرّ حين تصير المتابعة بيده. */
export function ChargeStopNotice({ sponsorshipId, name, amount }: Subject) {
  const stop = useStopWords(sponsorshipId);
  const id = useId();
  if (!stop) return null;
  const Icon = stop.released && !stop.late ? CircleCheck : Pause;
  return (
    <section
      aria-labelledby={id}
      className="flex gap-3 rounded-2xl border border-bridge/40 bg-bridge/8 p-4 sm:p-5"
    >
      <Icon
        className="mt-1 size-5 shrink-0 text-bridge-ink"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <div className="min-w-0">
        <h2 id={id} className="text-title font-bold text-balance">
          {stop.words.title}
        </h2>
        <p className="mt-1 text-small leading-7 text-muted-foreground">{stop.words.text}</p>
        {stop.released && (
          <div className="mt-3">
            <ContinueButton sponsorshipId={sponsorshipId} name={name} amount={amount} />
          </div>
        )}
        {/* من له موعدٌ قد يكون مانعُه منّا: يعرف من يراسل قبل أن يمضي. */}
        {(!stop.released || stop.late) && <ContactLine />}
      </div>
    </section>
  );
}

/** سطر «يحتاج إجراءك» لكفالةٍ صارت متابعتها بيده. */
export function ContinueItem({ sponsorshipId, name, amount }: Subject) {
  const stop = useStopWords(sponsorshipId);
  return (
    <>
      <p className="min-w-0 flex-1 basis-48 text-small">
        <Name className="font-bold">{name}</Name>
        <span className="block text-muted-foreground">
          {stop && `${stop.words.title}. ${stop.words.text}`}
        </span>
      </p>
      <ContinueButton sponsorshipId={sponsorshipId} name={name} amount={amount} />
    </>
  );
}

function ContinueButton({ sponsorshipId, name, amount }: Subject) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const late = useChargeStates()?.[sponsorshipId] === "late";
  const resume = useDataFn("billing.resume", resumeMyCharge);
  const pay = useDataFn("sponsor.pay", startCheckout);
  const client = useQueryClient();
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [payRefused, setPayRefused] = useState<string | null>(null);

  const readAgain = () =>
    client.invalidateQueries({
      predicate: (q) =>
        ["giving-state", "my-sponsorships", "ledger"].some((k) => q.queryKey.includes(k)),
    });

  async function press() {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    setPayRefused(null);
    if (late) {
      try {
        const { readStoredPayerCountry } = await import("@/lib/payer-country");
        const res = await pay({ data: { sponsorshipId, storedCountry: readStoredPayerCountry() } });
        if (res.ok) {
          window.location.href = res.checkoutUrl;
          return;
        }
        setPayRefused((await refusalText(res, locale)) ?? c.refused.try_later);
      } catch {
        setPayRefused(c.refused.try_later);
      }
      setBusy(false);
      return;
    }
    try {
      const res = await resume({ data: { sponsorshipId } });
      if (res.ok || res.reason === "not_released") {
        if (res.ok) markResumed(client, sponsorshipId);
        setOpen(false);
        // تغيّرت حالها: تُقرأ من جديد وتقول الصفحة ما صارت إليه.
        await readAgain();
      } else setRefused(res.reason);
    } catch {
      setRefused("busy");
    }
    setBusy(false);
  }

  return (
    <>
      <Button
        ref={opener}
        type="button"
        className="h-auto min-h-11 whitespace-normal"
        onClick={() => {
          setRefused(null);
          setPayRefused(null);
          setOpen(true);
        }}
      >
        {c.button}
      </Button>
      <BottomSheet open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <BottomSheetContent returnFocusTo={opener}>
          <DialogHeader>
            <DialogTitle>{c.confirmTitle(isolate(name))}</DialogTitle>
            <DialogDescription className="leading-7">
              {(late ? c.confirmLate : c.confirmText)(amount)}
            </DialogDescription>
          </DialogHeader>
          <div role="status" className="text-small leading-7">
            {(refused || payRefused) && (
              <p className="mt-3">{refused ? c.refused[refused] : payRefused}</p>
            )}
            {payRefused && <ContactLine />}
          </div>
          <DialogFooter className="mt-6 gap-2">
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              onClick={() => !busy && setOpen(false)}
            >
              {c.keep}
            </Button>
            {refused === "contact" ? (
              <Button asChild className="min-h-11">
                <a href="/contact">{c.contact}</a>
              </Button>
            ) : (
              <Button
                type="button"
                className="min-h-11 aria-disabled:opacity-70"
                aria-disabled={busy || refused === "busy"}
                onClick={() => refused !== "busy" && void press()}
              >
                {busy && (
                  <Loader2
                    className="size-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                {c.confirm}
              </Button>
            )}
          </DialogFooter>
        </BottomSheetContent>
      </BottomSheet>
    </>
  );
}
