import { Link } from "@tanstack/react-router";
import { ReceiptText } from "lucide-react";
import { useEffect, useState } from "react";

import { latestKeptClaim } from "@/lib/kept-claim";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/support/KeptReceipt", {
  ar: { open: "إيصال دعمك السابق محفوظٌ على هذا الجهاز. افتحه" },
  en: { open: "The receipt of your earlier support is kept on this device. Open it" },
});

/** من دفع بلا حساب ثم أغلق الصفحة: طريقه الوحيد إلى إيصاله وتسجيله حين لا بريد. */
export function KeptReceipt() {
  const t = useCopy(COPY);
  const [id, setId] = useState<string | null>(null);
  useEffect(() => setId(latestKeptClaim()), []);
  if (!id) return null;
  return (
    <Link
      to="/support/thanks"
      search={{ g: id }}
      data-kept-receipt
      className="mx-auto flex min-h-11 w-fit items-center gap-2 px-4 py-2 text-small font-semibold text-primary underline underline-offset-4"
    >
      <ReceiptText className="size-4 shrink-0" aria-hidden="true" />
      {t.open}
    </Link>
  );
}
