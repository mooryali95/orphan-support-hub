import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** الخادم: الجلسة الضعيفة لا تصل القاعدة، والرفض يصل بما معه، ولا يُوقَّع إلا مسارٌ أعطته القاعدة. */
const m = vi.hoisted(() => ({ rpc: vi.fn(), up: vi.fn(), read: vi.fn(), bucket: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createIsomorphicFn: () => ({ server: () => ({ client: () => () => "ar" }) }),
  createServerFn: () => {
    const b = {
      parse: undefined as undefined | ((x: unknown) => unknown),
      middleware: () => b,
      validator: (p: (x: unknown) => unknown) => {
        b.parse = p;
        return b;
      },
      handler: (fn: (a: object) => unknown) => {
        const parse = b.parse;
        return (a: { data?: unknown }) => fn({ ...a, data: parse ? parse(a.data) : undefined });
      },
    };
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage: {
      from: (name: string) => {
        m.bucket(name);
        return { createSignedUploadUrl: m.up, createSignedUrl: m.read };
      },
    },
  },
}));

const F = await import("@/lib/transfers.functions");
const ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
type Call = (a: { data?: unknown; context: object }) => Promise<{
  ok: boolean;
  error?: string;
  more?: object;
  data?: unknown;
}>;
const run = (fn: unknown, data?: unknown, aal = "aal2") =>
  (fn as Call)({ data, context: { supabase: { rpc: m.rpc }, claims: { aal } } });
const says = (data: unknown) => m.rpc.mockResolvedValue({ data, error: null });

beforeEach(() => vi.resetAllMocks());

describe("الجلسة الضعيفة تُردّ قبل النداء", () => {
  it.each([
    ["getTransferTurns", undefined],
    ["getTransferBoard", { country: "LK" }],
    ["getTransferBatch", { id: ID }],
    ["getTransferSettings", undefined],
    ["getTransferHolds", { country: "LK" }],
    ["prepareTransfer", { country: "LK", org: ID, currency: "USD", month: "2026-11" }],
    ["submitTransfer", { id: ID, hash: "h" }],
    ["authoriseTransfer", { id: ID, hash: "h" }],
    ["recordTransfer", { id: ID, bankRef: "REF", amount: "950.00", on: "2026-12-02" }],
    ["stepTransferBack", { id: ID, to: "not_sent", reason: "سبب" }],
    ["acceptTransferReceived", { id: ID, reason: "سبب" }],
    ["proposeTransferShortfall", { row: ID, reason: "سبب" }],
    ["voidSettlement", { id: ID, reason: "سبب" }],
    ["decideTransferSetting", { id: ID, activate: true, reason: "سبب", known: true }],
    ["refuseTransferSlip", { row: ID, reason: "سبب" }],
    ["getTransferLog", { id: ID }],
    ["exportTransfers", { country: "LK", from: "2026-12-01", to: "2026-12-31" }],
    ["setTransferHold", { scope: "child", id: ID, reason: "review", note: "ملاحظة" }],
    ["liftTransferHold", { id: ID, reason: "سبب" }],
    ["openTransferSlip", { row: ID }],
    ["confirmTransferDelivery", { row: ID }],
    ["acceptFamilyWait", { row: ID, reason: "سبب" }],
    ["proposeTransferReturn", { batch: ID, on: "2026-12-02", bankRef: "R", reason: "سبب" }],
    ["decideTransferReturn", { id: ID, confirm: true, reason: "سبب" }],
    [
      "importSettlement",
      {
        dry: true,
        csv: "payment_ref,currency,gross,fee,net,settled_on,payout_ref\nch,USD,1,0,1,2026-12-05,po1",
      },
    ],
  ])("%s", async (name, data) => {
    const res = await run(F[name as keyof typeof F], data, "aal1");
    expect(res).toMatchObject({ ok: false, error: "mfa_required" });
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.up).not.toHaveBeenCalled();
    expect(m.read).not.toHaveBeenCalled();
  });
});

describe("تفعيل الإعداد", () => {
  it("يصل القاعدةَ هل قال إنه يعرف المسمّين", async () => {
    says({ ok: true });
    for (const known of [false, true]) {
      await run(F.decideTransferSetting, { id: ID, activate: true, reason: "سبب", known });
      expect(m.rpc.mock.lastCall?.[1]).toMatchObject({ _people_known: known });
    }
  });
});

describe("الرفض يصل بما معه", () => {
  it("المبلغان والعملة مع amount_mismatch", async () => {
    says({ ok: false, code: "amount_mismatch", bank_amount: 950, total: 1000, currency: "USD" });
    const res = await run(F.recordTransfer, {
      id: ID,
      bankRef: " REF-1 ",
      amount: "950.00",
      on: "2026-12-02",
    });
    expect(res).toMatchObject({
      ok: false,
      error: "amount_mismatch",
      more: { bank_amount: 950, total: 1000, currency: "USD" },
    });
    // المبلغ نصٌّ إلى القاعدة، فلا يمرّ بكسرٍ عشريّ في الطريق.
    expect(m.rpc).toHaveBeenCalledWith("transfer_batch_record", {
      _batch: ID,
      _bank_ref: "REF-1",
      _bank_amount: "950.00",
      _transferred_on: "2026-12-02",
    });
  });

  it("من يسجّل عن غيره يصل سببه، ولا يُرسل فارغاً عمّن اعتمد بنفسه", async () => {
    says({ ok: true, status: "recorded", rows: 1, corrections: 0 });
    const base = { id: ID, bankRef: "REF-1", amount: "950.00", on: "2026-12-02" };
    await run(F.recordTransfer, { ...base, reason: " زالت صفة من اعتمده " });
    expect(m.rpc.mock.lastCall?.[1]).toMatchObject({ _reason: "زالت صفة من اعتمده" });
    await run(F.recordTransfer, base);
    expect(m.rpc.mock.lastCall?.[1]).not.toHaveProperty("_reason");
  });

  it("النقص بلا مبلغٍ من الشاشة: القاعدة وحدها تحسبه", async () => {
    says({ ok: true, id: OTHER, amount: 5, currency: "USD" });
    const res = await run(F.proposeTransferShortfall, { row: ID, amount: "99", reason: "رسم" });
    expect(m.rpc).toHaveBeenCalledWith("transfer_shortfall_propose", {
      _disbursement: ID,
      _reason: "رسم",
    });
    expect(res).toMatchObject({ ok: true, data: { amount: 5 } });
    says({ ok: true, closed: true });
    await run(F.acceptTransferReceived, { id: ID, reason: "رأيت الإشعار" });
    expect(m.rpc).toHaveBeenLastCalledWith("transfer_received_accept", {
      _batch: ID,
      _reason: "رأيت الإشعار",
    });
  });

  it("ما كان على الشاشة يصل القاعدة لتقارنه، ومن لا يرسله يبقى كما كان", async () => {
    says({ ok: false, code: "stale_view" });
    await run(F.acceptTransferReceived, { id: ID, reason: "رأيته", view: "v1" });
    expect(m.rpc.mock.lastCall?.[1]).toMatchObject({ _view: "v1" });
    await run(F.confirmTransferDelivery, { row: ID, seen: { amount: 45, on: "2026-12-05" } });
    expect(m.rpc.mock.lastCall?.[1]).toMatchObject({ _amount: 45, _on: "2026-12-05" });
    await run(F.confirmTransferDelivery, { row: ID });
    expect(m.rpc.mock.lastCall?.[1]).toEqual({ _disbursement: ID, _note: null });
    await run(F.proposeTransferShortfall, { row: ID, reason: "رسم", seen: 5 });
    expect(m.rpc.mock.lastCall?.[1]).toMatchObject({ _amount: 5 });
    const rest = { batch: ID, on: "2026-12-02", bankRef: "R", reason: "سبب" };
    await run(F.proposeTransferReturn, { ...rest, seen: 0.005 });
    expect(m.rpc.mock.lastCall?.[1]).toMatchObject({ _amount: 0.005 });
  });

  it("استثناء القاعدة برمزه، ورسالتها الطويلة لا تتسرّب", async () => {
    m.rpc.mockResolvedValueOnce({ data: null, error: { message: "not_authorised" } });
    expect(await run(F.getTransferSettings)).toMatchObject({ error: "not_authorised" });
    m.rpc.mockResolvedValueOnce({ data: null, error: { message: "relation x is private" } });
    expect(await run(F.getTransferSettings)).toMatchObject({ error: "failed", missing: false });
    m.rpc.mockResolvedValueOnce({ data: null, error: { message: "x", code: "PGRST202" } });
    expect(await run(F.getTransferSettings)).toMatchObject({ missing: true });
  });

  it("مبلغٌ أو معرّفٌ فاسد لا يصل القاعدة", () => {
    for (const amount of ["1e3", "-1", "1,000", ""])
      expect(() =>
        run(F.recordTransfer, { id: ID, bankRef: "R", amount, on: "2026-12-02" }),
      ).toThrow();
    expect(() => run(F.getTransferBatch, { id: "x" })).toThrow();
    expect(m.rpc).not.toHaveBeenCalled();
  });
});

describe("كشف المزوّد", () => {
  const HEAD = "payment_ref,currency,gross,fee,net,settled_on,payout_ref";
  it("معاينةٌ ببصمة الملفّ، والصفّ المكسور يُسمّى ولا يُرسل، وترتيب الأرقام محفوظ", async () => {
    m.rpc.mockImplementation((fn: string) =>
      Promise.resolve({
        error: null,
        data:
          fn === "transfer_settlement_import"
            ? {
                ok: true,
                dry: true,
                created: 1,
                rows: [
                  { row: 1, code: "created" },
                  { row: 2, code: "already_settled" },
                ],
              }
            : { ok: true, settlements: [{ ref: "ch_3", id: OTHER, net: 40 }] },
      }),
    );
    const csv = `${HEAD}\nch_1,USD,50,1,49,2026-12-05,po1\nch_2,USD\nch_3,USD,50,1,49,2026-12-05,po1`;
    const res = await run(F.importSettlement, { csv, dry: true });
    expect(res.data).toMatchObject({
      created: 1,
      rows: [
        { row: 1, ref: "ch_1", code: "created" },
        { row: 2, ref: "ch_2", code: "bad_row" },
        { row: 3, ref: "ch_3", code: "already_settled", old: { id: OTHER } },
      ],
    });
    const args = m.rpc.mock.calls[0]?.[1] as {
      _rows: unknown[];
      _file_hash: string;
      _dry: boolean;
    };
    expect(args._rows).toHaveLength(2);
    expect(args._file_hash).toBe(await F.sha256Hex(csv));
    expect(args._dry).toBe(true);
    expect(m.rpc.mock.calls[1]).toEqual(["admin_transfer_settlements", { _refs: ["ch_3"] }]);
  });

  it("ملفٌّ بعمودٍ زائد يُردّ قبل القاعدة", async () => {
    const res = await run(F.importSettlement, { csv: `${HEAD},email\na`, dry: false });
    expect(res).toMatchObject({ ok: false, error: "bad_columns" });
    expect(m.rpc).not.toHaveBeenCalled();
  });
});

describe("صورة الإيصال", () => {
  const pick = { row: ID, type: "image/jpeg", size: 1000 };
  it("النوع والحجم قبل طلب المسار", async () => {
    expect(await run(F.createSlipUpload, { ...pick, type: "text/html" })).toMatchObject({
      error: "slip_type",
    });
    expect(await run(F.createSlipUpload, { ...pick, size: 11 * 1024 * 1024 })).toMatchObject({
      error: "slip_size",
    });
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("يوقّع مسار هذا الصفّ وحده في خزنة الإيصالات، ولا يصل اسم ملفّ الموظّف", async () => {
    says({ ok: true, bucket: "transfer-slips", path: `${ID}/x-slip.jpg` });
    m.up.mockResolvedValue({ data: { signedUrl: "https://s.test/u" }, error: null });
    expect(await run(F.createSlipUpload, pick)).toEqual({
      ok: true,
      data: { path: `${ID}/x-slip.jpg`, signedUrl: "https://s.test/u" },
    });
    expect(m.rpc).toHaveBeenCalledWith("org_slip_upload_path", {
      _disbursement: ID,
      _name: "slip.jpg",
    });
    expect(m.bucket).toHaveBeenCalledWith("transfer-slips");
  });

  it.each([
    ["مسار صفٍّ آخر", { ok: true, bucket: "transfer-slips", path: `${OTHER}/x.jpg` }],
    ["خزنةٌ أخرى", { ok: true, bucket: "private-documents", path: `${ID}/x.jpg` }],
    ["رفض", { ok: false, code: "slip_missing" }],
  ])("لا يوقّع: %s", async (_n, answer) => {
    says(answer);
    expect((await run(F.createSlipUpload, pick)).ok).toBe(false);
    expect((await run(F.openTransferSlip, { row: ID })).ok).toBe(false);
    expect(m.up).not.toHaveBeenCalled();
    expect(m.read).not.toHaveBeenCalled();
  });

  it("القراءة لدقيقةٍ واحدة", async () => {
    says({ ok: true, bucket: "transfer-slips", path: `${ID}/x-slip.pdf` });
    m.read.mockResolvedValue({ data: { signedUrl: "https://s.test/r" }, error: null });
    expect(await run(F.openTransferSlip, { row: ID })).toEqual({
      ok: true,
      data: { url: "https://s.test/r", pdf: true },
    });
    expect(m.read).toHaveBeenCalledWith(`${ID}/x-slip.pdf`, 60);
  });
});

describe("حدود الشيفرة", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
    });
  const src = files("src")
    .filter((f) => !f.includes(".test."))
    .map((f) => ({ f, text: readFileSync(f, "utf8") }));

  it("لا قراءة ولا كتابة لجداول التحويل إلا بالدوالّ", () => {
    const bad = src.filter(({ text }) =>
      /\.from\(\s*["'`](disbursements|transfer_|payment_settlements)/.test(text),
    );
    expect(bad.map((x) => x.f)).toEqual([]);
  });

  it("شاشات التحويل تُحمَّل كسولةً وحدها", () => {
    const eager = src.filter(({ f, text }) => {
      if (/components\/(admin\/transfers|org)\//.test(f)) return false;
      return /^import .*(TransferBatches|OrgTransfers|OrgBatches|BatchDetail)["']/m.test(text);
    });
    expect(eager.map((x) => x.f)).toEqual([]);
  });
  it("الغلافان في «بيانات الدولة» وصفحة الجهة لا يحملان نصوص الشاشة ولا رموزها", () => {
    for (const f of [
      "src/components/admin/transfers/TeamTransfers.tsx",
      "src/components/org/OrgTransfers.tsx",
    ])
      expect(readFileSync(f, "utf8")).not.toMatch(
        /^import .*transfers\/(copy|codes|parts|use-transfer|TransferBatches|OrgBatches)["']/m,
      );
  });

  it("عميل الخدمة يُحمَّل داخل الدالّة لا في رأس الملفّ", () => {
    const text = readFileSync("src/lib/transfers.functions.ts", "utf8");
    expect(text).not.toMatch(/^import .*client\.server/m);
    expect(text.match(/await import\("@\/integrations\/supabase\/client\.server"\)/g)).toHaveLength(
      2,
    );
    expect(text).not.toMatch(/supabaseAdmin\s*\.\s*(rpc|from)|supabaseAdmin as unknown as Rpc/);
  });
});
