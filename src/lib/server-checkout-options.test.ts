import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const sql = readFileSync(
  resolve(root, "supabase/migrations/20261222100000_checkout_options_test_env.sql"),
  "utf8",
);
const fn = readFileSync(resolve(root, "src/lib/payment-routing.functions.ts"), "utf8");

describe("طرق بيئة الاختبار لا تتسرّب إلى live", () => {
  it("server_checkout_options للخادم وحده وتصفّي بالبيئة المطلوبة", () => {
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.server_checkout_options\(TEXT, TEXT\) FROM PUBLIC, anon, authenticated;/,
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.server_checkout_options\(TEXT, TEXT\) TO service_role;/,
    );
    expect(sql).toContain("r.env = _env");
    expect(sql).toContain("m->>'env' = _env");
  });

  it("live تبقى على public_checkout_options، والمفتاح المميّز في test وحدها", () => {
    expect(fn).toMatch(
      /env === "test"\s*\?[\s\S]*server_checkout_options[\s\S]*_env: "test"[\s\S]*:\s*await untypedRpc\(publicClient\(\)\)\.rpc\("public_checkout_options"/,
    );
  });
});
