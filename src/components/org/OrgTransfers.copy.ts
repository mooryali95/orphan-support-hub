import { defineCopy } from "@/lib/locale";

/** ما يقرؤه الغلاف الخفيف: الجهة التي لا تحويل لها لا تحمل شاشة التسليم. */
export const ORG_TRANSFERS_HEAD = defineCopy("components/org/transfers/head", {
  ar: {
    title: "تحويلات الكفالات إليكم",
    lead: "سجّلوا ما وصل إلى حسابكم، ثم ما سُلّم لكلّ أسرة مع صورة إيصالها الموقّع. لكلّ طفلٍ إيصاله وحده.",
    empty: "لا تحويل مسجّلاً لكم حتى الآن. يظهر هنا فور أن تحوّله الندوة من البنك.",
  },
  en: {
    title: "Sponsorship transfers to you",
    lead: "Record what reached your account, then what each family received with a photo of its signed slip. Each child has a slip of their own.",
    empty:
      "No transfer is recorded for you yet. It appears here as soon as WAMY sends it from the bank.",
  },
});
