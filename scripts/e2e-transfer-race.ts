/**
 * تحويل الجهة الميدانية بين اتّصالين حقيقيّين (اختبارٌ فقط، لا بثّ).
 *
 *   DATABASE_URL=postgres://… npx tsx scripts/e2e-transfer-race.ts
 *
 * الاختبارات في SQL جلسةٌ واحدة، فلا ترى سباقاً. هنا يبدأ الثاني والأوّل لم يُثبَّت بعد: تجهيزان
 * معاً، وتخصيصٌ في سجلّ الدعم مع تفعيل الجهة وتجهيز شهرها، واعتمادٌ مع ردّ دفعة، وكشفان من
 * مزوّد الدفع للدفعة نفسها، وخصمٌ مع ردّه، وقرارُ الشهر مع خبر المزوّد عن الدفعة، وخروجُ الطفل مع
 * أوّل خصمٍ ومع قرار، وردٌّ مع تجهيز، وربطُ دعمٍ مع خبر دفعه، وكافلان أو ضيفٌ وكافلٌ على طفلٍ واحد،
 * وتعديلُ مبلغٍ مع فتح صفحة دفعه. كلٌّ ينتهي بنجاحٍ واحد
 * ورفضٍ واضح، أو بتصحيحٍ مسجَّل، بلا تجمّدٍ متبادل. يعمل على نسخةٍ من القاعدة ينشئها ويحذفها، لأنّ
 * الاتّصالين لا يريان إلا المثبَّت.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";

const url = process.env["DATABASE_URL"] ?? "postgres://postgres:postgres@localhost:5432/postgres";
const quiet = { max: 1, onnotice: () => {} } as const;
const at = (database: string) => {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
};
const source = decodeURIComponent(new URL(url).pathname.slice(1)) || "postgres";
const copy = `race_${randomBytes(4).toString("hex")}`;
// القاعدة المنسوخة لا يتّصل بها أحدٌ لحظة نسخها، فالأمر من قاعدةٍ غيرها.
const keeper = postgres(at("template1"), quiet);

type Tx = postgres.TransactionSql;
type Answer = { ok: boolean; code?: string } & Record<string, unknown>;

let passed = 0;
function check(cond: unknown, label: string, detail?: unknown) {
  if (!cond) throw new Error(`FAIL — ${label}: ${JSON.stringify(detail)}`);
  passed += 1;
  console.log(`  PASS — ${label}`);
}

async function main() {
  const setup = postgres(at(copy), quiet);
  const left = postgres(at(copy), quiet);
  const right = postgres(at(copy), quiet);
  const gate = postgres(at(copy), quiet);
  const fixture = (name: string) =>
    readFileSync(new URL(`../supabase/tests/fixtures/${name}`, import.meta.url), "utf8");
  try {
    await setup.unsafe(fixture("transfer-fixture.sql"));
    await setup.unsafe(fixture("transfer-world.sql"));
    await setup`select pg_temp.open_a()`;
    const people = new Map(
      (await setup`select name, id from tw_people`).map((r) => [r["name"], r["id"]]),
    );
    const [{ org, month, today } = {}] =
      await setup`select pg_temp.org_a() org, pg_temp.last_month()::text as month, public.transfer_today()::text today`;
    const [{ pid } = {}] = await right`select pg_backend_pid() pid`;
    const [{ pid: leftPid } = {}] = await left`select pg_backend_pid() pid`;
    const waits = async (backend: unknown, what: string) => {
      for (let i = 0; ; i += 1) {
        const [w] =
          await keeper`select 1 as waits from pg_stat_activity where pid = ${backend as number} and wait_event_type = 'Lock'`;
        if (w) return;
        if (i > 200) throw new Error(`FAIL — ${what}`);
        await new Promise((r) => setTimeout(r, 25));
      }
    };

    /** نداءٌ بصفة شخصٍ وجلسةٍ بعاملٍ ثانٍ، داخل معاملة. */
    const as = async (tx: Tx, name: string, fn: string, args: unknown[]): Promise<Answer> => {
      const claims = JSON.stringify({
        sub: people.get(name),
        role: "authenticated",
        aal: "aal2",
      });
      await tx`select set_config('request.jwt.claims', ${claims}, true)`;
      await tx.unsafe("set local role authenticated");
      const [x] = await tx.unsafe(
        `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(", ")}) as r`,
        args as postgres.ParameterOrJSON<never>[],
      );
      await tx.unsafe("reset role");
      return x!["r"] as Answer;
    };
    const prepare = (tx: Tx, name: string, cur: string) =>
      as(tx, name, "transfer_batch_prepare", ["LK", org, cur, month]);
    const allocate = (tx: Tx, guest: string, cur: string) =>
      as(tx, "finance", "admin_fund_allocation_record", [
        "guest_support",
        guest,
        "LK",
        null,
        null,
        null,
        "كولومبو",
        "other",
        "وصفٌ للاختبار",
        "25",
        cur,
        today,
      ]);
    /** لا إعداد فعّالاً للجهة: عندها فقط يُخصَّص شهرُ طفلها من سجلّ الدعم. */
    const retire = () =>
      setup`update public.transfer_settings set status = 'retired' where status = 'active'`;
    /** مديرٌ يقترح وآخر يفعّل، ثم يُجهَّز الشهر، في معاملةٍ واحدة. */
    const activateAndPrepare = async (tx: Tx, cur: string): Promise<Answer> => {
      const one = (n: string) => `{${people.get(n)}}`;
      const s = await as(tx, "proposer", "admin_transfer_setting_propose", [
        "LK",
        org,
        "wamy_bears",
        "مستفيد 7781",
        month,
        one("preparer"),
        one("approver"),
        one("confirmer"),
        35,
        "إعدادٌ لاختبار السباق",
      ]);
      const d = await as(tx, "decider", "admin_transfer_setting_decide", [
        s["id"],
        true,
        "راجعت الأسماء والحساب",
        true,
      ]);
      if (!d.ok) throw new Error(`لم يُفعَّل: ${JSON.stringify([s, d])}`);
      return prepare(tx, "preparer", cur);
    };
    const settle = (tx: Tx, invoice: string, payout: string) =>
      as(tx, "finance", "transfer_settlement_import", [
        [
          {
            payment_ref: invoice,
            currency: "TRY",
            gross: "40.00",
            fee: "1.00",
            net: "39.00",
            settled_on: today,
            payout_ref: payout,
          },
        ] as unknown,
        "a".repeat(64),
        false,
      ]);
    const refund = async (tx: Tx, payment: string): Promise<Answer> => {
      const [p] = await tx`select sponsorship_id, provider_payment_id, amount
                             from public.sponsorship_payments where id = ${payment}`;
      await tx.unsafe("set local role service_role");
      await tx`select public.mark_provider_payment(${p!["sponsorship_id"]}, 'fake', ${p!["provider_payment_id"]},
                 null, 'refunded', ${p!["amount"]}, ${`evt-${payment}`})`;
      await tx.unsafe("reset role");
      return { ok: true };
    };

    /** الأوّل ينجز ولا يُثبَّت حتى يُرى الثاني واقفاً على قفله، ثم يُثبَّت فيجيب الثاني. */
    const overlap = async (
      first: (tx: Tx) => Promise<Answer>,
      second: (tx: Tx) => Promise<Answer>,
    ): Promise<[Answer, Answer]> => {
      let other: Promise<Answer> | undefined;
      const mine = await left.begin(async (tx) => {
        const answer = await first(tx);
        other = right.begin(second) as Promise<Answer>;
        other.catch(() => {});
        await waits(pid, "الثاني لم ينتظر الأوّل: لا قفل مشتركاً بينهما");
        return answer;
      });
      return [mine as Answer, await other!];
    };
    /** معاً بلا ترتيب. */
    const together = (a: (tx: Tx) => Promise<Answer>, b: (tx: Tx) => Promise<Answer>) =>
      Promise.all([left.begin(a), right.begin(b)]) as Promise<[Answer, Answer]>;

    const paid = async (child: number, cur: string) => {
      const [x] = await setup`select pg_temp.tf_paid(pg_temp.child(${child}), 40, ${cur},
                                ${month!}::date + 4, null, 'fake') as id`;
      await setup`select pg_temp.settle(${x!["id"]}, 1)`;
      return x!["id"] as string;
    };
    const guest = async (child: number, cur: string) => {
      const [x] = await setup`select pg_temp.tf_claimed_guest(pg_temp.child(${child}), 25, ${cur},
                                ${month!}::date + 4, pg_temp.who('sponsor')) as id`;
      await setup`select pg_temp.settle(${x!["id"]}, 1)`;
      return x!["id"] as string;
    };
    /** مجهَّزٌ ومرسَل، ينتظر الاعتماد. */
    const submitted = async (cur: string) => {
      const p = await left.begin((tx) => prepare(tx, "preparer", cur));
      const s = await left.begin((tx) =>
        as(tx, "preparer", "transfer_batch_submit", [p["batch"], p["hash"]]),
      );
      if (!s.ok) throw new Error(`لم يُرسل: ${JSON.stringify([p, s])}`);
      return { batch: p["batch"] as string, hash: p["hash"] as string, total: p["total"] };
    };
    const authorise = (tx: Tx, b: { batch: string; hash: string }) =>
      as(tx, "approver", "transfer_batch_authorise", [b.batch, b.hash]);
    const record = (b: { batch: string; total: unknown }, ref: string) =>
      left.begin((tx) =>
        as(tx, "approver", "transfer_batch_record", [b.batch, ref, String(b.total), today]),
      );

    console.log("▸ تجهيزان معاً");
    /** تحويلٌ واحد للعملة، والدفعة في سطرٍ واحد منه. */
    const single = async (payment: string, cur: string) => {
      const [n] = await setup`
        select (select count(*)::int from public.transfer_batches where currency = ${cur} and status <> 'cancelled') as batches,
               (select count(*)::int from public.transfer_batch_lines where payment_id = ${payment}) as lines`;
      return n!["batches"] === 1 && n!["lines"] === 1;
    };
    const u1 = await paid(1, "USD");
    const [p1, p2] = await overlap(
      (tx) => prepare(tx, "preparer", "USD"),
      (tx) => prepare(tx, "preparer2", "USD"),
    );
    check(
      p1.ok && p2.ok && p1["batch"] === p2["batch"] && (await single(u1, "USD")),
      "مسوّدةٌ واحدة يفتحها الاثنان، والدفعة فيها مرّة",
      [p1, p2],
    );
    const send = async (tx: Tx, cur: string) => {
      const p = await prepare(tx, "preparer", cur);
      return p.ok ? as(tx, "preparer", "transfer_batch_submit", [p["batch"], p["hash"]]) : p;
    };
    const [s1, s2] = await overlap(
      (tx) => send(tx, "USD"),
      (tx) => prepare(tx, "preparer2", "USD"),
    );
    check(
      s1.ok && s2.code === "batch_open" && s2["batch"] === p1["batch"],
      "وإن أرسلها الأوّل رُدّ الثاني إليها",
      [s1, s2],
    );
    for (const cur of ["JPY", "INR", "QAR", "KWD"]) {
      const x = await paid(8, cur);
      const both = await together(
        (tx) => send(tx, cur),
        (tx) => prepare(tx, "preparer2", cur),
      );
      const fair = both[0].ok && (both[1].ok || both[1].code === "batch_open");
      if (!fair || !(await single(x, cur)))
        throw new Error(`FAIL — ${cur}: ${JSON.stringify(both)}`);
    }
    check(true, "أربع جولاتٍ بلا ترتيب: تحويلٌ واحد في كلّ جولة");

    console.log("▸ تخصيصٌ في سجلّ الدعم وتفعيلٌ وتجهيز");
    const g1 = await guest(2, "EUR");
    await retire();
    const [a1, q1] = await overlap(
      (tx) => allocate(tx, g1, "EUR"),
      (tx) => activateAndPrepare(tx, "EUR"),
    );
    check(a1.ok && q1.code === "nothing_ready", "ما خُصّص لا يدخل تحويلاً", [a1, q1]);
    const g2 = await guest(3, "GBP");
    const [q2, a2] = await overlap(
      (tx) => prepare(tx, "preparer", "GBP"),
      (tx) => allocate(tx, g2, "GBP"),
    );
    check(q2.ok && a2.code === "source_in_transfer", "وما في تحويلٍ لا يُخصَّص", [q2, a2]);
    for (const cur of ["CHF", "SEK", "NOK"]) {
      const g = await guest(4, cur);
      await retire();
      const [q, a] = await together(
        (tx) => activateAndPrepare(tx, cur),
        (tx) => allocate(tx, g, cur),
      );
      const fair = q.ok
        ? a.code === "source_in_transfer"
        : q.code === "nothing_ready" && a.ok === true;
      if (!fair) throw new Error(`FAIL — ${cur}: ${JSON.stringify([q, a])}`);
    }
    check(true, "ثلاث جولاتٍ بلا ترتيب: المال في سجلٍّ واحد");

    console.log("▸ كشفان من مزوّد الدفع للدفعة نفسها");
    const unsettled = async (child: number) => {
      const [x] = await setup`select pg_temp.tf_paid(pg_temp.child(${child}), 40, 'TRY',
                                ${month!}::date + 4, null, 'fake') as id`;
      const [p] =
        await setup`select invoice_no from public.sponsorship_payments where id = ${x!["id"]}`;
      return p!["invoice_no"] as string;
    };
    const row = (a: Answer) => (a["rows"] as { code: string }[])[0]!.code;
    const n1 = await unsettled(7);
    const [e1, e2] = await overlap(
      (tx) => settle(tx, n1, "PO-1"),
      (tx) => settle(tx, n1, "PO-1"),
    );
    check(row(e1) === "created" && row(e2) === "duplicate", "الكشف نفسه مرّتين: إثباتٌ واحد", [
      e1,
      e2,
    ]);
    const n2 = await unsettled(7);
    const [e3, e4] = await overlap(
      (tx) => settle(tx, n2, "PO-1"),
      (tx) => settle(tx, n2, "PO-2"),
    );
    check(
      row(e3) === "created" && row(e4) === "already_settled",
      "وكشفٌ مختلفٌ يُقال إنها مُثبتة",
      [e3, e4],
    );

    console.log("▸ اعتمادٌ وردّ دفعة");
    const r1 = await paid(5, "AUD");
    const b1 = await submitted("AUD");
    const [, late] = await overlap(
      (tx) => refund(tx, r1),
      (tx) => authorise(tx, b1),
    );
    check(late.code === "line_changed" && late["count"] === 1, "الردّ أوّلاً: لا اعتماد", late);

    const r2 = await paid(6, "CAD");
    const b2 = await submitted("CAD");
    const [signed] = await overlap(
      (tx) => authorise(tx, b2),
      (tx) => refund(tx, r2),
    );
    check(signed.ok, "الاعتماد أوّلاً: الردّ ينتظره ثم يمضي", signed);
    const sent = await record(b2, "RACE-CAD");
    check(sent.ok && sent["corrections"] === 1, "وتسجيل التحويل يحمل التصحيح", sent);

    for (const [i, cur] of ["NZD", "DKK", "SGD"].entries()) {
      const r = await paid(7, cur);
      const b = await submitted(cur);
      const [said] = await together(
        (tx) => authorise(tx, b),
        (tx) => refund(tx, r),
      );
      const [row] = await setup`select status from public.sponsorship_payments where id = ${r}`;
      const seen = said.ok
        ? (await record(b, `RACE-${i}`))["corrections"] === 1
        : said.code === "line_changed";
      if (row!["status"] !== "refunded" || !seen)
        throw new Error(`FAIL — ${cur}: ${JSON.stringify([said, row])}`);
    }
    check(true, "ثلاث جولاتٍ بلا ترتيب: لا ردٌّ يمرّ بلا أثر");

    console.log("▸ خصمٌ وردّه في لحظةٍ واحدة");
    const kept = await paid(8, "HKD");
    const [{ sid } = {}] =
      await setup`select sponsorship_id as sid from public.sponsorship_payments where id = ${kept}`;
    await setup.begin(async (tx) => {
      await tx.unsafe("set local session_replication_role = replica");
      await tx`update public.sponsorships set status = 'active' where id = ${sid}`;
    });
    const charge = (ref: string) => async (tx: Tx) => {
      await tx`select public.record_provider_charge(${sid}, 'fake', ${`evt-${ref}`}, ${ref}, null, null, 40, 'HKD', now())`;
      return { ok: true } as Answer;
    };
    const back = (ref: string) => async (tx: Tx) => {
      const [x] = await tx`select public.mark_provider_payment(${sid}, 'fake', ${ref}, null,
                             'refunded', 15, ${`evt-back-${ref}`}, ${`ref-${ref}`}, 'HKD') as r`;
      return { ok: true, ...(x!["r"] as object) } as Answer;
    };
    const state = async (ref: string) => {
      const [x] = await setup`
        select p.status, p.refunded_amount::float8 as back,
               (select count(*)::int from public.money_issues m
                 where m.provider_payment_id = p.provider_payment_id and m.status = 'open') as open
          from public.sponsorship_payments p where p.provider_payment_id = ${ref}`;
      return JSON.stringify(x);
    };
    const settled = '{"status":"paid","back":15,"open":0}';
    const [, returned] = await overlap(charge("race-c1"), back("race-c1"));
    check(returned["outcome"] === "partial", "الخصم أوّلاً: ردُّه ينتظره ثم يقع عليه", returned);
    check((await state("race-c1")) === settled, "ولا بند مفتوحاً", await state("race-c1"));
    await overlap(back("race-c2"), charge("race-c2"));
    check(
      (await state("race-c2")) === settled,
      "الردّ أوّلاً: خصمُه يطبّقه",
      await state("race-c2"),
    );
    for (const ref of ["race-c3", "race-c4", "race-c5"]) {
      await together(charge(ref), back(ref));
      if ((await state(ref)) !== settled) throw new Error(`FAIL — ${ref}: ${await state(ref)}`);
    }
    check(true, "ثلاث جولاتٍ بلا ترتيب: الردّ على خصمه دائماً");

    console.log("▸ قرارُ الشهر وخبرُ المزوّد");
    /** كفالةٌ محتجزة منذ شهر: دفعةٌ ببطاقة، وشهرٌ أوّل دفعه صاحبها بلا حساب، وبندٌ ينتظر مديراً. */
    /** دورُ الساعة يسأل عن مالها، فيعود ببنده. */
    const heldIssue = async (s: string, cur: string) => {
      await setup`select public.charge_held_month_tick()`;
      const [{ issue } = {}] = await setup`select id as issue from public.money_issues
        where sponsorship_id = ${s} and kind = 'charge_held_month' and status = 'open'`;
      if (!issue) throw new Error(`العتاد: لا بند لكفالة ${cur}`);
      return issue as string;
    };
    const monthHeld = async (cur: string) => {
      const p = await paid(1, cur);
      const g = await guest(1, cur);
      const [{ s } = {}] =
        await setup`select sponsorship_id as s from public.sponsorship_payments where id = ${p}`;
      await setup.begin(async (tx) => {
        await tx.unsafe("set local session_replication_role = replica");
        await tx`update public.sponsorships set status = 'active', provider = 'fake', provider_subscription_id = ${`sub-${cur}`} where id = ${s}`;
        await tx`update public.guest_supports set sponsorship_id = ${s}, subscription_status = 'active', provider_subscription_id = ${`sub-${cur}`} where id = ${g}`;
        await tx`insert into public.orphan_freezes (orphan_id, reason, reason_code, frozen_by, frozen_at)
                 values (pg_temp.child(1), 'سببٌ لا يُعرض', 'documents', pg_temp.who('officer'), now() - interval '35 days') on conflict do nothing`;
      });
      return { p, g, s: s as string, issue: await heldIssue(s as string, cur) };
    };
    type Held = Awaited<ReturnType<typeof monthHeld>>;
    /** يقرأ البند ثم يقرّر على ما رآه، كما تفعل شاشته. */
    const decide = (h: Held) => async (tx: Tx) => {
      const [{ seen } = {}] = await tx`select public.charge_hold_shown(${h.s})->>'view' as seen`;
      return as(tx, "plain", "admin_charge_hold_decide", [
        ...[h.issue, "refund", "طال الانتظار فنردّ"],
        seen,
      ]);
    };
    const payRef = (tx: Tx, h: Held) =>
      tx`select provider_payment_id as r from public.sponsorship_payments where id = ${h.p}`;
    const events: [string, string, (h: Held) => (tx: Tx) => Promise<unknown>][] = [
      [
        "PLN",
        "نزاعُ دفعة",
        (h) => async (tx) =>
          tx`select public.mark_provider_payment(${h.s}, 'fake', ${(await payRef(tx, h))[0]!["r"]}, null, 'disputed', null, ${`evt-d-${h.p}`})`,
      ],
      [
        "CZK",
        "ردُّ دفعة",
        (h) => async (tx) =>
          tx`select public.mark_provider_payment(${h.s}, 'fake', ${(await payRef(tx, h))[0]!["r"]}, null, 'refunded', 40, ${`evt-r-${h.p}`})`,
      ],
      [
        "HUF",
        "نزاعُ شهر الضيف",
        (h) => (tx) => tx`select public.mark_guest_payment(${h.g}, 'disputed')`,
      ],
      [
        "RON",
        "ردُّ شهر الضيف",
        (h) => (tx) => tx`select public.mark_guest_payment(${h.g}, 'refunded', 25)`,
      ],
      [
        "BGN",
        "خبرُ اشتراكه القديم",
        (h) => (tx) => tx`select public.guest_subscription_event(${h.g}, 'canceled')`,
      ],
    ];
    const told =
      (run: (tx: Tx) => Promise<unknown>) =>
      async (tx: Tx): Promise<Answer> => {
        await run(tx);
        return { ok: true };
      };
    /** كلاهما ينتظر الكفالة نفسها، ثم تُفتح: من أمسك دفعةً قبلها يتعانق مع القرار هنا دائماً. */
    const gated = async (
      s: string,
      a: (tx: Tx) => Promise<Answer>,
      b: (tx: Tx) => Promise<Answer>,
    ) => {
      const both: Promise<Answer>[] = [];
      await gate.begin(async (tx) => {
        await tx`select 1 from public.sponsorships where id = ${s} for update`;
        both.push(left.begin(a) as Promise<Answer>);
        both[0]!.catch(() => {});
        await waits(leftPid, "القرار لم ينتظر قفل الكفالة");
        both.push(right.begin(b) as Promise<Answer>);
        both[1]!.catch(() => {});
        await waits(pid, "الخبر لم ينتظر قفل الكفالة");
      });
      return Promise.all(both);
    };
    for (const [cur, name, run] of events) {
      const h = await monthHeld(cur);
      const [d] = await gated(h.s, decide(h), told(run(h)));
      const [{ promised } = {}] =
        await setup`select count(*)::int as promised from public.transfer_exclusions
        where reason = 'refund_due' and (payment_id = ${h.p} or guest_support_id = ${h.g})`;
      check(d!.ok && promised === 2, `${name} والقرار معاً: كلاهما يمضي`, [d, promised]);
      for (let i = 0; i < 2; i += 1) {
        const r = await monthHeld(cur);
        const [first] = await together(decide(r), told(run(r)));
        // سبق الخبرُ القرار: لا يُقرَّر ما لم يُرَ، ويمضي القرارُ على ما صار إليه.
        const said = first.code === "stale_view" ? await left.begin(decide(r)) : first;
        if (!said.ok) throw new Error(`FAIL — ${name}: ${JSON.stringify([first, said])}`);
      }
    }
    check(true, "عشر جولاتٍ بلا ترتيب: لا تجمّد متبادلاً");
    const won = await monthHeld("ISK");
    await setup.begin((tx) => events[0]![2](won)(tx));
    const settledBoth = await gated(won.s, decide(won), (tx) =>
      as(tx, "finance", "admin_sponsorship_dispute_won", [won.p, "حُسمت المنازعة لنا"]),
    );
    check(
      settledBoth.every((x) => x.ok),
      "وكسبُ منازعةٍ والقرار معاً: كلاهما يمضي",
      settledBoth,
    );

    console.log("▸ مبلغُ ما يُردّ: ردُّ المزوّد وإلغاءُ تخصيصٍ معاً");
    /** دفعةٌ سُجّل منها عشرةٌ في سجلّ الدعم قبل أن يبدأ التحويل، ومالُها محجوز يُسأل عنه: ثلاثون إن اعتُمدت `approved`، وإلا أربعون. */
    const partSpent = async (cur: string, approved: boolean) => {
      const h = await monthHeld(cur);
      await retire();
      const kept = await left.begin(async (tx) => {
        const r = await as(tx, "finance", "admin_fund_allocation_record", [
          ...["sponsorship", h.s, "LK", null, null, null, "كولومبو", "other", "وصفٌ للاختبار"],
          ...["10", cur, today],
        ]);
        const y = approved ? await approve(r["id"] as string)(tx) : r;
        if (!y.ok) throw new Error(`لم يُعتمد التخصيص: ${JSON.stringify([r, y])}`);
        return r;
      });
      await setup.begin(async (tx) => {
        await tx.unsafe("set local session_replication_role = replica");
        await tx`update public.transfer_settings set status = 'active'
                  where id = (select id from public.transfer_settings order by decided_at desc limit 1)`;
      });
      return { ...h, issue: await heldIssue(h.s, cur), spent: kept["id"] as string };
    };
    const approve = (id: string) => (tx: Tx) =>
      as(tx, "plain", "admin_fund_allocation_approve", [id, "راجعت السند"]);
    /** ثم قُرّر ردّ الباقي: ثلاثون. */
    const promisedPart = async (cur: string) => {
      const h = await partSpent(cur, true);
      const said = await left.begin(decide(h));
      if (!said.ok) throw new Error(`لم يُقرَّر الردّ: ${JSON.stringify(said)}`);
      return h;
    };
    type Part = Awaited<ReturnType<typeof promisedPart>>;
    const back5 = (h: Part) => (tx: Tx) =>
      told(
        async (t) =>
          t`select public.mark_provider_payment(${h.s}, 'fake', ${(await payRef(t, h))[0]!["r"]}, null, 'refunded', 5, ${`evt-5-${h.p}`}, ${`ref-5-${h.p}`}, null)`,
      )(tx);
    const unspend = (h: Part) => (tx: Tx) =>
      as(tx, "finance", "admin_fund_allocation_void", [h.spent, "سُجّل على غير دفعته"]);
    const owed = async (h: Part) => {
      const [x] = await setup`select m.amount::float8 as said, q.promised::float8 as due
        from public.payment_places(null, null, array[${h.s}::uuid]) q
        join public.money_issues m on m.kind = 'refund_due' and m.status = 'open' and m.detail->>'source_id' = q.source_id::text
       where q.source_id = ${h.p}`;
      return x!["said"] === 35 && x!["due"] === 35 ? null : x;
    };
    const m1 = await promisedPart("PHP");
    await overlap(back5(m1), unspend(m1));
    check((await owed(m1)) === null, "الردّ أوّلاً: البند بما بقي على ردّه بعدهما", await owed(m1));
    const m2 = await promisedPart("VND");
    await overlap(unspend(m2), back5(m2));
    check((await owed(m2)) === null, "والإلغاء أوّلاً كذلك", await owed(m2));
    for (let i = 0; i < 4; i += 1) {
      const m = await promisedPart(i % 2 ? "PHP" : "VND");
      await together(back5(m), unspend(m));
      if ((await owed(m)) !== null) throw new Error(`FAIL — ${JSON.stringify(await owed(m))}`);
    }
    check(true, "أربع جولاتٍ بلا ترتيب: لا مبلغ قديماً في الصندوق");

    console.log("▸ مبلغُ ما يُسأل عنه: اعتمادُ تخصيصٍ وردُّ المزوّد معاً، واعتمادُه والقرارُ معاً");
    /** ما في الصندوق هو ما في مال الكفالة الآن، أو لا بند ولا مال. */
    const sheet = async (h: Part) => {
      const [x] = await setup`select
          (select amount::float8 from public.money_issues where sponsorship_id = ${h.s} and kind = 'charge_held_month' and status = 'open') as said,
          (select sum(amount)::float8 from public.sponsorship_unsent(${h.s}) where not undecided) as due`;
      return x!["said"] === x!["due"] ? null : x;
    };
    for (let i = 0; i < 4; i += 1) {
      const a = await partSpent(i % 2 ? "PHP" : "VND", false);
      const run = await together(approve(a.spent), back5(a));
      if (!run[0].ok || (await sheet(a)) !== null)
        throw new Error(`FAIL — ${JSON.stringify([run, await sheet(a)])}`);
    }
    check(true, "أربع جولات: البند بما بقي بعد الاعتماد والردّ");
    const first = await partSpent("PHP", false);
    const [ok1, stale] = await overlap(approve(first.spent), decide(first));
    check(
      ok1.ok && stale["code"] === "stale_view" && (await sheet(first)) === null,
      "اعتُمد أوّلاً: قرارُ من رأى المبلغ القديم يقف، والبند بما بقي",
      [ok1, stale, await sheet(first)],
    );
    const second = await partSpent("VND", false);
    const [ok2, no] = await overlap(decide(second), approve(second.spent));
    check(
      ok2.ok && no["code"] === "refund_promised",
      "وُعد بالردّ أوّلاً: لا يُعتمد صرفٌ من موعود",
      [ok2, no],
    );

    console.log("▸ ترتيبُ الأقفال: الطفل، ثم كفالته، ثم دفعاتها");
    /**
     * الأوّل يمسك ما يمسك ثم يقف في منتصفه على صفٍّ بيد الباب، والثاني يبدأ وينتظره، ثم يُفتح الباب.
     * من لا يبدآن من القفل نفسه يتعانقان هنا دائماً.
     */
    const midway = async (
      stop: (tx: Tx) => Promise<unknown>,
      a: (tx: Tx) => Promise<Answer>,
      b: (tx: Tx) => Promise<Answer>,
    ) => {
      const both: Promise<Answer>[] = [];
      await gate.begin(async (tx) => {
        await stop(tx);
        both.push(left.begin(a) as Promise<Answer>);
        both[0]!.catch(() => {});
        await waits(leftPid, "الأوّل لم يقف في منتصفه");
        both.push(right.begin(b) as Promise<Answer>);
        both[1]!.catch(() => {});
        await waits(pid, "الثاني لم ينتظر الأوّل");
      });
      return Promise.all(both);
    };
    const childOf = async (n: number) =>
      (await setup`select pg_temp.child(${n}) as id`)[0]!["id"] as string;
    /** كفالةٌ فُتحت جلسةُ دفعها ولم يصل خبر خصمها الأوّل بعد. */
    const opened = async (name: string, child: string) => {
      const [x] =
        await setup`insert into public.sponsorships (sponsor_id, orphan_id, amount, currency, status, provider)
          values (${people.get(name)!}, ${child}, 40, 'USD', 'pending_payment', 'fake') returning id`;
      const id = x!["id"] as string;
      await setup`insert into public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_checkout_id)
          values (${id}, ${people.get(name)!}, 40, 'USD', 'pending', 'fake', ${`ch-${id}`})`;
      return id;
    };
    const firstCharge = (id: string) => async (tx: Tx) => {
      const [x] =
        await tx`select public.record_provider_charge(${id}, 'fake', ${`evt-${id}`}, ${`pay-${id}`}, ${`ch-${id}`}, ${`sub-${id}`}, 40, 'USD', now()) as r`;
      return x!["r"] as Answer;
    };
    /** طلبُ خروجٍ وافق عليه مديران، بقي أن يُطبَّق. */
    const leaving = async (child: string) => {
      const r = await setup.begin((tx) =>
        as(tx, "plain", "admin_request_unlock", [
          child,
          "archive",
          { exit_reason: "returned_to_family" } as unknown,
          "قرارٌ مكتوب في ملف الطفل",
        ]),
      );
      for (const name of ["proposer", "decider"])
        await setup.begin((tx) => as(tx, name, "admin_approve_unlock", [r]));
      return async (tx: Tx): Promise<Answer> => {
        await as(tx, "plain", "admin_apply_unlock", [r]);
        return { ok: true };
      };
    };
    const gone = async (child: string) =>
      (await setup`select status from public.orphans where id = ${child}`)[0]!["status"] ===
      "archived";

    // رُدّ بعضُ الدفعة من بنكنا ثم نوزعت، ومديرٌ يغلق «خرج مرّتين» والمزوّد يتمّ ردَّها: صار ذلك البندُ موضعَ كسبها الوحيد.
    const half = await monthHeld("MYR");
    const promise = await left.begin(decide(half));
    const issueOf = async (kind: string) => {
      const [x] =
        await setup`select m.id, m.amount::float8 as amount, public.money_issue_view(m) as view, public.money_issue_shown(m) as shown
          from public.money_issues m where m.sponsorship_id = ${half.s} and m.kind = ${kind} and m.status = 'open'
           and ${half.p} in (m.detail->>'source_id', m.detail->>'payment_id')`;
      return x;
    };
    const due = await issueOf("refund_due");
    const out = await left.begin((tx) =>
      as(tx, "plain", "admin_bank_refund_record", [
        ...[due!["id"], today, "RACE-MYR", "لا يردّه المزوّد"],
        "15",
      ]),
    );
    const [bank] = await setup`select id from public.bank_refunds where payment_id = ${half.p}`;
    const seen = await left.begin((tx) =>
      as(tx, "finance", "admin_bank_refund_decide", [
        ...[due!["id"], true, "رأيته في الكشف"],
        bank!["id"],
      ]),
    );
    if (!promise.ok || !out.ok || !seen.ok)
      throw new Error(`العتاد: ${JSON.stringify([promise, out, seen])}`);
    const lands = (status: string, amount: string | null) =>
      told(
        async (tx) =>
          tx`select public.mark_provider_payment(${half.s}, 'fake', ${(await payRef(tx, half))[0]!["r"]}, null,
               ${status}, ${amount}, ${`evt-${status}-${half.p}`}, ${`ref-${status}-${half.p}`}, null)`,
      );
    await setup.begin(lands("disputed", null));
    const twice = await issueOf("refund_twice");
    const [, shut] = await midway(
      (tx) => tx`select 1 from public.sponsorships where id = ${half.s} for update`,
      lands("refunded", "25"),
      (tx) =>
        tx
          .savepoint((sp) =>
            as(sp as unknown as Tx, "plain", "admin_resolve_money_issue", [
              ...[twice!["id"], "استردّ الكافل ما زاد"],
              twice!["view"],
            ]),
          )
          .then(() => ({ ok: true }))
          .catch((e: Error) => ({ ok: false, code: e.message })) as Promise<Answer>,
    );
    const place = await issueOf("refund_twice");
    check(
      twice!["shown"] === "refund_twice" &&
        shut!.code === "stale_view" &&
        place?.["shown"] === "refund_twice_disputed" &&
        !(await issueOf("payment_disputed")),
      "إغلاقُ «خرج مرّتين» وتمامُ ردّ المنازَعة معاً: لا يُغلق ما لم يُرَ، ويبقى موضعُ كسبها",
      [twice, shut, place],
    );

    const c4 = await childOf(4);
    await setup.begin(firstCharge(await opened("sponsor2", c4)));
    const left4 = await leaving(c4);
    const s4 = await opened("sponsor", c4);
    const [begun] = await midway(
      (tx) => tx`select 1 from public.sponsorship_payments where sponsorship_id = ${s4} for update`,
      firstCharge(s4),
      left4,
    );
    check(
      begun!["outcome"] === "recorded" && (await gone(c4)),
      "أوّلُ خصمٍ وخروجُ الطفل معاً: كلاهما يمضي",
      begun,
    );

    const c1 = await childOf(1);
    const last = await monthHeld("USD");
    await setup`select public.lock_orphan(${c1}, 'sponsored', ${last.s}), public.child_funding_apply(${c1})`;
    const left1 = await leaving(c1);
    const [ruled] = await midway(
      (tx) => tx`select 1 from public.sponsorship_payments where id = ${last.p} for update`,
      decide(last),
      left1,
    );
    check(ruled!.ok && (await gone(c1)), "وقرارُ شهرٍ وخروجُه معاً: كلاهما يمضي", ruled);

    const pair = [await paid(2, "THB"), await paid(3, "THB")].sort();
    const [ready] = await midway(
      (tx) => tx`select 1 from public.sponsorship_payments where id = ${pair[1]!} for update`,
      (tx) => prepare(tx, "preparer", "THB"),
      (tx) => refund(tx, pair[0]!),
    );
    check(ready!.ok, "وتجهيزٌ وردُّ دفعةٍ من سطوره معاً: كلاهما يمضي", ready);

    // إلغاءُ تحويلٍ يعيد شهر طفلٍ إلى السؤال عنه، والطفلُ يخرج في اللحظة نفسها.
    const sixth = await childOf(6);
    const kron = await paid(6, "NOK");
    await setup`update public.sponsorships set status = 'active' where id = (select sponsorship_id from public.sponsorship_payments where id = ${kron})`;
    const dropped = await submitted("NOK");
    await setup`select public.lock_orphan(${sixth}, 'sponsored', (select sponsorship_id from public.sponsorship_payments where id = ${kron})), public.child_funding_apply(${sixth})`;
    const leaves = await leaving(sixth);
    const [undone] = await midway(
      (tx) => tx`select 1 from public.sponsorship_payments where id = ${kron} for update`,
      (tx) => as(tx, "approver", "transfer_batch_cancel", [dropped.batch, "كشفٌ يُعاد إعداده"]),
      leaves,
    );
    const [asked] = await setup`select count(*)::int as n from public.money_issues
        where kind = 'charge_held_month' and status = 'open' and sponsorship_id = (select sponsorship_id from public.sponsorship_payments where id = ${kron})`;
    check(
      undone!.ok && (await gone(sixth)) && asked!["n"] === 1,
      "وإلغاءُ تحويلٍ وخروجُ طفلٍ من سطوره معاً: كلاهما يمضي، ويُسأل عن شهره مرّة",
      [undone, asked],
    );

    const hash = randomBytes(32).toString("hex");
    const pays = async (tx: Tx | typeof setup, id: string) =>
      tx`select public.record_guest_payment(${id}, 'fake', 'ch-x', 'pay-x', 'cus-x', 'sub-x', 'other-payer@example.test', 25, 'USD', now())`;
    const [{ gid } = {}] =
      await setup`select public.create_guest_child_support(${await childOf(5)}, 25, 'USD', ${hash}, 'ip', 'SN', 'explicit') as gid`;
    await pays(setup, gid as string);
    const [{ proof } = {}] =
      await setup`select public.guest_claim_proof_begin(${hash}, ${people.get("sponsor2")!}) as proof`;
    const [linked] = await midway(
      (tx) =>
        tx`select 1 from public.guest_claim_email_proofs where token_hash = ${hash} for update`,
      (tx) =>
        as(tx, "sponsor2", "claim_guest_support_cross", [
          hash,
          (proof as { pin: string }).pin,
          true,
        ]),
      told((tx) => pays(tx, gid as string)),
    );
    check(linked!.ok, "وربطُ دعمٍ بحسابٍ آخر وخبرُ دفعه معاً: كلاهما يمضي", linked);

    console.log("▸ طفلٌ واحد وكافلٌ واحد: من يفتح ومن يدفع في اللحظة نفسها");
    /** طفلٌ خالٍ حاجته أربعون، والبابُ يمسك صفّه حتى يقف عنده الاثنان. */
    const fresh = async () =>
      (
        await setup`insert into public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code, org_id)
          select gen_random_uuid(), 'RC-' || substr(gen_random_uuid()::text, 1, 8), 'طفل السباق', 40, 'USD', 'approved', now(), o.country, o.country_code, o.org_id
            from public.orphans o where o.id = pg_temp.child(2) returning id`
      )[0]!["id"] as string;
    const holding = (child: string) => (tx: Tx) =>
      tx`select 1 from public.orphans where id = ${child} for update`;
    const wants = async (name: string, child: string) =>
      (
        await setup`insert into public.sponsorships (sponsor_id, orphan_id, amount, currency, status)
          values (${people.get(name)!}, ${child}, 40, 'USD', 'pending_payment') returning id`
      )[0]!["id"] as string;
    /** صفّ الدفع المعلّق قبل الرابط، كما يكتبه `startCheckout`. */
    const opens = (id: string) => async (tx: Tx) => {
      await tx`insert into public.sponsorship_payments (sponsorship_id, sponsor_id, amount, currency, status, provider, provider_checkout_id)
        select id, sponsor_id, 40, 'USD', 'pending', 'fake', ${`ch-${id}`} from public.sponsorships where id = ${id}`;
      return { ok: true };
    };
    const visits = async (child: string) =>
      (
        await setup`select public.create_guest_child_support(${child}, 40, 'USD', ${randomBytes(32).toString("hex")}, ${randomBytes(8).toString("hex")}, 'SN', 'explicit') as g`
      )[0]!["g"] as string;
    const attaches = (g: string) => async (tx: Tx) => {
      await tx`select public.attach_guest_checkout(${g}, 'fake', ${`ch-${g}`}, 'card', 1)`;
      return { ok: true };
    };
    const guestPays = (g: string) => async (tx: Tx) =>
      (
        await tx`select public.record_guest_payment(${g}, 'fake', ${`ch-${g}`}, ${`pay-${g}`}, ${`cus-${g}`}, ${`sub-${g}`}, ${`${g}@example.test`}, 40, 'USD', now()) as r`
      )[0]!["r"] as Answer;
    /** الرفضُ جوابٌ برمزه، وما عداه خطأ. */
    const refused = (f: (tx: Tx) => Promise<Answer>) => (tx: Tx) =>
      tx
        .savepoint((sp) => f(sp as unknown as Tx))
        .catch((e: Error) => ({ ok: false, code: e.message })) as Promise<Answer>;
    const over = (id: string) =>
      setup`update public.sponsorship_payments set held_until = now() - interval '1 hour' where sponsorship_id = ${id}`;
    const funded = async (child: string) =>
      Number(
        (await setup`select funded_monthly as f from public.orphans where id = ${child}`)[0]!["f"],
      );

    const k1 = await fresh();
    const [w1, w2] = [await wants("sponsor", k1), await wants("sponsor2", k1)];
    const [o1, o2] = await midway(holding(k1), refused(opens(w1)), refused(opens(w2)));
    check(
      o1!.ok && o2!.code === "child_taken",
      "كافلان يفتحان الدفع معاً: رابطٌ واحد، والثاني يُردّ",
      [o1, o2],
    );
    await over(w1);
    await setup.begin(opens(w2));
    const [firstPaid, secondPaid] = await midway(holding(k1), firstCharge(w1), firstCharge(w2));
    check(
      // حجزُ الأوّل انقضى والثاني يدفع داخل حجزه: الطفل للثاني.
      firstPaid!["reason"] === "charge_after_end" &&
        secondPaid!["outcome"] === "recorded" &&
        (await funded(k1)) === 40,
      "وكافلان يدفعان معاً: كفالةٌ واحدة، ومالُ الآخر يعود",
      [firstPaid, secondPaid],
    );

    const k2 = await fresh();
    const [visit, w3] = [await visits(k2), await wants("sponsor", k2)];
    const [a3, a4] = await midway(holding(k2), refused(attaches(visit)), refused(opens(w3)));
    check(a3!.ok && a4!.code === "child_taken", "وضيفٌ وكافلٌ يفتحان معاً: كذلك", [a3, a4]);
    await setup`update public.guest_supports set held_until = now() - interval '1 hour' where id = ${visit}`;
    await setup.begin(opens(w3));
    const [p3, p4] = await midway(holding(k2), firstCharge(w3), guestPays(visit));
    check(
      p3!["outcome"] === "recorded" && p4!["reason"] === "child_taken" && (await funded(k2)) === 40,
      "وضيفٌ وكافلٌ يدفعان معاً: الطفل لأوّلهما",
      [p3, p4],
    );

    for (let i = 0; i < 4; i += 1) {
      const child = await fresh();
      const [m, g] = [await wants("sponsor", child), await visits(child)];
      const both = await Promise.all([
        left.begin(refused(i % 2 ? opens(m) : firstCharge(m))) as Promise<Answer>,
        right.begin(refused(i % 2 ? attaches(g) : guestPays(g))) as Promise<Answer>,
      ]);
      const won = both.filter((x) => x.ok || x["outcome"] === "recorded").length;
      if (won !== 1) throw new Error(`FAIL — ${won} على طفلٍ واحد: ${JSON.stringify(both)}`);
    }
    check(true, "أربع جولاتٍ بلا ترتيب: واحدٌ لكلّ طفل");

    console.log("▸ كفالةٌ رُبطت بعد مهلتها، في نافذتين: يغيّر مبلغها ويفتح صفحة دفعها");
    for (const amountFirst of [true, false]) {
      const child = await fresh();
      const [g] = await setup`select pg_temp.tf_claimed_guest(${child}, 40, 'USD',
        public.transfer_today() - 26, ${people.get("sponsor")!}) as id`;
      const [late] =
        await setup`update public.sponsorships s set status = 'paused' from public.guest_supports x
          where x.id = ${g!["id"]} and s.id = x.sponsorship_id returning s.id`;
      const id = late!["id"] as string;
      await setup`update public.guest_supports set reserved_until = now() + interval '10 days' where id = ${g!["id"]}`;
      const lower = (tx: Tx) => as(tx, "sponsor", "sponsor_change_amount", [id, 30]);
      const both = await midway(
        holding(child),
        amountFirst ? lower : refused(opens(id)),
        amountFirst ? refused(opens(id)) : lower,
      );
      // الصفحةُ قرأت الأربعين قبل القفل، فتُفتح بها أيّاً كان الأوّل: وما يدفعه فيها هو مبلغُه.
      const paid = await setup.begin(firstCharge(id));
      const [now] = await setup`select status, amount::float8 as amount,
          (select count(*)::int from public.money_issues m where m.sponsorship_id = s.id) as issues
        from public.sponsorships s where id = ${id}`;
      check(
        paid["outcome"] === "recorded" &&
          now!["status"] === "active" &&
          now!["amount"] === 40 &&
          now!["issues"] === 0,
        amountFirst
          ? "غيّر المبلغ ثم فُتحت صفحةٌ قرأته قبله: مبلغُها ما دفع، ولا بند"
          : "وفُتحت الصفحة ثم غيّره: كذلك",
        [both, paid, now],
      );
    }

    console.log("▸ منازعةُ شهر ضيف: زرُّ المدير وخبرُ المزوّد معاً");
    /** شهرٌ أوّل رُبط بحساب ونازعه صاحبه. والخبرُ يمسك الطفل ثم يقف عند كفالته، فمن بدأ بصفّ الضيف عانقه. */
    const contested = async () => {
      const [g] = await setup`select pg_temp.tf_claimed_guest(${await fresh()}, 40, 'USD',
        public.transfer_today() - 10, ${people.get("sponsor")!}) as id`;
      const id = g!["id"] as string;
      await setup`select public.mark_guest_payment(${id}, 'disputed', null, null, ${`evt-d-${id}`}, ${`dp-${id}`}, 'USD')`;
      return id;
    };
    const news = (id: string) => (tx: Tx) =>
      told(
        (t) =>
          t`select public.mark_guest_payment(${id}, 'refunded', 5, null, ${`evt-r-${id}`}, ${`ref-${id}`}, 'USD')`,
      )(tx);
    for (const action of ["dispute_won", "acknowledge"]) {
      const g = await contested();
      const [, pressed] = await midway(
        (tx) =>
          tx`select 1 from public.sponsorships where id = (select sponsorship_id from public.guest_supports where id = ${g}) for update`,
        news(g),
        (tx) => as(tx, "plain", "admin_guest_review_resolve", [g, action, "حُسمت لدى المزوّد"]),
      );
      const [now] =
        await setup`select status, refunded_amount::float8 as back, reviewed_at is not null as seen from public.guest_supports where id = ${g}`;
      check(
        pressed!.ok &&
          now!["back"] === 5 &&
          now!["seen"] &&
          now!["status"] === (action === "dispute_won" ? "claimed" : "disputed"),
        action === "dispute_won" ? "كسبُها وردٌّ معاً: كلاهما يمضي" : "وإقرارُها وردٌّ معاً كذلك",
        [pressed, now],
      );
    }
  } finally {
    await Promise.all([setup, left, right, gate].map((c) => c.end({ timeout: 2 })));
  }
}

try {
  await keeper.unsafe(`create database "${copy}" template "${source.replaceAll('"', '""')}"`);
  try {
    await main();
  } finally {
    await keeper.unsafe(`drop database if exists "${copy}" with (force)`);
  }
  console.log(`  ✓ ${passed} فحصاً`);
} catch (e) {
  console.error(`  ✗ ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
} finally {
  await keeper.end({ timeout: 2 });
}
