import { useQueryClient } from "@tanstack/react-query";
import { CreditCard, Loader2, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";

import { usePastDueText } from "@/components/sponsorship/giving-state";
import { Button } from "@/components/ui/button";
import { openBillingPortal } from "@/lib/billing.functions";
import { useDataFn } from "@/lib/data-port";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/sponsorship/UpdateCardButton", {
  ar: {
    button: "حدّث بطاقتك",
    opening: "نفتح صفحة الدفع الآمنة",
    justOpened: "إن حدّثت بطاقتك للتو فقد يستغرق ظهور الدفع بضع دقائق.",
    refused: {
      try_later: "تعذّر فتح الصفحة الآن. حاول بعد قليل.",
      rate_limited: "فتحت الصفحة مرات كثيرة. انتظر خمس دقائق ثم حاول.",
      no_card_page: "لا تتيح وسيلة دفعك تغيير البطاقة من هنا. راسلنا لنساعدك.",
      other_email:
        "دُفعت هذه الكفالة ببريد آخر. افتح رسالة مزوّد الدفع في ذلك البريد لتحديث البطاقة، أو راسلنا.",
    },
    contact: "راسلنا",
  },
  en: {
    button: "Update your card",
    opening: "Opening the secure payment page",
    justOpened: "If you just updated your card, the payment may take a few minutes to show.",
    refused: {
      try_later: "The page could not be opened now. Try again shortly.",
      rate_limited: "You opened the page many times. Wait five minutes and try again.",
      no_card_page: "Your payment method has no card page here. Write to us and we will help.",
      other_email:
        "This sponsorship was paid with another email. Open the payment provider's message in that inbox to update the card, or write to us.",
    },
    contact: "Contact us",
  },
});

type Refused = keyof (typeof COPY)["ar"]["refused"];

/** فُتحت الصفحة من هذا المتصفّح قبل ربع ساعة أو أقلّ. */
const RECENT_MS = 15 * 60_000;
const openedKey = (id: string) => `kh-card-page:${id}`;
function openedRecently(id: string): boolean {
  try {
    const at = Number(sessionStorage.getItem(openedKey(id)));
    return at > 0 && Date.now() - at < RECENT_MS;
  } catch {
    return false;
  }
}

/**
 * «حدّث بطاقتك»: يطلب رابطاً جديداً لصفحة البطاقة لدى مزوّد الدفع وينتقل إليها. لا يُحفظ الرابط،
 * ولا تُكتب بطاقةٌ عندنا. يظهر حيث تعثّر الشهر الجاري وحده (`usePastDue`).
 */
export function UpdateCardButton({
  sponsorshipId,
  className,
}: {
  sponsorshipId: string;
  className?: string;
}) {
  const c = useCopy(COPY);
  const open = useDataFn("billing.portal", openBillingPortal);
  const client = useQueryClient();
  const [opening, setOpening] = useState(false);
  const [refused, setRefused] = useState<Refused | null>(null);
  const [justOpened, setJustOpened] = useState(false);

  useEffect(() => {
    const read = () => setJustOpened(openedRecently(sponsorshipId));
    read();
    // الرجوع يعيد الصفحة كما تركها: الزرّ «نفتح…» والصفحة فُتحت وأُغلقت.
    const back = () => {
      setOpening(false);
      read();
    };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, [sponsorshipId]);

  async function press() {
    if (opening) return;
    setOpening(true);
    setRefused(null);
    try {
      const res = await open({ data: { sponsorshipId } });
      if (res.ok) {
        try {
          sessionStorage.setItem(openedKey(sponsorshipId), String(Date.now()));
        } catch {
          // متصفّحٌ يمنع التخزين: يغيب سطر «إن حدّثت بطاقتك للتو» وحده.
        }
        window.location.assign(res.url);
        return;
      }
      // كفالةٌ تغيّرت حالها منذ رُسمت الصفحة: تُقرأ حالها من جديد، فيغيب الزرّ إن لم يبقَ شيء.
      if (res.reason === "not_found")
        void client.invalidateQueries({ predicate: (q) => q.queryKey.includes("giving-state") });
      setRefused(res.reason === "not_found" ? "try_later" : res.reason);
    } catch {
      setRefused("try_later");
    }
    setOpening(false);
  }

  return (
    <div className={cn("min-w-0", className)}>
      {/* aria-disabled لا disabled: الزرّ يحتفظ بتركيز لوحة المفاتيح وهو يفتح الصفحة */}
      <Button
        type="button"
        className="h-auto min-h-11 whitespace-normal aria-disabled:opacity-70"
        onClick={() => void press()}
        aria-disabled={opening}
      >
        {opening ? (
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <CreditCard className="size-4" aria-hidden="true" />
        )}
        {opening ? c.opening : c.button}
      </Button>
      <div role="status" className="text-small text-muted-foreground">
        {refused ? (
          <>
            <p className="mt-2 text-foreground">{c.refused[refused]}</p>
            {(refused === "no_card_page" || refused === "other_email") && (
              <Button asChild variant="outline" className="mt-2">
                <a href="/contact">{c.contact}</a>
              </Button>
            )}
          </>
        ) : justOpened && !opening ? (
          <p className="mt-2">{c.justOpened}</p>
        ) : null}
      </div>
    </div>
  );
}

/** الشهر المتعثّر في صفحة الكفالة: ما حدث وما يفعله، فوق كلّ شيء. */
export function PastDueNotice({
  sponsorshipId,
  name,
  month,
}: {
  sponsorshipId: string;
  name: string;
  month: string;
}) {
  const words = usePastDueText()(name, month);
  return (
    <section
      aria-labelledby="past-due-h"
      className="flex gap-3 rounded-2xl border border-bridge/40 bg-bridge/8 p-4 sm:p-5"
    >
      <TriangleAlert
        className="mt-1 size-5 shrink-0 text-bridge-ink"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <div className="min-w-0">
        <h2 id="past-due-h" className="text-title font-bold">
          {words.title}
        </h2>
        <p className="mt-1 text-small text-muted-foreground">{words.text}</p>
        <UpdateCardButton sponsorshipId={sponsorshipId} className="mt-3" />
      </div>
    </section>
  );
}
