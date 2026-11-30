/**
 * طابور الميدان غير المتصل: تقارير المكتب وصورها تُحفظ على الجهاز حتى يعود الاتصال.
 *
 * التخزين في IndexedDB، وكل قراءة وكتابة داخل try/catch: نافذة خاصة أو موقع ممنوع من
 * التخزين يرجع إلى ذاكرة الجلسة فلا تنكسر الشاشة. لا يُخزَّن هنا غير ما كتبه الموظف في
 * تقريره، ويُحذف العنصر فور قبوله على الخادم.
 */

export type QueuedPhoto = {
  name: string;
  type: string;
  data: Blob;
};

export type QueueStatus = "pending" | "syncing" | "conflict" | "failed";

export type QueuedReport = {
  id: string;
  officeId: string;
  title: string;
  body: string;
  metrics: Record<string, number | string>;
  photos: QueuedPhoto[];
  /** مسارات الصور التي رُفعت فعلاً، فلا يُعاد رفعها بعد انقطاع في منتصف المزامنة */
  uploaded: string[];
  consent: boolean;
  status: QueueStatus;
  attempts: number;
  createdAt: string;
  /** سبب التعارض أو الفشل الأخير، رمز لا نص */
  reason?: string | undefined;
};

export interface QueueStore {
  all(): Promise<QueuedReport[]>;
  put(item: QueuedReport): Promise<void>;
  remove(id: string): Promise<void>;
}

const byDate = (a: QueuedReport, b: QueuedReport) => a.createdAt.localeCompare(b.createdAt);

export function memoryStore(seed: QueuedReport[] = []): QueueStore {
  const map = new Map(seed.map((s) => [s.id, s]));
  return {
    async all() {
      return [...map.values()].sort(byDate);
    },
    async put(item) {
      map.set(item.id, item);
    },
    async remove(id) {
      map.delete(id);
    },
  };
}

const DB = "kahatayn-field";
const STORE = "reports";

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = factory.open(DB, 1);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(STORE)) {
        r.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** مخزن IndexedDB يرجع إلى الذاكرة عند أي خطأ. `factory` قابل للحقن في الاختبار. */
export function fieldStore(
  factory: IDBFactory | undefined = typeof indexedDB === "undefined" ? undefined : indexedDB,
): QueueStore {
  const fallback = memoryStore();
  let db: Promise<IDBDatabase | null> | null = null;
  const get = () => {
    db ??= (async () => {
      try {
        return factory ? await openDb(factory) : null;
      } catch {
        return null;
      }
    })();
    return db;
  };
  async function run<T>(
    mode: IDBTransactionMode,
    fn: (s: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T | null> {
    try {
      const d = await get();
      if (!d) return null;
      return await req(fn(d.transaction(STORE, mode).objectStore(STORE)));
    } catch {
      return null;
    }
  }
  return {
    async all() {
      const rows = await run("readonly", (s) => s.getAll() as IDBRequest<QueuedReport[]>);
      return rows ? [...rows].sort(byDate) : fallback.all();
    },
    async put(item) {
      await fallback.put(item);
      await run("readwrite", (s) => s.put(item));
    },
    async remove(id) {
      await fallback.remove(id);
      await run("readwrite", (s) => s.delete(id));
    },
  };
}

/** عدد ما ينتظر في الطابور كما تعرضه الشارة؛ ينزل إلى الصفر بعد المزامنة. */
export function pendingCount(items: QueuedReport[]): number {
  return items.length;
}
