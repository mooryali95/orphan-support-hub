import { describe, expect, it } from "vitest";

import type { RetentionDb } from "./child-updates-retention";
import { runTransferSlipsRetention, TRANSFER_SLIPS_BUCKET } from "./transfer-slips-retention";

function fakeDb(paths: string[], failAt?: string) {
  const log: string[] = [];
  const db: RetentionDb = {
    rpc: async (fn, args) => {
      if (fn === "transfer_slips_due") return { data: { ok: true, paths }, error: null };
      const list = (args?.["_paths"] as string[]) ?? [];
      log.push(`${fn}:${list.length}`);
      return { data: list.length, error: null };
    },
    storage: {
      from: (bucket) => ({
        remove: async (list) => {
          log.push(`remove ${bucket}:${list.length}`);
          return { error: failAt && list.includes(failAt) ? { message: "boom" } : null };
        },
      }),
    },
  };
  return { db, log };
}

describe("transfer slips retention", () => {
  it("removes the file from the private bucket before the database marks it deleted", async () => {
    const { db, log } = fakeDb(["a/1.jpg", "b/2.pdf"]);
    expect(await runTransferSlipsRetention(db)).toEqual({ due: 2, removed: 2, failed: 0 });
    expect(log).toEqual([`remove ${TRANSFER_SLIPS_BUCKET}:2`, "transfer_slips_done:2"]);
  });

  it("never marks a chunk whose files could not be removed, and goes on with the rest", async () => {
    const paths = Array.from({ length: 130 }, (_, i) => `d/${i}.jpg`);
    const { db, log } = fakeDb(paths, "d/3.jpg");
    expect(await runTransferSlipsRetention(db)).toEqual({ due: 130, removed: 30, failed: 100 });
    expect(log.filter((l) => l.startsWith("transfer_slips_done"))).toEqual([
      "transfer_slips_done:30",
    ]);
  });

  it("asks storage for nothing when nothing is due", async () => {
    const { db, log } = fakeDb([]);
    expect(await runTransferSlipsRetention(db)).toEqual({ due: 0, removed: 0, failed: 0 });
    expect(log).toEqual([]);
  });
});
