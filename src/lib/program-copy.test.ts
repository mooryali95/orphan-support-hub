import { readdirSync, readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { PROGRAM_COPY } from "@/lib/program-copy";
import { copyOf } from "@/lib/locale";

it("كلّ برنامجٍ تكتبه الهجرات له نصّه باللغتين: لا بطاقةً عربية في الصفحة الإنجليزية (S19)", () => {
  const dir = "supabase/migrations";
  const slugs = new Set<string>();
  for (const f of readdirSync(dir)) {
    const sql = readFileSync(`${dir}/${f}`, "utf8");
    for (const part of sql.split("INSERT INTO public.programs").slice(1))
      for (const [, slug] of part
        .split(";")[0]!
        .matchAll(/(?:\(|SELECT)\s*'([a-z]+(?:-[a-z]+)+)'/g))
        slugs.add(slug!);
  }
  expect([...slugs]).toContain("ahliyyah-foundational");
  for (const locale of ["ar", "en"] as const) {
    const { programs } = copyOf(PROGRAM_COPY, locale);
    expect([...slugs].filter((s) => !programs[s])).toEqual([]);
  }
  expect(JSON.stringify(copyOf(PROGRAM_COPY, "en"))).not.toMatch(/[\u0600-\u06ff]/);
});

it("ولا كلمةَ عربية في نصٍّ إنجليزيّ من الفهرس", () => {
  const { entries } = JSON.parse(readFileSync("src/i18n/catalog.json", "utf8")) as {
    entries: Record<string, { en?: string }>;
  };
  const bad = Object.entries(entries).filter(([, e]) => /[\u0621-\u064a]{2,}/.test(e.en ?? ""));
  expect(bad.map(([k]) => k)).toEqual([]);
});
