import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { beginCrossClaim, confirmCrossClaimFn } from "@/lib/guest-claim-cross.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { refusalText } from "@/lib/refusal-text";

const COPY = defineCopy("support/cross-claim", {
  ar: {
    lead: "دفعت ببريدٍ غير بريد حسابك؟ نرسل رمزاً إلى بريد الدفع، فتُدخله هنا وتوافق على الربط.",
    send: "أرسل الرمز إلى بريد الدفع",
    sent: (hint: string) => `أرسلنا رمزاً من ستّة أرقام إلى ${hint}. صالحٌ عشر دقائق.`,
    codeLabel: "الرمز",
    consent: (payer: string, account: string) =>
      `سيُربط دعمك المدفوع ببريد ${payer} بحسابك ${account}. لا يمكن التراجع من هنا.`,
    agree: "أوافق على الربط",
    link: "اربط",
    resend: "أعد إرسال الرمز",
    failed: "تعذّر الربط. حاول لاحقاً.",
  },
  en: {
    lead: "Paid with an email other than your account's? We send a code to the payment email; enter it here and agree to link.",
    send: "Send the code to the payment email",
    sent: (hint: string) => `We sent a six-digit code to ${hint}. It is valid for ten minutes.`,
    codeLabel: "Code",
    consent: (payer: string, account: string) =>
      `Your support paid with ${payer} will be linked to your account ${account}. This can't be undone here.`,
    agree: "I agree to link",
    link: "Link",
    resend: "Resend the code",
    failed: "Couldn't link. Try again later.",
  },
});

/**
 * «اربطه بحسابي الحاليّ»: رمز المطالبة، ورمزٌ إلى بريد الدفع، والحساب الداخل،
 * ثم موافقةٌ صريحة تعرض التلميحين. لا يظهر طفلٌ هنا؛ القاعدة تحكم بكلّ شرط.
 */
export function CrossClaimPanel({
  token,
  onLinked,
}: {
  token: string;
  onLinked: (code: string) => void;
}) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const begin = useServerFn(beginCrossClaim);
  const confirm = useServerFn(confirmCrossClaimFn);
  const [hints, setHints] = useState<{ payer: string; account: string } | null>(null);
  const [code, setCode] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);

  async function run(step: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await step();
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  const send = () =>
    run(async () => {
      const res = await begin({ data: { token } });
      if (!res.ok) return setError((await refusalText(res, locale)) ?? t.failed);
      setHints({ payer: res.emailHint ?? "", account: res.accountHint ?? "" });
    });

  const link = () =>
    run(async () => {
      if (!agree) return;
      const res = await confirm({ data: { token, code, consent: true } });
      if (!res.ok) return setError((await refusalText(res, locale)) ?? t.failed);
      onLinked(res.code);
    });

  return (
    <div className="mt-4 space-y-3 rounded-lg border border-border p-4" data-cross-claim>
      {!hints ? (
        <>
          <p className="text-sm leading-6 text-muted-foreground">{t.lead}</p>
          <Button
            size="lg"
            className="h-auto min-h-12 w-full whitespace-normal"
            disabled={busy}
            onClick={send}
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {t.send}
          </Button>
        </>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void link();
          }}
        >
          <p className="text-sm leading-6" dir="auto">
            {t.sent(hints.payer)}
          </p>
          <label htmlFor="cross-code" className="block text-sm font-bold">
            {t.codeLabel}
          </label>
          <Input
            id="cross-code"
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="text-center text-lg tracking-widest tabular-nums"
          />
          <p className="rounded-md bg-muted p-3 text-sm font-bold leading-6" dir="auto">
            {t.consent(hints.payer, hints.account)}
          </p>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-5"
              checked={agree}
              onChange={(e) => setAgree(e.target.checked)}
            />
            {t.agree}
          </label>
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={busy || code.length !== 6 || !agree}
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {t.link}
          </Button>
          <Button type="button" variant="ghost" className="w-full" onClick={send} disabled={busy}>
            {t.resend}
          </Button>
        </form>
      )}
      {error && (
        <p
          ref={alertRef}
          tabIndex={-1}
          role="alert"
          className="text-sm text-destructive outline-none"
        >
          {error}
        </p>
      )}
    </div>
  );
}
