import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { cleanTags, photoPaths, PROFILE_SECTIONS, profileErrorText } from "@/lib/child-profile";

const sql = readFileSync("supabase/migrations/20261228117000_child_profile_access.sql", "utf8");

describe("child profile disclosure", () => {
  it("mirrors the database section list", () => {
    for (const s of PROFILE_SECTIONS) expect(sql).toContain(`'${s}'`);
  });

  it("defaults every section to deny (grant or closed, never open)", () => {
    const seed =
      sql.match(/INSERT INTO public\.child_profile_sections[\s\S]*?ON CONFLICT/)?.[0] ?? "";
    expect(seed).not.toContain("trusted_sponsor");
    expect(seed).toContain("('health_summary', 'closed'");
  });

  it("records every read in the access log and the profile audit", () => {
    const view = sql.slice(sql.indexOf("FUNCTION public.child_profile_view"));
    expect(view).toContain("child_access_record");
    expect(view).toContain("'read'");
  });

  it("cleans tags like the database", () => {
    expect(cleanTags("VIP, field_visit، vip  x")).toEqual(["field_visit", "vip"]);
  });

  it("signs photo paths only from the photos section", () => {
    expect(photoPaths({})).toEqual([]);
    expect(
      photoPaths({
        photos: { items: [{ path: "a/b.jpg", poster_path: null }, { path: "a/b.jpg" }] },
      }),
    ).toEqual(["a/b.jpg"]);
  });

  it("names refusals without leaking database text", () => {
    expect(profileErrorText("mfa_required")).toContain("عاملٍ ثانٍ");
    expect(profileErrorText("some internal message")).toContain("تعذّر");
  });
});
