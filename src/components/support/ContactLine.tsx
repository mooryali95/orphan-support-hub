import { Link } from "@tanstack/react-router";

import { useDemo } from "@/lib/demo-mode";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/support/ContactLine", {
  ar: { ask: "سؤالٌ عن دفعتك؟", contact: "تواصل معنا" },
  en: { ask: "A question about your payment?", contact: "Contact us" },
});

/** باب الإنسان في كلّ شاشةٍ تذكر مالاً: سطرٌ واحد يحمل رقم الإيصال إن عُرف، فلا يُسأل عنه. */
export function ContactLine({
  receipt,
  className,
}: {
  receipt?: string | null | undefined;
  className?: string;
}) {
  const c = useCopy(COPY);
  // التجربة لا مال فيها يُسأل عنه، والباب يخرج منها
  if (useDemo()) return null;
  return (
    <p className={cn("text-small text-muted-foreground print:hidden", className)} data-contact-line>
      {c.ask}{" "}
      <Link
        to="/contact"
        search={{ about: "payment", ...(receipt ? { ref: receipt } : {}) }}
        className="inline-flex min-h-11 items-center px-1 font-semibold text-primary underline underline-offset-4"
      >
        {c.contact}
      </Link>
    </p>
  );
}
