/**
 * «هذا العطاء عن والدتي»: صلةٌ يختارها المتبرّع لعطائه، بلا اسمٍ يُكتب ولا يُحفظ.
 *
 * الغياب يعني «عنّي» (الافتراضي)، فلا يُرسل شيء ولا يُخزَّن صفّ. يراها المتبرّع وحده في
 * إيصاله وفي «أثري»؛ لا إشعار ولا بريد ولا شاشة مكتبٍ تعرفها (20261230110000).
 */
import { copyOf, defineCopy, type Locale } from "@/lib/locale";

export const GIFT_RELATIONS = ["mother", "father", "dear"] as const;
export type GiftRelation = (typeof GIFT_RELATIONS)[number];

/** صلةٌ معروفة أو لا شيء: ما خُزّن قديماً أو كُتب باليد (نصٌّ حرّ) يسقط ولا يُعرض. */
export function giftRelation(value: unknown): GiftRelation | null {
  return GIFT_RELATIONS.find((r) => r === value) ?? null;
}

/** سطرٌ واحد يُقال للمتبرّع عن عطائه هو. */
export const DEDICATION_LINES = defineCopy("lib/gift-dedication", {
  ar: {
    mother: "هذا العطاء عن والدتك",
    father: "هذا العطاء عن والدك",
    dear: "هذا العطاء عن شخص عزيز عليك",
  },
  en: {
    mother: "Given on behalf of your mother",
    father: "Given on behalf of your father",
    dear: "Given on behalf of someone dear to you",
  },
});

export function dedicationLine(value: unknown, locale: Locale): string | null {
  const relation = giftRelation(value);
  return relation ? copyOf(DEDICATION_LINES, locale)[relation] : null;
}

/** ما اختاره المتّصل، كما تعيده `my_gift_dedications()`. */
export type GiftDedications = {
  sponsorships: { id: string; relation: GiftRelation }[];
  pledges: { id: string; relation: GiftRelation }[];
};

export type GiftSource = "sponsorship" | "pledge";

export const NO_DEDICATIONS: GiftDedications = { sponsorships: [], pledges: [] };

/** ما تعيده القاعدة، بعد إسقاط ما لا يُعرف. */
export function parseDedications(raw: unknown): GiftDedications {
  const list = (rows: unknown) =>
    (Array.isArray(rows) ? rows : []).flatMap((row: { id?: unknown; relation?: unknown }) => {
      const relation = giftRelation(row?.relation);
      return typeof row?.id === "string" && relation ? [{ id: row.id, relation }] : [];
    });
  const d = (raw ?? {}) as { sponsorships?: unknown; pledges?: unknown };
  return { sponsorships: list(d.sponsorships), pledges: list(d.pledges) };
}

export function relationOf(
  all: GiftDedications | undefined,
  source: GiftSource,
  id: string,
): GiftRelation | null {
  const rows = source === "sponsorship" ? all?.sponsorships : all?.pledges;
  return rows?.find((r) => r.id === id)?.relation ?? null;
}
