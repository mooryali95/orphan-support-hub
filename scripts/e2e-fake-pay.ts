/**
 * رحلة الدفع كاملةً بالمزوّد التجريبي على قاعدةٍ حقيقية (اختبارٌ فقط، لا بثّ).
 *
 *   DATABASE_URL=postgres://… npx tsx scripts/e2e-fake-pay.ts
 *
 * القاعدة يبنيها scripts/db-test.sh (المحاكاة ثم الهجرات). كلّ شيءٍ هنا في معاملةٍ
 * تُلغى في آخرها، فلا يبقى أثر. المسار هو الذي يسلكه الإنتاج: جلسة دفعٍ من
 * `fakeProvider`، ثم حدثٌ موقَّع بـ`PAYMENTS_FAKE_SECRET` يمرّ بـ`handlePaymentWebhook`
 * نفسه إلى دوالّ القاعدة. يغطّي: دعم الضيف لمرّةٍ واحدة (دفع، إيصال، مطالبة، ردّ)،
 * والدعم نفسه من حسابٍ مسجَّل (دفعٌ ببريدٍ آخر يُربط به لحظته، إيصالٌ واحد، ردّ)، وكفالة طفلٍ شهرية للضيف (دفع، مطالبة، تحصيلٌ لاحق، ردٌّ جزئيّ معاد، منازعة وكسبها، إلغاء)،
 * وبطاقةٌ تعثّرت لكافلٍ مسجَّل: فشلٌ يُقال مرّةً، وصفحة بطاقةٍ من `openCardPage` نفسها، واسترجاعٌ
 * يملأ الشهر المتعثّر، وإلغاءٌ من صفحة المزوّد.
 * وخبرٌ فشل تطبيقه حتى سكت المزوّد: يُعيده الدور من حمولته، وبندٌ لمديرٍ ما دام لم يُطبَّق.
 * وخصمٌ أوقفته المنصّة: ملفٌّ يُجمّد فيتوقّف الخصم لدى المزوّد، ثم يُرفع التجميد فيبقى متوقّفاً
 * حتى يضغط صاحبه «تابع الكفالة».
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";

import { openCardPage } from "../src/lib/card-page.server";
import { resumeCharge } from "../src/lib/charge-resume.server";
import {
  failNext,
  FAKE_SECRET_ENV,
  fakeCalls,
  fakeProvider,
  loseNextAnswer,
  resetFake,
  setFakeCustomerEmail,
  signFakePayload,
} from "../src/lib/payments/providers/fake";
import { runMoneyReconcile, type ReconcileDb } from "../src/lib/payments/reconcile";
import { handlePaymentWebhook, type WebhookDb } from "../src/lib/payments/webhook-handler";
import { beginCrossProof, confirmCrossClaim } from "../src/lib/guest-claim-flow";

process.env[FAKE_SECRET_ENV] = "e2e-only-secret-not-for-live-0001";
process.env["PAYMENTS_FAKE"] = "1";
process.env["PAYMENTS_ENV"] = "test";

const url = process.env["DATABASE_URL"] ?? "postgres://postgres:postgres@localhost:5432/postgres";
const sql = postgres(url, { max: 1, onnotice: () => {} });

type Tx = postgres.TransactionSql;
type DbErr = { message: string; code?: string };
const asErr = (e: unknown): DbErr => ({
  message: e instanceof Error ? e.message : String(e),
  code: (e as { code?: string }).code,
});

/** نافذة `WebhookDb` على اتّصال Postgres: ما يطلبه المعالج وحده. */
function webhookDb(tx: Tx): WebhookDb {
  const db = {
    from: () => ({
      insert: (row: Record<string, unknown>) => ({
        select: () => ({
          single: async () => {
            try {
              const r = { ...row, payload: tx.json(row["payload"] as postgres.JSONValue) };
              await tx.unsafe("savepoint ins");
              const [x] = await tx`insert into public.payment_events ${tx(r)} returning id`;
              await tx.unsafe("release savepoint ins");
              return { data: { id: x!["id"] as string }, error: null };
            } catch (e) {
              await tx.unsafe("rollback to savepoint ins");
              return { data: null, error: asErr(e) };
            }
          },
        }),
      }),
      select: () => ({
        eq: (_c1: string, provider: string) => ({
          eq: (_c2: string, eventId: string) => ({
            maybeSingle: async () => {
              const [x] = await tx`select id, processed_at from public.payment_events
                                    where provider = ${provider} and provider_event_id = ${eventId}`;
              return {
                data: (x as { id: string; processed_at: string | null }) ?? null,
                error: null,
              };
            },
          }),
        }),
      }),
      update: (patch: Record<string, unknown>) => ({
        eq: async (_c: string, id: string) => {
          try {
            await tx`update public.payment_events set ${tx(patch)} where id = ${id}`;
            return { data: null, error: null };
          } catch (e) {
            return { data: null, error: asErr(e) };
          }
        },
      }),
    }),
    rpc: (fn: string, args: Record<string, unknown>) => rpc(tx, fn, args),
  };
  return db as unknown as WebhookDb;
}

async function rpc(tx: Tx, fn: string, args: Record<string, unknown> = {}) {
  if (!/^[a-z_]+$/.test(fn)) throw new Error(`اسم دالّة غير صالح: ${fn}`);
  const keys = Object.keys(args);
  const call = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
  const values = keys.map((k) => {
    const v = args[k];
    return v === undefined ? null : typeof v === "number" ? String(v) : v;
  }) as postgres.ParameterOrJSON<never>[];
  try {
    await tx.unsafe("savepoint rpc");
    const [x] = await tx.unsafe(`select public.${fn}(${call}) as r`, values);
    await tx.unsafe("release savepoint rpc");
    return { data: (x?.["r"] ?? null) as unknown, error: null };
  } catch (e) {
    await tx.unsafe("rollback to savepoint rpc");
    return { data: null, error: asErr(e) };
  }
}

async function must<T = Record<string, unknown>>(
  tx: Tx,
  fn: string,
  args: Record<string, unknown>,
) {
  const r = await rpc(tx, fn, args);
  if (r.error) throw new Error(`${fn}: ${r.error.message}`);
  return r.data as T;
}

let passed = 0;
function check(cond: unknown, label: string, detail?: unknown) {
  if (!cond)
    throw new Error(`FAIL — ${label}${detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
  passed += 1;
  console.log(`  PASS — ${label}`);
}

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** حدثٌ موقَّع كما يرسله المزوّد التجريبي، يمرّ بالمعالج نفسه. */
async function deliver(tx: Tx, event: Record<string, unknown>, sign = true) {
  const raw = JSON.stringify({ occurred_at: new Date().toISOString(), ...event });
  const headers = new Headers({ "x-fake-signature": sign ? signFakePayload(raw) : "bad" });
  return handlePaymentWebhook(raw, headers, fakeProvider, webhookDb(tx));
}

async function claimAs(tx: Tx, uid: string, tokenHash: string) {
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: uid, role: "authenticated" })}, true)`;
  await tx.unsafe("set local role authenticated");
  const [x] = await tx`select public.claim_guest_support(${tokenHash}) as r`;
  await tx.unsafe("reset role");
  return x!["r"] as Record<string, unknown>;
}

async function guestRow(tx: Tx, id: string) {
  const [g] =
    await tx`select status, refunded_amount, subscription_status from public.guest_supports where id = ${id}`;
  return g as Record<string, unknown>;
}

async function oneOff(tx: Tx) {
  console.log("▸ دعم ضيفٍ لمرّةٍ واحدة");
  const uid = randomUUID();
  const email = "e2e-oneoff@example.test";
  await tx`insert into auth.users (id, email, email_confirmed_at) values (${uid}, ${email}, now())`;
  const token = randomUUID();
  const guest = await must<string>(tx, "create_guest_support", {
    _support_kind: "in_kind",
    _target_type: "country",
    _target: "LK",
    _amount: 10,
    _currency: "USD",
    _country: "LK",
    _token_hash: hash(token),
    _payer_country: "LK",
    _payer_country_source: "explicit",
  });
  const session = await fakeProvider.createCheckout({
    guestSupportId: guest,
    idempotencyKey: guest,
    recurring: false,
    amount: 10,
    currency: "USD",
    description: "e2e",
    returnUrl: "https://example.test/support/thanks",
    cancelUrl: "https://example.test/support",
  } as Parameters<typeof fakeProvider.createCheckout>[0]);
  check(session.checkoutUrl.includes("fake_checkout="), "جلسة دفعٍ من المزوّد التجريبي");

  const paid = {
    id: `evt_${guest}_1`,
    kind: "payment.succeeded",
    guest_support_id: guest,
    checkout_id: session.providerCheckoutId,
    payment_id: `pay_${guest}_1`,
    email,
    amount: 10,
    currency: "USD",
  };
  check((await deliver(tx, paid, false)).status === 401, "توقيعٌ خاطئ يُرفض قبل أيّ كتابة");
  const first = await deliver(tx, paid);
  check(first.status === 200, "الدفع يُسجَّل عبر المعالج", first);
  check((await deliver(tx, paid)).body === "already processed", "إعادة الحدث بلا أثر");
  check((await guestRow(tx, guest))["status"] === "paid", "الدعم مدفوع");

  const receipt = await must<Record<string, unknown>>(tx, "public_guest_receipt", {
    _guest: guest,
    _token_hash: hash(token),
  });
  check(
    Number(receipt["amount"]) === 10 && receipt["currency"] === "USD",
    "الإيصال بالمبلغ والعملة",
    receipt,
  );
  const [mail] = await tx`select count(*)::int as n from public.notifications
                           where entity = 'guest_support' and entity_id = ${guest}`;
  check(mail!["n"] === 1, "بريد الإيصال في الطابور مرّةً واحدة", mail);

  const claimed = await claimAs(tx, uid, hash(token));
  check(claimed["ok"] === true, "المطالبة بالبريد المطابق", claimed);
  check((await claimAs(tx, uid, hash(token)))["code"] === "used", "الرمز لا يُستعمل مرّتين");

  const partial = await deliver(tx, {
    id: `evt_${guest}_2`,
    kind: "payment.refunded",
    guest_support_id: guest,
    payment_id: paid.payment_id,
    refunded_amount: 4,
    amount: 10,
    currency: "USD",
  });
  check(partial.status === 200, "حدث الردّ الجزئي يمرّ", partial);
  const mid = await guestRow(tx, guest);
  check(
    mid["status"] === "claimed" && Number(mid["refunded_amount"]) === 4,
    "الردّ الجزئي يُقيَّد ولا يُلغي شيئاً",
    mid,
  );

  const refund = await deliver(tx, {
    id: `evt_${guest}_3`,
    kind: "payment.refunded",
    guest_support_id: guest,
    payment_id: paid.payment_id,
    refunded_amount: 6,
    amount: 10,
    currency: "USD",
  });
  check(refund.status === 200, "حدث الردّ يمرّ", refund);
  const after = await guestRow(tx, guest);
  check(
    after["status"] === "refunded" && Number(after["refunded_amount"]) === 10,
    "الردّ الكامل يُلغي الدعم",
    after,
  );
}

async function monthlyChild(tx: Tx) {
  console.log("▸ كفالة طفلٍ شهرية للضيف");
  const uid = randomUUID();
  const orphan = randomUUID();
  const email = "e2e-monthly@example.test";
  await tx`insert into auth.users (id, email, email_confirmed_at) values (${uid}, ${email}, now())`;
  await tx`update public.countries set status = 'active' where code = 'SN'`;
  await tx`insert into public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code)
           values (${orphan}, 'E2E-1', 'اسمٌ للاختبار', 100, 'USD', 'approved', now(), 'SN', 'SN')`;
  const token = randomUUID();
  const ask = {
    _orphan: orphan,
    _amount: 25,
    _currency: "USD",
    _token_hash: hash(token),
    _payer_country: "SN",
    _payer_country_source: "explicit",
  };
  const closed = await rpc(tx, "create_guest_child_support", ask);
  check(
    closed.error?.message === "country_not_ready",
    "بلا إعداد تحويلٍ لجهة الطفل لا يبدأ التحصيل",
    closed,
  );
  await tx.unsafe(
    readFileSync(
      new URL("../supabase/tests/fixtures/transfer-fixture.sql", import.meta.url),
      "utf8",
    ),
  );
  await tx`select pg_temp.tf_open('SN')`;
  const guest = await must<string>(tx, "create_guest_child_support", ask);
  const session = await fakeProvider.createCheckout({
    guestSupportId: guest,
    idempotencyKey: guest,
    recurring: true,
    amount: 25,
    currency: "USD",
    description: "e2e",
    returnUrl: "https://example.test/support/thanks",
    cancelUrl: "https://example.test/support",
  } as Parameters<typeof fakeProvider.createCheckout>[0]);
  const sub = session.providerSubscriptionId;
  check(Boolean(sub), "اشتراكٌ من المزوّد التجريبي");

  const base = {
    guest_support_id: guest,
    subscription_id: sub,
    checkout_id: session.providerCheckoutId,
    email,
    amount: 25,
    currency: "USD",
  };
  const first = await deliver(tx, {
    ...base,
    id: `evt_${guest}_1`,
    kind: "payment.succeeded",
    payment_id: `pay_${guest}_1`,
  });
  check(first.status === 200, "الدفعة الأولى تُسجَّل", first);
  check(
    (await must<boolean>(tx, "guest_child_free", { _orphan: orphan })) === false,
    "الطفل محجوزٌ بعد الدفع",
  );

  const receipt = await must<Record<string, unknown>>(tx, "public_guest_receipt", {
    _guest: guest,
    _token_hash: hash(token),
  });
  check(
    receipt["reserved"] === true &&
      !JSON.stringify(receipt).includes(orphan) &&
      !JSON.stringify(receipt).includes("اسمٌ للاختبار"),
    "الإيصال يذكر الحجز ولا يكشف الطفل",
    receipt,
  );

  // ألغى اشتراكه في صفحة المزوّد ثم تراجع قبل أن يربط دعمه: خبران لا يفكّان الحجز.
  const beforeClaim = async (n: string, kind: string) => {
    const res = await deliver(tx, { ...base, id: `evt_${guest}_${n}`, kind });
    return res.status === 200 && (await guestRow(tx, guest))["subscription_status"];
  };
  check(
    (await beforeClaim("b1", "subscription.ending")) === "scheduled_cancel",
    "إلغاءٌ مجدول قبل المطالبة يُقيَّد",
  );
  check(
    (await must<boolean>(tx, "guest_child_free", { _orphan: orphan })) === false,
    "ولا يفكّ حجز شهرٍ مدفوع",
  );
  check(
    (await beforeClaim("b2", "subscription.resumed")) === "active",
    "والتراجع عنه يعيد الاشتراك جارياً",
  );

  const claimed = await claimAs(tx, uid, hash(token));
  check(claimed["code"] === "claimed_child", "المطالبة في المهلة تنشئ الكفالة", claimed);
  const sponsorship = claimed["sponsorship_id"] as string;
  const [sp] = await tx`select status, amount from public.sponsorships where id = ${sponsorship}`;
  check(sp!["status"] === "active" && Number(sp!["amount"]) === 25, "الكفالة فعّالة بما دُفع", sp);

  // الخبران نفساهما بعد المطالبة للكفالة، ثم شهرٌ يتعثّر ويُسترجع: كلّها بمرجع الضيف وحده.
  const ending = async () => {
    const [x] = await tx`select status, cancel_requested_at is not null as asked
                           from public.sponsorships where id = ${sponsorship}`;
    return x as { status: string; asked: boolean };
  };
  await deliver(tx, { ...base, id: `evt_${guest}_c1`, kind: "subscription.ending" });
  const planned = await ending();
  check(planned.status === "active" && planned.asked, "الإلغاء المجدول يصل الكفالة", planned);
  await deliver(tx, { ...base, id: `evt_${guest}_c2`, kind: "subscription.resumed" });
  check(!(await ending()).asked, "والتراجع عنه يصلها");

  const nextMonth = (hours: number) =>
    new Date(Date.now() + (32 * 24 + hours) * 3_600_000).toISOString();
  const failed = await deliver(tx, {
    ...base,
    id: `evt_${guest}_f1`,
    kind: "payment.failed",
    subscription_status: "past_due",
    customer_id: "cus_e2e_claimed",
    occurred_at: nextMonth(0),
  });
  check(failed.status === 200, "تعثّر الشهر الثاني بعد المطالبة يُقيَّد", failed);
  const [owed] = await tx`select to_char(past_due_month, 'YYYY-MM') as m
                            from public.sponsorship_billing where sponsorship_id = ${sponsorship}`;
  check(Boolean(owed?.["m"]), "والكفالة تعرف شهرها المتعثّر", owed);

  const later = await deliver(tx, {
    ...base,
    id: `evt_${guest}_2`,
    kind: "subscription.charged",
    payment_id: `pay_${guest}_2`,
    occurred_at: nextMonth(5),
  });
  check(later.status === 200, "التحصيل اللاحق يمرّ", later);
  const [paidRow] =
    await tx`select count(*) over ()::int as n, to_char(period_start, 'YYYY-MM') as m
                               from public.sponsorship_payments
                              where sponsorship_id = ${sponsorship} and status = 'paid'`;
  check(
    paidRow!["n"] === 1 && paidRow!["m"] === owed!["m"],
    "التحصيل اللاحق يُقيَّد على الكفالة، ويملأ الشهر الذي تعثّر",
    paidRow,
  );

  // ردٌّ جزئيّ على تحصيلٍ بعد المطالبة يذهب إلى الكفالة، وإعادته لا تضيف المبلغ.
  const partialEvent = {
    ...base,
    id: `evt_${guest}_r1`,
    kind: "payment.refunded",
    payment_id: `pay_${guest}_2`,
    refunded_amount: 5,
  };
  check((await deliver(tx, partialEvent)).status === 200, "الردّ الجزئيّ المسجّل يمرّ");
  check((await deliver(tx, partialEvent)).status === 200, "إعادة الحدث نفسه تمرّ بلا أثر");
  const [part] = await tx`select status, refunded_amount from public.sponsorship_payments
                           where provider_payment_id = ${`pay_${guest}_2`}`;
  check(
    part!["status"] === "paid" && Number(part!["refunded_amount"]) === 5,
    "الردّ الجزئيّ يُحسب مرّةً والدفعة مدفوعة",
    part,
  );
  const [cn] = await tx`select count(*)::int as n from public.sponsorship_refund_events
                         where payment_ref = ${`pay_${guest}_2`} and credit_note_no like 'CN-%'`;
  check(cn!["n"] === 1, "إشعار دائنٍ واحد للردّ", cn);

  // منازعةٌ على التحصيل نفسه: تنهي الكفالة وتفتح بنداً، والمشرف يكسبها.
  const disputed = await deliver(tx, {
    ...base,
    id: `evt_${guest}_d1`,
    kind: "payment.disputed",
    payment_id: `pay_${guest}_2`,
  });
  check(disputed.status === 200, "حدث المنازعة يمرّ", disputed);
  const [spDisputed] = await tx`select status from public.sponsorships where id = ${sponsorship}`;
  check(spDisputed!["status"] === "cancelled", "المنازعة تنهي الكفالة", spDisputed);
  const [issue] = await tx`select id from public.money_issues
                            where kind = 'payment_disputed' and provider_payment_id = ${`pay_${guest}_2`}`;
  check(issue, "بند المنازعة في صندوق القرارات");
  const admin = randomUUID();
  await tx`insert into auth.users (id, email, email_confirmed_at) values (${admin}, 'e2e-admin@example.test', now())`;
  await tx`insert into public.user_roles (user_id, role) values (${admin}, 'admin')`;
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: admin, role: "authenticated" })}, true)`;
  await must(tx, "admin_money_issue_dispute_won", {
    _issue: issue!["id"],
    _note: "كسبنا المنازعة لدى المزوّد",
  });
  const [won] = await tx`select status from public.sponsorship_payments
                          where provider_payment_id = ${`pay_${guest}_2`}`;
  check(won!["status"] === "paid", "كسب المنازعة يعيد الدفعة", won);

  // بعد خصم الشهر الثاني بساعة: إلغاءٌ أقدم من آخر خصمٍ خبرٌ قديم لا يُؤخذ به.
  const cancel = await deliver(tx, {
    ...base,
    id: `evt_${guest}_3`,
    kind: "subscription.cancelled",
    occurred_at: nextMonth(6),
  });
  check(cancel.status === 200, "حدث الإلغاء يمرّ", cancel);
  const [spAfter] = await tx`select status, provider_cancel_state as asked
                               from public.sponsorships where id = ${sponsorship}`;
  check(
    spAfter!["status"] === "cancelled" && spAfter!["asked"] === "done",
    "الإلغاء يتبع الكفالة، ولا يُطلب من المزوّد ثانيةً",
    spAfter,
  );
}

/** كافلٌ مسجَّل تعثّرت بطاقته: من الخبر إلى صفحة البطاقة إلى الاسترجاع إلى إلغائه من الصفحة نفسها. */
async function failedCard(tx: Tx) {
  console.log("▸ بطاقةٌ تعثّرت لكافلٍ مسجَّل");
  const uid = randomUUID();
  const stranger = randomUUID();
  const orphan = randomUUID();
  const sponsorship = randomUUID();
  await tx`insert into auth.users (id, email, email_confirmed_at) values
             (${uid}, 'e2e-sponsor@example.test', now()),
             (${stranger}, 'e2e-stranger@example.test', now())`;
  await tx`insert into public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code)
           values (${orphan}, 'E2E-2', 'اسمٌ لا يُذكر', 100, 'USD', 'approved', now(), 'SN', 'SN')`;
  await tx`insert into public.sponsorships (id, orphan_id, sponsor_id, amount, currency, status, provider)
           values (${sponsorship}, ${orphan}, ${uid}, 50, 'USD', 'pending_payment', 'fake')`;
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const base = {
    sponsorship_id: sponsorship,
    subscription_id: "fake_sub_card",
    amount: 50,
    currency: "USD",
  };
  const send = async (n: string, event: Record<string, unknown>) =>
    check(
      (await deliver(tx, { ...base, id: `evt_card_${n}`, ...event })).status === 200,
      `الحدث ${n} يمرّ بالمعالج`,
    );
  const rows = async () =>
    (await tx`select status, currency, to_char(period_start, 'YYYY-MM') as month
                from public.sponsorship_payments where sponsorship_id = ${sponsorship}
               order by created_at, id`) as unknown as Record<string, unknown>[];
  const notices = async (kind: string) =>
    (await tx`select title, body, entity from public.notifications
               where user_id = ${uid} and kind = ${kind}`) as unknown as Record<string, unknown>[];
  const pastDue = async () => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: uid, role: "authenticated" })}, true)`;
    await tx.unsafe("set local role authenticated");
    const [x] = await tx`select public.my_giving_state() as r`;
    await tx.unsafe("reset role");
    const state = x!["r"] as { sponsorships: { id: string; past_due_month: string | null }[] };
    return state.sponsorships.find((s) => s.id === sponsorship)?.past_due_month;
  };
  const cardPage = (userId: string) =>
    openCardPage(
      {
        rpc: (fn, args) => rpc(tx, fn, args),
        allowed: async () => true,
        provider: async (id) => (id === "fake" ? fakeProvider : null),
        onError: () => {},
      },
      { userId, sponsorshipId: sponsorship },
    );
  await tx`update public.platform_settings set payments_on_hold = false where id`;
  resetFake();

  await send("1", {
    kind: "payment.succeeded",
    payment_id: "pay_card_1",
    occurred_at: daysAgo(40),
  });
  check((await pastDue()) === null, "شهرٌ مدفوع: لا شيء متعثّراً");

  await send("2", {
    kind: "payment.failed",
    payment_id: "pay_card_2",
    subscription_status: "past_due",
    occurred_at: daysAgo(4),
  });
  const month = await pastDue();
  check(typeof month === "string", "التعثّر يظهر لصاحب الكفالة", month);
  await send("3", {
    kind: "payment.failed",
    payment_id: "pay_card_3",
    subscription_status: "past_due",
    occurred_at: daysAgo(2),
  });
  const told = await notices("payment_failed");
  check(
    (await rows()).filter((r) => r["status"] === "failed").length === 1 && told.length === 1,
    "محاولتان لخصمٍ واحد: سطرٌ وإشعارٌ واحد",
    told,
  );
  check(
    String(told[0]!["body"]).includes("50 $") && !JSON.stringify(told).includes("اسمٌ لا يُذكر"),
    "الإشعار بالمبلغ وبلا اسم الطفل",
    told,
  );

  check(
    JSON.stringify(await cardPage(stranger)) === '{"ok":false,"reason":"not_found"}',
    "كفالة غيره لا تفتح له صفحة",
  );
  check(fakeCalls.length === 0, "ولا يُسأل المزوّد عنها");
  // صفحة المزوّد تعرض مشتريات بريد الدافع كلّها: لا تُفتح لمن دفع ببريدٍ آخر.
  check(
    JSON.stringify(await cardPage(uid)) === '{"ok":false,"reason":"no_card_page"}',
    "دافعٌ لا يُعرف بريده: لا صفحة",
  );
  setFakeCustomerEmail("fake_sub_card", "someone-else@example.test");
  check(
    JSON.stringify(await cardPage(uid)) === '{"ok":false,"reason":"other_email"}',
    "دافعٌ ببريدٍ آخر: لا صفحة، ويُقال له لماذا",
  );
  check(!fakeCalls.some((c) => c.action === "portal"), "ولم يُطلب من المزوّد رابطٌ لأيٍّ منهما");
  // عميلٌ أُنشئ ببريد الحساب، كما يُنشأ من صفحة الدفع التي تحمل بريده.
  await tx`update public.sponsorship_billing set customer_id = null, customer_email_hash = null
            where sponsorship_id = ${sponsorship}`;
  setFakeCustomerEmail("fake_sub_card", "e2e-sponsor@example.test");
  failNext("portal");
  check(
    JSON.stringify(await cardPage(uid)) === '{"ok":false,"reason":"try_later"}',
    "عطل المزوّد يقول «بعد قليل»",
  );
  const page = await cardPage(uid);
  check(page.ok && page.url.startsWith("https://"), "صفحة البطاقة تُفتح لصاحبها");
  const [customer] = await tx`select customer_id from public.sponsorship_billing
                               where sponsorship_id = ${sponsorship}`;
  check(Boolean(customer?.["customer_id"]), "وعميلٌ لم يكن معروفاً يُسأل عنه المزوّد ويُحفظ");
  const audit = await tx`select * from public.audit_log
                          where action = 'billing.portal_opened' and entity_id::text = ${sponsorship}`;
  check(
    audit.length === 1 && !/fake_cus|https/.test(JSON.stringify(audit)),
    "أثرٌ واحد لما سُلّم، بلا رابطٍ ولا رقم عميل",
    audit,
  );

  await send("4", {
    kind: "subscription.charged",
    payment_id: "pay_card_4",
    subscription_status: "active",
    occurred_at: daysAgo(1),
  });
  const after = await rows();
  const paidMonths = after.filter((r) => r["status"] === "paid").map((r) => r["month"]);
  check(
    after.length === 3 && paidMonths.length === 2 && paidMonths.includes(month),
    "ما استُرجع يملأ الشهر الذي تعثّر",
    after,
  );
  check((await pastDue()) === null, "ولا شيء متعثّراً بعده");

  await send("5", { kind: "subscription.cancelled" });
  await send("6", { kind: "subscription.cancelled" });
  const ended = await notices("other");
  check(
    ended.length === 1 && ended[0]!["entity"] === "sponsorship_provider_ended",
    "إلغاؤه من صفحة المزوّد يُقال له مرّةً واحدة",
    ended,
  );
  check(
    JSON.stringify(await cardPage(uid)) === '{"ok":false,"reason":"not_found"}',
    "ولا صفحة بطاقةٍ لكفالةٍ انتهت",
  );
}

/** نافذة `ReconcileDb`: الدالّة التي تعيد صفوفاً تصل مصفوفةً، كما تصل من PostgREST. */
function reconcileDb(tx: Tx): ReconcileDb {
  return {
    rpc: async (fn, args = {}) => {
      const [set] = await tx`select proretset from pg_proc
                              where proname = ${fn} and pronamespace = 'public'::regnamespace`;
      if (!set?.["proretset"]) return rpc(tx, fn, args);
      const keys = Object.keys(args);
      const list = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
      const [x] = await tx.unsafe(
        `select coalesce(jsonb_agg(d), '[]') as r from public.${fn}(${list}) d`,
        keys.map((k) => (Array.isArray(args[k]) ? `{${args[k].join(",")}}` : String(args[k]))),
      );
      return { data: x!["r"] as unknown, error: null };
    },
  };
}

/** ملفٌّ جُمّد وخصمُه بعد يومين: يتوقّف لدى المزوّد، ولا يعود برفع التجميد بل بضغطة صاحبه وحده. */
async function stoppedCharge(tx: Tx) {
  console.log("▸ خصمٌ أوقفته المنصّة");
  const uid = randomUUID();
  const stranger = randomUUID();
  const admin = randomUUID();
  const orphan = randomUUID();
  const sponsorship = randomUUID();
  await tx`insert into auth.users (id, email, email_confirmed_at) values
             (${uid}, 'stop-sponsor@example.test', now()),
             (${stranger}, 'stop-stranger@example.test', now()),
             (${admin}, 'stop-admin@example.test', now())`;
  await tx`insert into public.user_roles (user_id, role) values (${admin}, 'admin')`;
  await tx`insert into public.orphans (id, code, display_name, monthly_need, currency, status, approved_at, country, country_code)
           values (${orphan}, 'E2E-3', 'اسمٌ لا يُذكر هنا', 100, 'USD', 'approved', now(), 'SN', 'SN')`;
  await tx`insert into public.sponsorships (id, orphan_id, sponsor_id, amount, currency, status, provider)
           values (${sponsorship}, ${orphan}, ${uid}, 50, 'USD', 'pending_payment', 'fake')`;
  await tx`update public.platform_settings set payments_on_hold = false where id`;
  resetFake();
  const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
  const send = async (n: string, event: Record<string, unknown>) => {
    const res = await deliver(tx, {
      id: `evt_stop_${n}`,
      sponsorship_id: sponsorship,
      subscription_id: "fake_sub_stop",
      amount: 50,
      currency: "USD",
      ...event,
    });
    check(res.status === 200, `الحدث ${n} يمرّ بالمعالج`, res);
  };
  /** نداءٌ بجلسة صاحبه، بعاملٍ ثانٍ للمدير */
  const asUser = async (user: string, aal: string, call: string) => {
    const claims = JSON.stringify({ sub: user, role: "authenticated", aal });
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx.unsafe("set local role authenticated");
    const [x] = await tx.unsafe(`select ${call} as r`);
    await tx.unsafe("reset role");
    return x!["r"] as Record<string, unknown>;
  };
  const state = async () => {
    const giving = (await asUser(uid, "aal1", "public.my_giving_state()")) as unknown as {
      sponsorships: { id: string; charge: string }[];
    };
    const [s] = await tx`select status from public.sponsorships where id = ${sponsorship}`;
    return `${s!["status"]} ${giving.sponsorships.find((x) => x.id === sponsorship)?.charge}`;
  };
  const asked = (action: string) => fakeCalls.filter((c) => c.action === action).length;
  const reconcile = () => runMoneyReconcile(reconcileDb(tx), fakeProvider);
  const press = async (userId: string) =>
    JSON.stringify(
      await resumeCharge(
        {
          rpc: (fn, args) => rpc(tx, fn, args),
          allowed: async () => true,
          provider: async (id) => (id === "fake" ? fakeProvider : null),
          onError: () => {},
        },
        { userId, sponsorshipId: sponsorship },
      ),
    );
  const refused = (reason: string) => JSON.stringify({ ok: false, reason });
  const notices = async () =>
    (await tx`select title, body, entity from public.notifications
               where user_id = ${uid} order by created_at, id`) as unknown as Record<
      string,
      unknown
    >[];

  await send("1", {
    kind: "payment.succeeded",
    payment_id: "pay_stop_1",
    occurred_at: day(-28),
    next_charge_at: day(2),
    subscription_status: "active",
  });
  await reconcile();
  check(
    (await state()) === "active on" && fakeCalls.length === 0,
    "كفالةٌ جارية لا يمسّها الإيقاف",
  );

  const frozen = await asUser(
    admin,
    "aal2",
    `public.admin_orphan_freeze('${orphan}', 'سببٌ داخلي لا يُذكر', 'documents')`,
  );
  check(frozen["ok"] === true, "جُمّد الملف", frozen);
  const before = (await notices()).length;
  failNext("pause");
  await reconcile();
  check(
    (await state()) === "active on" && asked("pause") === 1,
    "رفض المزوّد: لم يُقل للكافل إنه توقّف",
  );
  await reconcile();
  check(
    (await state()) === "paused stopped" && asked("pause") === 2,
    "أُعيد الطلب فتوقّف الخصم لدى المزوّد",
    fakeCalls,
  );
  await send("2", { kind: "subscription.paused", subscription_status: "paused" });
  await reconcile();
  check(
    (await state()) === "paused stopped" && asked("pause") === 2 && asked("cancel") === 0,
    "ولا يُطلب مرّتين، ولا يُلغى اشتراك",
  );
  check((await notices()).length === before, "ولا إشعار بالإيقاف", await notices());
  check(
    (await press(uid)) === refused("not_released") && asked("resume") === 0,
    "ضغطةٌ والملف مجمّد لا تصل المزوّد",
  );

  const open = await asUser(admin, "aal2", `public.admin_orphan_unfreeze('${orphan}')`);
  check(open["ok"] === true, "رُفع التجميد", open);
  await reconcile();
  await reconcile();
  check(
    (await state()) === "paused released" && asked("resume") === 0,
    "ما زال متوقّفاً: لا يعود من تلقاء نفسه",
    fakeCalls,
  );
  check(
    (await press(stranger)) === refused("not_released") && asked("resume") === 0,
    "وضغطةُ غيره لا تعيده",
  );

  failNext("resume");
  check(
    (await press(uid)) === refused("busy") && (await state()) === "paused released",
    "جواب المزوّد لم يصل: لا يُقال «عادت»",
  );
  check(
    (await press(uid)) === refused("busy") && asked("resume") === 1,
    "وضغطتان في دقيقةٍ طلبٌ واحد",
  );
  // الوقت ثابتٌ داخل المعاملة: دقيقتان مضتا.
  await tx`update public.transfer_charge_stops set resume_asked_at = now() - interval '2 minutes'
            where sponsorship_id = ${sponsorship}`;
  check((await press(uid)) === '{"ok":true}', "ضغط صاحبها «تابع الكفالة»");
  check((await state()) === "active on" && asked("resume") === 2, "فعاد الخصم لدى المزوّد");
  await send("3", { kind: "subscription.resumed", subscription_status: "active" });
  await send("4", {
    kind: "subscription.charged",
    payment_id: "pay_stop_2",
    subscription_status: "active",
    occurred_at: day(0),
  });
  await reconcile();
  const [due] = await tx`select count(*)::int as n from public.transfer_exclusions e
                           join public.sponsorship_payments p on p.id = e.payment_id
                          where p.sponsorship_id = ${sponsorship}`;
  check(
    (await state()) === "active on" && asked("pause") === 2 && due!["n"] === 0,
    "والخصم بعد ضغطته شهرٌ كغيره، لا مبلغٌ يُردّ",
    due,
  );
  const told = await notices();
  check(
    told.length === before + 1 && told.every((n) => n["entity"] !== "sponsorship_charge_mistake"),
    "وله إيصاله وحده",
    told,
  );
  check(
    !/اسمٌ لا يُذكر هنا|سببٌ داخلي/.test(JSON.stringify(told)),
    "ولا اسم طفلٍ ولا سبب في شيءٍ وصله",
  );

  // جوابٌ يضيع بعد أن نُفّذ الطلب، وخصمٌ سبق الإيقاف ويصل خبره بعده.
  await tx`update public.sponsorship_billing set next_charge_on = now() + interval '1 day'
            where sponsorship_id = ${sponsorship}`;
  await asUser(
    admin,
    "aal2",
    `public.admin_orphan_freeze('${orphan}', 'سببٌ داخلي لا يُذكر', 'documents')`,
  );
  loseNextAnswer("pause");
  await reconcile();
  check(
    (await state()) === "paused stopped" && asked("pause") === 3,
    "نُفّذ الإيقاف وضاع جوابه: تُقرأ حاله من المزوّد، فلا يُنسى اشتراكٌ موقوف",
  );
  await send("5", {
    kind: "subscription.charged",
    payment_id: "pay_stop_3",
    subscription_status: "active",
    occurred_at: day(-0.1),
  });
  const [late] = await tx`select count(*)::int as n from public.transfer_exclusions e
                            join public.sponsorship_payments p on p.id = e.payment_id
                           where p.sponsorship_id = ${sponsorship}`;
  const last = await notices();
  check(
    (await state()) === "paused stopped" &&
      late!["n"] === 0 &&
      last.length === told.length + 1 &&
      last.every((n) => n["entity"] !== "sponsorship_charge_mistake"),
    "وخصمٌ سبق الإيقاف شهرٌ عاديّ: لا اعتذار، ولا ردّ، ولا يعود به الخصم",
    last,
  );
  await asUser(admin, "aal2", `public.admin_orphan_unfreeze('${orphan}')`);
  await reconcile();
  loseNextAnswer("resume");
  check(
    (await press(uid)) === '{"ok":true}' && (await state()) === "active on",
    "وعاد الخصم وضاع جوابه: يُقال «عادت» لأن المزوّد يقولها",
  );
}

/** دعمٌ دُفع ببريد العمل ثم رُبط بحسابٍ بالبريد الشخصيّ عبر `guest-claim-flow` نفسه. */
async function crossEmail(tx: Tx) {
  console.log("▸ الربط ببريدٍ مختلف");
  const uid = randomUUID();
  await tx`insert into auth.users (id, email, email_confirmed_at) values (${uid}, 'e2e-home@example.test', now())`;
  const token = randomUUID();
  const guest = await must<string>(tx, "create_guest_support", {
    _support_kind: "in_kind",
    _target_type: "country",
    _target: "LK",
    _amount: 12,
    _currency: "USD",
    _country: "LK",
    _token_hash: hash(token),
    _payer_country: "LK",
    _payer_country_source: "explicit",
  });
  const session = await fakeProvider.createCheckout({
    guestSupportId: guest,
    idempotencyKey: guest,
    recurring: false,
    amount: 12,
    currency: "USD",
    description: "e2e",
    returnUrl: "https://example.test/support/thanks",
    cancelUrl: "https://example.test/support",
  } as Parameters<typeof fakeProvider.createCheckout>[0]);
  const paid = await deliver(tx, {
    id: `evt_${guest}_1`,
    kind: "payment.succeeded",
    guest_support_id: guest,
    checkout_id: session.providerCheckoutId,
    payment_id: `pay_${guest}_1`,
    email: "e2e-work@example.test",
    amount: 12,
    currency: "USD",
  });
  check(paid.status === 200, "الدفع ببريد العمل", paid);
  check(
    (await claimAs(tx, uid, hash(token)))["code"] === "email_mismatch",
    "البريد المختلف وحده يُرفض",
  );

  const mails: { to: string; pin: string }[] = [];
  const begun = await beginCrossProof(
    {
      rpc: (fn, args) => rpc(tx, fn, args),
      sendCode: async (to, pin) => {
        mails.push({ to, pin });
        return { error: null };
      },
    },
    hash(token),
    uid,
  );
  check(begun.ok && mails[0]?.to === "e2e-work@example.test", "الرمز إلى بريد الدفع", begun);

  const asUser = async (fn: string, args: Record<string, unknown>) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: uid, role: "authenticated" })}, true)`;
    await tx.unsafe("set local role authenticated");
    try {
      return await rpc(tx, fn, args);
    } finally {
      await tx.unsafe("reset role");
    }
  };
  const linked = await confirmCrossClaim(asUser, hash(token), mails[0]!.pin, true);
  check(linked.ok && linked.code === "claimed", "الربط العابر بالرمز والموافقة", linked);
  const again = await confirmCrossClaim(asUser, hash(token), mails[0]!.pin, true);
  check(!again.ok && again.code === "used", "الربط لا يتكرّر", again);
  const [g] =
    await tx`select claimed_by, claim_channel from public.guest_supports where id = ${guest}`;
  check(
    g!["claimed_by"] === uid && g!["claim_channel"] === "cross_email",
    "الدعم في الحساب الآخر",
    g,
  );
  const [n] =
    await tx`select count(*)::int as n from public.guest_claim_transfers where guest_support_id = ${guest}`;
  check(n!["n"] === 1, "سجلّ الربط العابر", n);
}

/** صاحب حسابٍ يدفع كما يدفع الضيف: الربط لحظة الدفع بمن بدأه، ولو دفع ببريدٍ آخر. */
async function accountPay(tx: Tx) {
  console.log("▸ دعمٌ من حسابٍ مسجَّل");
  const uid = randomUUID();
  await tx`insert into auth.users (id, email, email_confirmed_at) values (${uid}, 'e2e-account@example.test', now())`;
  const token = randomUUID();
  const guest = await must<string>(tx, "create_guest_support", {
    _support_kind: "in_kind",
    _target_type: "country",
    _target: "LK",
    _amount: 50,
    _currency: "USD",
    _country: "LK",
    _token_hash: hash(token),
    _ip_hash: null,
    _payer_country: "LK",
    _payer_country_source: "explicit",
    _account: uid,
  });
  const session = await fakeProvider.createCheckout({
    guestSupportId: guest,
    idempotencyKey: guest,
    recurring: false,
    amount: 50,
    currency: "USD",
    description: "e2e",
    returnUrl: "https://example.test/support/thanks",
    cancelUrl: "https://example.test/support",
  } as Parameters<typeof fakeProvider.createCheckout>[0]);
  const paid = {
    id: `evt_${guest}_1`,
    kind: "payment.succeeded",
    guest_support_id: guest,
    checkout_id: session.providerCheckoutId,
    payment_id: `pay_${guest}_1`,
    email: "e2e-other-card@example.test",
    amount: 50,
    currency: "USD",
  };
  const first = await deliver(tx, paid);
  check(first.status === 200, "دفعة الحساب تمرّ بالمعالج نفسه", first);
  check((await deliver(tx, paid)).body === "already processed", "إعادتها بلا أثر");
  const [g] = await tx`select status, claimed_by, claim_channel, pledge_id
                         from public.guest_supports where id = ${guest}`;
  check(
    g!["status"] === "claimed" && g!["claimed_by"] === uid && g!["claim_channel"] === "account",
    "الدعم مربوطٌ بمن بدأه، والبريد غير بريده",
    g,
  );

  const receipt = await must<Record<string, unknown>>(tx, "public_guest_receipt", {
    _guest: guest,
    _token_hash: hash(token),
  });
  check(
    receipt["by_account"] === true &&
      receipt["claimable"] === false &&
      receipt["email_hint"] === null &&
      Number(receipt["amount"]) === 50 &&
      Boolean(receipt["receipt_no"]),
    "صفحة الشكر: إيصالٌ بلا مطالبة ولا بريد",
    receipt,
  );
  const mails = await tx`select user_id, kind, guest_mail from public.notifications
                          where entity = 'guest_support' and entity_id = ${guest}`;
  check(
    mails.length === 1 && mails[0]!["user_id"] === uid && mails[0]!["guest_mail"] === null,
    "إيصالٌ واحد لصاحب الحساب، ولا دعوة مطالبة إلى بريد البطاقة",
    mails,
  );

  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: uid, role: "authenticated" })}, true)`;
  await tx.unsafe("set local role authenticated");
  const [mine] = await tx`select public.my_pledges() as r`;
  await tx.unsafe("reset role");
  const rows = mine!["r"] as Record<string, unknown>[];
  check(
    rows.length === 1 && rows[0]!["once"] === true && Number(rows[0]!["amount"]) === 50,
    "«أثري» تراه دفعةً واحدة لا شهرية",
    rows,
  );

  const refunds = async () =>
    (await tx`select user_id, recipient_email, body from public.notifications
               where entity = 'guest_support' and entity_id = ${guest} and kind = 'other'
               order by created_at, id`) as unknown as Record<string, unknown>[];
  const part = await deliver(tx, {
    id: `evt_${guest}_part`,
    kind: "payment.refunded",
    guest_support_id: guest,
    payment_id: paid.payment_id,
    refunded_amount: 20,
    amount: 50,
    currency: "USD",
  });
  const partNotice = await refunds();
  check(
    part.status === 200 &&
      partNotice.length === 1 &&
      partNotice[0]!["user_id"] === uid &&
      partNotice[0]!["recipient_email"] === null &&
      String(partNotice[0]!["body"]).includes("20.00") &&
      String(partNotice[0]!["body"]).includes("30.00"),
    "الردّ الجزئي يصل صاحب الحساب لا بريد البطاقة",
    partNotice,
  );

  const refund = await deliver(tx, {
    id: `evt_${guest}_2`,
    kind: "payment.refunded",
    guest_support_id: guest,
    payment_id: paid.payment_id,
    refunded_amount: 30,
    amount: 50,
    currency: "USD",
  });
  check(refund.status === 200, "ردّ دفعة الحساب يمرّ", refund);
  const [after] = await tx`select g.status, p.status as pledge from public.guest_supports g
                             join public.support_pledges p on p.id = g.pledge_id where g.id = ${guest}`;
  check(
    after!["status"] === "refunded" && after!["pledge"] === "cancelled",
    "الردّ الكامل يُلغي التعهّد المرتبط",
    after,
  );
  const allNotices = await refunds();
  check(
    allNotices.length === 2 && allNotices.every((n) => n["user_id"] === uid),
    "وخبره إشعارٌ ثانٍ في الحساب وحده",
    allNotices,
  );
}

/** نُشر الكود قبل هجراته: يدفع الضيف، ويفشل كلّ خبر، ويسكت المزوّد. ثم تُطبَّق الهجرات ويمرّ الدور. */
async function missedEvents(tx: Tx) {
  console.log("▸ أخبارٌ سكت المزوّد عن إعادتها");
  const guest = await must<string>(tx, "create_guest_support", {
    _support_kind: "in_kind",
    _target_type: "country",
    _target: "LK",
    _amount: 25,
    _currency: "USD",
    _country: "LK",
    _token_hash: hash(randomUUID()),
    _payer_country: "LK",
    _payer_country_source: "explicit",
  });
  const paid = {
    kind: "payment.succeeded",
    guest_support_id: guest,
    checkout_id: `chk_${guest}`,
    payment_id: `pay_${guest}`,
    email: "e2e-missed@example.test",
    amount: 25,
    currency: "USD",
  };
  const back = { ...paid, kind: "payment.refunded", refunded_amount: 5, refunded_currency: "USD" };
  const fns = await tx`select oid::regprocedure::text as sig, proname as name from pg_proc
                        where proname in ('record_guest_payment', 'mark_guest_payment')`;
  const away = (sig: string, name: string) => sig.replace(name, `${name}_away`);
  for (const f of fns) await tx.unsafe(`alter function ${f["sig"]} rename to ${f["name"]}_away`);
  const lost = [
    await deliver(tx, { ...paid, id: `evt_${guest}_a` }),
    await deliver(tx, { ...back, id: `evt_${guest}_b` }),
    await deliver(tx, {
      ...paid,
      id: `evt_${guest}_c`,
      guest_support_id: null,
      payment_id: "pay_x",
    }),
  ];
  check(
    lost.every((r) => r.status === 500),
    "لا يُقال للمزوّد «وصل» وهو لم يُطبَّق",
    lost,
  );
  // مضت ثلاثة أيام: سكت المزوّد، والجلسةُ في عمر ما يُنهى من المهجور.
  await tx`update public.payment_events set created_at = now() - interval '3 days'
             + (ascii(right(provider_event_id, 1)) - 97) * interval '1 hour'
            where provider_event_id like ${`evt_${guest}%`}`;
  await tx`update public.guest_supports set created_at = now() - interval '3 days' where id = ${guest}`;
  const run = async () => (await runMoneyReconcile(reconcileDb(tx), fakeProvider)).events;
  const issues = async () =>
    (await tx`select provider_event_id as ev, status, amount::text as amount from public.money_issues
               where kind = 'event_unapplied' order by provider_event_id`) as unknown as Record<
      string,
      unknown
    >[];
  const pending = await run();
  check(JSON.stringify(pending) === '{"applied":0,"failed":3}', "ما دام لا يُطبَّق يبقى", pending);
  const open = await issues();
  check(
    open.length === 3 &&
      open.every((i) => i["status"] === "open") &&
      Number(open[1]!["amount"]) === 5,
    "وكلّ خبرٍ بندٌ واحد بمبلغه",
    open,
  );
  await run();
  check((await issues()).length === 3, "ولا يتكرّر بندُه كلّ ساعة");

  for (const f of fns)
    await tx.unsafe(
      `alter function ${away(f["sig"] as string, f["name"] as string)} rename to ${f["name"]}`,
    );
  const fixed = await run();
  check(
    JSON.stringify(fixed) === '{"applied":2,"failed":1}',
    "بعد الهجرات يُطبَّق ما فات في أوّل دور",
    fixed,
  );
  const row = await guestRow(tx, guest);
  check(
    row["status"] === "paid" && Number(row["refunded_amount"]) === 5,
    "الدفعة مقيَّدة قبل أن تُعدّ جلستُها مهجورة، وردُّها بعدها",
    row,
  );
  // رُدّ بعضها قبل أن يصل خبرُها: رسالةٌ واحدة تقول الاثنين بلغتيها، لا «وصل» ثم «رُدّ».
  const mails = await tx`select title, body, guest_mail from public.notifications
                          where entity = 'guest_support' and entity_id = ${guest}`;
  const said = String(mails[0]?.["body"]);
  check(
    mails.length === 1 &&
      said.includes("25.00 USD") &&
      said.includes("رُدّ منه 5.00 USD") &&
      said.includes("of which 5.00 USD was refunded"),
    "ورسالةٌ واحدة: إيصالُها وفيه ما رُدّ منها",
    mails,
  );
  const left = (await issues()).filter((i) => i["status"] === "open");
  check(
    left.length === 1 && left[0]!["ev"] === `evt_${guest}_c`,
    "ولا يبقى إلا ما لا يُعرف صاحبه",
    left,
  );
  await tx`update public.money_issues set status = 'resolved', resolved_at = now() where kind = 'event_unapplied' and status = 'open'`;
  const quiet = await run();
  check(JSON.stringify(quiet) === '{"applied":0,"failed":0}', "وما أغلقه مديرٌ لا يُعاد", quiet);
}

class Rollback extends Error {}

try {
  await sql
    .begin(async (tx) => {
      await tx`update public.platform_settings set email_on_hold = false where id`;
      await tx`update public.countries set status = 'active' where code = 'LK'`;
      await oneOff(tx);
      await monthlyChild(tx);
      await failedCard(tx);
      await stoppedCharge(tx);
      await crossEmail(tx);
      await accountPay(tx);
      await missedEvents(tx);
      throw new Rollback();
    })
    .catch((e: unknown) => {
      if (!(e instanceof Rollback)) throw e;
    });
  console.log(`  ✓ ${passed} فحصاً`);
} catch (e) {
  console.error(`  ✗ ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}
