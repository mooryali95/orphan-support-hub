import { describe, expect, it } from "vitest";

import {
  allErrors,
  canon,
  canSettle,
  deskKey,
  deskStateOf,
  duplicateHints,
  EMPTY_ENTRY,
  groupDesk,
  loadDeskDraft,
  nextEntry,
  saveDeskDraft,
} from "./fast-entry";
import { DRAFT_TTL_MS } from "@/components/intake/intake-draft";

function mem() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

const good = {
  displayName: "أحمد",
  gender: "male",
  birthYear: "2015",
  region: "كولومبو",
  wamyRef: "LK-0042",
  nationalId: "",
};

describe("canon mirrors golden_canon", () => {
  it("folds letter forms, marks, digits and spaces", () => {
    expect(canon("  أَحْمَد   علىٰ ")).toBe(canon("احمد علي"));
    expect(canon("فاطمة")).toBe("فاطمه");
    // كالقاعدة تماماً: نطاق التشكيل فيها يشمل الأرقام الهندية، والفارسية تُردّ لاتينية.
    expect(canon("\u06F4\u06F2")).toBe("42");
    expect(canon("")).toBeNull();
  });
});

describe("duplicate hints", () => {
  const known = [
    { id: "1", name: "إبراهيم يوسف" },
    { id: "2", name: "ابراهيم يونس" },
    { id: "3", name: "مريم" },
  ];
  it("marks same after canon first, then near", () => {
    const h = duplicateHints("ابراهيم يوسف", known);
    expect(h[0]).toMatchObject({ id: "1", kind: "same" });
    expect(h.some((x) => x.id === "2" && x.kind === "near")).toBe(true);
  });
  it("ignores short or unrelated names", () => {
    expect(duplicateHints("مر", known)).toEqual([]);
    expect(duplicateHints("خالد", known)).toEqual([]);
  });
});

describe("inline validation", () => {
  it("accepts a good entry and flags each field", () => {
    expect(allErrors(good)).toEqual({});
    const e = allErrors(EMPTY_ENTRY);
    expect(e.displayName).toBe("name");
    expect(e.gender).toBe("gender");
    expect(e.birthYear).toBe("year");
    expect(e.wamyRef).toBe("ref");
  });
});

describe("draft autosave", () => {
  it("never writes the national id and expires", () => {
    const s = mem();
    const k = deskKey("u", "LK");
    saveDeskDraft(s, k, { ...good, nationalId: "123" }, 1000);
    expect([...s.m.values()].join()).not.toContain("123");
    expect(loadDeskDraft(s, k, 2000)?.entry.displayName).toBe("أحمد");
    expect(loadDeskDraft(s, k, 1000 + DRAFT_TTL_MS + 1)).toBeNull();
    expect(s.m.size).toBe(0);
  });
  it("save and next carries only the region", () => {
    expect(nextEntry(good)).toEqual({ ...EMPTY_ENTRY, region: "كولومبو" });
  });
});

describe("desk states and four eyes", () => {
  it("maps statuses to four states", () => {
    expect(deskStateOf("pending")).toBe("awaiting");
    expect(deskStateOf("rejected")).toBe("returned");
    expect(deskStateOf("applied")).toBe("approved");
    const g = groupDesk([{ id: "a", label: "x", state: "draft" }]);
    expect(g.draft).toHaveLength(1);
  });
  it("uploader never settles own item", () => {
    expect(canSettle("u", "u")).toBe(false);
    expect(canSettle("u", "v")).toBe(true);
  });
});
