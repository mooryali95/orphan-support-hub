import { describe, expect, it, vi } from "vitest";
import { limitedReadFetch, timedFetch, withTimeout } from "./fetch-timeout";

/** خادمٌ لا يجيب أبداً: يحترم الإلغاء فقط، كما يفعل `fetch` الحقيقي. */
const silent: typeof fetch = (_input, init) =>
  new Promise((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
  });

describe("حدّ الخادم الزمنيّ", () => {
  it("خادمٌ صامت: يُرفض الطلب عند الحدّ لا بعده", async () => {
    const f = timedFetch(silent, 50);
    const t0 = Date.now();
    await expect(f("https://db.example/rest/v1/x")).rejects.toThrow(/did not answer/);
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("خادمٌ يتجاهل الإلغاء ولا يجيب: يُرفض أيضاً عند الحدّ", async () => {
    const f = timedFetch(() => new Promise<Response>(() => {}), 50);
    await expect(f("https://db.example/rest/v1/x")).rejects.toThrow(/did not answer/);
  });

  it("530 من Cloudflare يعود كما هو بلا إعادة", async () => {
    const base = vi.fn(async () => new Response("error code: 1016", { status: 530 }));
    const res = await timedFetch(base as unknown as typeof fetch, 50)("https://db.example");
    expect(res.status).toBe(530);
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("كتابةٌ قُطعت: خطؤها يصل كما هو ولا تُرسل مرّتين", async () => {
    const base = vi.fn(silent);
    const f = timedFetch(base as typeof fetch, 50);
    await expect(f("https://db.example/rpc/x", { method: "POST", body: "{}" })).rejects.toThrow();
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("إلغاء المستدعي يمرّ إلى الطلب", async () => {
    const ctrl = new AbortController();
    const p = timedFetch(silent, 5000)("https://db.example", { signal: ctrl.signal });
    ctrl.abort(new Error("caller"));
    await expect(p).rejects.toThrow("caller");
  });

  it("withTimeout يعود بالبديل عند الحدّ، وبالنتيجة قبله", async () => {
    const t0 = Date.now();
    const v = await withTimeout(new Promise<number>(() => {}), () => -1, 50);
    expect(v).toBe(-1);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(await withTimeout(Promise.resolve(7), () => -1, 50)).toBe(7);
  });

  it("عميل مفتاح الخدمة: لا يقطع إلا القراءة", async () => {
    const real = globalThis.fetch;
    const seen: (AbortSignal | null | undefined)[] = [];
    globalThis.fetch = (async (_i: RequestInfo | URL, init?: RequestInit) => {
      seen.push(init?.signal);
      return new Response("{}");
    }) as typeof fetch;
    try {
      await limitedReadFetch("https://db.example", { method: "POST" });
      await limitedReadFetch("https://db.example");
    } finally {
      globalThis.fetch = real;
    }
    expect(seen[0]).toBeUndefined();
    expect(seen[1]).toBeInstanceOf(AbortSignal);
  });
});
