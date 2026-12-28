import { Button } from "@/components/ui/button";
import type { ContactCard } from "@/lib/contact-center/admin";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/SameAddress", {
  ar: {
    mark: "جهةٌ أخرى بالعنوان نفسه",
    lead: "لهذا العنوان جهةٌ أخرى هنا، كما يحدث لمن كتب من نموذج التواصل ثم فتح حساباً. لم تُدمجا.",
    open: "افتح الجهة الأخرى",
  },
  en: {
    mark: "Another contact has this address",
    lead: "This address has another contact here, as happens when someone writes from the contact form and then opens an account. They are not merged.",
    open: "Open the other contact",
  },
});

/** علامةُ «جهةٌ أخرى بالعنوان نفسه»، وفي البطاقة بابٌ إليه. لا دمج: ذلك قرار مديرَين. */
export function SameAddress({
  contact,
  onOpen,
}: {
  contact: Pick<ContactCard, "same_address">;
  onOpen?: (id: string) => void;
}) {
  const t = useCopy(COPY);
  const other = contact.same_address?.[0];
  if (!other) return null;
  if (!onOpen) {
    return (
      <span className="rounded-full border border-border px-2 py-0.5 text-xs" data-same-address>
        {t.mark}
      </span>
    );
  }
  return (
    <p className="mt-3 flex flex-wrap items-center gap-3 text-sm" data-same-address>
      <span className="min-w-0">{t.lead}</span>
      <Button size="sm" variant="outline" className="min-h-11" onClick={() => onOpen(other)}>
        {t.open}
      </Button>
    </p>
  );
}
