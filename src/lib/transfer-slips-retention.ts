import type { RetentionDb } from "@/lib/child-updates-retention";

/**
 * استبقاء صور إيصالات الاستلام (هجرة 20261230204000): القاعدة تسمّي ما استحقّ. ما استُعمل دليلُ
 * مالٍ لا يُحذف حتى تُكتب في `data_retention_policy` مدّةٌ معتمدة، وما رُفع ولم يُستعمل قطّ يُحذف
 * بعد 30 يوماً من الخزنة الخاصّة، ثم تختم القاعدة «حُذف» لما اختفى ملفّه فعلاً. معرّفه وبصمته ويومه تبقى.
 */
export const TRANSFER_SLIPS_BUCKET = "transfer-slips";
const REMOVE_CHUNK = 100;

export type SlipSweep = { due: number; removed: number; failed: number };

export async function runTransferSlipsRetention(db: RetentionDb): Promise<SlipSweep> {
  const due = await db.rpc("transfer_slips_due", { _limit: 500 });
  if (due.error) throw new Error(due.error.message);
  const paths = ((due.data as { paths?: unknown[] } | null)?.paths ?? []).filter(
    (p): p is string => typeof p === "string" && p.length > 0,
  );
  let removed = 0;
  let failed = 0;
  for (let i = 0; i < paths.length; i += REMOVE_CHUNK) {
    const chunk = paths.slice(i, i + REMOVE_CHUNK);
    const { error } = await db.storage.from(TRANSFER_SLIPS_BUCKET).remove(chunk);
    // ما تعذّر حذفه لا يُختم، فيعود في التشغيل التالي.
    if (error) {
      failed += chunk.length;
      continue;
    }
    const done = await db.rpc("transfer_slips_done", { _paths: chunk });
    if (done.error) throw new Error(done.error.message);
    removed += Number(done.data ?? 0);
  }
  return { due: paths.length, removed, failed };
}
