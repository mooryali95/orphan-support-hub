/**
 * من دفع أوّل شهرٍ بلا حساب ثم ربطه بعد أن أُلغي اشتراكه (`claimed_late`): يتابع كفالته من
 * `startCheckout` نفسه باشتراكٍ جديد، بمبلغها وعملتها كما بدأت. وكلّ موقوفةٍ غيرها لا تنتظر دفعاً.
 * التوجيه حقيقيّ (`routedChoice`)، والمنشور لكلّ دولةٍ في `h.routes`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { refuse, sentenceOf } from "@/lib/start-refusals";

type Result = { ok: boolean; code?: string; error?: string; checkoutUrl?: string };
type Handler = (a: { data: unknown; context: unknown }) => Promise<Result>;

const h = vi.hoisted(() => ({
  handlers: [] as unknown[],
  status: "paused",
  late: [] as Record<string, unknown>[] | null,
  open: true as boolean | null,
  file: false,
  held: false,
  check: "below" as string | null,
  charge: { charge_currency: "USD", charge_amount: 50 },
  /** الطرق المنشورة: الدولة ← عملاتها. `DEFAULT` لمن لا تُعرف دولته. */
  routes: {} as Record<string, string[]>,
  provider: "creem",
  refused: null as { message: string } | null,
  noCurrency: false,
  NoCurrency: class extends Error {},
  asked: [] as string[],
  inserted: [] as Record<string, unknown>[],
  session: null as Record<string, unknown> | null,
}));

vi.mock("@tanstack/react-start", () => ({
  createIsomorphicFn: () => ({ server: () => ({ client: () => async () => "ar" }) }),
  createServerFn: () => {
    const b = {
      middleware: () => b,
      validator: () => b,
      handler: (fn: unknown) => {
        h.handlers.push(fn);
        return fn;
      },
    };
    return b;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => new Request("https://example.test/"),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

/** جدولٌ يجيب عن كلّ سلسلةٍ بصفّه. */
const table = (row: unknown, onInsert?: (v: Record<string, unknown>) => void) => {
  const done = { data: h.refused && onInsert ? null : row, error: onInsert ? h.refused : null };
  const q: Record<string, unknown> = {
    single: async () => done,
    maybeSingle: async () => done,
    then: (ok: (v: unknown) => unknown) => Promise.resolve(done).then(ok),
  };
  for (const k of ["select", "eq", "is", "update", "delete"]) q[k] = () => q;
  q["insert"] = (v: Record<string, unknown>) => (onInsert?.(v), q);
  return q;
};
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => table({ id: "p1" }, (v) => h.inserted.push(v)),
    rpc: async (fn: string, args?: { _country?: string | null }) => {
      h.asked.push(fn);
      const answers: Record<string, unknown> = {
        claimed_late: h.late,
        transfer_support_open: h.open,
        golden_accepts_new_support: h.file,
        // كفالةٌ بدأت بأقلّ ممّا نُشر بعدها، وبأكثر ممّا بقي لحاجة الطفل
        sponsorship_amount_check: h.check,
        request_door: { code: "request_too_big", left: "10.00 USD" },
        public_checkout_options: {
          version: 1,
          methods: (h.routes[args?._country ?? "DEFAULT"] ?? h.routes["DEFAULT"] ?? []).map(
            (currency) => ({
              scope: args?._country && h.routes[args._country] ? args._country : "DEFAULT",
              priority: 1,
              provider: h.provider,
              method: "card",
              label_ar: "بطاقة",
              label_en: "Card",
              currency,
              min: null,
              max: null,
              recurring: true,
            }),
          ),
        },
      };
      return { data: answers[fn] ?? null, error: null };
    },
  },
}));
vi.mock("@/lib/payments", () => ({
  CurrencyNotSupportedError: h.NoCurrency,
  loadStoppedProviders: async () => new Set(),
  paymentProvider: () => ({ id: h.provider }),
  providerById: (id: string) => ({
    id,
    supportsRecurring: () => true,
    createCheckout: async (o: Record<string, unknown>) => {
      if (h.noCurrency) throw new h.NoCurrency();
      h.session = o;
      return { checkoutUrl: "https://pay.test/c", providerCheckoutId: "ch_1" };
    },
  }),
}));
vi.mock("@/lib/payments/registry", () => ({
  isProviderReady: () => true,
  paymentEnv: () => "live",
}));
vi.mock("@/lib/fx-snapshot.server", () => ({
  displaySnapshotFor: async () => ({ ok: true, columns: {} }),
}));
vi.mock("@/lib/rate-limit", () => ({ hitRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/confirmed-email.server", () => ({ confirmedEmailOf: async () => "s@example.test" }));

const mine = () => ({
  id: "11111111-1111-4111-8111-111111111111",
  amount: 46,
  currency: "EUR",
  type: "monthly",
  status: h.status,
  orphan_id: "22222222-2222-4222-8222-222222222222",
  orphans: { display_name: "سلمى", country_code: "LK" },
  ...h.charge,
});
await import("@/lib/payments.functions");
const start = (data: Record<string, unknown> = {}) =>
  (h.handlers[1] as Handler)({
    data: { sponsorshipId: mine().id, storedCountry: "SA", ...data },
    context: {
      userId: "u1",
      supabase: {
        from: () => table(mine()),
        rpc: async () => ({
          data: { payments_on_hold: h.held, payments_hold_reason: "موقوف" },
          error: null,
        }),
      },
    },
  });

/** غيّر مبلغها بعد أن ربطها. */
const changed = () => ({ continue_by: "2027-02-08", agreed: false, payer_country: "SA" });
const reset = () =>
  Object.assign(h, {
    status: "paused",
    late: [{ continue_by: "2027-02-08", agreed: true, payer_country: "SA" }],
    open: true,
    file: false,
    held: false,
    check: "below",
    charge: { charge_currency: "USD", charge_amount: 50 },
    routes: { DEFAULT: ["USD"] },
    provider: "creem",
    refused: null,
    noCurrency: false,
    asked: [],
    inserted: [],
    session: null,
  });
beforeEach(() => void reset());

describe("continuing a sponsorship that was claimed after its subscription was cancelled", () => {
  it("opens a new monthly subscription at the amount and currency it started with", async () => {
    expect(await start()).toMatchObject({ ok: true, checkoutUrl: "https://pay.test/c" });
    expect(h.session).toMatchObject({ amount: 50, currency: "USD", recurring: true });
    expect(h.inserted).toEqual([expect.objectContaining({ amount: 50, status: "pending" })]);
    // مكانُه محفوظٌ له ومبلغُه متّفقٌ عليه من قبل: لا يُسأل عنهما من جديد
    expect(h.asked).not.toContain("request_door");
    expect(h.asked).not.toContain("sponsorship_amount_check");
  });

  // المانع مرّةً تجميدٌ أو بلاغ، ومرّةً إعدادُ تحويلٍ أو طريقةُ دفع: جوابٌ واحد لا يُعرف منه أيُّها، ولا يلومه.
  it("gives one answer for every obstacle, and it says what happens and whom to write to", async () => {
    const obstacles: [string, Partial<typeof h>, object][] = [
      ["the child's file", { open: false }, {}],
      ["the transfer setting", { open: false, file: true }, {}],
      ["a failed read", { open: null }, {}],
      ["no method in this currency", { routes: { DEFAULT: ["EUR"] } }, { unavailable: true }],
      ["a bank transfer only", { provider: "manual" }, { unavailable: true }],
      ["collection on hold", { held: true }, { onHold: true }],
      ["no published amount in this currency", { check: "currency", late: [changed()] }, {}],
      ["the database refused the page", { refused: { message: "child_taken" } }, {}],
      ["the provider takes no such currency", { noCurrency: true }, {}],
    ];
    const answer = refuse("late_not_now", "2027-02-08");
    for (const [name, put, flags] of obstacles) {
      reset();
      Object.assign(h, put);
      expect(await start({ allowManual: true }), name).toEqual({ ok: false, ...answer, ...flags });
      expect(h.session, name).toBeNull();
    }
    const en = sentenceOf("late_not_now", ["2027-02-08"], "en")!;
    expect(answer.error).toMatch(/قبل [^.]*2027[^.]* انتهت.*راسلنا/);
    expect(en).toMatch(/before [^.]*2027[^.]*, it ends.*write to us/);
    expect(`${answer.error} ${en}`).not.toMatch(
      /جديدة|التحقّق|اختر|\bnew\b|verif|choose|2027-02-08/i,
    );
  });

  it("asks for the published amount only when the amount or currency is no longer the agreed one", async () => {
    h.late = [changed()];
    for (const [verdict, code] of [
      ["below", "amount_below"],
      ["above", "amount_fixed"],
    ] as const) {
      h.check = verdict;
      expect(await start(), verdict).toEqual({ ok: false, ...refuse(code) });
    }
    h.check = "ok";
    expect(await start()).toMatchObject({ ok: true });
  });

  // الجهاز لا يعرف دولته، أو يعرف أخرى: لا قائمةَ دولٍ في صفحة المتابعة، والدولة التي دفع منها محفوظة.
  it("finds the method of the country the first month was paid from", async () => {
    h.routes = { DEFAULT: ["USD"], EG: ["EGP"], KW: ["SAR"], SA: ["SAR"] };
    h.charge = { charge_currency: "SAR", charge_amount: 190 };
    for (const [device, country, source] of [
      [null, "SA", "account"],
      ["EG", "SA", "account"],
      ["KW", "KW", "stored"],
    ] as const) {
      Object.assign(h, { inserted: [], session: null });
      expect(await start({ storedCountry: device }), String(device)).toMatchObject({ ok: true });
      expect(h.session).toMatchObject({ amount: 190, currency: "SAR" });
      expect(h.inserted).toEqual([
        expect.objectContaining({ payer_country: country, payer_country_source: source }),
      ]);
    }
  });

  // طُلب إنهاؤها أو مضى يومها: السطر موجودٌ بلا موعد. وكلّ موقوفةٍ غيرها بلا سطر.
  it("opens nothing for a sponsorship that may not be continued, or was never claimed late", async () => {
    const none = { continue_by: null, agreed: true, payer_country: "SA" };
    for (const [name, put, code] of [
      ["ending", { late: [none] }, "sponsorship_not_due"],
      ["paused", { late: [] }, "sponsorship_not_due"],
      ["running", { status: "active" }, "sponsorship_not_due"],
      ["unread", { late: null }, "start_failed"],
    ] as const) {
      reset();
      Object.assign(h, put);
      expect(await start(), name).toEqual({ ok: false, ...refuse(code) });
      expect(h.inserted, name).toEqual([]);
    }
  });
});
