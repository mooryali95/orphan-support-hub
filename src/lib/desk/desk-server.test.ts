import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  draftItems,
  fromServerDraft,
  mergeHints,
  SERVER_DRAFT_FIELDS,
  toServerDraft,
} from "@/lib/desk/desk-server";
import { deskDraftEntry } from "@/lib/desk/desk.functions";
import { EMPTY_ENTRY } from "@/lib/desk/fast-entry";

const SQL = readFileSync(
  resolve(__dirname, "../../../supabase/migrations/20261209100000_desk_drafts.sql"),
  "utf8",
);

const full = {
  displayName: " أمينة  ",
  gender: "female",
  birthYear: "2015",
  region: "كولومبو",
  wamyRef: "LK-1",
  nationalId: "123456789",
};

describe("server drafts", () => {
  it("never carry the national ID or empty fields", () => {
    const d = toServerDraft({ ...full, region: "  " });
    expect(d).toEqual({
      displayName: "أمينة",
      gender: "female",
      birthYear: "2015",
      wamyRef: "LK-1",
    });
    expect(JSON.stringify(d)).not.toContain("123456789");
    expect(SERVER_DRAFT_FIELDS as readonly string[]).not.toContain("nationalId");
  });

  it("the server function rejects a national ID outright", () => {
    expect(deskDraftEntry.safeParse({ nationalId: "1" }).success).toBe(false);
    expect(deskDraftEntry.safeParse(toServerDraft(full)).success).toBe(true);
  });

  it("round trips into the form without the secret field", () => {
    const e = fromServerDraft({
      id: "a",
      entry: { ...toServerDraft(full), nationalId: "x" } as never,
      updated_at: "",
      expires_at: "",
    });
    expect(e.nationalId).toBe("");
    expect(e.displayName).toBe("أمينة");
    expect(fromServerDraft({ id: "b", entry: {}, updated_at: "", expires_at: "" })).toEqual(
      EMPTY_ENTRY,
    );
  });

  it("lists drafts as draft items, untitled when the name is empty", () => {
    const items = draftItems(
      [
        { id: "1", entry: { displayName: "علي" }, updated_at: "", expires_at: "" },
        { id: "2", entry: {}, updated_at: "", expires_at: "" },
      ],
      "بلا اسم",
    );
    expect(items.map((i) => [i.label, i.state])).toEqual([
      ["علي", "draft"],
      ["بلا اسم", "draft"],
    ]);
  });
});

describe("duplicate hints merge", () => {
  it("dedupes by id, puts same first and caps the list", () => {
    const out = mergeHints(
      [
        { id: "1", name: "احمد", kind: "near" },
        { id: "2", name: "أحمد", kind: "same" },
      ],
      [
        { id: "1", name: "احمد", kind: "near" },
        { id: "3", name: "احمدي", kind: "near" },
        { id: "4", name: "احمدو", kind: "near" },
      ],
    );
    expect(out.map((h) => h.id)).toEqual(["2", "1", "3"]);
  });

  it("treats unknown server kinds as near, never as same", () => {
    expect(mergeHints([{ id: "1", name: "x", kind: "merge" }], [])[0]?.kind).toBe("near");
  });
});

describe("desk migration", () => {
  const fns = SQL.split("CREATE OR REPLACE FUNCTION public.")
    .slice(1)
    .map((chunk) => [chunk, /^([a-z_]+)\(/.exec(chunk)?.[1] ?? ""] as const);

  it("checks country_can before anything else in every definer function", () => {
    const definers = fns.filter((m) => m[0].includes("SECURITY DEFINER"));
    expect(definers.map((m) => m[1]).sort()).toEqual([
      "desk_draft_delete",
      "desk_draft_list",
      "desk_draft_save",
      "desk_duplicate_hints",
    ]);
    for (const m of definers) {
      const body = m[0].slice(m[0].indexOf("BEGIN"));
      const first = body.split("\n").find((l) => l.trim().startsWith("IF"));
      expect(first, m[1]).toContain("public.country_can(_country, 'import')");
    }
  });

  it("matches duplicates on golden_canon and stays within the country", () => {
    const hints = fns.find((m) => m[1] === "desk_duplicate_hints")?.[0] ?? "";
    expect(hints).toContain("public.golden_canon(");
    expect(hints).toContain("public.golden_distance(");
    expect(hints).toContain("o.country_code = _country");
    // ما يراه المدخل من الطفل: المعرّف والرمز واسم العرض فقط.
    expect(hints).not.toMatch(/birth_date|guardian|photo|location|private/);
  });

  it("keeps drafts owned, without identity keys, and closed to visitors", () => {
    expect(SQL).toContain("user_id = auth.uid()");
    expect(SQL).toMatch(/CHECK \(NOT \(entry \?\| ARRAY\['nationalId'/);
    expect(SQL).toContain("REVOKE ALL ON public.desk_drafts FROM PUBLIC, anon, authenticated");
    expect(SQL).toContain("FROM PUBLIC, anon");
    expect(SQL).not.toMatch(/approved|orphan_field_state/);
  });

  it("is listed in the grants snapshot", () => {
    const grants = readFileSync(
      resolve(__dirname, "../../../supabase/tests/grants-verification.sql"),
      "utf8",
    );
    expect(grants).toContain("'desk_drafts|authenticated|SELECT|'");
  });
});
