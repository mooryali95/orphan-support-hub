/**
 * مبلغ الكفالة الشهرية للطفل كما تنشره الإدارة (`sponsorship_amounts`،
 * 20261228114000). صافٍ بلا شبكة: يختار المبلغ المقترح للورقة، ويحكم على مبلغ البدء
 * كما يحكم `sponsorship_amount_check` في القاعدة. لا تحويل بين العملات أبداً: المبلغ
 * مخزَّنٌ بكلّ عملةٍ وحدها، والعرض بعملة بلد الدافع يبقى لقواعد fx-display.
 */

/** minimum: حدٌّ أدنى وللكافل أن يزيد. fixed: المبلغ نفسه بالضبط (20261228115000). */
export type AmountMode = "minimum" | "fixed";

export type PublishedAmount = {
  currency: string;
  amount: number;
  /** غيابه = minimum، كما كان قبل النمط */
  mode?: AmountMode;
  effective_from?: string;
};
export type PublishedAmounts = { scope: string | null; amounts: PublishedAmount[] };

export const NO_AMOUNTS: PublishedAmounts = { scope: null, amounts: [] };

export type AmountVerdict = "none" | "ok" | "below" | "above" | "currency";

/**
 * يطابق `sponsorship_amount_check`: لا منشور، أو مقبول، أو أقلّ، أو أكثر من مبلغٍ ثابت،
 * أو عملةٌ لم يُنشر بها.
 */
export function amountVerdict(
  published: PublishedAmounts | null | undefined,
  currency: string,
  amount: number,
): AmountVerdict {
  const list = published?.amounts ?? [];
  if (list.length === 0) return "none";
  const hit = list.find((a) => a.currency === currency.trim().toUpperCase());
  if (!hit) return "currency";
  if (!Number.isFinite(amount) || amount < hit.amount) return "below";
  if (hit.mode === "fixed" && amount !== hit.amount) return "above";
  return "ok";
}

/**
 * المبلغ المقترح في الورقة: بعملة الدفع الحالية إن نُشر بها، وإلا أوّل منشورٍ بعملةٍ
 * يُدفع بها (`payable`)، فيُعرض بعملة التحصيل ومعه «≈» بعملة بلد الدافع إن وُجد سعر.
 */
export function suggestedAmount(
  published: PublishedAmounts | null | undefined,
  payCurrency: string,
  payable: readonly string[],
): PublishedAmount | null {
  const list = published?.amounts ?? [];
  return (
    list.find((a) => a.currency === payCurrency) ??
    list.find((a) => payable.includes(a.currency)) ??
    null
  );
}

/** قراءةٌ آمنة لما تعيده `public_sponsorship_amount`: شكلٌ خاطئ = لا منشور. */
export function parsePublished(raw: unknown): PublishedAmounts {
  if (!raw || typeof raw !== "object") return NO_AMOUNTS;
  const r = raw as { scope?: unknown; amounts?: unknown };
  const amounts = Array.isArray(r.amounts)
    ? r.amounts.flatMap((a) => {
        const x = a as {
          currency?: unknown;
          amount?: unknown;
          mode?: unknown;
          effective_from?: unknown;
        };
        const amount = Number(x.amount);
        const currency = typeof x.currency === "string" ? x.currency : "";
        if (!/^[A-Z]{3}$/.test(currency) || !Number.isFinite(amount) || amount <= 0) return [];
        return [
          {
            currency,
            amount,
            mode: (x.mode === "fixed" ? "fixed" : "minimum") as AmountMode,
            ...(typeof x.effective_from === "string" ? { effective_from: x.effective_from } : {}),
          },
        ];
      })
    : [];
  return { scope: typeof r.scope === "string" ? r.scope : null, amounts };
}

// ----- الإدارة -----

export type AmountStatus = "draft" | "submitted" | "published" | "retired";

export type AmountRow = {
  id: string;
  scope: string;
  currency: string;
  amount: number;
  mode?: AmountMode;
  effective_from: string;
  status: AmountStatus;
  version: number;
  note: string | null;
  created_by: string | null;
  created_at: string;
  submitted_by: string | null;
  submitted_at: string | null;
  approved_by: string | null;
  published_at: string | null;
  retired_by: string | null;
  retired_at: string | null;
  editors: number;
  mine: boolean;
  can_publish: boolean;
};

export type AmountOverview = {
  focus: string[];
  live: Record<string, PublishedAmount[]>;
  rows: AmountRow[];
  audit: { at: string; action: string; amount_id: string; actor: string | null; detail: object }[];
};

/** المبلغ صحيحٌ بلا كسور بين 5 و100000، كقيد الجدول. */
export function amountInputOk(v: string): boolean {
  const n = Number(v.trim());
  return /^\d+$/.test(v.trim()) && n >= 5 && n <= 100000;
}

export const reasonOk = (r: string) => r.trim().length >= 3 && r.trim().length <= 500;

/** ما يملكه المشرف على نسخة: الحالة والعينان، كما تفرضهما القاعدة. */
export function amountActions(row: AmountRow): {
  edit: boolean;
  submit: boolean;
  publish: boolean;
  retire: boolean;
  waitOther: boolean;
} {
  return {
    edit: row.status === "draft" || row.status === "submitted",
    submit: row.status === "draft",
    publish: row.status === "submitted" && row.can_publish,
    retire: row.status !== "retired",
    waitOther: row.status === "submitted" && !row.can_publish,
  };
}
