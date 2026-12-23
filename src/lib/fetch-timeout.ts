/**
 * حدٌّ زمنيّ واحد لطلبات الخادم (قاعدة البيانات والمصادقة): خادمٌ لا يجيب لا يُعلّق الصفحة.
 *
 * - كلّ طلبٍ يُقطع بعد `SERVER_READ_TIMEOUT_MS` (6 ثوانٍ)، فيعود العميل بخطأٍ واضح بدل الانتظار.
 * - الحدّ للقراءة (GET/HEAD) وحدها؛ الكتابة لا تُقطع، ولا يُبدَّل أيّ ردّ، ولا تُعاد إلا حين تقول
 *   القاعدة نفسها إنها تراجعت عنها كلّها (تجمّدٌ متبادل)، ومرّةً واحدة.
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
    const timer = setTimeout(() => {
      try {
        resolve(fallback());
      } catch (e) {
        reject(e);
      }
    }, ms);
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

const timedDefault: typeof fetch = timedFetch();

/**
 * طلبان أمسك كلٌّ منهما ما ينتظره الآخر: توقف القاعدة أحدهما (`40P01`) وتتراجع عن معاملته كلّها، فلم
 * يُكتب منه شيء، والآخر مضى. يُعاد هنا مرّةً واحدة بدل أن يرى المدير «تعذّر» أو يُعيد المزوّد خبره، وما
 * عداه من الأخطاء يعود كما هو: كتابةٌ انقطع خبرها قد تكون نجحت.
 */
const writeFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  const again =
    !res.ok &&
    typeof input === "string" &&
    (init?.body == null || typeof init.body === "string") &&
    /"code"\s*:\s*"40P01"/.test(
      await res
        .clone()
        .text()
        .catch(() => ""),
    );
  return again ? fetch(input, init) : res;
};

/**
 * `fetch` لعملاء Supabase (`global.fetch`): القراءة (GET/HEAD) وحدها محدودة بالحدّ. الكتابة
 * والدوالّ (POST/PATCH/DELETE) لا تُقطع أبداً: كتابةٌ قُطعت قد تكون نجحت في الخادم، فيعيدها
 * الزائر فتتكرّر الكفالة أو الدفعة. والمسارات العامّة التي تقرأ بدالّة تحدّها بـ`withTimeout`.
 */
export const limitedFetch: typeof fetch = (input, init) => {
  const method = (
    init?.method ??
    (typeof Request !== "undefined" && input instanceof Request ? input.method : "GET")
  ).toUpperCase();
  return method === "GET" || method === "HEAD"
    ? timedDefault(input, init)
    : writeFetch(input, init);
};

/** الاسم الذي يستعمله عميل مفتاح الخدمة؛ القاعدة نفسها. */
export const limitedReadFetch: typeof fetch = limitedFetch;
