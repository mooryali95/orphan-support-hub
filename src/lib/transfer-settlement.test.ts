import { describe, expect, it } from "vitest";

import {
  parseSettlementCsv,
  SETTLEMENT_COLUMNS,
  SETTLEMENT_MAX_BYTES,
  SETTLEMENT_TEMPLATE,
} from "@/lib/transfer-settlement";

/** كشف مزوّد الدفع: سبعة أعمدةٍ لا غيرها، ولا يُصلَح رقمٌ غامض بصمت. */
const HEAD = SETTLEMENT_COLUMNS.join(",");
const ROW = "ch_1001,USD,50.00,1.50,48.50,2026-12-05,po_77";

describe("كشف مزوّد الدفع", () => {
  it("يقرأ الصفوف بأعمدتها مهما كان ترتيبها", () => {
    const res = parseSettlementCsv(
      "Payout_Ref, payment_ref,currency,gross,fee,net,settled_on\npo_77,ch_1001,USD,50.00,1.50,48.50,2026-12-05\n",
    );
    expect(res).toEqual({
      ok: true,
      bad: [],
      rows: [
        {
          payment_ref: "ch_1001",
          currency: "USD",
          gross: "50.00",
          fee: "1.50",
          net: "48.50",
          settled_on: "2026-12-05",
          payout_ref: "po_77",
        },
      ],
    });
  });

  it("علامة البداية وعلامات الاقتباس وأسطر ويندوز لا تفسد شيئاً", () => {
    const res = parseSettlementCsv(
      `\uFEFF${HEAD}\r\n"ch_1001",USD,"50.00",1.50,48.50,2026-12-05,"po,77"\r\n\r\n`,
    );
    expect(res.ok && res.rows[0]).toMatchObject({ payment_ref: "ch_1001", payout_ref: "po,77" });
    expect(res.ok && res.rows).toHaveLength(1);
  });

  it.each([
    ["عمودٌ زائد قد يحمل بريد كافل", `${HEAD},payer_email\n${ROW},a@b.test`],
    ["عمودٌ ناقص", "payment_ref,currency,gross,fee,net,settled_on\nch,USD,1,0,1,2026-12-05"],
    ["عمودٌ مكرّر", `${HEAD.replace("payout_ref", "fee")}\n${ROW}`],
    ["بلا رأس", ROW],
  ])("يردّ الملفّ كلّه: %s", (_n, csv) => {
    expect(parseSettlementCsv(csv)).toEqual({ ok: false, code: "bad_columns" });
  });

  it("فارغٌ، أو رأسٌ وحده، أو 501 صفّ، أو ملفٌّ كبير", () => {
    expect(parseSettlementCsv("")).toEqual({ ok: false, code: "bad_file" });
    expect(parseSettlementCsv(SETTLEMENT_TEMPLATE)).toEqual({ ok: false, code: "bad_rows" });
    const n = (k: number) => [HEAD, ...Array.from({ length: k }, () => ROW)].join("\n");
    expect(parseSettlementCsv(n(500)).ok).toBe(true);
    expect(parseSettlementCsv(n(501))).toEqual({ ok: false, code: "bad_rows" });
    expect(parseSettlementCsv("x".repeat(SETTLEMENT_MAX_BYTES + 1))).toEqual({
      ok: false,
      code: "too_large",
    });
  });

  it("لا يحوّل «1e3» ولا الأرقام غير اللاتينية: تصل كما هي فتردّها القاعدة باسمها", () => {
    const eastern = String.fromCharCode(0x0665, 0x0660);
    const res = parseSettlementCsv(
      `${HEAD}\nch_1,USD,1e3,1,999,2026-12-05,po_1\nch_2,USD,${eastern},1,49,2026-12-05,po_1`,
    );
    expect(res.ok && res.rows.map((r) => r.gross)).toEqual(["1e3", eastern]);
  });

  it("صفٌّ بخلايا أقلّ أو أكثر يُسمّى برقمه ولا يُسقط غيره", () => {
    const res = parseSettlementCsv(`${HEAD}\n${ROW}\nch_2,USD,50\n${ROW},x`);
    expect(res.ok && res.bad).toEqual([2, 3]);
    expect(res.ok && res.rows).toHaveLength(3);
  });
});
