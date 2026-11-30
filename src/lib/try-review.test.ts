import { describe, expect, it, vi } from "vitest";

import type { ReviewItem } from "@/lib/review-queue";

const registry = vi.hoisted(() => new Map<string, (input?: unknown) => Promise<unknown>>());
vi.mock("@/lib/data-port", () => ({
  registerDemo: (name: string, fn: (input?: unknown) => Promise<unknown>) => registry.set(name, fn),
}));
await import("@/lib/try-verification");
const call = <T>(name: string, input?: unknown) => registry.get(name)!(input) as Promise<T>;

describe("طابور المراجعة في التجربة", () => {
  it("التجربة: الرفض يحتاج سبباً، ولا يرفض الزائر ما رفعه", async () => {
    const res = await call<{ ok: true; data: ReviewItem[] }>("golden.conflicts", {
      data: { country: null },
    });
    const own = res.data.find((x) => x.mine);
    const other = res.data.find((x) => !x.mine);
    expect(own && other).toBeTruthy();
    expect(
      await call("golden.rejectConflict", { data: { id: own!.id, reason: "سبب كافٍ هنا" } }),
    ).toMatchObject({ ok: false, error: "four_eyes_required" });
    expect(
      await call("golden.rejectConflict", { data: { id: other!.id, reason: "لا" } }),
    ).toMatchObject({ ok: false, error: "reason_required" });
  });
});
