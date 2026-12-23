import { inboxWords } from "@/components/admin/today/inbox-line";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { countryName } from "@/lib/countries";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import { copyOf, defineCopy, type Locale } from "@/lib/locale";

const COPY = defineCopy("components/admin/decisions/context-fields", {
  ar: {
    status: {
      pending: "ينتظر القرار",
      draft: "مسوّدة",
      submitted: "قُدّم وينتظر",
      under_review: "قيد المراجعة",
      approved: "معتمد",
      fully_sponsored: "معتمد ومكفولٌ كلّه",
      rejected: "مرفوض",
      suspended: "موقوف",
      published: "منشور",
      active: "مفتوح",
      fulfilled: "أُنجز",
      cancelled: "أُلغي",
      archived: "خرج من البرنامج",
    } as Record<string, string>,
    kind: { in_kind: "دعم عيني", qualification: "تأهيل" } as Record<string, string>,
    via: {
      session: "من حساب صاحب التعديل",
      service: "من النظام",
      database: "من قاعدة البيانات",
    } as Record<string, string>,
    empty: "فارغ",
  },
  en: {
    status: {
      pending: "Awaiting a decision",
      draft: "Draft",
      submitted: "Submitted and waiting",
      under_review: "Under review",
      approved: "Approved",
      fully_sponsored: "Approved and fully sponsored",
      rejected: "Rejected",
      suspended: "Suspended",
      published: "Published",
      active: "Open",
      fulfilled: "Fulfilled",
      cancelled: "Cancelled",
      archived: "Left the programme",
    } as Record<string, string>,
    kind: { in_kind: "In kind support", qualification: "Training" } as Record<string, string>,
    via: {
      session: "From the editor's account",
      service: "From the system",
      database: "From the database",
    } as Record<string, string>,
    empty: "Empty",
  },
});

const MONTH = /^\d{4}-\d{2}$/;
const COUNTRY = /^[A-Za-z]{2}$/;

/**
 * قيمةُ حقلٍ في لوح القرار كما تُقرأ: الرمز كلمة، والتاريخ والشهر والمبلغ والدولة بصيغتها، وما عُدّل
 * سطرٌ لكلّ حقل. ما لا يُعرف رمزه يبقى نصّه: قد يكون كُتب بيد صاحبه.
 */
export function contextValue(
  key: string,
  value: unknown,
  ctx: Record<string, unknown>,
  labels: Record<string, string>,
  locale: Locale,
): string {
  const c = copyOf(COPY, locale);
  if (value === null || value === undefined || value === "") return c.empty;
  if (Array.isArray(value))
    return value
      .map((v) =>
        v && typeof v === "object"
          ? [(v as Record<string, unknown>)["title"], (v as Record<string, unknown>)["notes"]]
              .filter(Boolean)
              .join(": ")
          : String(v),
      )
      .filter(Boolean)
      .join("\n");
  if (typeof value === "object")
    return Object.entries(value)
      .map(([k, v]) => `${labels[k] ?? k}: ${contextValue(k, v, {}, labels, locale)}`)
      .join("\n");
  const text = String(value);
  const words = inboxWords(locale);
  switch (key) {
    case "status":
      return c.status[text] ?? text;
    case "kind":
      return c.kind[text] ?? text;
    case "via":
      return c.via[text] ?? text;
    case "entity_type":
      return words.donor[text] ?? text;
    case "target_type":
      return words.pledge[text] ?? text;
    case "role":
      return words.role[text] ?? text;
    case "created_at":
    case "expires_at":
      return formatDate(text, locale);
    case "period":
      return MONTH.test(text) ? monthLabel(text, locale) : text;
    case "country":
    case "country_code":
      return COUNTRY.test(text) ? countryName(text, locale) : text;
    case "amount":
      return typeof ctx["currency"] === "string"
        ? formatMoneyPaid(text, ctx["currency"], locale)
        : text;
    default:
      return text;
  }
}

/** حقول اللوح بترتيبها: ما له اسمٌ يُقرأ وله قيمة، والعملة تُقال مع مبلغها لا وحدها. */
export function contextFields(
  ctx: Record<string, unknown>,
  labels: Record<string, string>,
  locale: Locale,
): [string, string][] {
  return Object.entries(ctx)
    .filter(([k, v]) => v !== null && v !== "" && k in labels)
    .filter(([k]) => !(k === "currency" && ctx["amount"] != null))
    .map(([k, v]) => [labels[k]!, contextValue(k, v, ctx, labels, locale)]);
}
