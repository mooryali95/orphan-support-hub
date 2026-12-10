import { defineCopy } from "@/lib/locale";

/**
 * نصوص الجملة الشخصية وروابط «لوحة الانتظار» إلى الخريطة والقاعة
 * (`docs/design/waiting-board.ar.md` 4.2 و8). لا كلمة استعجال، ولا تحويل بين العملات.
 */
export const BOARD_LINKS_COPY = defineCopy("components/board/BoardSentence", {
  ar: {
    sentenceLabel: "جملتك (اختيارية)",
    payFrom: "أدفع من",
    anywhere: "بلدٍ آخر",
    canGive: "وأستطيع",
    monthly: "شهرياً",
    amountLabel: "المبلغ الشهري",
    want: "أريد أن أدعم",
    wantAll: "كلّ الأنواع",
    fromEdge: "من موقعك",
    fromAccount: "من حسابك",
    change: "تغيير",
    framedNone: "لا مربّع يتّسع له هذا المبلغ بعملته بعد.",
    framed: (n: string) => `${n} من المربّعات يتّسع لها مبلغك، وعليها إطار. الباقي كما هو.`,
    noCurrency: (cur: string, have: string) =>
      `لا مبلغ منشوراً بعملتك (${cur})، فلا إبراز. مبالغ العيّنة بـ ${have}، ولا نحوّل بين العملات.`,
    noPayer: "اختر بلدك ليُعرف مبلغك بعملته.",
    countryOf: (co: string) => `أنت تنظر إلى ${co}`,
    toHall: (co: string) => `ماذا صنع الدعم في ${co}؟`,
    toMap: (co: string) => `${co} على الخريطة`,
    clear: "اللوحة كلّها",
  },
  en: {
    sentenceLabel: "Your sentence (optional)",
    payFrom: "I pay from",
    anywhere: "another country",
    canGive: "and I can give",
    monthly: "a month",
    amountLabel: "Monthly amount",
    want: "I want to support",
    wantAll: "every kind",
    fromEdge: "from your location",
    fromAccount: "from your account",
    change: "Change",
    framedNone: "No tile fits this amount in its currency yet.",
    framed: (n: string) =>
      `${n} tiles fit your amount and carry a frame. The rest stay as they are.`,
    noCurrency: (cur: string, have: string) =>
      `No amount is published in your currency (${cur}), so nothing is framed. The sample amounts are in ${have}, and we never convert between currencies.`,
    noPayer: "Choose your country so your amount has a currency.",
    countryOf: (co: string) => `You are looking at ${co}`,
    toHall: (co: string) => `What has support done in ${co}?`,
    toMap: (co: string) => `${co} on the map`,
    clear: "The whole board",
  },
});
