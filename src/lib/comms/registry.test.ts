import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeOutbox } from "./adapters/fake";
import { adapterById, emailAdapterFor, isAdapterReady, registeredAdapters } from "./registry";

afterEach(() => {
  vi.unstubAllEnvs();
  fakeOutbox.reset();
});

describe("comms registry", () => {
  it("registers email and the test only fake", () => {
    expect(registeredAdapters().map((a) => a.id)).toEqual(["email", "fake"]);
    expect(adapterById("toString")).toBeNull();
    expect(adapterById("sms")).toBeNull();
  });

  it("every adapter honours the contract", () => {
    for (const a of registeredAdapters()) {
      const caps = a.capabilities();
      expect(["email", "sms", "whatsapp", "push"]).toContain(caps.channel);
      expect(typeof a.send).toBe("function");
      expect(typeof a.isConfigured("live")).toBe("boolean");
    }
  });

  it("the fake is never ready in live, even when flagged", () => {
    vi.stubEnv("COMMS_FAKE", "1");
    expect(isAdapterReady("fake", "live")).toBe(false);
    expect(isAdapterReady("fake", "test")).toBe(true);
    expect(emailAdapterFor("live").id).toBe("email");
    expect(emailAdapterFor("test").id).toBe("fake");
  });

  it("the fake needs an explicit flag", () => {
    vi.stubEnv("COMMS_FAKE", "");
    expect(isAdapterReady("fake", "test")).toBe(false);
    expect(emailAdapterFor("test").id).toBe("email");
  });

  it("email readiness follows its secret by name", () => {
    vi.stubEnv("LOVABLE_API_KEY", "");
    expect(isAdapterReady("email", "live")).toBe(false);
    vi.stubEnv("LOVABLE_API_KEY", "x");
    expect(isAdapterReady("email", "live")).toBe(true);
    expect(adapterById("email")?.capabilities().secretNames).toEqual(["LOVABLE_API_KEY"]);
  });

  it("the fake dedupes by key and reports suppression", async () => {
    const fake = adapterById("fake")!;
    const msg = { to: "a@example.test", templateData: { title: "t" } };
    await fake.send(msg, "k1");
    await fake.send(msg, "k1");
    expect(fakeOutbox.sent()).toHaveLength(1);
    fakeOutbox.suppress("B@example.test");
    await expect(fake.send({ ...msg, to: "b@example.test" }, "k2")).resolves.toEqual({
      sent: false,
      reason: "recipient_suppressed",
    });
  });
});
