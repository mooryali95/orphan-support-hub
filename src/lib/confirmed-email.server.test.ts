import { describe, expect, it } from "vitest";

import { confirmedEmailOf } from "./confirmed-email.server";

const admin = (user: object | null) => ({
  auth: { admin: { getUserById: async () => ({ data: { user } }) } },
});

describe("confirmedEmailOf", () => {
  it("بريدٌ مؤكَّد وحده يُرسل إلى المزوّد", async () => {
    const email = "a@example.test";
    expect(await confirmedEmailOf(admin({ email, email_confirmed_at: "2026-01-01" }), "u")).toBe(
      email,
    );
    expect(await confirmedEmailOf(admin({ email, email_confirmed_at: null }), "u")).toBeUndefined();
    expect(await confirmedEmailOf(admin(null), "u")).toBeUndefined();
  });

  it("تعذّر القراءة لا يوقف الدفع", async () => {
    const down = {
      auth: {
        admin: {
          getUserById: async () => {
            throw new Error("down");
          },
        },
      },
    };
    expect(await confirmedEmailOf(down, "u")).toBeUndefined();
  });
});
