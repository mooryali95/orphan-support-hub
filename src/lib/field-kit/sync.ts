/**
 * مزامنة الطابور: يُرفع كل تقرير بصوره بالترتيب، ويُحذف من الجهاز حين يقبله الخادم.
 *
 * التعارض لا يُحسم آليًا: إن رفض الخادم التقرير (صلاحية سُحبت، مكتب تغيّر، بيانات غير
 * صالحة) بقي العنصر على الجهاز بحالة «تعارض» حتى يختار الموظف إعادة المحاولة أو الحذف.
 * وانقطاع الشبكة يبقيه «معلّقًا» ليُعاد لاحقًا. رفع الصورة بمسار ثابت يجعل التكرار آمنًا.
 * والتقرير يصل الخادم مرفوعًا للمراجعة، فيعتمده غير كاتبه (العينان الأربع).
 */
import type { QueuedReport, QueueStore } from "./queue";

export type PhotoResult = { ok: true; path: string } | { ok: false; kind: "network" | "rejected" };
export type ReportResult =
  { ok: true } | { ok: false; kind: "network" | "rejected"; code?: string };

export interface FieldUploader {
  photo(officeId: string, path: string, data: Blob, type: string): Promise<PhotoResult>;
  report(item: QueuedReport, attachments: string[]): Promise<ReportResult>;
}

export type SyncSummary = { sent: number; conflicts: number; waiting: number };

export const MAX_ATTEMPTS = 5;

export function photoPath(item: QueuedReport, index: number): string {
  const ext = item.photos[index]?.type === "image/png" ? "png" : "jpg";
  return `${item.officeId}/field-${item.id}-${index}.${ext}`;
}

async function syncOne(
  store: QueueStore,
  up: FieldUploader,
  item: QueuedReport,
): Promise<"sent" | "conflict" | "waiting"> {
  let cur: QueuedReport = { ...item, status: "syncing", attempts: item.attempts + 1 };
  await store.put(cur);
  const fail = async (kind: "network" | "rejected", code: string) => {
    const conflict = kind === "rejected";
    const exhausted = !conflict && cur.attempts >= MAX_ATTEMPTS;
    cur = {
      ...cur,
      status: conflict ? "conflict" : exhausted ? "failed" : "pending",
      reason: code,
    };
    await store.put(cur);
    return conflict || exhausted ? ("conflict" as const) : ("waiting" as const);
  };
  for (let i = 0; i < cur.photos.length; i++) {
    const path = photoPath(cur, i);
    if (cur.uploaded.includes(path)) continue;
    const p = cur.photos[i]!;
    const r = await up.photo(cur.officeId, path, p.data, p.type);
    if (!r.ok) return fail(r.kind, "photo");
    cur = { ...cur, uploaded: [...cur.uploaded, r.path] };
    await store.put(cur);
  }
  const r = await up.report(cur, cur.uploaded);
  if (!r.ok) return fail(r.kind, r.code ?? "report");
  await store.remove(cur.id);
  return "sent";
}

/** يزامن ما هو معلّق وحده؛ التعارض ينتظر قرار الموظف. يتوقّف عند أول انقطاع للشبكة. */
export async function syncQueue(store: QueueStore, up: FieldUploader): Promise<SyncSummary> {
  const sum: SyncSummary = { sent: 0, conflicts: 0, waiting: 0 };
  let offline = false;
  for (const item of await store.all()) {
    if (item.status === "conflict" || item.status === "failed") {
      sum.conflicts++;
      continue;
    }
    if (offline) {
      sum.waiting++;
      continue;
    }
    const res = await syncOne(store, up, item);
    if (res === "sent") sum.sent++;
    else if (res === "conflict") sum.conflicts++;
    else {
      sum.waiting++;
      offline = true;
    }
  }
  return sum;
}

/** قرار الموظف في التعارض: إعادته إلى الطابور بعدّاد جديد أو حذفه من الجهاز. */
export async function resolveConflict(
  store: QueueStore,
  item: QueuedReport,
  choice: "retry" | "discard",
): Promise<void> {
  if (choice === "discard") return store.remove(item.id);
  await store.put({ ...item, status: "pending", attempts: 0, reason: undefined });
}
