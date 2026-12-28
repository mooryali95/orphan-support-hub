import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isMissingObject } from "@/lib/data-entry";
import { untypedRpc } from "@/lib/rpc-call";
import { approvalNeedsAal2 } from "@/lib/session-aal";
import {
  checkSlip,
  HANDOVER_PROBLEMS,
  HOLD_REASONS,
  MONEY_INPUT,
  SLIP_TYPES,
  type BatchScreen,
  type HoldCode,
  type LogRow,
  type OrgBatch,
  type SettlementRowCode,
  type SetupState,
  type TransferBoard,
  type TransferCode,
  type Turn,
  type Waits,
} from "@/lib/transfers";
import {
  parseSettlementCsv,
  SETTLEMENT_MAX_BYTES,
  type SettlementRow,
} from "@/lib/transfer-settlement";
import { TRANSFER_SLIPS_BUCKET } from "@/lib/transfer-slips-retention";

/**
 * خادم تحويل كفالات الأطفال إلى الجهات الميدانية. كلّ قرارٍ في القاعدة: هنا يُفحص شكل المدخل، وتُردّ الجلسة الضعيفة قبل
 * النداء، ويصل الرفض برمزه وما جاء معه (المبلغان، العدد). عميل الخدمة لأمرين وحدهما: توقيع رابط رفعٍ
 * لمسارٍ أعطته `org_slip_upload_path`، وتوقيع رابط قراءةٍ لمسارٍ أعطته `transfer_slip_open` أو `transfer_slip_open_part`.
 */
export type TransferFailure = {
  ok: false;
  missing: boolean;
  error: string;
  more: Record<string, string | number | null>;
};
export type TransferResult<T> = { ok: true; data: T } | TransferFailure;

const fail = (error: string, missing = false): TransferFailure => ({
  ok: false,
  missing,
  error,
  more: {},
});

/** كـ`callRpc`، ويُبقي ما جاء مع الرفض: «950 في الإشعار و1000 في المجموع» جملةٌ لا رمز. */
export async function callTransfer<T>(
  client: unknown,
  fn: string,
  args?: Record<string, unknown>,
): Promise<TransferResult<T>> {
  const { data, error } = await untypedRpc(client).rpc(fn, args);
  if (error)
    return fail(
      /^[a-z_]{3,40}$/.test(error.message) ? error.message : "failed",
      isMissingObject(error),
    );
  const d = data as ({ ok?: boolean; code?: string } & Record<string, unknown>) | null;
  if (!d) return fail("failed");
  if (d.ok === false) {
    const more: TransferFailure["more"] = {};
    for (const [k, v] of Object.entries(d))
      if (k !== "ok" && k !== "code" && (typeof v === "string" || typeof v === "number"))
        more[k] = v;
    return { ok: false, missing: false, error: d.code ?? "failed", more };
  }
  return { ok: true, data: data as T };
}

type Ctx = { supabase: unknown; claims: unknown };
/** كلّ دوالّ الإدارة وفريق الدولة تحتاج aal2: يُردّ الضعيف قبل النداء. */
async function strongCall<T>(ctx: Ctx, fn: string, args?: Record<string, unknown>) {
  const weak = approvalNeedsAal2(ctx.claims);
  if (weak) return fail(weak.error);
  return callTransfer<T>(ctx.supabase, fn, args);
}

const id = z.string().uuid();
const country = z.string().regex(/^[A-Z]{2}$/);
const currency = z.string().regex(/^[A-Z]{3}$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const month = z.string().regex(/^\d{4}-\d{2}$/);
const money = z.string().regex(MONEY_INPUT);
/** ما كان على شاشة من يقرّر، يُقارَن ولا يُحسب به: إن صار غيرَه في القاعدة رُدّ `stale_view` ليراه أوّلاً. */
const seen = z.number().optional();
/** السبب يُفحص طوله في القاعدة ليعود الرفض برمزه ونصّه، لا خطأ شكل. */
const reason = z.string().trim().max(500);
const parse =
  <S extends z.ZodTypeAny>(schema: S) =>
  (i: unknown): z.infer<S> =>
    schema.parse(i) as z.infer<S>;

type Done = { ok: true; status?: string };

/* ── القراءة ────────────────────────────────────────────────────────── */

export const getTransferTurns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TransferResult<Turn[]>> => {
    const res = await strongCall<{ turns: Turn[] }>(context, "transfer_turns");
    return res.ok ? { ok: true, data: res.data.turns } : res;
  });

type SettingsPayload = {
  officer: boolean;
  settings: TransferSetting[];
  orgs: { id: string; name: string; country: string }[];
  people: {
    id: string;
    email: string;
    factor: boolean;
    role: "admin" | "supervisor" | "data_entry";
    country: string | null;
  }[];
};
export type SettingPerson = { id: string; email: string; factor: boolean };
export type TransferSetting = {
  id: string;
  country: string;
  org_id: string;
  org: string;
  fee_policy: "wamy_bears" | "deducted";
  bank_account_ref: string;
  start_month: string;
  unbatched_days: number;
  status: "proposed" | "active" | "refused" | "retired";
  preparers: SettingPerson[] | null;
  approvers: SettingPerson[] | null;
  confirmers: SettingPerson[] | null;
  proposed_by: string | null;
  proposed_at: string;
  reason: string;
  decided_by: string | null;
  decided_at: string | null;
  decide_reason: string | null;
  mine: boolean;
};
export type TransferSettingsView = SettingsPayload & {
  /** اسم كلّ من يُسمّى أو سُمّي، بمعرّفه. من لا اسم له يغيب ويبقى بريده المقنّع. */
  names: Record<string, string>;
  /** اسم من اقترح، برقم الإعداد. */
  proposers: Record<string, string>;
  /** من فعّل أو رفض، باسمه وبريده المقنّع، برقم الإعداد. */
  deciders: Record<string, string>;
};

/** قائمة الدولة، ومعها للمدير ما ينقص قبل أوّل تحويل (مسؤول الحماية والإعداد). */
export const getTransferBoard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ country })))
  .handler(
    async ({
      data,
      context,
    }): Promise<TransferResult<{ board: TransferBoard; setup: SetupState }>> => {
      const board = await strongCall<TransferBoard>(context, "transfer_batches_list", {
        _country: data.country,
      });
      if (!board.ok) return board;
      const none: SetupState = { officer: null, settings: null };
      if (!board.data.admin) return { ok: true, data: { board: board.data, setup: none } };
      const s = await strongCall<SettingsPayload>(context, "admin_transfer_settings");
      const setup: SetupState = s.ok
        ? {
            officer: s.data.officer,
            settings: s.data.settings.map((x) => ({ country: x.country, status: x.status })),
          }
        : none;
      return { ok: true, data: { board: board.data, setup } };
    },
  );

export const getTransferBatch = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id })))
  .handler(({ data, context }) =>
    strongCall<BatchScreen>(context, "transfer_batch_screen", { _batch: data.id }),
  );

export const getTransferLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id })))
  .handler(async ({ data, context }): Promise<TransferResult<LogRow[]>> => {
    const res = await strongCall<{ rows: LogRow[] }>(context, "transfer_batch_log", {
      _batch: data.id,
    });
    return res.ok ? { ok: true, data: res.data.rows } : res;
  });

/** أسطر التحويلات بين يومين، برمز ملفّ الطفل لا اسمه. التصدير مسجَّلٌ في القاعدة باسم من طلبه. */
export const exportTransfers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ country, from: day, to: day })))
  .handler(async ({ data, context }): Promise<TransferResult<{ csv: string; count: number }>> => {
    const res = await strongCall<{ rows: Record<string, unknown>[] }>(
      context,
      "admin_transfer_export",
      { _country: data.country, _from: data.from, _to: data.to },
    );
    if (!res.ok) return res;
    const { toCsv } = await import("@/lib/csv");
    return { ok: true, data: { csv: toCsv(res.data.rows), count: res.data.rows.length } };
  });

/* ── الخطوات ────────────────────────────────────────────────────────── */

export const prepareTransfer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ country, org: id, currency, month })))
  .handler(({ data, context }) =>
    strongCall<{ batch: string; batch_no: string; lines: number; total: number }>(
      context,
      "transfer_batch_prepare",
      {
        _country: data.country,
        _org: data.org,
        _currency: data.currency,
        _month: `${data.month}-01`,
      },
    ),
  );

export const submitTransfer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, hash: z.string().max(80) })))
  .handler(({ data, context }) =>
    strongCall<Done>(context, "transfer_batch_submit", { _batch: data.id, _hash: data.hash }),
  );

export const authoriseTransfer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, hash: z.string().max(80) })))
  .handler(({ data, context }) =>
    strongCall<Done>(context, "transfer_batch_authorise", { _batch: data.id, _hash: data.hash }),
  );

/** `reason` حين يسجّله مسمّى غيرُ من اعتمده (`can.record_reason`)، والقاعدة تطلبه عندها. */
export const recordTransfer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    parse(
      z.object({
        id,
        bankRef: z.string().trim().max(200),
        amount: money,
        on: day,
        reason: reason.optional(),
      }),
    ),
  )
  .handler(({ data, context }) =>
    strongCall<Done & { rows: number; corrections: number }>(context, "transfer_batch_record", {
      _batch: data.id,
      _bank_ref: data.bankRef,
      _bank_amount: data.amount,
      _transferred_on: data.on,
      ...(data.reason === undefined ? {} : { _reason: data.reason }),
    }),
  );

/** وصل الجهةَ أقلّ ممّا أُرسل، أو بعملةٍ أخرى على غير سعر المنصّة: يقبله بسببٍ مشرفٌ لم يشارك. */
export const acceptTransferReceived = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, reason, view: z.string().max(64).optional() })))
  .handler(({ data, context }) =>
    strongCall<Done & { closed: boolean }>(context, "transfer_received_accept", {
      _batch: data.id,
      _reason: data.reason,
      ...(data.view && { _view: data.view }),
    }),
  );

const STEP_BACK = {
  return: "transfer_batch_return",
  cancel: "transfer_batch_cancel",
  not_sent: "transfer_batch_not_sent",
} as const;
export type StepBack = keyof typeof STEP_BACK;
/** الرجوع خطوةً بسببٍ مكتوب: إعادةٌ إلى من جهّز، أو إلغاء، أو «لم يُرسل» بعد الاعتماد. */
export const stepTransferBack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, to: z.enum(["return", "cancel", "not_sent"]), reason })))
  .handler(({ data, context }) =>
    strongCall<Done>(context, STEP_BACK[data.to], { _batch: data.id, _reason: data.reason }),
  );

/* ── كشف مزوّد الدفع ───────────────────────────────────────────────── */

export type OldProof = {
  id: string;
  currency: string;
  gross: number;
  fee: number;
  net: number;
  settled_on: string;
  payout_ref: string;
  bank: boolean;
  in_batch: boolean;
};
export type SettlementOutcome = {
  dry: boolean;
  created: number;
  rows: { row: number; ref: string; code: SettlementRowCode; old?: OldProof }[];
};

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** يُقرأ الملفّ هنا لا في المتصفّح: الأعمدة ثابتة، والمعاينة قبل الحفظ، والحفظ يعيد الفحص نفسه. */
export const importSettlement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ csv: z.string().max(SETTLEMENT_MAX_BYTES * 2), dry: z.boolean() })))
  .handler(async ({ data, context }): Promise<TransferResult<SettlementOutcome>> => {
    const file = parseSettlementCsv(data.csv);
    if (!file.ok) return fail(file.code);
    const bad = new Set(file.bad);
    const sent: { row: number; cells: SettlementRow }[] = file.rows.flatMap((cells, i) =>
      bad.has(i + 1) ? [] : [{ row: i + 1, cells }],
    );
    const rows: SettlementOutcome["rows"] = file.bad.map((row) => ({
      row,
      ref: file.rows[row - 1]?.payment_ref ?? "",
      code: "bad_row",
    }));
    if (sent.length === 0) return { ok: true, data: { dry: true, created: 0, rows } };
    const res = await strongCall<{
      dry: boolean;
      created: number;
      rows: { row: number; code: SettlementRowCode }[];
    }>(context, "transfer_settlement_import", {
      _rows: sent.map((s) => s.cells),
      _file_hash: await sha256Hex(data.csv),
      _dry: data.dry,
    });
    if (!res.ok) return res;
    for (const r of res.data.rows) {
      const src = sent[r.row - 1];
      if (src) rows.push({ row: src.row, ref: src.cells.payment_ref, code: r.code });
    }
    // إثباتٌ قديم بأرقامٍ أخرى: يراه المدير ليقرّر أيّهما الصحيح. غيره يقرأ السبب وحده.
    const clash = rows.filter((r) => r.code === "already_settled").map((r) => r.ref);
    if (clash.length > 0) {
      const old = await callTransfer<{ settlements: (OldProof & { ref: string })[] }>(
        context.supabase,
        "admin_transfer_settlements",
        { _refs: [...new Set(clash)] },
      );
      if (old.ok) {
        const by = new Map(old.data.settlements.map((s) => [s.ref, s]));
        for (const r of rows) {
          const hit = r.code === "already_settled" ? by.get(r.ref) : undefined;
          if (hit) r.old = hit;
        }
      }
    }
    rows.sort((a, b) => a.row - b.row);
    return { ok: true, data: { dry: res.data.dry, created: res.data.created, rows } };
  });

export const voidSettlement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, reason })))
  .handler(({ data, context }) =>
    strongCall<Done>(context, "admin_transfer_settlement_void", {
      _settlement: data.id,
      _reason: data.reason,
    }),
  );

/* ── الإعداد ────────────────────────────────────────────────────────── */

export const getTransferSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) =>
    strongCall<TransferSettingsView>(context, "admin_transfer_settings_screen"),
  );

const people = z.array(id).max(10);
export const proposeTransferSetting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    parse(
      z.object({
        country,
        org: id,
        feePolicy: z.enum(["wamy_bears", "deducted"]),
        accountRef: z.string().trim().max(200),
        startMonth: month,
        preparers: people,
        approvers: people,
        confirmers: people,
        days: z.number().int().min(0).max(999),
        reason,
      }),
    ),
  )
  .handler(({ data, context }) =>
    strongCall<Done>(context, "admin_transfer_setting_propose", {
      _country: data.country,
      _org: data.org,
      _fee_policy: data.feePolicy,
      _bank_account_ref: data.accountRef,
      _start_month: `${data.startMonth}-01`,
      _preparers: data.preparers,
      _approvers: data.approvers,
      _confirmers: data.confirmers,
      _unbatched_days: data.days,
      _reason: data.reason,
    }),
  );

export const decideTransferSetting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, activate: z.boolean(), reason, known: z.boolean() })))
  .handler(({ data, context }) =>
    strongCall<Done>(context, "admin_transfer_setting_decide", {
      _setting: data.id,
      _activate: data.activate,
      _reason: data.reason,
      _people_known: data.known,
    }),
  );

/* ── المحجوز بقرار ──────────────────────────────────────────────────── */

export type HoldItem = {
  id: string;
  scope: "org" | "child" | "payment" | "guest";
  org: string | null;
  child: string | null;
  payment: string | null;
  reason: HoldCode;
  note: string | null;
  lift: boolean;
  since: string;
  /**
   * وعدٌ بالرد لا يرفعه زرّ: يُطلب قراره من جديد (`ask`)، وإلا فالرمزُ الذي يجيب به ذلك الطلبُ نفسه، كما تقوله
   * القاعدة (`refund_ways`).
   */
  way?: "ask" | TransferCode | null;
  /** ما وُعد بردّه الآن. */
  amount?: number | null;
  currency?: string | null;
};
/** أشهرٌ دُفعت لطفلٍ عند جهةٍ لم يُفتح تحويلها ثم انتقل. `decision` ما قيل فيها، أو `null` تنتظر قولاً. */
export type MovedChild = {
  child_id: string;
  child: string;
  from: string | null;
  org: string | null;
  decision: "outside" | "send" | null;
  months: { id: string; month: string; amount: number; currency: string }[];
};
/** ومعها رمز ملفّ كلّ محجوز، برقم الحجز: اسمان متشابهان لا يُفرَّق بينهما بلا رمز. */
export type HoldsView = {
  officer: boolean;
  items: HoldItem[];
  moved?: MovedChild[];
  codes: Record<string, string>;
};
export const getTransferHolds = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ country })))
  .handler(({ data, context }) =>
    strongCall<HoldsView>(context, "admin_transfer_holds_screen", { _country: data.country }),
  );

export const sayMovedMonths = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    parse(
      z.object({
        child: id,
        months: z.array(id).min(1).max(500),
        answer: z.enum(["outside", "send"]),
        reason,
      }),
    ),
  )
  .handler(({ data, context }) =>
    strongCall<Done & { count: number }>(context, "admin_transfer_moved_decide", {
      _orphan: data.child,
      _sources: data.months,
      _send: data.answer === "send",
      _reason: data.reason,
    }),
  );

export const setTransferHold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    parse(
      z.object({
        scope: z.enum(["org", "child", "payment", "guest"]),
        id,
        reason: z.enum(HOLD_REASONS),
        note: reason,
      }),
    ),
  )
  .handler(({ data, context }) =>
    strongCall<Done & { id: string; already_sent: number }>(
      context,
      "admin_transfer_exclusion_set",
      { _scope: data.scope, _id: data.id, _reason: data.reason, _note: data.note },
    ),
  );

export const liftTransferHold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, reason })))
  .handler(({ data, context }) =>
    strongCall<Done>(context, "admin_transfer_exclusion_lift", {
      _exclusion: data.id,
      _reason: data.reason,
    }),
  );

/** تحويلُ كافلٍ سُجّل على غير طلبه: يُسحب التسجيل ما لم يؤكّده الثاني. */
export const withdrawRecording = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, reason })))
  .handler(({ data, context }) =>
    strongCall<Done>(context, "admin_transfer_recording_withdraw", {
      _sponsorship: data.id,
      _reason: data.reason,
    }),
  );

/** طلبُ كفالةٍ لم يصل منه شيء يُغلق، فلا يبقى مفتوحاً بلا نهاية. */
export const endRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, reason })))
  .handler(({ data, context }) =>
    strongCall<Done>(context, "admin_request_end", { _sponsorship: data.id, _reason: data.reason }),
  );

/** وعدٌ بالرد قيل لصاحبه لا يُرفع حجزه وحده: يُطلب قرار شهره من جديد، ويجيبه في الصندوق غيرُ من وعد. */
export const askRefundAgain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, reason })))
  .handler(({ data, context }) =>
    strongCall<Done>(context, "admin_refund_ask_again", {
      _exclusion: data.id,
      _reason: data.reason,
    }),
  );

/* ── الجهة الميدانية ────────────────────────────────────────────────── */

export const getOrgTransfers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) =>
    callTransfer<{ batches: OrgBatch[]; codes: Record<string, string> }>(
      context.supabase,
      "org_transfer_screen",
    ),
  );

export const recordOrgReceived = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, on: day, amount: money, currency })))
  .handler(({ data, context }) =>
    callTransfer<Done & { waits?: Waits | null }>(context.supabase, "org_batch_received", {
      _batch: data.id,
      _received_on: data.on,
      _amount: data.amount,
      _currency: data.currency,
    }),
  );

/** مالٌ وصل من تحويلٍ أُغلق: يُضاف إلى ما وصل، ويُفتح حتى يقبله مدير. */
export const recordOrgLate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, on: day, amount: money })))
  .handler(({ data, context }) =>
    callTransfer<Done>(context.supabase, "org_batch_late", {
      _batch: data.id,
      _received_on: data.on,
      _amount: data.amount,
    }),
  );

type AdminStorage = {
  storage: {
    from: (b: string) => {
      createSignedUploadUrl: (
        path: string,
      ) => PromiseLike<{ data: { signedUrl: string } | null; error: unknown }>;
      createSignedUrl: (
        path: string,
        ttl: number,
      ) => PromiseLike<{ data: { signedUrl: string } | null; error: unknown }>;
    };
  };
};
/** لا يُوقَّع إلا مسارٌ أعادته القاعدة لهذا الصفّ نفسه، وفي خزنة الإيصالات وحدها. */
const ownPath = (d: { bucket: string; path: string }, row: string) =>
  d.bucket === TRANSFER_SLIPS_BUCKET && d.path.startsWith(`${row}/`);
/** الإيصال يحمل اسم أسرةٍ وتوقيعها: رابطه دقيقةٌ واحدة، ويُطلب من جديد عند كلّ فتح. */
const SLIP_READ_SECONDS = 60;

export const createSlipUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    parse(z.object({ row: id, type: z.string().max(60), size: z.number().int().nonnegative() })),
  )
  .handler(
    async ({ data, context }): Promise<TransferResult<{ path: string; signedUrl: string }>> => {
      const check = checkSlip(data.type, data.size);
      if (!check.ok) return fail(check.code);
      // اسم الملفّ في جهاز الموظّف لا يصل المخزن: قد يحمل اسم طفل.
      const res = await callTransfer<{ bucket: string; path: string }>(
        context.supabase,
        "org_slip_upload_path",
        { _disbursement: data.row, _name: `slip.${check.ext}` },
      );
      if (!res.ok) return res;
      if (!ownPath(res.data, data.row)) return fail("failed");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: signed, error } = await (supabaseAdmin as unknown as AdminStorage).storage
        .from(TRANSFER_SLIPS_BUCKET)
        .createSignedUploadUrl(res.data.path);
      if (error || !signed) return fail("upload_failed");
      return { ok: true, data: { path: res.data.path, signedUrl: signed.signedUrl } };
    },
  );

export const markHandover = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    parse(
      z.union([
        z.object({
          row: id,
          on: day,
          amount: money,
          currency,
          path: z.string().max(200),
          // تسليمٌ ثانٍ للأسرة نفسها: يُضاف بيومه وإيصاله، ولا يُبدَّل به الأوّل.
          again: z.boolean().optional(),
        }),
        // `rest`: سُلّم بعضُ النصيب وتعذّر باقيه، فيبقى ما سُلّم كما كُتب.
        z.object({
          row: id,
          problem: z.enum(HANDOVER_PROBLEMS),
          rest: z.boolean().optional(),
        }),
      ]),
    ),
  )
  .handler(({ data, context }) => {
    if ("problem" in data && data.rest)
      return callTransfer<Done & { short?: boolean; problem?: string }>(
        context.supabase,
        "org_rest_problem",
        { _disbursement: data.row, _problem: data.problem },
      );
    const given = "problem" in data ? null : data;
    if (given?.again)
      return callTransfer<Done & { short?: boolean; problem?: string }>(
        context.supabase,
        "org_add_handover",
        {
          _disbursement: given.row,
          _handed_on: given.on,
          _amount: given.amount,
          _currency: given.currency,
          _slip_path: given.path,
        },
      );
    return callTransfer<Done & { short?: boolean; problem?: string }>(
      context.supabase,
      "org_mark_handover",
      {
        _disbursement: data.row,
        _handed_on: given?.on ?? null,
        _amount: given?.amount ?? null,
        _currency: given?.currency ?? null,
        _slip_path: given?.path ?? null,
        _problem: "problem" in data ? data.problem : null,
      },
    );
  });

/** سُجّل تسليمٌ لم يقع: يُسحب آخرُه ما لم يُؤكَّد، ويبقى في السجلّ. */
export const withdrawHandover = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ row: id })))
  .handler(({ data, context }) =>
    callTransfer<Done>(context.supabase, "org_undo_handover", { _disbursement: data.row }),
  );

/* ── الشخص الثالث، والمال العائد ────────────────────────────────────── */

/** رابطٌ لدقيقةٍ واحدة، بعد أن سجّلت القاعدة من فتحه. و`part` إيصالُ تسليمٍ سبق الأخير. */
export const openTransferSlip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ row: id, part: id.optional() })))
  .handler(async ({ data, context }): Promise<TransferResult<{ url: string; pdf: boolean }>> => {
    const res = data.part
      ? await strongCall<{ bucket: string; path: string }>(context, "transfer_slip_open_part", {
          _part: data.part,
        })
      : await strongCall<{ bucket: string; path: string }>(context, "transfer_slip_open", {
          _disbursement: data.row,
        });
    if (!res.ok) return res;
    if (!ownPath(res.data, data.row)) return fail("failed");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await (supabaseAdmin as unknown as AdminStorage).storage
      .from(TRANSFER_SLIPS_BUCKET)
      .createSignedUrl(res.data.path, SLIP_READ_SECONDS);
    if (error || !signed) return fail("slip_missing");
    const pdf = res.data.path.toLowerCase().endsWith(`.${SLIP_TYPES["application/pdf"]}`);
    return { ok: true, data: { url: signed.signedUrl, pdf } };
  });

export const confirmTransferDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    parse(z.object({ row: id, seen: z.object({ amount: z.number(), on: day }).optional() })),
  )
  .handler(({ data, context }) =>
    strongCall<Done & { closed: boolean }>(context, "transfer_confirm_delivery", {
      _disbursement: data.row,
      _note: null,
      ...(data.seen && { _amount: data.seen.amount, _on: data.seen.on }),
    }),
  );

/** إيصالٌ لا يطابق ما سُجّل: يعود الصفّ إلى الجهة بسببه لتصوّره من جديد. */
export const refuseTransferSlip = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ row: id, reason })))
  .handler(({ data, context }) =>
    strongCall<Done>(context, "transfer_slip_refuse", {
      _disbursement: data.row,
      _reason: data.reason,
    }),
  );

export const acceptFamilyWait = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ row: id, reason })))
  .handler(({ data, context }) =>
    strongCall<Done & { closed: boolean }>(context, "transfer_family_wait", {
      _disbursement: data.row,
      _reason: data.reason,
    }),
  );

/** `row` صفُّ طفلٍ عاد نصيبه، و`batch` باقي التحويل بعد أن استقرّ كلّ صفّ (مبلغه من القاعدة). */
export const proposeTransferReturn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    parse(
      z.union([
        z.object({ row: id, amount: money, on: day, bankRef: z.string().trim().max(200), reason }),
        z.object({ batch: id, seen, on: day, bankRef: z.string().trim().max(200), reason }),
      ]),
    ),
  )
  .handler(({ data, context }) =>
    "row" in data
      ? strongCall<Done & { id: string }>(context, "transfer_return_propose", {
          _disbursement: data.row,
          _returned_on: data.on,
          _bank_ref: data.bankRef,
          _amount: data.amount,
          _reason: data.reason,
        })
      : strongCall<Done & { id: string }>(context, "transfer_remainder_propose", {
          _batch: data.batch,
          _returned_on: data.on,
          _bank_ref: data.bankRef,
          _reason: data.reason,
          ...(data.seen !== undefined && { _amount: data.seen }),
        }),
  );

/** عاد نصيب طفلٍ ناقصاً ولن يعود باقيه: المبلغ تحسبه القاعدة، ويقرّه شخصٌ آخر بـ`decideTransferReturn`. */
export const proposeTransferShortfall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ row: id, reason, seen })))
  .handler(({ data, context }) =>
    strongCall<Done & { id: string; amount: number; currency: string }>(
      context,
      "transfer_shortfall_propose",
      {
        _disbursement: data.row,
        _reason: data.reason,
        ...(data.seen !== undefined && { _amount: data.seen }),
      },
    ),
  );

export const decideTransferReturn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, confirm: z.boolean(), reason })))
  .handler(({ data, context }) =>
    // `released`: حُسب نصيب الطفل كلّه، فعادت دفعته جاهزةً لتحويلٍ جديد.
    strongCall<Done & { state: string; closed: boolean; released: boolean }>(
      context,
      "transfer_return_decide",
      { _return: data.id, _confirm: data.confirm, _reason: data.reason },
    ),
  );
