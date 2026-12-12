/**
 * حدٌّ زمنيّ واحد لطلبات الخادم (قاعدة البيانات والمصادقة): خادمٌ لا يجيب لا يُعلّق الصفحة.
 *
 * - كلّ طلبٍ يُقطع بعد `SERVER_READ_TIMEOUT_MS` (6 ثوانٍ)، فيعود العميل بخطأٍ واضح بدل الانتظار.
 * - القراءة (GET/HEAD) والكتابة سواء في الحدّ؛ لكنّ هذا الغلاف لا يعيد أيّ طلبٍ أبداً ولا يبدّل
 *   ردّاً: كتابةٌ قُطعت قد تكون نجحت في الخادم، فيصل خطؤها كما هو ولا تُرسل مرّتين.
 * - `withTimeout` للمسارات التي تنتظر وعداً كاملاً (عدّة طلبات): يعود بالبديل عند الحدّ.
 */
export const SERVER_READ_TIMEOUT_MS = 6000;

export class ServerTimeoutError extends Error {
  constructor(ms: number) {
    super(`server did not answer within ${ms}ms`);
    this.name = "TimeoutError";
  }
}

function timeoutSignal(ms: number, outer?: AbortSignal | null): AbortSignal {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new ServerTimeoutError(ms)), ms);
  const stop = () => clearTimeout(timer);
  ctrl.signal.addEventListener("abort", stop, { once: true });
  if (outer) {
    if (outer.aborted) ctrl.abort(outer.reason);
    else outer.addEventListener("abort", () => ctrl.abort(outer.reason), { once: true });
  }
  return ctrl.signal;
}

/** يلفّ `fetch` بالحدّ الزمنيّ. لا إعادة ولا تعديل ردّ: الردّ (ومنه 5xx/530) يعود كما هو. */
export function timedFetch(
  base: typeof fetch = (...a) => fetch(...a),
  ms: number = SERVER_READ_TIMEOUT_MS,
): typeof fetch {
  return (input, init) => {
    const outer =
      init?.signal ??
      (typeof Request !== "undefined" && input instanceof Request ? input.signal : undefined);
    const signal = timeoutSignal(ms, outer);
    // الحدّ يشمل الانتظار وحده: إن رفض `fetch` قبل الردّ بسبب القطع ظهر الخطأ للمستدعي.
    return Promise.race([
      base(input, { ...init, signal }),
      new Promise<never>((_, reject) => {
        if (signal.aborted) reject(signal.reason);
        else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      }),
    ]);
  };
}

/** يُنهي وعداً عند الحدّ بالبديل (قراءاتٌ عامّة فقط؛ لا يُلغي العمل الجاري، ولا يُستعمل للكتابة). */
export function withTimeout<T>(
  work: PromiseLike<T>,
  fallback: () => T,
  ms: number = SERVER_READ_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => resolve(fallback()), ms);
    Promise.resolve(work).then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** `fetch` محدود بالحدّ الواحد، يُمرَّر خياراً `global.fetch` لعملاء Supabase. */
export const limitedFetch: typeof fetch = timedFetch();

/**
 * لعميل مفتاح الخدمة: القراءة (GET/HEAD) محدودة، أمّا الكتابة والدوالّ فلا تُقطع، لأنّ مهامّ
 * المطابقة والدفع تجري دوالّ طويلة، وقطعُ كتابةٍ قد نجحت يُخفي أثرها.
 */
export const limitedReadFetch: typeof fetch = (input, init) => {
  const method = (
    init?.method ??
    (typeof Request !== "undefined" && input instanceof Request ? input.method : "GET")
  ).toUpperCase();
  return method === "GET" || method === "HEAD" ? limitedFetch(input, init) : fetch(input, init);
};
