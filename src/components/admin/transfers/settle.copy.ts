import { defineCopy, pluralOf } from "@/lib/locale";
import type { Waits } from "@/lib/transfers";

/** ما يُقال عمّا وصل وعن تسليمٍ ثانٍ: يُحمَّل مع التحويل حين يُفتح، لا مع القائمة. */
export const SETTLE_COPY = defineCopy("components/admin/transfers/settle", {
  ar: {
    why: {
      over: "سُلّم لأسرةٍ أكثر من نصيبها، فيُحسب نصيب الباقين ممّا بقي.",
      lowered: "أنقصت الجهة المبلغ الذي سجّلت أنه وصل، فتُحسب الأنصبة من جديد.",
      late: "وصل الجهةَ مالٌ آخر بعد أن اكتمل التحويل، فتُحسب الأنصبة من جديد.",
    } as Record<Exclude<Waits, "short" | "rate">, string>,
    until: "ولا يُغلق التحويل حتى يُقبل المبلغ.",
    before: "كان المكتوب قبله",
    over: (line: number, handed: string, share: string) =>
      `السطر ${line}: سُلّم له ${handed}، ونصيبه ${share}.`,
    less: pluralOf(
      {
        one: "وينقص بذلك نصيب طفلٍ واحد.",
        two: "وينقص بذلك نصيب طفلين.",
        few: "وينقص بذلك نصيب {0} أطفال.",
        many: "وينقص بذلك نصيب {0} طفلاً.",
        other: "وينقص بذلك نصيب {0} طفل.",
      },
      0,
      "ar",
    ),
    empty: pluralOf(
      {
        one: "ولا يبقى لطفلٍ واحد شيء: بعد القبول يقترح المعتمِد نقصه، ويقرّه شخصٌ آخر.",
        two: "ولا يبقى لطفلين شيء: بعد القبول يقترح المعتمِد نقصهما، ويقرّه شخصٌ آخر.",
        few: "ولا يبقى لـ{0} أطفال شيء: بعد القبول يقترح المعتمِد نقصهم، ويقرّه شخصٌ آخر.",
        many: "ولا يبقى لـ{0} طفلاً شيء: بعد القبول يقترح المعتمِد نقصهم، ويقرّه شخصٌ آخر.",
        other: "ولا يبقى لـ{0} طفل شيء: بعد القبول يقترح المعتمِد نقصهم، ويقرّه شخصٌ آخر.",
      },
      0,
      "ar",
    ),
    none: "لم يصل من نصيبه شيء، فلا تُنتظر أسرته.",
    noneButton: "سجّل أن نصيبه لم يصل",
    noneLead:
      "تتحمّل الندوة هذا النصيب. يوافق عليه شخصٌ آخر، ثم تصير دفعة الطفل جاهزةً لتُرسل من جديد.",
    noneWhy: "لماذا لم يصل نصيبه؟",
    noneOf: (line: number) => `لم يصل من نصيب السطر ${line} شيء`,
    more: (amount: string) => `بقي للأسرة ${amount} لم يُسلَّم بعد.`,
    unreachable: "ومن تعذّر الوصول إلى أسرته فباقيه يُعاد:",
    part: (day: string, amount: string) => `وقبله: سُلّم ${amount} في ${day}.`,
    partSlip: "افتح إيصاله",
  },
  en: {
    why: {
      over: "A family received more than its share, so the other shares are counted from what is left.",
      lowered:
        "The organization lowered the amount it had recorded, so the shares are counted again.",
      late: "More money reached the organization after the transfer was complete, so the shares are counted again.",
    } as Record<Exclude<Waits, "short" | "rate">, string>,
    until: "The transfer does not close until the amount is accepted.",
    before: "Recorded before it",
    over: (line: number, handed: string, share: string) =>
      `Line ${line}: ${handed} was handed over, and its share is ${share}.`,
    less: pluralOf({
      one: "One child's share is reduced by it.",
      other: "{0} children's shares are reduced by it.",
    }),
    empty: pluralOf({
      one: "Nothing is left for one child: once accepted, the approver proposes the shortfall and another person agrees to it.",
      other:
        "Nothing is left for {0} children: once accepted, the approver proposes each shortfall and another person agrees to it.",
    }),
    none: "Nothing of this child's share arrived, so the family is not waited for.",
    noneButton: "Record that the share did not arrive",
    noneLead:
      "WAMY bears this share. Another person agrees to it, then the child's payment is ready to be sent again.",
    noneWhy: "Why did the share not arrive?",
    noneOf: (line: number) => `Nothing of line ${line}'s share arrived`,
    more: (amount: string) => `${amount} is left for the family and not handed over yet.`,
    unreachable: "If a family cannot be reached, what is left for it is returned:",
    part: (day: string, amount: string) => `Before it: ${amount} handed over on ${day}.`,
    partSlip: "Open its slip",
  },
});
