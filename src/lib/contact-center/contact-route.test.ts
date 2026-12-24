import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `POST /api/comms/contact`: من دخل بحسابٍ مؤكَّد البريد يرسل بلا captcha وببريد حسابه، فلا يبقى بلا
 * بابٍ إلى إنسان حين لا يُضبط مفتاحها. والزائر لا يمرّ بلا captcha، ولا يصير غيره برمزٍ لا يُعرف.
 */
const rpc = vi.fn(async (_db: unknown, _name: string, _args: Record<string, unknown>) => ({
  ok: true as const,
  data: { conversation_id: "c" },
}));
const users: Record<string, { email: string; email_confirmed_at: string | null }> = {
  good: { email: "mariama@example.test", email_confirmed_at: "2026-12-01T00:00:00Z" },
  unconfirmed: { email: "new@example.test", email_confirmed_at: null },
};
vi.mock("@/lib/rpc-call", () => ({ callRpc: rpc }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: { getUser: async (t: string) => ({ data: { user: users[t] ?? null } }) },
  },
}));

type Handler = (c: { request: Request }) => Promise<Response>;
const { Route } = await import("@/routes/api/comms/contact");
const { GET, POST } = (
  Route.options as unknown as { server: { handlers: { GET: Handler; POST: Handler } } }
).server.handlers;

const send = (token: string | null, email = "someone@example.test") =>
  POST({
    request: new Request("https://example.test/api/comms/contact", {
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: JSON.stringify({
        email,
        category: "payment",
        subject: "INV-2026-000001",
        body: "أين إيصال دفعتي؟ لا أجده.",
        locale: "ar",
        captchaToken: "account",
      }),
    }),
  });

beforeEach(() => {
  rpc.mockClear();
  vi.stubEnv("COMMS_ENV", "live");
  vi.stubEnv("COMMS_CAPTCHA_SECRET", "");
  vi.stubEnv("COMMS_CAPTCHA_SITE_KEY", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "salt");
});
afterEach(() => void vi.unstubAllEnvs());

describe("نموذج التواصل بلا مفتاح captcha", () => {
  it("يرسل الداخل بحسابه، وبريده من حسابه لا من النموذج", async () => {
    const res = await send("good", "other@example.test");
    expect(res.status).toBe(200);
    expect(rpc.mock.calls[0]![1]).toBe("public_contact_submit");
    expect(rpc.mock.calls[0]![2]).toMatchObject({
      _email: "mariama@example.test",
      _category: "payment",
      _subject: "INV-2026-000001",
    });
    // الملح سرّ الخادم، لا كلمةٌ معروفة
    const { hashIp } = await import("@/lib/contact-center/contact-form");
    expect(rpc.mock.calls[0]![2]["_ip_hash"]).toBe(hashIp("unknown", "salt"));
  });

  it("ولا يرسل زائرٌ ولا رمزٌ مجهول ولا بريدٌ لم يؤكَّد", async () => {
    for (const token of [null, "forged", "unconfirmed"]) {
      expect((await send(token)).status, String(token)).toBe(503);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("وتقول الصفحة من أوّلها إن الإرسال للزائر مغلق ما نقص أيّ المفتاحين", async () => {
    const open = async () =>
      (
        (await (
          await GET({ request: new Request("https://example.test/api/comms/contact") })
        ).json()) as { open: boolean }
      ).open;
    expect(await open()).toBe(false);
    vi.stubEnv("COMMS_CAPTCHA_SECRET", "secret");
    expect(await open()).toBe(false);
    vi.stubEnv("COMMS_CAPTCHA_SITE_KEY", "site");
    expect(await open()).toBe(true);
  });
});
