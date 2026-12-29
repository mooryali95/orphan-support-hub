/**
 * ترتيب ملفّات الجهة بما يُطلب منها: ما يحتاج يدها أوّلاً (مرفوضٌ يُصحَّح، ومسودّةٌ تُكمَل،
 * وتقريرٌ أُعيد إليها)، ثم ما تراجعه الإدارة، ثم المنشور. الترتيب داخل كلّ مجموعة كما أعادته القاعدة.
 */
export type OrgFileGroup = "needs" | "review" | "live" | "other";

type FileLike = { status: string; review_notes?: Array<{ kind: string }> | undefined };

export function orgFileGroup(f: FileLike): OrgFileGroup {
  if (f.status === "rejected" || f.status === "draft") return "needs";
  if (f.review_notes?.some((n) => n.kind === "report_returned")) return "needs";
  if (f.status === "submitted" || f.status === "under_review") return "review";
  if (f.status === "approved" || f.status === "fully_sponsored") return "live";
  return "other";
}

const ORDER: Record<OrgFileGroup, number> = { needs: 0, review: 1, live: 2, other: 3 };

/** نسخةٌ مرتّبة؛ `sort` ثابتة، فلا يتبدّل ترتيب المتساوين. */
export function orderOrgFiles<T extends FileLike>(files: readonly T[]): T[] {
  return [...files].sort((a, b) => ORDER[orgFileGroup(a)] - ORDER[orgFileGroup(b)]);
}

export function countOrgFiles(files: readonly FileLike[]): Record<OrgFileGroup, number> {
  const n: Record<OrgFileGroup, number> = { needs: 0, review: 0, live: 0, other: 0 };
  for (const f of files) n[orgFileGroup(f)] += 1;
  return n;
}
