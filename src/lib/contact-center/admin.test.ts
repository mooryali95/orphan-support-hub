import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { errorCode, normalizeSearch, replyOutcome, REVEAL_DAILY_CAP } from "./admin";

describe("وظيفة التواصل في الإدارة", () => {
  it("البحث ببريد كامل أو بلد، بلا محارف بدل", () => {
    expect(normalizeSearch({ email: " a@b.co " })).toEqual({
      email: "a@b.co",
      country: null,
      invalid: false,
    });
    expect(normalizeSearch({ country: "lk" })).toEqual({
      email: null,
      country: "LK",
      invalid: false,
    });
    expect(normalizeSearch({ email: "a%@b.co" }).invalid).toBe(true);
    expect(normalizeSearch({ email: "*@b.co" }).invalid).toBe(true);
    expect(normalizeSearch({ country: "LKA" }).invalid).toBe(true);
    expect(normalizeSearch({}).invalid).toBe(true);
  });

  it("الجهة في دولة أخرى والمعدومة رمزٌ واحد، وما عدا الرموز المعروفة «تعذّر»", () => {
    expect(errorCode("not_found")).toBe("not_found");
    expect(errorCode("reveal_cap")).toBe("reveal_cap");
    expect(errorCode("some database text")).toBe("failed");
  });

  it("نتيجة الرد كما قالتها البوابة", () => {
    expect(replyOutcome({ id: "1", state: "pending", reason: null })).toEqual({
      queued: true,
      reason: null,
    });
    expect(replyOutcome({ id: "1", state: "skipped", reason: "suppressed" })).toEqual({
      queued: false,
      reason: "suppressed",
    });
  });

  it("حد الكشف يطابق القاعدة، والدوال تمر بعميل المستخدم لا بالعميل المميّز", () => {
    const sql = readFileSync("supabase/migrations/20261223104000_contact_center_admin.sql", "utf8");
    expect(sql).toMatch(
      new RegExp(
        `cc_reveal_daily_cap\\(\\)\\s+RETURNS INTEGER LANGUAGE sql IMMUTABLE AS \\$\\$ SELECT ${REVEAL_DAILY_CAP} \\$\\$`,
      ),
    );
    const fns = readFileSync("src/lib/contact-center/admin.functions.ts", "utf8");
    expect(fns).not.toMatch(/client\.server|supabaseAdmin/);
    expect(fns).toMatch(/requireSupabaseAuth/);
  });

  it("الرد الفردي يمر بـ cc_enqueue ولا يكتب في notifications", () => {
    const sql = readFileSync("supabase/migrations/20261223104000_contact_center_admin.sql", "utf8");
    expect(sql).toMatch(/public\.cc_enqueue\(/);
    expect(sql).not.toMatch(/insert\s+into\s+(public\.)?notifications\b/i);
  });
});
