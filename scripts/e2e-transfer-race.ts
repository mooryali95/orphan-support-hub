/**
 * تحويل الجهة الميدانية بين اتّصالين حقيقيّين (اختبارٌ فقط، لا بثّ).
 *
 *   DATABASE_URL=postgres://… npx tsx scripts/e2e-transfer-race.ts
 *
 * الاختبارات في SQL جلسةٌ واحدة، فلا ترى سباقاً. هنا يبدأ الثاني والأوّل لم يُثبَّت بعد: تجهيزان
 * معاً، وتخصيصٌ في سجلّ الدعم مع تفعيل الجهة وتجهيز شهرها، واعتمادٌ مع ردّ دفعة، وكشفان من
 * مزوّد الدفع للدفعة نفسها، وخصمٌ مع ردّه. كلٌّ ينتهي بنجاحٍ واحد ورفضٍ
 * واضح، أو بتصحيحٍ مسجَّل، بلا تجمّدٍ متبادل. يعمل على نسخةٍ من القاعدة ينشئها ويحذفها، لأنّ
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
        for (let i = 0; ; i += 1) {
          const [w] =
            await keeper`select 1 as waits from pg_stat_activity where pid = ${pid!} and wait_event_type = 'Lock'`;
          if (w) break;
          if (i > 200) throw new Error("FAIL — الثاني لم ينتظر الأوّل: لا قفل مشتركاً بينهما");
          await new Promise((r) => setTimeout(r, 25));
        }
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
  } finally {
    await Promise.all([setup, left, right].map((c) => c.end({ timeout: 2 })));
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
