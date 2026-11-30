import { codeFont, displayCode } from "@/lib/demo-label";
import { Printer } from "lucide-react";

import { InstitutionLockup } from "@/components/brand/OwnerLockup";
import { StrokeRule } from "@/components/brand/StrokeMotif";
import { VerifiedSeal } from "@/components/brand/VerifiedSeal";
import { hijriLabel, monthLabel } from "@/components/sponsorship/sponsor-format";
import { Button } from "@/components/ui/button";
import { StateChip } from "@/components/ui/state-chip";
import { brandFor } from "@/config/brand";
import { formatDate, formatMoneyExact } from "@/lib/format";
import { defineCopy, dirOf, useCopy, useLocale } from "@/lib/locale";
import { letterSealed, type MonthlyLetter as Letter } from "@/lib/moments";

const COPY = defineCopy("components/sponsorship/MonthlyLetter", {
  ar: {
    title: (month: string) => `رسالة ${month}`,
    greeting: "أيها الكافل الكريم،",
    body: (child: string, amount: string) =>
      `وصلت كفالتك لهذا الشهر لـ${child} بمبلغ ${amount}، وهذه رسالتها من المكتب الميداني.`,
    delivered: (d: string) => `سُلّمت بمستندٍ موثّق في ${d}.`,
    pending: "لم يُوثّق التسليم بعد، وستصلك الرسالة كاملةً حين يُرفع المستند.",
    receipt: "بصمة الإيصال",
    empty: "لا شيء يُكتب لهذا الشهر بعد.",
    print: "طباعة أو حفظ PDF",
    sample: "بيانات نموذجية · محاكاة",
    sampleNote: "رسالةٌ نموذجية من التجربة: لم يُدفع شيء، وليست مستنداً رسمياً.",
    watermark: "عيّنةٌ محاكاة للتجربة، ليست مستنداً رسمياً",
    privacy: "لا تحمل الرسالة صورة الطفل ولا موقعه؛ تبقى خلف بوابة الاطّلاع.",
    seal: "موثّق على المنصّة وفق قواعدها، لا تدقيقٌ خارجي.",
  },
  en: {
    title: (month: string) => `Letter for ${month}`,
    greeting: "Dear sponsor,",
    body: (child: string, amount: string) =>
      `Your sponsorship of ${child} for this month, ${amount}, has arrived, and this is its letter from the field office.`,
    delivered: (d: string) => `Delivered with a documented record on ${d}.`,
    pending:
      "The delivery is not documented yet; the full letter follows once the document is uploaded.",
    receipt: "Receipt fingerprint",
    empty: "Nothing to write for this month yet.",
    print: "Print or save as PDF",
    sample: "Sample data · simulated",
    sampleNote:
      "A sample letter from the trial: nothing was paid, and it is not an official document.",
    watermark: "A simulated sample for the trial, not an official document",
    privacy:
      "The letter carries no photo or location of the child; those stay behind the access gate.",
    seal: "Verified on the platform by its rules, not an outside audit.",
  },
});

/** الرسالة الشهرية الفاخرة: ورقٌ واحد بترويسة المنصّة، يُطبع كما يُرى. */
export function MonthlyLetter({
  letter,
  month,
  sample = false,
}: {
  letter: Letter | null;
  month: string;
  sample?: boolean;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const brand = brandFor(locale);
  const sealed = letterSealed(letter, sample);
  const label = monthLabel(month, locale);
  const hijri = hijriLabel(month, locale);
  return (
    <article
      dir={dirOf(locale)}
      className="print-doc mx-auto max-w-2xl bg-background px-4 py-8 sm:px-8 sm:py-10 print:max-w-none print:p-0"
    >
      {sample && (
        <div className="print-watermark" aria-hidden="true">
          <span>{c.watermark}</span>
        </div>
      )}
      <div className="mb-6 flex justify-end print:hidden">
        <Button className="min-h-11" onClick={() => window.print()}>
          <Printer className="size-4" aria-hidden="true" /> {c.print}
        </Button>
      </div>
      <header className="flex flex-col gap-3 border-b-2 border-primary pb-4 sm:flex-row sm:items-end sm:justify-between">
        <InstitutionLockup />
        <p className="text-xs text-muted-foreground sm:max-w-[16rem] sm:text-end">
          {brand.ownerLine}
        </p>
      </header>
      <StrokeRule className="-mt-[0.6rem]" />
      {sample && (
        <div className="mt-6 flex flex-col gap-2">
          <StateChip tone="sample">{c.sample}</StateChip>
          <p className="rounded-xl border-2 border-dashed border-bridge/60 p-3 text-sm leading-7 font-semibold text-bridge-ink">
            {c.sampleNote}
          </p>
        </div>
      )}
      <h1 className="mt-8 flex items-center gap-3 font-serif text-2xl font-extrabold text-balance">
        {sealed && <VerifiedSeal size="lg" label={c.seal} />}
        {c.title(label)}
      </h1>
      {hijri && <p className="mt-1 text-sm text-muted-foreground">{hijri}</p>}
      {letter ? (
        <div className="mt-6 space-y-4 text-base leading-8">
          <p>{c.greeting}</p>
          <p>{c.body(letter.child, formatMoneyExact(letter.amount, letter.currency, locale))}</p>
          <p className="text-muted-foreground">
            {letter.delivered && letter.deliveredAt
              ? c.delivered(formatDate(letter.deliveredAt, locale))
              : c.pending}
          </p>
          {letter.receipt && (
            <p className="text-xs text-muted-foreground">
              {c.receipt}:{" "}
              <span className={codeFont(letter.receipt)}>
                {displayCode(letter.receipt, locale, "receipt")}
              </span>
            </p>
          )}
        </div>
      ) : (
        <p className="mt-6 rounded-2xl border border-border p-6 text-center text-muted-foreground">
          {c.empty}
        </p>
      )}
      <footer className="mt-10 border-t border-border pt-4 text-xs leading-6 text-muted-foreground">
        <p>{c.privacy}</p>
        {sealed && <p>{c.seal}</p>}
      </footer>
    </article>
  );
}
