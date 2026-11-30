import type { Conflict, FieldValue } from "@/lib/golden-record";

/**
 * طابور المراجعة للمشرفين والإدارة: منطقٌ بلا واجهة.
 * القاعدة تحرس العينين في `admin_conflict_resolve` و`admin_conflict_reject`؛
 * هنا التلميح وحده، فلا يُعرض زرّ حسمٍ لمن رفع التغيير، مديراً كان أو مشرفاً.
 */

/** مهلة التراجع: الحسم لا يُرسل قبلها، فالتراجع إلغاءٌ لا تصحيحٌ بعد الكتابة. */
export const REVIEW_UNDO_MS = 8000;
export const REASON_MIN = 5;
export const REASON_MAX = 500;

export type ReviewItem = Conflict & { mine?: boolean };
export type ReviewDecision = { id: string; action: "approve" | "reject"; reason?: string };

/** من رفع أيّ قيمةٍ مطروحة في البند لا يحسمه، ولا استثناء للإدارة. */
export const canSettle = (item: ReviewItem) => !item.mine;

export function reasonValid(reason: string | undefined): boolean {
  const r = (reason ?? "").trim();
  return r.length >= REASON_MIN && r.length <= REASON_MAX;
}

/** هل يمضي القرار؟ يعيد رمز الرفض أو null. */
export function decisionBlock(item: ReviewItem, d: ReviewDecision): string | null {
  if (!canSettle(item)) return "four_eyes_required";
  if (d.action === "reject" && !reasonValid(d.reason)) return "reason_required";
  return null;
}

export type CompareRow = {
  key: "proposed" | "wamy" | "office";
  before: FieldValue;
  after: FieldValue;
  changed: boolean;
};

/** صفوف المقارنة: الحالية مقابل كل قيمةٍ مطروحة، والفارغ يُترك. */
export function compareRows(item: ReviewItem): CompareRow[] {
  const keys = ["proposed", "wamy", "office"] as const;
  return keys
    .filter((k) => item[k] !== null && item[k] !== undefined)
    .map((k) => ({
      key: k,
      before: item.current,
      after: item[k],
      changed: item[k] !== item.current,
    }));
}

/** يؤجّل التنفيذ مهلة التراجع؛ `cancel` يلغيه و`flush` ينفّذه الآن. */
export function deferred(run: () => void, ms = REVIEW_UNDO_MS) {
  let done = false;
  const t = setTimeout(() => {
    done = true;
    run();
  }, ms);
  return {
    cancel() {
      if (done) return false;
      done = true;
      clearTimeout(t);
      return true;
    },
    flush() {
      if (done) return;
      done = true;
      clearTimeout(t);
      run();
    },
  };
}
