import { describe, expect, it } from "vitest";

import { coachVerdict } from "./coach";
import { fieldStore, memoryStore, pendingCount, type QueuedReport } from "./queue";
import { photoPath, resolveConflict, syncQueue, type FieldUploader } from "./sync";

const item = (id: string, photos = 1): QueuedReport => ({
  id,
  officeId: "o1",
  title: "زيارة",
  body: "",
  metrics: {},
  photos: Array.from({ length: photos }, (_, i) => ({
    name: `p${i}`,
    type: "image/jpeg",
    data: new Blob(["x"]),
  })),
  uploaded: [],
  consent: true,
  status: "pending",
  attempts: 0,
  createdAt: `2026-11-30T10:00:00Z-${id}`,
});

function uploader(over: Partial<FieldUploader> = {}) {
  const photos: string[] = [];
  const reports: string[][] = [];
  const up: FieldUploader = {
    async photo(_o, path) {
      photos.push(path);
      return { ok: true, path };
    },
    async report(_i, att) {
      reports.push(att);
      return { ok: true };
    },
    ...over,
  };
  return { up, photos, reports };
}

describe("field queue store", () => {
  it("falls back to memory when IndexedDB is missing or throws", async () => {
    const broken = {
      open() {
        throw new Error("blocked");
      },
    } as unknown as IDBFactory;
    for (const s of [fieldStore(undefined), fieldStore(broken)]) {
      await s.put(item("a"));
      expect(pendingCount(await s.all())).toBe(1);
      await s.remove("a");
      expect(await s.all()).toEqual([]);
    }
  });
});

describe("field sync", () => {
  it("sends photos then the report and empties the queue", async () => {
    const s = memoryStore([item("a", 2), item("b", 0)]);
    const { up, photos, reports } = uploader();
    expect(await syncQueue(s, up)).toEqual({ sent: 2, conflicts: 0, waiting: 0 });
    expect(photos).toEqual([photoPath(item("a", 2), 0), photoPath(item("a", 2), 1)]);
    expect(reports[0]).toHaveLength(2);
    expect(await s.all()).toEqual([]);
  });

  it("keeps uploaded photos on a network drop and never re-uploads them", async () => {
    const s = memoryStore([item("a", 2)]);
    let n = 0;
    const first = uploader({
      async photo(_o, path) {
        n++;
        return n === 2 ? { ok: false, kind: "network" } : { ok: true, path };
      },
    });
    expect(await syncQueue(s, first.up)).toEqual({ sent: 0, conflicts: 0, waiting: 1 });
    const [left] = await s.all();
    expect(left!.status).toBe("pending");
    expect(left!.uploaded).toHaveLength(1);
    const second = uploader();
    await syncQueue(s, second.up);
    expect(second.photos).toEqual([photoPath(left!, 1)]);
    expect(await s.all()).toEqual([]);
  });

  it("stops at the first network drop so later items wait", async () => {
    const s = memoryStore([item("a", 0), item("b", 0)]);
    const { up, reports } = uploader({ report: async () => ({ ok: false, kind: "network" }) });
    expect(await syncQueue(s, up)).toEqual({ sent: 0, conflicts: 0, waiting: 2 });
    expect(reports).toHaveLength(0);
  });

  it("parks a rejected report as a conflict until the worker decides", async () => {
    const s = memoryStore([item("a", 0)]);
    const bad = uploader({
      report: async () => ({ ok: false, kind: "rejected", code: "forbidden" }),
    });
    expect(await syncQueue(s, bad.up)).toEqual({ sent: 0, conflicts: 1, waiting: 0 });
    const [c] = await s.all();
    expect(c!.status).toBe("conflict");
    expect(c!.reason).toBe("forbidden");
    const good = uploader();
    await syncQueue(s, good.up);
    expect(good.reports).toHaveLength(0);
    await resolveConflict(s, c!, "retry");
    await syncQueue(s, good.up);
    expect(await s.all()).toEqual([]);
  });

  it("discards a conflict only on the worker's choice", async () => {
    const s = memoryStore([{ ...item("a", 0), status: "conflict" }]);
    await resolveConflict(s, (await s.all())[0]!, "discard");
    expect(await s.all()).toEqual([]);
  });

  it("marks an item failed after repeated network errors", async () => {
    const s = memoryStore([{ ...item("a", 0), attempts: 4 }]);
    const { up } = uploader({ report: async () => ({ ok: false, kind: "network" }) });
    await syncQueue(s, up);
    expect((await s.all())[0]!.status).toBe("failed");
  });
});

describe("photo coach", () => {
  const all = { dignity: true, no_distress: true, no_location: true, no_others: true };
  it("requires consent or blur when a face shows", () => {
    expect(coachVerdict({ checks: all, faceVisible: true, blur: false })).toMatchObject({
      ok: false,
      missing: ["consent"],
      needsBlur: true,
    });
    expect(coachVerdict({ checks: all, faceVisible: true, blur: true }).ok).toBe(true);
    expect(
      coachVerdict({ checks: { ...all, consent: true }, faceVisible: true, blur: false }).ok,
    ).toBe(true);
    expect(coachVerdict({ checks: all, faceVisible: false, blur: false }).ok).toBe(true);
  });

  it("never passes without every dignity item", () => {
    const v = coachVerdict({ checks: { dignity: true }, faceVisible: false, blur: false });
    expect(v.ok).toBe(false);
  });
});
