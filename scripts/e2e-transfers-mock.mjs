// خادمٌ وهميّ لشاشات التحويل: يجيب دوالّ الخادم بالأشكال والرموز التي تعيدها القاعدة
// (20261230202000 و203000 و210000 و410000)، ويحفظ ما يفعله كلّ شخص، فيمشي السكربت تحويلاً كاملاً بأشخاصه
// بلا قاعدة. الحقيقة نفسها مختبرةٌ في supabase/tests/transfer-*.sql؛ وهنا الشاشة وحدها.
import { readdirSync, readFileSync } from "node:fs";
import { fromJSON } from "seroval";

import { sessionStorageKey } from "./role-accounts.mjs";

const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
const MONTH = TODAY.slice(0, 7);
export const today = TODAY;
export const ORG = "00000000-0000-4000-8000-0000000000a1";
/** سعر المنصّة: روبيّةٌ لكلّ دولار. */
export const FX = 300;
const BATCH = "00000000-0000-4000-8000-0000000000b1";
const uuid = (kind, n) => `00000000-0000-4000-8000-${kind}${String(n).padStart(10, "0")}`;
const NAMES = {
  ar: ["أمينة س", "بلال ر", "حفصة م", "داود ن", "رقيّة ف", "زيد ع", "سارة ك", "شعيب ل"],
  en: ["Amina S", "Bilal R", "Hafsa M", "Dawud N", "Ruqayya F", "Zaid A", "Sara K", "Shuaib L"],
};
export const PEOPLE = {
  entry: { email: "entry@example.org", role: "data_entry" },
  approver: { email: "approver@example.org", role: "admin" },
  second: { email: "second@example.org", role: "admin" },
  confirmer: { email: "confirmer@example.org", role: "supervisor" },
  owner: { email: "owner@example.org", role: "care_org" },
};
export const personId = (name) => uuid("99", Object.keys(PEOPLE).indexOf(name) + 1);
const fullName = (name) => `Test ${name}`;
const masked = (name) => PEOPLE[name].email.replace(/^(..).*@/, "$1***@");
/** كما توقّع القاعدة كلّ خطوة: الاسم ومعه البريد المقنّع. */
const signed = (name) => `${fullName(name)} · ${masked(name)}`;

/** معرّف دالّة الخادم في العنوان بصمةٌ يصدرها البناء: تُقرأ أسماؤها من ناتجه. */
export function serverFnNames(root = process.cwd()) {
  const dir = `${root}/.output/server/_ssr/`;
  const names = new Map();
  for (const f of readdirSync(dir).filter((x) => /^server-.*\.mjs$/.test(x)))
    for (const m of readFileSync(dir + f, "utf8").matchAll(
      /"([0-9a-f]{64})": \{\s*functionName: "(\w+)_createServerFn_handler"/g,
    ))
      names.set(m[1], m[2]);
  if (!names.size) throw new Error("e2e-transfers: لا أسماء دوالٍّ في ناتج البناء");
  return names;
}

/** ما أرسلته الشاشة: `{ data }` مرمَّزاً بـseroval، في العنوان (GET) أو الجسم (POST). */
export function inputOf(request) {
  const raw = request.postData() ?? new URL(request.url()).searchParams.get("payload");
  if (!raw) return undefined;
  try {
    return fromJSON(JSON.parse(raw))?.data;
  } catch {
    return undefined;
  }
}

const ok = (data) => ({ ok: true, data });
const cents = (n) => Math.round(n * 100) / 100;
const sum = (xs) => xs.reduce((a, x) => a + x, 0);
export const no = (error, more = {}) => ({ ok: false, missing: false, error, more });

/** مضيف القاعدة الذي بُني به الناتج، من البيئة أو من `.env`: سياسة المحتوى لا تأذن بغيره، فيُختبر معها الرفع والقراءة. */
const HOST =
  process.env.VITE_SUPABASE_URL ??
  readFileSync(".env", "utf8").match(/^VITE_SUPABASE_URL=["']?([^\s"']+)/m)?.[1];
const UPLOAD = `${HOST}/storage/v1/object/upload/sign/transfer-slips/`;
const SLIP = `${HOST}/storage/v1/object/sign/transfer-slips/slip.svg`;
const slipArt = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960" viewBox="0 0 720 960"><rect width="720" height="960" fill="#f4efe4"/><rect x="60" y="60" width="600" height="840" fill="#fffdf8" stroke="#b9ae97"/><g stroke="#8d8370" stroke-width="3"><path d="M120 320h480M120 430h480M120 540h480M120 760h300"/></g><path d="M130 742c40-70 60 10 90-30s40-40 60 0 40 20 70-20" fill="none" stroke="#23314f" stroke-width="5"/><text x="120" y="200" font-size="44" font-family="sans-serif" fill="#23314f">Slip</text><text x="120" y="305" font-size="34" font-family="sans-serif" fill="#23314f">50.00 USD</text><text x="120" y="415" font-size="34" font-family="sans-serif" fill="#23314f">${TODAY}</text></svg>`;

export class World {
  constructor({ lang = "ar", kids = 6, stage = "ready" } = {}) {
    this.lang = lang;
    this.org = lang === "ar" ? "دار الرحمة للأيتام" : "Rahma Children's Home";
    this.officer = stage !== "officer";
    this.settings = [];
    this.children = Array.from({ length: kids }, (_, i) => ({
      n: i + 1,
      name: NAMES[lang][i % 8] + (i >= 8 ? ` ${Math.floor(i / 8) + 1}` : ""),
      settled: false,
    }));
    this.batch = null;
    this.returns = [];
    this.uploads = new Map();
    this.calls = [];
    /** من اعتمد لم يعد مشرفاً: يسجّل عنه مسمّى آخر. */
    this.gone = false;
    /** سجلّ التحويل كما تعيده `transfer_batch_log`. */
    this.log = [];
    /** رفضٌ يُزرع لدالّةٍ مرّةً واحدة: { fn: result } */
    this.refuse = {};
    if (stage !== "officer" && stage !== "settings") this.addSetting("active");
    if (stage === "ready") for (const k of this.children) k.settled = k.n !== kids;
  }

  addSetting(status, data) {
    const who = (names) => names.map((n) => ({ id: personId(n), email: masked(n), factor: true }));
    this.settings.push({
      id: uuid("55", this.settings.length + 1),
      country: "LK",
      org_id: ORG,
      org: this.org,
      fee_policy: data?.feePolicy ?? "wamy_bears",
      bank_account_ref: data?.accountRef ?? "Rahma ****4821",
      start_month: `${data?.startMonth ?? MONTH}`,
      unbatched_days: data?.days ?? 35,
      status,
      preparers: who(["entry"]),
      approvers: who(["approver"]),
      confirmers: who(["confirmer"]),
      proposed_by: masked("second"),
      proposed_at: `${TODAY}T08:00:00Z`,
      reason: data?.reason ?? "first setup for this country",
      decided_by: null,
      decided_at: null,
      decide_reason: null,
      mine: false,
      by: data ? "approver" : "second",
      decider: null,
    });
  }

  get active() {
    return this.settings.some((s) => s.status === "active");
  }

  board(who) {
    const admin = PEOPLE[who].role === "admin";
    const b = this.batch;
    const inBatch = b && b.status !== "cancelled" ? b.lines.length : 0;
    const ready = this.children.filter((k) => k.settled && !this.held(k)).length - inBatch;
    const out = this.children.length - ready - inBatch;
    const sent = b?.status === "recorded" ? inBatch : 0;
    return ok({
      board: {
        country: "LK",
        admin,
        orgs: this.active
          ? [
              {
                org_id: ORG,
                org: this.org,
                fee_policy: "wamy_bears",
                start_month: MONTH,
                can_prepare: who === "entry",
                can_import: admin || who === "entry",
              },
            ]
          : [],
        batches: b ? [this.summary()] : [],
        coverage: this.active
          ? [
              {
                org_id: ORG,
                currency: "USD",
                sent,
                open: inBatch - sent,
                ready,
                out,
                sums: {
                  sent: sent * 50,
                  open: (inBatch - sent) * 50,
                  ready: ready * 50,
                  out: out * 50,
                },
                ...(admin && out ? { out_by_code: this.whyOut() } : {}),
              },
            ]
          : [],
        no_setting: admin ? 0 : null,
      },
      setup: admin
        ? {
            officer: this.officer,
            settings: this.settings.map((s) => ({ country: "LK", status: s.status })),
          }
        : { officer: null, settings: null },
    });
  }

  held(kid) {
    return kid.hold !== undefined;
  }

  whyOut() {
    const review = this.children.filter((k) => k.hold).length;
    const not_settled = this.children.filter((k) => !k.settled && !k.hold).length;
    return { ...(review ? { review } : {}), ...(not_settled ? { not_settled } : {}) };
  }

  summary() {
    const b = this.batch;
    const rows = b.lines.map((l) => l.row).filter(Boolean);
    return {
      id: BATCH,
      batch_no: "TB-000042",
      org_id: ORG,
      org: this.org,
      currency: "USD",
      month: MONTH,
      status: b.status,
      total: this.total(),
      lines: b.lines.length,
      waiting: rows.filter((r) => r.status === "transferred").length,
      waiting_family: rows.filter((r) => r.status === "waiting_family" && !r.handed_on).length,
      delivered: rows.filter((r) => r.status === "delivered").length,
      transferred_on: b.transferred_on,
      days: b.transferred_on ? 0 : null,
      received: b.received_on !== null,
      closed: b.closed,
      returned: rows.filter((r) => r.status === "returned").length,
      arrived_short: b.received_currency === "USD" && b.received_amount < this.total(),
      back: ["return", "shortfall"].flatMap((kind) => {
        const done = this.returns.filter((r) => r.kind === kind && r.state === "confirmed");
        return done.length
          ? [{ kind, currency: done[0].currency, sum: done.reduce((a, r) => a + r.amount, 0) }]
          : [];
      }),
    };
  }

  total() {
    return this.batch.lines.length * 50;
  }

  prepare(who) {
    if (who !== "entry") return no("not_named");
    const ready = this.children.filter((k) => k.settled && !this.held(k));
    if (!ready.length) return no("nothing_ready");
    this.batch = {
      status: "draft",
      steps: [["prepared", who]],
      hash: `h${this.calls.length}`,
      changed: 0,
      transferred_on: null,
      bank_ref: null,
      received_on: null,
      received_amount: null,
      received_currency: null,
      accepted: null,
      not_sent: null,
      first: null,
      closed: false,
      lines: ready.map((k, i) => ({ id: uuid("11", k.n), line_no: i + 1, kid: k, row: null })),
    };
    return ok({
      batch: BATCH,
      batch_no: "TB-000042",
      lines: ready.length,
      total: this.total(),
    });
  }

  /** كما تحكم `transfer_waits`: لِمَ ينتظر ما وصل مديراً يقبله، أو لا ينتظر. */
  waits() {
    const b = this.batch;
    if (!b.received_on || b.accepted) return null;
    if (b.why) return b.why;
    if (b.received_currency === "USD") return b.received_amount < this.total() ? "short" : null;
    return Math.abs(b.received_amount / (this.total() * FX) - 1) <= 0.03 ? null : "rate";
  }

  /** كما تحكم `transfer_received_state`. */
  arrived() {
    const b = this.batch;
    if (!b.received_on) return null;
    if (b.accepted) return "accepted";
    if (!this.waits()) return "ok";
    return b.received_currency === "USD" ? "short" : "unverified";
  }

  note(action, who, more = {}) {
    this.log.push({
      id: this.log.length + 1,
      at: `${TODAY}T09:00:00Z`,
      action,
      who: signed(who),
      line_no: null,
      reason: null,
      problem: null,
      amount: null,
      currency: null,
      on: null,
      bank_ref: null,
      for: null,
      ...more,
    });
  }

  /** كما تحسبها `transfer_batch_shares`: من أخذ أكثر من نصيبه يُحسب له ما أخذ، ويُقسم الباقي على غيره. */
  shares(state = this.arrived()) {
    const b = this.batch;
    const out = new Map();
    if (!b.received_on) return out;
    const unit = b.received_currency === "USD" ? 0.01 : 1;
    const cut = (n) => cents(Math.floor(n / unit + 1e-6) * unit);
    const rows = b.lines.map((l) => ({ row: l.row, gone: this.gone_(l.row) }));
    const total = this.total();
    const all = state === "short" ? total : b.received_amount;
    const over = new Set();
    let mine = cut((all * 50) / total);
    const first = mine;
    for (let left = all, sent = total; ["ok", "accepted"].includes(state) && sent > 0;) {
      const rest = rows.filter((x) => !over.has(x));
      mine = cut((left * 50) / sent);
      const more = rest.filter((x) => x.gone > mine);
      if (!more.length || cents(sum(rest.map((x) => Math.max(mine, x.gone)))) <= left) break;
      for (const x of more) over.add(x);
      left = all - sum([...over].map((x) => x.gone));
      sent = total - over.size * 50;
    }
    for (const x of rows)
      out.set(x.row, {
        due: over.has(x) ? Math.min(x.gone, b.received_currency === "USD" ? 50 : first) : mine,
        first,
        gone: x.gone,
        took: over.has(x),
      });
    return out;
  }

  /** ما خرج من مال صفٍّ: ما سُلّم له، ولو رُدّ إيصالُه، أو ما عاد منه. */
  gone_(row) {
    return row.refused_sum ?? row.handed_amount ?? this.backOf(row, "return");
  }

  backOf(row, kind) {
    return sum(
      this.returns
        .filter((r) => r.row === row.id && r.state === "confirmed" && (!kind || r.kind === kind))
        .map((r) => r.amount),
    );
  }

  used(except) {
    const rows = this.batch.lines.map((l) => l.row).filter((r) => r && r !== except);
    return cents(
      sum(rows.map((r) => r.refused_sum ?? r.handed_amount ?? 0)) +
        sum(this.returns.filter((r) => r.state !== "refused").map((r) => r.amount)),
    );
  }

  /** حالُ كلّ صفّ ومبلغُ خطوته، وحسابُ التحويل، كما تقولهما `transfer_rows`. */
  account() {
    const b = this.batch;
    const waits = this.waits();
    const shares = this.shares();
    const lines = b.lines.filter((l) => l.row);
    const rows = lines.map((l) => l.row);
    const due = (r) => shares.get(r)?.due ?? null;
    const gone = (r) => r.refused_sum ?? r.handed_amount ?? 0;
    const back = sum(this.returns.filter((r) => r.state === "confirmed").map((r) => r.amount));
    const at = b.received_on ? cents(b.received_amount - sum(rows.map(gone)) - back) : null;
    const free = b.received_on ? cents(b.received_amount - this.used()) : 0;
    const rest = new Map(
      lines.map(({ row: r, released }) => [
        r,
        r.status === "returned"
          ? released
            ? 0
            : cents((due(r) ?? 50) - this.backOf(r))
          : cents((due(r) ?? 0) - gone(r) - this.backOf(r)),
      ]),
    );
    const plus = (list) => sum(list.map((r) => Math.max(rest.get(r), 0)));
    const waiting = plus(
      rows.filter(
        (r) =>
          r.refused_sum == null &&
          ((r.status === "waiting_family" && r.handed_on === null) ||
            (r.status === "delivered" && r.rest === "waiting")),
      ),
    );
    const kept = plus(
      rows.filter((r) => ["transferred", "waiting_family"].includes(r.status) || r.rest),
    );
    const claims = sum(rows.map((r) => Math.max(due(r) ?? 0, this.gone_(r))));
    const leftover = b.received_on
      ? Math.max(cents(at - kept - Math.max(b.received_amount - claims, 0)), 0)
      : 0;
    const facts = new Map(
      rows.map((r) => {
        const there = rest.get(r) > 0 ? Math.max(Math.min(rest.get(r), at ?? 0), 0) : 0;
        const gap =
          rest.get(r) > 0 ? Math.min(rest.get(r), cents((at ?? 0) - waiting), leftover) : 0;
        const step = this.stepOf(r, { due: due(r), rest: rest.get(r), there, gap, waits });
        const here = Math.max(Math.min(there, free), 0);
        const ask = {
          arrive: 50,
          hand: here,
          photo: cents((r.refused_sum ?? 0) - (r.handed_amount ?? 0)),
          check: r.handed_amount,
          gap: r.status === "returned" ? gap : there,
          accept: r.handed_on === null && r.status !== "returned" ? there : null,
          done: null,
        }[step];
        return [
          r,
          { step, ask: ask === undefined ? there : ask, due: due(r), rest: rest.get(r), here },
        ];
      }),
    );
    const steps = rows.map((r) => [facts.get(r).step, r.status]);
    const gaps = steps.filter(([s, of]) => s === "gap" && of === "returned").length;
    const open_rows = steps.filter(([s]) => !["done", "waits"].includes(s)).length - gaps;
    return {
      facts,
      gaps,
      money: {
        leftover,
        remainder:
          open_rows === 0 && b.received_on ? cents(Math.max(at - waiting, 0) - leftover) : 0,
        undistributed: at,
        waiting,
        open_rows,
        before_gap: 0,
        back:
          open_rows === 0 &&
          leftover > 0 &&
          !waits &&
          !this.returns.some((r) => r.state === "proposed")
            ? { amount: leftover, currency: b.received_currency }
            : null,
      },
    };
  }

  /** خطوةُ صفّ: من عليه أن يعمل شيئاً فيه الآن. */
  stepOf(r, { due, rest, there, gap, waits }) {
    if (r.status === "returned") return rest > 0 && waits ? "accept" : gap > 0 ? "gap" : "done";
    if (!this.batch.received_on) return "arrive";
    if (r.refused_sum != null) return "photo";
    if (r.status === "delivered") {
      if (!r.rest) return !waits && there > 0 ? "hand" : "done";
      if (waits) return r.rest === "waiting" ? "waits" : "accept";
      if (there <= 0) return "done";
      if (r.rest === "waiting") return "waits";
      return r.problem === "child_left" ? "left" : this.backOf(r) > 0 ? "gap" : "absent";
    }
    if (r.handed_on !== null) {
      if (waits) return "accept";
      const short = r.handed_amount < Math.min(due, r.handed_due ?? due);
      return !r.rest && short && there > 0 ? "hand" : "check";
    }
    if (due === 0) return waits ? "accept" : "empty";
    if (r.status === "waiting_family") return "waits";
    if (r.problem) return r.problem === "child_left" ? "left" : "absent";
    return waits ? "accept" : "hand";
  }

  /** ما في الصفّ على الشاشة، للإدارة وللجهة. */
  rowFacts(row, { facts } = this.account()) {
    const { step, ask, due, rest, here } = facts.get(row);
    const handed = row.handed_on !== null;
    return {
      due,
      step: row.return_pending ? "decide" : step,
      ask,
      ask_currency: this.batch.received_currency ?? "USD",
      short: step === "hand" && handed && row.status !== "delivered",
      more:
        handed && row.refused_sum == null && !row.return_pending && !this.waits() && here > 0
          ? here
          : null,
      rest: row.rest ?? null,
      came: row.status === "returned" ? cents((due ?? 50) - rest) : null,
    };
  }

  /** والجهة لا ترى نصيباً حتى يُقبل ما وصل، إلا مبلغَ الصورة المطلوبة منها. */
  orgFacts(row) {
    const { due, step, ask, short, more, rest } = this.rowFacts(row);
    const waits = this.waits();
    return {
      due: waits ? null : due,
      step,
      ask: waits && step !== "photo" ? null : ask,
      short,
      more,
      rest,
    };
  }

  /** حساب التحويل كما تحسبه `transfer_batch_balance`. */
  balance() {
    return this.account().money;
  }

  /** ما يراه من يقبل: لِمَ يُسأل، وكم كان المكتوب، ومن أخذ أكثر من نصيبه. */
  asks() {
    const why = this.waits();
    if (!why) return null;
    const rows = [...this.shares("accepted").entries()];
    const no = (row) => this.batch.lines.find((l) => l.row === row).line_no;
    return {
      why,
      before: this.batch.before ?? null,
      over: rows
        .filter(([, x]) => x.gone > x.first)
        .map(([row, x]) => ({ line_no: no(row), handed: x.gone, share: x.first })),
      less: rows.filter(([, x]) => !x.took && x.due > 0 && x.due < x.first).length,
      empty: rows.filter(([, x]) => x.due === 0 && x.gone === 0).length,
      view: `${why} ${this.batch.received_amount}`,
    };
  }

  screen(who) {
    const b = this.batch;
    if (!b) return no("not_found");
    const admin = PEOPLE[who].role === "admin";
    const is = (s) => b.status === s;
    const why = (step) => {
      const need = {
        submit: "entry",
        authorise: "approver",
        record: "approver",
        confirm: "confirmer",
      };
      const at = {
        submit: "draft",
        authorise: "submitted",
        record: "authorised",
        confirm: "recorded",
      };
      if (step === "record" && is("submitted") && b.first === who && b.not_sent) return null;
      if (!is(at[step])) return "bad_state";
      if (step === "record" && this.gone)
        return who === "second" ? null : who === "approver" ? "not_authorised" : "other_approver";
      return need[step] === who ? null : "not_named";
    };
    const arrived = this.arrived();
    const far = b.received_on !== null && b.received_currency !== "USD";
    const said = (x) =>
      x && admin
        ? {
            at: `${TODAY}T10:00:00Z`,
            mine: x.by === who,
            who: signed(x.by),
            reason: x.reason,
          }
        : null;
    const waits = b.lines.some((l) => l.row?.status === "waiting_family");
    return ok({
      batch: {
        id: BATCH,
        batch_no: "TB-000042",
        country: "LK",
        org_id: ORG,
        org: this.org,
        currency: "USD",
        month: MONTH,
        status: b.status,
        total: this.total(),
        fee_total: b.lines.length * 1.5,
        fee_policy: "wamy_bears",
        hash: b.hash,
        transferred_on: b.transferred_on,
        received_on: b.received_on,
        received_amount: b.received_amount,
        received_currency: b.received_currency,
        received_state: arrived,
        received_rate: far ? b.received_amount / this.total() : null,
        platform_rate: far ? FX : null,
        platform_rate_on: far ? TODAY : null,
        rate_doubt: arrived === "unverified" ? "far" : null,
        rate_tolerance: 0.03,
        closed_at: b.closed ? `${TODAY}T12:00:00Z` : null,
        ...(admin ? { bank_account_ref: "Rahma ****4821", bank_ref: b.bank_ref } : {}),
      },
      lines: b.lines.map((l) => ({
        id: l.id,
        line_no: l.line_no,
        child: l.kid.name,
        month: MONTH,
        paid: 50,
        refunded: 0,
        fee: 1.5,
        sent: 50,
        resent: false,
        row: l.row && { ...l.row, ...this.rowFacts(l.row) },
      })),
      asks: this.asks(),
      parts: Object.fromEntries(
        b.lines.filter((l) => l.row?.parts.length).map((l) => [l.row.id, l.row.parts]),
      ),
      excluded: this.children
        .filter((k) => !b.lines.some((l) => l.kid === k))
        .map((k) => ({
          child: k.name,
          month: MONTH,
          ...(admin
            ? {
                paid: 50,
                refunded: 0,
                code: k.hold ? "review" : "not_settled",
                note: k.hold ?? null,
              }
            : {}),
        })),
      account: this.balance(),
      returns: this.returns.map((r) => ({ ...r, mine: r.by === who, ready: this.ready(r) })),
      ready_left_out: 0,
      changed: b.changed,
      corrections: [],
      can: {
        prepare: is("draft") && who === "entry",
        submit: is("draft") && who === "entry",
        cancel: is("draft") && who === "entry",
        return: is("submitted") && who === "approver",
        authorise: is("submitted") && who === "approver",
        record: why("record") === null,
        record_reason: is("authorised") && this.gone && who === "second",
        not_sent: is("authorised") && who === "second",
        propose_return: is("recorded") && (!b.closed || waits) && who === "approver",
        accept_received: ["short", "unverified"].includes(arrived) && who === "second",
        confirm: is("recorded") && who === "confirmer",
      },
      steps: b.steps.map(([step, by], i) => ({
        step,
        at: `${TODAY}T0${i + 5}:00:00Z`,
        mine: by === who,
        ...(admin && step !== "received" ? { who: signed(by) } : {}),
      })),
      why: Object.fromEntries(["submit", "authorise", "record", "confirm"].map((s) => [s, why(s)])),
      named: admin
        ? {
            prepare: [signed("entry")],
            approve: [signed("approver")],
            confirm: [signed("confirmer")],
          }
        : null,
      expected: is("recorded") ? this.total() : null,
      not_sent: is("submitted") || is("authorised") ? said(b.not_sent) : null,
      accepted: said(b.accepted),
      ...(admin && far ? { rate_by: signed("second") } : {}),
      refs: Object.fromEntries(
        b.lines.map((l) => [
          l.id,
          {
            code: `LK-${1040 + l.kid.n}`,
            seen: l.row?.seen === who,
            ...(admin
              ? {
                  orphan: uuid("22", l.kid.n),
                  payment: uuid("33", l.kid.n),
                  guest: null,
                  ...(l.row?.by ? { confirmed_by: signed(l.row.by) } : {}),
                }
              : {}),
          },
        ]),
      ),
    });
  }

  turns(who) {
    const b = this.batch;
    if (!b || (b.closed && !this.returns.some((r) => r.state === "proposed"))) return ok([]);
    const far = b.status === "recorded" && this.waits() !== null;
    const recorded = b.status === "recorded";
    const steps = recorded ? b.lines.map((l) => this.rowFacts(l.row).step) : [];
    const has = (...of) => steps.some((x) => of.includes(x));
    const count =
      steps.filter((x) => x === "check" || x === "absent").length +
      this.returns.filter((r) => r.state === "proposed" && r.by !== who && this.ready(r)).length;
    const pending = this.returns.some((r) => r.state === "proposed");
    const last =
      recorded &&
      (has("gap") || this.balance().leftover > 0) &&
      !has("arrive", "accept", "hand", "photo", "check", "absent");
    const at = {
      draft: { entry: "submit" },
      submitted: { approver: b.first === "approver" && b.not_sent ? "recheck" : "authorise" },
      authorised: this.gone ? { second: "record" } : { approver: "record" },
      recorded: {
        ...(count > 0 ? { confirmer: "confirm" } : {}),
        ...(far ? { second: "accept" } : {}),
        ...(!pending && !far && count === 0 && (has("left", "empty") || last)
          ? { approver: "gap" }
          : {}),
      },
    };
    const turn = at[b.status]?.[who] ?? null;
    if (!turn) return ok([]);
    return ok([
      {
        id: BATCH,
        batch_no: "TB-000042",
        country: "LK",
        org: this.org,
        currency: "USD",
        month: MONTH,
        total: this.total(),
        turn,
        count,
      },
    ]);
  }

  row(id) {
    return this.batch?.lines.find((l) => l.row?.id === id)?.row;
  }

  /** آخر تسليمٍ لم يثبت: يعود الصفّ إلى ما كان قبله. */
  undo(r) {
    const p = r.parts.pop();
    Object.assign(r, {
      status: p?.confirmed ? "delivered" : r.status,
      handed_on: p?.handed_on ?? null,
      handed_amount: p ? cents(p.amount + sum(r.parts.map((x) => x.amount))) : null,
      handed_currency: p?.currency ?? null,
      handed_due: null,
      slip: p !== undefined,
    });
  }

  closeCheck() {
    const b = this.batch;
    const { money: m, gaps, facts } = this.account();
    b.closed =
      m.open_rows === 0 &&
      gaps === 0 &&
      m.leftover === 0 &&
      ["ok", "accepted"].includes(this.arrived());
    for (const l of b.lines)
      if (l.row.status === "returned" && (b.closed || facts.get(l.row).rest <= 0))
        l.released = true;
    return b.closed;
  }

  /** أيُقبل قرارُ هذا العائد الآن (`transfer_return_ready`)؟ */
  ready(r) {
    const state = this.arrived() ?? "ok";
    return state !== "unverified" && (r.kind === "return" || state !== "short");
  }

  /** يجيب دالّةً لشخص. `undefined` تعني: ليست من دوالّ التحويل. */
  answer(fn, who, d) {
    this.calls.push([fn, who, d]);
    const planted = this.refuse[fn];
    if (planted) {
      delete this.refuse[fn];
      return planted;
    }
    const b = this.batch;
    const settle = (step) => {
      b.steps.push([step, who]);
      const as = { submitted: "submit", authorised: "authorise", recorded: "record" }[step];
      this.note(as ?? step, who);
    };
    switch (fn) {
      case "getFocusCountries":
        return ["LK", "PK", "TH", "SD", "SN"];
      case "getTransferTurns":
        return this.turns(who);
      case "getTransferBoard":
        return this.board(who);
      case "getTransferBatch":
        return this.screen(who);
      case "prepareTransfer":
        return this.prepare(who);
      case "submitTransfer":
        if (b.changed) return no("line_changed", { count: b.changed });
        b.status = "submitted";
        settle("submitted");
        return ok({ ok: true });
      case "authoriseTransfer":
        if (d.hash !== b.hash) return no("stale_view");
        b.status = "authorised";
        b.first ??= who;
        settle("authorised");
        return ok({ ok: true });
      case "recordTransfer":
        if (d.bankRef.length < 3) return no("bad_bank_ref");
        if (Number(d.amount) !== this.total())
          return no("amount_mismatch", {
            bank_amount: Number(d.amount),
            total: this.total(),
            currency: "USD",
          });
        if (this.gone && (d.reason ?? "").trim().length < 5) return no("reason_required");
        if (b.status === "submitted") settle("authorised"); // قيل إنه لم يُرسل، وكان قد خرج
        b.status = "recorded";
        b.transferred_on = d.on;
        b.bank_ref = d.bankRef;
        settle("recorded");
        for (const l of b.lines)
          l.row = {
            id: uuid("44", l.kid.n),
            status: "transferred",
            handed_on: null,
            handed_amount: null,
            handed_currency: null,
            handed_due: null,
            refused_sum: null,
            parts: [],
            problem: null,
            waiting_reason: null,
            slip: false,
            returned_on: null,
            return_pending: false,
          };
        return ok({ ok: true });
      case "stepTransferBack":
        if (d.reason.length < (d.to === "not_sent" ? 10 : 5)) return no("reason_required");
        b.status = d.to === "return" ? "draft" : d.to === "cancel" ? "cancelled" : "submitted";
        b.steps = b.steps.slice(0, d.to === "not_sent" ? 2 : 1);
        b.not_sent = d.to === "not_sent" ? { by: who, reason: d.reason } : null;
        return ok({ ok: true });
      case "importSettlement": {
        const [head = "", ...rows] = d.csv.trim().split(/\r?\n/);
        if (head !== "payment_ref,currency,gross,fee,net,settled_on,payout_ref")
          return no("bad_columns");
        const out = rows.map((r, i) => {
          const ref = r.split(",")[0];
          const kid = this.children[i];
          const code = ref.startsWith("x")
            ? "gross_mismatch"
            : kid?.settled
              ? "duplicate"
              : "created";
          if (code === "created" && !d.dry && kid) kid.settled = true;
          return { row: i + 1, ref, code };
        });
        return ok({
          dry: d.dry,
          created: out.filter((r) => r.code === "created").length,
          rows: out,
        });
      }
      case "getTransferSettings":
        return ok({
          officer: this.officer,
          settings: this.settings.map(({ by, decider: _, ...s }) => ({ ...s, mine: by === who })),
          orgs: [{ id: ORG, name: this.org, country: "LK" }],
          people: ["entry", "approver", "second", "confirmer"].map((n) => ({
            id: personId(n),
            email: masked(n),
            factor: n !== "second",
            role: PEOPLE[n].role,
            country: PEOPLE[n].role === "admin" ? null : "LK",
          })),
          names: Object.fromEntries(
            ["entry", "approver", "second", "confirmer"].map((n) => [personId(n), fullName(n)]),
          ),
          proposers: Object.fromEntries(this.settings.map((s) => [s.id, fullName(s.by)])),
          deciders: Object.fromEntries(
            this.settings.filter((s) => s.decider).map((s) => [s.id, signed(s.decider)]),
          ),
        });
      case "proposeTransferSetting":
        if (d.reason.length < 10) return no("reason_required");
        if (!d.preparers.length || !d.approvers.length || !d.confirmers.length)
          return no("bad_people");
        this.addSetting("proposed", d);
        return ok({ ok: true, id: "x" });
      case "decideTransferSetting": {
        if (d.reason.length < 10) return no("reason_required");
        if (d.activate && !d.known) return no("people_unknown");
        const s = this.settings.find((x) => x.id === d.id);
        s.decider = who;
        s.decided_at = `${TODAY}T09:00:00Z`;
        s.status = d.activate ? "active" : "refused";
        s.decide_reason = d.reason;
        return ok({ ok: true });
      }
      case "setTransferHold": {
        if (d.note.length < 5) return no("note_required");
        const line = b?.lines.find((l) => uuid("22", l.kid.n) === d.id);
        if (line) {
          line.kid.hold = d.note;
          if (b.status === "draft" || b.status === "submitted") b.changed += 1;
        }
        return ok({ ok: true, id: "h", already_sent: 0 });
      }
      case "getTransferHolds":
        return ok({ officer: false, items: [], codes: {} });
      case "getOrgTransfers":
        return ok({
          batches:
            b?.status === "recorded"
              ? [
                  {
                    id: BATCH,
                    batch_no: "TB-000042",
                    month: MONTH,
                    transferred_on: b.transferred_on,
                    total: this.total(),
                    currency: "USD",
                    received_on: b.received_on,
                    received_amount: b.received_amount,
                    received_currency: b.received_currency,
                    expected: this.total(),
                    waits: this.waits(),
                    left: b.received_on ? cents(b.received_amount - this.used()) : null,
                    undistributed: this.balance().undistributed,
                    leftover: this.balance().leftover,
                    closed: b.closed,
                    rows: b.lines.map((l) => ({
                      id: l.row.id,
                      line_no: l.line_no,
                      child: l.kid.name,
                      month: MONTH,
                      amount: 50,
                      ...this.orgFacts(l.row),
                      parts: l.row.parts.map(({ handed_on, amount, confirmed }) => ({
                        handed_on,
                        amount,
                        confirmed,
                      })),
                      status: l.row.status,
                      handed_on: l.row.handed_on,
                      handed_amount: l.row.handed_amount,
                      handed_currency: l.row.handed_currency,
                      slip: l.row.slip,
                      slip_refused: l.row.slip_refused ?? null,
                      problem: l.row.problem,
                      return_pending: l.row.return_pending,
                    })),
                    not_in: this.children
                      .filter((k) => !b.lines.some((l) => l.kid === k))
                      .map((k) => k.name),
                  },
                ]
              : [],
          codes: Object.fromEntries(
            (b?.lines ?? []).filter((l) => l.row).map((l) => [l.row.id, `LK-${1040 + l.kid.n}`]),
          ),
        });
      case "recordOrgReceived": {
        const amount = Number(d.amount);
        const used = this.used();
        if (b.closed) return no("batch_closed");
        if (d.currency === "USD" && amount > this.total())
          return no("bad_amount", { most: this.total(), currency: "USD" });
        if (used > 0 && d.currency !== b.received_currency)
          return no("locked", { currency: b.received_currency });
        if (amount < used) return no("below_handed", { least: used, currency: d.currency });
        b.why = d.currency === b.received_currency && amount < b.received_amount ? "lowered" : null;
        b.before = d.currency === b.received_currency ? b.received_amount : null;
        b.received_on = d.on;
        b.received_amount = amount;
        b.received_currency = d.currency;
        b.accepted = null;
        if (!b.steps.some(([s]) => s === "received")) settle("received");
        this.closeCheck();
        return ok({ ok: true, waits: this.waits() });
      }
      case "recordOrgLate": {
        const most = b.received_currency === "USD" ? this.total() - b.received_amount : Infinity;
        if (!b.closed) return no("bad_state");
        if (Number(d.amount) > most)
          return no("bad_amount", { most: cents(most), currency: b.received_currency });
        b.before = b.received_amount;
        b.received_amount = cents(b.received_amount + Number(d.amount));
        b.why = "late";
        b.accepted = null;
        this.note("received_late", who, { amount: Number(d.amount), currency: "USD", on: d.on });
        this.closeCheck();
        return ok({ ok: true, waits: "late" });
      }
      case "acceptTransferReceived":
        if (!this.waits()) return no("bad_state");
        // كما في القاعدة، وأشدّ: قرارٌ على مبلغٍ يحمل ما كان على الشاشة دائماً.
        if (d.view !== this.asks().view) return no("stale_view");
        if (d.reason.length < 5) return no("reason_required");
        b.accepted = { by: who, reason: d.reason };
        return ok({ ok: true, closed: this.closeCheck() });
      case "createSlipUpload": {
        const path = `${d.row}/slip-${this.uploads.size + 1}.jpg`;
        this.uploads.set(path, false);
        return ok({ path, signedUrl: UPLOAD + path });
      }
      case "markHandover": {
        const r = this.row(d.row);
        // سُلّم لها بعضُ نصيبها وتعذّر الباقي: يبقى ما سُلّم كما هو.
        if (d.problem && d.rest) {
          if (!(this.rowFacts(r).more > 0)) return no("bad_state");
          Object.assign(r, { problem: d.problem, rest: "stuck" });
          return ok({ ok: true, problem: d.problem });
        }
        if (d.problem) {
          Object.assign(r, {
            problem: d.problem,
            handed_on: null,
            handed_amount: null,
            slip: false,
          });
          return ok({ ok: true, problem: d.problem });
        }
        if (d.currency !== b.received_currency)
          return no("bad_currency", { currency: b.received_currency });
        const amount = Number(d.amount);
        const kept = d.again ? r.handed_amount : sum(r.parts.map((p) => p.amount));
        const left = cents(b.received_amount - this.used(r) - kept);
        if (amount > left) return no("over_received", { left, currency: b.received_currency });
        if (!this.uploads.get(d.path)) return no("slip_missing");
        const known = !this.waits();
        const due = this.rowFacts(r).due;
        // نصيبُه وما لا صاحب له: ما زاد على ذلك أُخذ من نصيب غيره (`transfer_row_room`).
        const owed = [...this.shares().values()].map((x) => Math.max(x.due, x.gone));
        const over =
          known && kept + amount > due + Math.max(b.received_amount - sum(owed), 0) + 1e-9;
        if (d.again)
          r.parts.push({
            id: uuid("77", this.uploads.size),
            handed_on: r.handed_on,
            amount: cents(r.handed_amount - sum(r.parts.map((p) => p.amount))),
            currency: r.handed_currency,
            confirmed: r.status === "delivered",
          });
        this.note("handover", who, { amount, currency: d.currency });
        Object.assign(r, {
          status: r.status === "delivered" ? "transferred" : r.status,
          handed_on: d.on,
          handed_amount: cents(kept + amount),
          handed_currency: d.currency,
          handed_due: known ? due : null,
          refused_sum: null,
          problem: null,
          rest: null,
          slip: true,
          slip_refused: null,
          seen: null,
        });
        if (over) Object.assign(b, { why: "over", accepted: null });
        this.closeCheck();
        return ok({ ok: true, short: this.rowFacts(r).short, waits: this.waits() });
      }
      case "withdrawHandover": {
        const r = this.row(d.row);
        if (r.refused_sum != null) Object.assign(r, { refused_sum: null, slip_refused: null });
        else this.undo(r);
        if (b.why === "over" && ![...this.shares("accepted").values()].some((x) => x.took))
          b.why = null;
        this.note("handover_withdrawn", who);
        this.closeCheck();
        return ok({ ok: true });
      }
      case "openTransferSlip":
        this.row(d.row).seen = who;
        this.note("slip_open", who);
        return ok({ url: SLIP, pdf: false });
      case "refuseTransferSlip": {
        const r = this.row(d.row);
        if (r.seen !== who) return no("slip_not_opened");
        if (d.reason.length < 5) return no("reason_required");
        this.note("slip_refuse", who, { reason: d.reason });
        const gone = r.handed_amount;
        this.undo(r);
        Object.assign(r, { slip_refused: d.reason, refused_sum: gone });
        return ok({ ok: true });
      }
      case "getTransferLog":
        return PEOPLE[who].role === "admin" ? ok(this.log) : no("not_authorised");
      case "exportTransfers":
        return ok({ csv: "batch_no,line\r\nTB-000042,1\r\n", count: b?.lines.length ?? 0 });
      case "confirmTransferDelivery":
        if (d.seen?.amount !== this.row(d.row).handed_amount) return no("stale_view");
        if (d.seen.on !== this.row(d.row).handed_on) return no("stale_view");
        if (this.waits()) return no("received_unverified");
        if (this.rowFacts(this.row(d.row)).short) return no("short_handover");
        if (this.row(d.row).seen !== who) return no("slip_not_opened");
        this.row(d.row).status = "delivered";
        this.row(d.row).by = who;
        for (const p of this.row(d.row).parts) p.confirmed = true;
        this.note("confirm", who);
        return ok({ ok: true, status: "delivered", closed: this.closeCheck() });
      case "acceptFamilyWait":
        if (d.reason.length < 5) return no("reason_required");
        if (this.rowFacts(this.row(d.row)).step !== "absent") return no("bad_state");
        Object.assign(
          this.row(d.row),
          this.row(d.row).rest ? { rest: "waiting" } : { status: "waiting_family" },
          { waiting_reason: d.reason },
        );
        return ok({ ok: true, status: this.row(d.row).status, closed: this.closeCheck() });
      case "proposeTransferReturn": {
        if (d.bankRef.length < 3) return no("bad_bank_ref");
        if (d.reason.length < 5) return no("reason_required");
        const line = b.lines.find((l) => l.row.id === d.row);
        if (!line && d.seen !== this.balance().back?.amount) return no("stale_view");
        const facts = line && this.rowFacts(line.row);
        if (facts?.step === "photo") return no("handover_marked");
        if (facts && Number(d.amount) > facts.ask)
          return no("bad_amount", { most: facts.ask, currency: facts.ask_currency });
        if (line) line.row.return_pending = true;
        this.returns.push({
          id: uuid("66", this.returns.length + 1),
          kind: "return",
          line_no: line?.line_no ?? null,
          amount: line ? Number(d.amount) : d.seen,
          currency: b.received_currency ?? "USD",
          returned_on: d.on,
          bank_ref: d.bankRef,
          reason: d.reason,
          state: "proposed",
          by: who,
          row: d.row,
        });
        return ok({ ok: true, id: "r" });
      }
      case "proposeTransferShortfall": {
        if (d.reason.length < 5) return no("reason_required");
        const line = b.lines.find((l) => l.row.id === d.row);
        const amount = this.rowFacts(line.row).ask ?? 0;
        if (this.waits()) return no("received_unverified");
        if (!(amount > 0)) return no("nothing_left");
        if (d.seen !== amount) return no("stale_view");
        line.row.return_pending = true;
        this.returns.push({
          id: uuid("66", this.returns.length + 1),
          kind: "shortfall",
          line_no: line.line_no,
          amount,
          currency: b.received_currency,
          returned_on: TODAY,
          bank_ref: null,
          reason: d.reason,
          state: "proposed",
          by: who,
          row: d.row,
        });
        return ok({ ok: true, id: "r", amount, currency: b.received_currency });
      }
      case "decideTransferReturn": {
        if (d.reason.length < 5) return no("reason_required");
        const r = this.returns.find((x) => x.id === d.id);
        r.state = d.confirm ? "confirmed" : "refused";
        const row = this.row(r.row);
        if (row) {
          row.return_pending = false;
          // من أخذ بعض نصيبه يبقى مُسلَّماً بما أخذ، ولو عاد باقيه.
          if (d.confirm && !row.rest) row.status = "returned";
        }
        const closed = this.closeCheck();
        const released = b.lines.find((l) => l.row.id === r.row)?.released === true;
        return ok({ ok: true, state: r.state, closed, released: d.confirm && released });
      }
      default:
        return undefined;
    }
  }
}

/** ما تحتاجه الصفحات حول الشاشة، ولا يختبره هذا السكربت. */
function around(fn, who, world) {
  const { role } = PEOPLE[who];
  if (fn === "getAdminOverview") return { allowed: true, overview: overviewSample };
  if (fn === "getMyCountryAccess")
    return ok({
      admin: false,
      countries: role === "admin" ? [] : [{ code: "LK", name_ar: "سريلانكا", role }],
    });
  if (fn === "getMyOrgWorkspace")
    return {
      org: { id: ORG, name: world.org, city: "Colombo", region: null, status: "approved" },
      orphans: [],
    };
  if (fn === "getMyOrgKyc")
    return {
      org_id: ORG,
      status: "approved",
      kyc: { country_code: "LK" },
      documents: [],
      missing: [],
    };
  if (fn === "getOrgInbox") return { ok: true, messages: [] };
  return undefined;
}
const overviewSample = {
  money: { fees: 0, failed: 0, pending: 0, disputed: 0, collected: 0, disbursed: 0 },
  orphans: {
    total: 0,
    published: 0,
    monthly_gap: 0,
    monthly_need: 0,
    monthly_funded: 0,
    awaiting_review: 0,
    fully_sponsored: 0,
  },
  currency: "USD",
  sponsors: {
    total: 0,
    active: 0,
    with_active: 0,
    sponsorships: 0,
    awaiting_payment: 0,
    monthly_committed: 0,
  },
  orphan_rows: [],
  pending_orgs: [],
  sponsor_rows: [],
  organizations: { total: 0, pending: 0, approved: 0 },
  pending_orphans: [],
  money_by_currency: [],
  orphan_rows_total: 0,
  sponsor_rows_total: 0,
  orphans_by_currency: [],
  committed_by_currency: [],
};

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
};

/**
 * يفتح متصفّحاً لشخص: جلسةٌ مزروعة (aal2)، وخادمٌ يجيبه `world`، ولا طلبٌ يخرج من هذا الجهاز.
 * بوّابات الفريق تُرسم بالعربية للجميع اليوم (`_authenticated/route.tsx`)؛ فلمشي الإنجليزية يُرفع هذا
 * الغلاف في ناتج البناء نفسه، ويسقط الاختبار إن تغيّر شكله ولم يعد يُرفع.
 */
export async function openAs(browser, { base, names, world, who, lang, viewport }) {
  const phone = viewport.width < 768;
  const ctx = await browser.newContext({
    viewport,
    locale: lang,
    reducedMotion: "reduce",
    hasTouch: phone,
    isMobile: phone,
    deviceScaleFactor: phone ? 2 : 1,
  });
  await ctx.addCookies([{ name: "kh_lang", value: lang, url: base }]);
  const user = {
    id: personId(who),
    aud: "authenticated",
    role: "authenticated",
    email: PEOPLE[who].email,
    app_metadata: {},
    user_metadata: {},
  };
  const exp = Math.floor(Date.now() / 1000) + 36000;
  const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const token = `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: user.id, exp, aal: "aal2" })}.e2e`;
  await ctx.addInitScript(
    ([k, v]) => localStorage.setItem(k, v),
    [
      sessionStorageKey(HOST),
      JSON.stringify({
        access_token: token,
        refresh_token: "e2e",
        token_type: "bearer",
        expires_in: 36000,
        expires_at: exp,
        user,
      }),
    ],
  );
  await ctx.route(
    (u) => u.hostname !== "127.0.0.1",
    (r) => {
      const url = r.request().url();
      if (url.startsWith(UPLOAD)) {
        if (r.request().method() === "PUT")
          world.uploads.set(decodeURIComponent(url.slice(UPLOAD.length)), true);
        return r.fulfill({ status: 200, headers: CORS, body: "{}" });
      }
      if (url === SLIP)
        return r.fulfill({ contentType: "image/svg+xml", body: slipArt, headers: CORS });
      if (/auth\/v1\/user/.test(url)) return r.fulfill({ json: user, headers: CORS });
      if (/user_roles/.test(url))
        return r.fulfill({ json: [{ role: PEOPLE[who].role }], headers: CORS });
      return r.fulfill({ json: [], headers: CORS });
    },
  );
  await ctx.route("**/_serverFn/**", (r) => {
    const fn = names.get(new URL(r.request().url()).pathname.split("/").pop());
    const said = world.answer(fn, who, inputOf(r.request())) ?? around(fn, who, world);
    return said === undefined
      ? r.fulfill({ status: 500, body: "{}" })
      : r.fulfill({ json: { result: said, context: {} } });
  });
  if (lang === "en")
    await ctx.route(/\/assets\/route-[\w-]+\.js/, (r) => {
      const file = new URL(r.request().url()).pathname;
      const body = readFileSync(`.output/public${file}`, "utf8");
      const lifted = body
        .replace(/locale:([`"'])ar\1,children/, "locale:$1en$1,children")
        .replace(/dir:([`"'])rtl\1,lang:([`"'])ar\2/, "dir:$1ltr$1,lang:$2en$2");
      if (/pendingComponent|locale:/.test(body) && lifted === body)
        throw new Error("e2e-transfers: غلاف العربية في _authenticated تغيّر شكله");
      return r.fulfill({ contentType: "text/javascript", body: lifted });
    });
  return ctx;
}
