import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { childStartRefusal } from "@/lib/payments.functions";
import { refuse } from "@/lib/start-refusals";
import { childSupportRefusal, insertRefusal, requestRefusal } from "./support-open";

const db = (answers: Record<string, unknown>) => ({
  rpc: async (fn: string) =>
    fn in answers
      ? { data: answers[fn], error: null }
      : { data: null, error: { message: "permission denied" } },
});

describe("childSupportRefusal", () => {
  it("lets a child through only where the money can be sent on", async () => {
    expect(await childSupportRefusal(db({ transfer_support_open: true }), "o")).toBeNull();
    expect(
      await childSupportRefusal(
        db({ transfer_support_open: false, golden_accepts_new_support: true }),
        "o",
      ),
    ).toEqual(refuse("country_not_ready"));
  });

  it("gives a held file the same neutral text as any closed file", async () => {
    expect(
      await childSupportRefusal(
        db({ transfer_support_open: false, golden_accepts_new_support: false }),
        "o",
      ),
    ).toEqual(refuse("child_under_verification"));
  });

  it("fails closed when the database does not answer", async () => {
    const failed = refuse("start_failed");
    expect(await childSupportRefusal(db({}), "o")).toEqual(failed);
    expect(await childSupportRefusal(db({ transfer_support_open: null }), "o")).toEqual(failed);
    expect(await childSupportRefusal(db({ transfer_support_open: false }), "o")).toEqual(failed);
  });

  it("is asked before a route is chosen, so a manual transfer is refused as well", () => {
    const src = readFileSync("src/lib/payments.functions.ts", "utf8");
    const start = src.slice(src.indexOf("export const startCheckout"));
    expect(start.indexOf("childSupportRefusal(supabaseAdmin")).toBeGreaterThan(0);
    expect(start.indexOf("childSupportRefusal(supabaseAdmin")).toBeLessThan(
      start.indexOf("pickCheckoutRoute"),
    );
    const guest = src.slice(src.indexOf("export const startGuestChildCheckout"));
    // the guest's gate is inside create_guest_child_support, before any provider session
    expect(guest.indexOf("create_guest_child_support")).toBeGreaterThan(0);
    expect(guest.indexOf("create_guest_child_support")).toBeLessThan(
      guest.indexOf("createCheckout"),
    );
    expect(childStartRefusal("country_not_ready")).toEqual(refuse("country_not_ready"));
  });

  it("stops a closed country before a pending sponsorship is written", () => {
    const src = readFileSync("src/lib/sponsorships.functions.ts", "utf8");
    const create = src.slice(src.indexOf("export const createSponsorship"));
    const gate = create.indexOf('refuse("country_not_ready")');
    expect(gate).toBeGreaterThan(0);
    expect(gate).toBeLessThan(create.indexOf(".insert("));
  });
});

describe("requestRefusal", () => {
  const door = (data: unknown) => requestRefusal(db({ request_door: data }), "s");

  it("sends no one to pay for a child another sponsor reached first", async () => {
    expect(await door({ code: "ok", left: "100 USD" })).toBeNull();
    expect(await door({ code: "child_taken", left: "0 USD" })).toEqual(refuse("child_taken"));
    expect(await door({ code: "request_too_big", left: "60.00 USD" })).toEqual(
      refuse("request_too_big", "60", "USD"),
    );
    // أُغلق الطلب أو بدأت كفالته بين السؤال وفتح الصفحة
    for (const code of ["sponsorship_ended", "sponsorship_not_due"] as const)
      expect(await door({ code, left: "100 USD" })).toEqual(refuse(code));
    // لم يُعرف: لا صفحة دفع
    expect(await requestRefusal(db({}), "s")).toEqual(refuse("start_failed"));
  });

  it("holds the child's place before any provider page exists", () => {
    const src = readFileSync("src/lib/payments.functions.ts", "utf8");
    const start = src.slice(src.indexOf("export const startCheckout"));
    const at = (t: string) => {
      const i = start.indexOf(t);
      expect(i, t).toBeGreaterThan(0);
      return i;
    };
    expect(at("requestRefusal(supabaseAdmin")).toBeLessThan(at(".insert({"));
    expect(at(".insert({")).toBeLessThan(at("provider.createCheckout("));
    // والرابط لا يخرج إلا وقد كُتب على الصفّ الذي يحجز
    expect(at("if (!linked)")).toBeLessThan(at("checkoutUrl: session.checkoutUrl"));
  });
});

describe("insertRefusal", () => {
  // كلّ رمزٍ ترفعه حوارس الإدراج على الكفالات: يمرّ من التنقية كما هو، فإن لم تكن له جملةٌ قرأه الكافل رمزاً
  const sql = readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"))
    .join("\n");
  const guards = new Set(
    [
      ...sql.matchAll(
        /BEFORE INSERT[^;]*? ON public\.sponsorships\s[^;]*?EXECUTE FUNCTION public\.(\w+)\(/g,
      ),
    ].map((m) => m[1]!),
  );
  const codes = [...guards].flatMap((fn) => {
    const from = sql.lastIndexOf(`FUNCTION public.${fn}()\n`);
    const body = sql.slice(from, sql.indexOf("END $", from));
    return [...body.matchAll(/RAISE EXCEPTION '([a-z][a-z0-9_]+)'/g)].map((m) => m[1]!);
  });

  it("words every code the insert guards raise", () => {
    expect(codes).toEqual(expect.arrayContaining(["child_reserved", "file_under_verification"]));
    expect(codes.filter((c) => !insertRefusal({ message: c }))).toEqual([]);
  });

  it("says that another sponsor came first when a visitor's paid month holds the child", () => {
    expect(insertRefusal({ message: "child_reserved" })).toEqual(refuse("child_taken"));
    const src = readFileSync("src/lib/sponsorships.functions.ts", "utf8");
    expect(src).toContain("insertRefusal(error)");
  });
});
