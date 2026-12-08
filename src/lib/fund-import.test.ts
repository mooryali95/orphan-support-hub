import { describe, expect, it } from "vitest";

import { parseImportCsv, reportToCsv, splitCsv } from "@/lib/fund-import";

const HEAD = "source_ref,place,method,amount,currency,date,proof_ref";

describe("fund import CSV", () => {
  it("parses quoted cells", () => {
    expect(splitCsv('a,"b, c","d ""e"""\r\n1,2,3')).toEqual([
      ["a", "b, c", 'd "e"'],
      ["1", "2", "3"],
    ]);
  });

  it("accepts known columns and reports per-row errors", () => {
    const r = parseImportCsv(
      [
        HEAD,
        "g-ab12cd,Kandy,in_kind,60,EUR,2026-12-01,DN-1",
        "FD400000,Kandy,gift,60,EUR,2026-12-01,",
        "FD400000,Kandy,health,1,5,EUR,2026-12-01,DN",
        "FD400000,Kandy,health,10,eur,2026-12-01,",
        "FD400000,Kandy,health,10,EUR,2026-13-45,",
      ].join("\n"),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ ref: "G-AB12CD", method: "in_kind", proof: "DN-1" });
    expect(r.errors.map((e) => e.code)).toEqual([
      "bad_method",
      "bad_row",
      "currency_mismatch",
      "bad_date",
    ]);
  });

  it("refuses unknown columns, so no child name column can enter", () => {
    expect(parseImportCsv(`${HEAD},child_name\nA,B,in_kind,1,EUR,2026-12-01,,x`)).toEqual({
      ok: false,
      code: "bad_header",
    });
    expect(parseImportCsv("source_ref,place\nA,B")).toEqual({ ok: false, code: "bad_header" });
    expect(parseImportCsv(HEAD)).toEqual({ ok: false, code: "empty" });
  });

  it("exports one line per currency and neutralises formulas", () => {
    const csv = reportToCsv([
      {
        country: "LK",
        office: "=cmd",
        currency: "EUR",
        received_count: null,
        received: null,
        approved_count: 5,
        approved: 75,
        draft_count: 0,
        draft: 0,
        operating_count: 1,
        operating: 5,
      },
    ]);
    expect(csv.split("\n")[1]).toBe("LK,'=cmd,EUR,,,5,75,0,0,1,5");
  });
});
