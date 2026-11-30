import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * مسار الصحّة (ARC-06): GET لمراقب التوفّر لا يُعيد إلا قيماً منطقية، وPOST
 * ينقر نبض HEARTBEAT_URL_OPS نجاحاً أو فشلاً، والسرّ شرطٌ في الطريقين.
 */
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));
vi.mock("@/lib/rate-limit", () => ({
  hitRateLimit: async () => ({ allowed: true }),
  identityOf: async () => "test",
  tooManyRequests: () => new Response("", { status: 429 }),
}));
vi.mock("@/lib/env.server", () => ({
  configSummary: () => ({ ok: true, errors: ["SECRET_NAME missing"], features: { email: true } }),
}));
const ping = vi.fn();
vi.mock("@/lib/heartbeat.server", () => ({ pingHeartbeat: ping }));

import { Route } from "@/routes/api/ops/health";

type Handler = (ctx: { request: Request }) => Promise<Response>;
const handlers = (Route.options as unknown as { server: { handlers: Record<string, Handler> } })
  .server.handlers;
const req = (method: string, token?: string) =>
  new Request("https://x.test/api/ops/health", {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });

beforeEach(() => {
  process.env["LOVABLE_CRON_SECRET"] = "s3cret";
  rpc.mockReset();
  ping.mockReset();
});
afterEach(() => {
  delete process.env["LOVABLE_CRON_SECRET"];
});

describe("/api/ops/health", () => {
  it("refuses GET and POST without the cron secret", async () => {
    expect((await handlers["GET"]!({ request: req("GET") })).status).toBe(401);
    expect((await handlers["POST"]!({ request: req("POST", "wrong") })).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("GET returns booleans only, never error text or variable names", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    const res = await handlers["GET"]!({ request: req("GET", "s3cret") });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toEqual({ ok: true, database: true, config_ok: true, features: { email: true } });
    expect(JSON.stringify(body)).not.toContain("SECRET_NAME");
  });

  it("GET answers 503 without the error text when the database is unreachable", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "connection refused at 10.0.0.1" } });
    const res = await handlers["GET"]!({ request: req("GET", "s3cret") });
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.database).toBe(false);
    expect(body.ok).toBe(false);
    expect(JSON.stringify(body)).not.toContain("10.0.0.1");
  });

  it("POST pings the ops heartbeat as failed when the run cannot be recorded", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const res = await handlers["POST"]!({ request: req("POST", "s3cret") });
    expect(res.status).toBe(503);
    expect(ping).toHaveBeenCalledWith("HEARTBEAT_URL_OPS", false);
  });

  it("POST pings ops and security heartbeats as healthy on a clean run", async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === "ops_record_run"
        ? { data: { level: "ok", notified: 0 }, error: null }
        : { data: fn === "security_events_recent" ? { count: 0 } : null, error: null },
    );
    const res = await handlers["POST"]!({ request: req("POST", "s3cret") });
    expect(res.status).toBe(200);
    expect(ping).toHaveBeenCalledWith("HEARTBEAT_URL_OPS", true);
    expect(ping).toHaveBeenCalledWith("HEARTBEAT_URL_SECURITY", true);
  });
});
