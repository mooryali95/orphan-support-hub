import { describe, expect, it, vi } from "vitest";

import { CHUNK_RELOAD_KEY, importWithRetry } from "@/lib/chunk-retry";

const chunkErr = () =>
  new TypeError("Failed to fetch dynamically imported module: /assets/try-cycle-abc.js");

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("importWithRetry", () => {
  it("returns the module on the first try", async () => {
    const load = vi.fn().mockResolvedValue({ ok: 1 });
    await expect(
      importWithRetry(load, { storage: memStorage(), reload: vi.fn() }),
    ).resolves.toEqual({ ok: 1 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("retries once and succeeds without reloading", async () => {
    const reload = vi.fn();
    const load = vi.fn().mockRejectedValueOnce(chunkErr()).mockResolvedValue("m");
    await expect(importWithRetry(load, { storage: memStorage(), reload })).resolves.toBe("m");
    expect(load).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads once per tab when the retry fails, never twice", async () => {
    const storage = memStorage();
    const reload = vi.fn();
    const load = vi.fn().mockRejectedValue(chunkErr());
    await expect(importWithRetry(load, { storage, reload })).rejects.toThrow();
    expect(load).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem(CHUNK_RELOAD_KEY)).toBe("1");
    await expect(importWithRetry(load, { storage, reload })).rejects.toThrow();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("clears the flag after a successful load", async () => {
    const storage = memStorage();
    storage.setItem(CHUNK_RELOAD_KEY, "1");
    await importWithRetry(() => Promise.resolve(1), { storage, reload: vi.fn() });
    expect(storage.getItem(CHUNK_RELOAD_KEY)).toBeNull();
  });

  it("does not reload when storage throws, so it cannot loop", async () => {
    const reload = vi.fn();
    const storage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {},
      removeItem: () => {},
    };
    await expect(
      importWithRetry(() => Promise.reject(chunkErr()), { storage, reload }),
    ).rejects.toThrow();
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload for ordinary errors", async () => {
    const reload = vi.fn();
    await expect(
      importWithRetry(() => Promise.reject(new Error("boom")), { storage: memStorage(), reload }),
    ).rejects.toThrow("boom");
    expect(reload).not.toHaveBeenCalled();
  });
});
