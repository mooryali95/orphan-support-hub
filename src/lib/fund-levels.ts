import { defineCopy } from "@/lib/locale";

/**
 * مستويات الصندوق وطرق الصرف (docs/design/fund-levels.ar.md، 20261228118000 و20261228119000).
 * المستوى يُسمّى بجملةٍ واحدة قبل الدفع، وبالتسمية نفسها في الإيصال وصفحة الشكر و«أثري».
 * «أين ذهب دعمك» يُعرض سطراً سطراً لكلّ نوع، بلا جمعٍ ولا تحويل عبر الأنواع أو العملات،
 * وحصّة تكاليف التشغيل سطرٌ موسومٌ بطريقته (`operating_costs`)، لا تُخفى.
 */

export const FUND_LEVELS = [
  "child",
  "group",
  "institution",
  "region",
  "country",
  "office",
  "wamy_general",
] as const;
export type FundLevel = (typeof FUND_LEVELS)[number];

export const FUND_METHODS = [
  "cash_transfer",
  "in_kind",
  "training",
  "school_fees",
  "health",
  "service",
  "other",
  "operating_costs",
] as const;
export type FundMethod = (typeof FUND_METHODS)[number];

export const isFundLevel = (v: unknown): v is FundLevel =>
  typeof v === "string" && (FUND_LEVELS as readonly string[]).includes(v);

/** مستوى الهدف حين لا يُرسل صراحةً، كما يشتقّه `fund_level_of_target` في القاعدة. */
export function levelOfTarget(targetType: string): FundLevel | null {
  if (targetType === "orphan") return "child";
  return isFundLevel(targetType) ? targetType : null;
}

/** المستويات التي يختارها الداعم فوق هدف «دولة»: الدولة نفسها، أو مكتبٌ فيها، أو عامّ. */
export const COUNTRY_LEVELS = ["country", "office", "wamy_general"] as const;
export type CountryLevel = (typeof COUNTRY_LEVELS)[number];

export const FUND_COPY = defineCopy("lib/fund-levels", {
  ar: {
    levelTitle: "مستوى الدعم",
    level: {
      child: "طفلٌ بعينه",
      group: "جماعة أطفال",
      institution: "مؤسّسة رعاية",
      region: "منطقة",
      country: "الدولة عامّة",
      office: "مكتب الندوة",
      wamy_general: "عامّ بتقدير الندوة",
    } satisfies Record<FundLevel, string>,
    explain: {
      child: "لطفلٍ بعينه تختاره من الدليل.",
      group: "لجماعة أطفالٍ في هذا المكان.",
      institution: "لمؤسّسة رعايةٍ في هذا المكان، عينيّاً.",
      region: "لهذه المنطقة وحدها، ويُصرف داخلها.",
      country: "لهذه الدولة عامّة، ويُصرف داخلها.",
      office: "لمكتب الندوة الذي تختاره، ويصرفه في نطاقه.",
      wamy_general: "تصرفه الندوة حيث الحاجة أشدّ، وترى المكان بعد الصرف.",
    } satisfies Record<FundLevel, string>,
    sample: "عيّنة",
    pickOffice: "اختر المكتب",
    noOffice: "لا مكتب نشطاً هنا بعد.",
    method: {
      cash_transfer: "تحويل نقديّ",
      in_kind: "عينيّ",
      training: "تدريب",
      school_fees: "رسوم مدرسية",
      health: "صحّة",
      service: "خدمة",
      other: "أخرى",
      operating_costs: "تكاليف التشغيل",
    } satisfies Record<FundMethod, string>,
  },
  en: {
    levelTitle: "Support level",
    level: {
      child: "One child",
      group: "A group of children",
      institution: "A care institution",
      region: "A region",
      country: "The country as a whole",
      office: "A WAMY office",
      wamy_general: "General, at WAMY's discretion",
    } satisfies Record<FundLevel, string>,
    explain: {
      child: "For one child you choose from the directory.",
      group: "For a group of children in this place.",
      institution: "For a care institution in this place, in kind.",
      region: "For this region only, spent inside it.",
      country: "For this country as a whole, spent inside it.",
      office: "For the WAMY office you choose, spent within its reach.",
      wamy_general:
        "WAMY spends it where the need is greatest; you see the place once it is spent.",
    } satisfies Record<FundLevel, string>,
    sample: "Sample",
    pickOffice: "Choose the office",
    noOffice: "No active office here yet.",
    method: {
      cash_transfer: "Cash transfer",
      in_kind: "In kind",
      training: "Training",
      school_fees: "School fees",
      health: "Health",
      service: "Service",
      other: "Other",
      operating_costs: "Operating costs",
    } satisfies Record<FundMethod, string>,
  },
});

/**
 * سطرٌ من «أين ذهب دعمك» كما تعيده `my_fund_allocations` (بلا طفل). لا وصف حرّ، والمكان من السجلّ
 * (المكتب، وإلّا المنطقة، وإلّا الدولة) لا من الكشف: قرار المالك (20261228122000).
 */
export type FundAllocation = {
  id: string;
  source_kind: "pledge" | "guest_support" | "sponsorship";
  support_kind: string;
  level: FundLevel;
  country: string;
  region: string | null;
  office: string | null;
  place: string;
  method: FundMethod;
  amount: number;
  currency: string;
  spent_on: string;
};

export const TRAIL_KINDS = ["sponsorship", "qualification", "in_kind"] as const;
export type TrailKind = (typeof TRAIL_KINDS)[number];

/** يقرأ ردّ القاعدة بحذر: صفٌّ ناقص أو بطريقةٍ غير معروفة لا يُعرض. */
export function parseAllocations(raw: unknown): FundAllocation[] {
  const items = (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  return items.flatMap((r) => {
    const x = (r ?? {}) as Partial<FundAllocation> & { amount?: unknown };
    if (
      typeof x.id !== "string" ||
      !isFundLevel(x.level) ||
      !(FUND_METHODS as readonly string[]).includes(String(x.method)) ||
      typeof x.currency !== "string" ||
      !Number.isFinite(Number(x.amount))
    )
      return [];
    // a stray free-text description never reaches a donor, whatever the server sent
    const { description: _drop, ...rest } = x as FundAllocation & { description?: unknown };
    void _drop;
    return [{ ...rest, amount: Number(x.amount) }];
  });
}

/**
 * «أين ذهب دعمك» لكلّ نوع: الصفوف كما هي، الأحدث أوّلاً، بلا جمعٍ ولا تحويل. نوعٌ بلا صفّ لا يظهر.
 */
export function trailByKind(
  items: readonly FundAllocation[],
): Array<{ kind: TrailKind; rows: FundAllocation[] }> {
  return TRAIL_KINDS.map((kind) => ({
    kind,
    rows: items
      .filter((i) => i.support_kind === kind)
      .slice()
      .sort((a, b) => (a.spent_on < b.spent_on ? 1 : a.spent_on > b.spent_on ? -1 : 0)),
  })).filter((g) => g.rows.length > 0);
}
