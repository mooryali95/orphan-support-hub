import { describe, expect, it } from "vitest";

import { GIVING_TRACKS } from "@/config/giving-tracks";
import { LENSES } from "@/lib/board/lenses";
import {
  LINK_KINDS,
  LINK_LENSES,
  boardHallHref,
  boardQuery,
  boardTransit,
  parseBoardSearch,
} from "@/lib/board/link-state";
import { hallSource, parseHallSearch } from "@/lib/hall/source";

describe("حالة اللوحة في الرابط (waiting-board.ar.md 4.1)", () => {
  it("قوائم الرابط تساوي الأنواع والعدسات (بلا «النوع» الافتراضية)", () => {
    expect([...LINK_KINDS].sort()).toEqual([...GIVING_TRACKS].sort());
    expect([...LINK_LENSES]).toEqual(LENSES.filter((l) => l !== "kind"));
  });

  it("يقبل المفاتيح الستّة بشكلها ويُهمل ما عداها", () => {
    expect(
      parseBoardSearch(
        { c: "PK", r: "PAK-1", kind: "monthly", lens: "age", z: "2", sel: "try-01", x: 1 },
        { sel: true },
      ),
    ).toEqual({ c: "PK", r: "PAK-1", kind: "monthly", lens: "age", z: 2, sel: "try-01" });
    expect(parseBoardSearch({ c: "pk", kind: "cash", lens: "kind", z: "9", r: "X" })).toEqual({});
    expect(parseBoardSearch({ z: 0 })).toEqual({ z: 0 });
  });

  it("لا معرّف مربّعٍ في رابط اللوحة الحقيقية", () => {
    expect(parseBoardSearch({ c: "LK", sel: "child-1" })).toEqual({ c: "LK" });
  });

  it("الانتقال يحمل الدولة والمنطقة والنوع وحدها", () => {
    expect(
      boardTransit({ c: "SN", r: "SEN-2", kind: "in_kind", lens: "gap", z: 3, sel: "a" }),
    ).toEqual({ c: "SN", r: "SEN-2", kind: "in_kind" });
    expect(boardQuery({ z: 2, c: "SD" })).toBe("?c=SD&z=2");
    expect(boardQuery({})).toBe("");
  });

  it("رابط القاعة من اللوحة يسمّي وضعه ويعود إلى اللوحة كما كانت", () => {
    const s = { c: "PK", kind: "monthly" as const, lens: "wait" as const, z: 2 as const };
    const trial = boardHallHref(s, { trial: true, board: "/try/board" });
    expect(trial.startsWith("/hall?try=1&")).toBe(true);
    const parsed = parseHallSearch(Object.fromEntries(new URL(trial, "http://x").searchParams));
    expect(parsed).toMatchObject({ try: 1, c: "PK", kind: "monthly" });
    const src = hallSource(parsed, { trial: true });
    expect(src.mode).toBe("trial");
    expect(src.start).toBe("PK");
    expect(src.back).toBe("/try/board?c=PK&kind=monthly&lens=wait&z=2");
    expect(boardHallHref({ c: "LK" }, { trial: false, board: "/waiting" })).toMatch(
      /^\/hall\?live=1&c=LK&from=/,
    );
  });
});
