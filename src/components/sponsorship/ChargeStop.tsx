import { useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Loader2, Pause } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";

import { Name } from "@/components/kit/Name";
import { useChargeStates } from "@/components/sponsorship/giving-state";
import { BottomSheet, BottomSheetContent } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { resumeMyCharge } from "@/lib/billing.functions";
import { useDataFn } from "@/lib/data-port";
import { isolate } from "@/lib/format";
import { defineCopy, useCopy } from "@/lib/locale";

/**
 * خصمٌ شهريّ أوقفته المنصّة: يُقال كما هو، بلا سبب ولا وعد. لا يعود إلا بضغطة صاحبه، والنصّ
 * يقول قبلها إن البطاقة قد تُخصم الآن. يُحمَّل لمن كفالته موقوفة بلا موعد وحده.
 */
const COPY = defineCopy("components/sponsorship/ChargeStop", {
  ar: {
    stopped: {
      title: "أوقفنا الخصم الشهري لهذه الكفالة",
      text: "لن يُخصم منك شيء إلا إن وافقت هنا، ولا شيء مطلوب منك الآن.",
    },
    released: {
      title: "يمكنك الآن متابعة هذه الكفالة",
      text: "الخصم الشهري ما زال متوقفًا، ولن يعود إلا إن ضغطت «تابع الكفالة».",
    },
    // موقوفةٌ بلا موعد ولم نوقفها نحن: من صفحة مزوّد الدفع أو لوحته
    on: { title: "هذه الكفالة موقوفة الآن", text: "لا شيء مطلوب منك." },
    button: "تابع الكفالة",
    confirmTitle: (name: string) => `متابعة كفالة ${name}`,
    confirmText: (amount: string) =>
      `يعود الخصم الشهري بمبلغ ${amount}، وقد تُخصم بطاقتك الآن. ويمكنك إنهاء الكفالة متى شئت.`,
    confirm: "نعم، تابعها",
    keep: "ليس الآن",
    done: "عادت كفالتك جارية",
    refused: {
      try_later: "تعذّر ذلك الآن، ولم يُخصم منك شيء. حاول بعد قليل.",
      rate_limited: "ضغطت مرات كثيرة. انتظر خمس دقائق ثم حاول.",
      busy: "أرسلنا طلبك ولم يصلنا جواب مزوّد الدفع بعد. افتح هذه الصفحة بعد دقيقة.",
      contact: "لا يمكن متابعتها من هنا. راسلنا لنساعدك.",
    },
    contact: "راسلنا",
  },
  en: {
    stopped: {
      title: "We stopped the monthly charge for this sponsorship",
      text: "Nothing will be charged unless you agree to it here, and nothing is needed from you now.",
    },
    released: {
      title: "You can now continue this sponsorship",
      text: "The monthly charge is still stopped. It returns only if you press “Continue the sponsorship”.",
    },
    on: { title: "This sponsorship is paused now", text: "Nothing is needed from you." },
    button: "Continue the sponsorship",
    confirmTitle: (name: string) => `Continue sponsoring ${name}`,
    confirmText: (amount: string) =>
      `The monthly charge of ${amount} returns, and your card may be charged now. You can end the sponsorship whenever you like.`,
    confirm: "Yes, continue",
    keep: "Not now",
    done: "Your sponsorship is running again",
    refused: {
      try_later: "This could not be done now, and nothing was charged. Try again shortly.",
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
function useStopWords(sponsorshipId: string): { words: Words; released: boolean } | null {
  const c = useCopy(COPY);
  const states = useChargeStates();
  if (!states) return null;
  const state = states[sponsorshipId] ?? "on";
  return { words: c[state], released: state === "released" };
}

/** سطرٌ في بطاقة الطفل: الحال بلا زرّ، والزرّ في «يحتاج إجراءك» وفي صفحة الكفالة. */
export function ChargeStopLine({ sponsorshipId }: { sponsorshipId: string }) {
  const stop = useStopWords(sponsorshipId);
  if (!stop) return null;
  return (
    <p className="mt-3 text-small leading-7 text-bridge-ink">
      {stop.words.title}. {stop.words.text}
    </p>
  );
}

type Subject = { sponsorshipId: string; name: string; amount: string };

/** فوق صفحة الكفالة وصفحة إدارتها: ما حدث، والزرّ حين تصير المتابعة بيده. */
export function ChargeStopNotice({ sponsorshipId, name, amount }: Subject) {
  const stop = useStopWords(sponsorshipId);
  const id = useId();
  if (!stop) return null;
  const Icon = stop.released ? CircleCheck : Pause;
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
      </div>
    </section>
  );
}

/** سطر «يحتاج إجراءك» لكفالةٍ صارت متابعتها بيده. */
export function ContinueItem({ sponsorshipId, name, amount }: Subject) {
  const c = useCopy(COPY);
  return (
    <>
      <p className="min-w-0 flex-1 basis-48 text-small">
        <Name className="font-bold">{name}</Name>
        <span className="block text-muted-foreground">
          {c.released.title}. {c.released.text}
        </span>
      </p>
      <ContinueButton sponsorshipId={sponsorshipId} name={name} amount={amount} />
    </>
  );
}

function ContinueButton({ sponsorshipId, name, amount }: Subject) {
  const c = useCopy(COPY);
  const resume = useDataFn("billing.resume", resumeMyCharge);
  const client = useQueryClient();
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Refused | null>(null);

  const readAgain = () =>
    client.invalidateQueries({
      predicate: (q) =>
        ["giving-state", "my-sponsorships", "ledger"].some((k) => q.queryKey.includes(k)),
    });

  async function press() {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    try {
      const res = await resume({ data: { sponsorshipId } });
      if (res.ok || res.reason === "not_released") {
        if (res.ok) toast.success(c.done);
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
          setOpen(true);
        }}
      >
        {c.button}
      </Button>
      <BottomSheet open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <BottomSheetContent returnFocusTo={opener}>
          <DialogHeader>
            <DialogTitle>{c.confirmTitle(isolate(name))}</DialogTitle>
            <DialogDescription className="leading-7">{c.confirmText(amount)}</DialogDescription>
          </DialogHeader>
          <div role="status" className="text-small leading-7">
            {refused && <p className="mt-3">{c.refused[refused]}</p>}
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
