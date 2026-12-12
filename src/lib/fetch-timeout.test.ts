import { describe, expect, it, vi } from "vitest";
import { limitedFetch, limitedReadFetch, timedFetch, withTimeout } from "./fetch-timeout";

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

  it("الكتابة لا تُقطع ولا تُعاد على أيّ عميل", async () => {
    const real = globalThis.fetch;
    const calls: (AbortSignal | null | undefined)[] = [];
    globalThis.fetch = (async (_i: RequestInfo | URL, init?: RequestInit) => {
      calls.push(init?.signal);
      await new Promise((r) => setTimeout(r, 30));
      return new Response("{}", { status: 201 });
    }) as typeof fetch;
    try {
      for (const method of ["POST", "PATCH", "DELETE"]) {
        const res = await limitedFetch("https://db.example/rest/v1/x", { method, body: "{}" });
        expect(res.status).toBe(201);
      }
    } finally {
      globalThis.fetch = real;
    }
    expect(calls).toEqual([undefined, undefined, undefined]);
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
    const boom = () => {
      throw new Error("late");
    };
    await expect(withTimeout(new Promise<number>(() => {}), boom, 50)).rejects.toThrow("late");
  });

  it("كلا العميلين: لا يُقطع إلا GET/HEAD", async () => {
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
