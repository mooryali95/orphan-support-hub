import { defineCopy } from "@/lib/locale";

/** ما لا تحتاجه الجهة كلّ يوم: مالٌ وصل بعد أن اكتمل التحويل، وتسجيلٌ يُسحب. يُحمَّل مع زرّه. */
export const ORG_EXTRAS_COPY = defineCopy("components/org/transfers/extras", {
  ar: {
    late: "وصل من هذا التحويل مالٌ آخر؟",
    lateLead: "اكتبوا ما وصل الآن وحده، لا المجموع. يُفتح التحويل من جديد حتى تقبله الإدارة.",
    lateAmount: (cur: string) => `المبلغ الذي وصل الآن (${cur})`,
    withdraw: "لم تستلمه الأسرة؟ اسحبوا التسجيل",
    withdrawLead: (what: string) => `يُسحب تسجيل ${what}، ويبقى المبلغ عندكم حتى يُسلَّم.`,
    withdrawBack: "يُسحب ما أُعيد إيصاله إليكم، ويبقى المبلغ عندكم حتى يُسلَّم.",
    withdrawYes: "اسحب التسجيل",
    withdrawn: (child: string) => `سُحب تسجيل ${child}.`,
  },
  en: {
    late: "Did more of this transfer arrive?",
    lateLead:
      "Enter only what arrived now, not the total. The transfer opens again until the administration accepts it.",
    lateAmount: (cur: string) => `Amount that arrived now (${cur})`,
    withdraw: "Did the family not receive it? Withdraw the record",
    withdrawLead: (what: string) =>
      `The record of ${what} is withdrawn, and the amount stays with you until it is handed over.`,
    withdrawBack:
      "The record whose slip came back to you is withdrawn, and the amount stays with you until it is handed over.",
    withdrawYes: "Withdraw the record",
    withdrawn: (child: string) => `The record for ${child} is withdrawn.`,
  },
});
