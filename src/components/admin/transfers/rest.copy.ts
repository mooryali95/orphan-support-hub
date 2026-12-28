import { defineCopy } from "@/lib/locale";

/** أسرةٌ أخذت بعض نصيبها ثم غابت: تُحمَّل حين يوجد صفٌّ كهذا، لا مع كلّ تحويل. */
export const REST_COPY = defineCopy("components/admin/transfers/rest", {
  ar: {
    left: (amount: string) => `لم تأخذ الأسرة الباقي من نصيبها، وهو ${amount}.`,
    gap: (amount: string) => `عاد بعض الباقي من نصيبها، وبقي ${amount} لم يُحسب.`,
    first: "أكّد ما سُلّم أوّلاً. ثم يُحسم الباقي: يُنتظر، أو يعود، أو يُسجَّل نقصه.",
    waits: "الباقي محفوظٌ عند الجهة حتى تصل إلى الأسرة.",
    wait: "اقبل انتظار الباقي",
    waited: (child: string) => `حُفظ باقي نصيب ${child} حتى تصل الجهة إلى أسرته.`,
    back: "سجّل عودة الباقي",
    backLead:
      "اكتب ما عاد من الباقي كما في كشف البنك، ويؤكّده شخصٌ آخر. وما أخذته الأسرة يبقى كما هو. وما يعود لا يُرسل إليها من نفسه: يبقى في حساب الندوة، بسطرٍ وحده في التقرير.",
    lost: "الباقي لن يعود",
    lostLead: (amount: string) =>
      `يُسجَّل نقصٌ قدره ${amount} تتحمّله الندوة، ويوافق عليه شخصٌ آخر. وما أخذته الأسرة يبقى كما هو.`,
  },
  en: {
    left: (amount: string) => `The family did not receive the rest of its share, ${amount}.`,
    gap: (amount: string) =>
      `Part of the rest of its share came back, and ${amount} is not accounted for.`,
    first:
      "Confirm what was handed over first. Then the rest is settled: kept, returned, or recorded as a shortfall.",
    waits: "The rest stays with the organization until it reaches the family.",
    wait: "Accept the wait for the rest",
    waited: (child: string) =>
      `The rest for ${child} is kept until the organization reaches the family.`,
    back: "Record the rest coming back",
    backLead:
      "Enter what came back of the rest as in the bank statement. Another person confirms it. What the family received stays as it is. What comes back is not sent to the family again by itself: it stays in WAMY's account, on its own line in the report.",
    lost: "The rest will not come back",
    lostLead: (amount: string) =>
      `A shortfall of ${amount} is recorded and WAMY bears it. Another person agrees to it. What the family received stays as it is.`,
  },
});
