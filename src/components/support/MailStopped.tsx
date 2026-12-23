import { Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/support/MailStopped", {
  ar: {
    line: (to: string) =>
      `لا نرسل بريداً إلى ${to}، فلن يصلك إيصالٌ ولا تذكير. إيصالك باقٍ في هذه الصفحة.`,
    payer: "بريد الدفع",
    lead: "ادخل بالبريد الذي دفعت به، أو أنشئ به حساباً، ثم تعود هنا لتربط دعمك. ولا يصل إليه إلا رمز الدخول حين تطلبه أنت.",
    open: "ادخل أو أنشئ حساباً",
  },
  en: {
    line: (to: string) =>
      `We send no email to ${to}, so no receipt or reminder will arrive. Your receipt stays on this page.`,
    payer: "the address you paid with",
    lead: "Sign in with the email you paid with, or create an account with it, then come back here to link your support. Only a sign-in code you ask for yourself is sent to it.",
    open: "Sign in or create an account",
  },
});

/** البريد إلى هذا العنوان موقوف (`mail_stopped` في الإيصال): يُقال، ولا يُقال لماذا. */
export function MailStoppedLine({ to }: { to: string | null }) {
  const t = useCopy(COPY);
  return (
    <p
      data-mail-stopped
      className="mt-3 text-center text-small leading-7 font-semibold text-foreground"
      dir="auto"
    >
      {t.line(to ?? t.payer)}
    </p>
  );
}

/** ولا يُعرض عليه رمزٌ نرسله نحن: بابُه الدخول المعتاد، ثم يعود ليربط. */
export function MailStoppedDoor({ guestId }: { guestId: string }) {
  const t = useCopy(COPY);
  return (
    <div className="mt-4 space-y-2">
      <p className="text-sm leading-6 text-muted-foreground">{t.lead}</p>
      <Button asChild size="lg" className="h-auto min-h-12 w-full whitespace-normal">
        <Link to="/auth" search={{ redirect: `/support/thanks?g=${guestId}` }}>
          {t.open}
        </Link>
      </Button>
    </div>
  );
}
