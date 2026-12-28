import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * هذه الملفّات الثلاثة يكتبها Lovable، وأضفنا إليها سطرين: طلبُ القاعدة يمرّ بالحدّ الزمنيّ (`src/lib/fetch-timeout.ts`).
 * إن أعاد توليدها ذهب السطران بلا خطأٍ ولا إنذار، وعادت قاعدةٌ بطيئة تُعلّق كلّ صفحة. يُعاد السطران كما هما هنا.
 */
const FILES = {
  "client.ts": "limitedFetch",
  "client.server.ts": "limitedReadFetch",
  "auth-middleware.ts": "limitedFetch",
};

describe("ملفّات Supabase المولَّدة تحمل الحدّ الزمنيّ", () => {
  it.each(Object.entries(FILES))("%s", (file, limited) => {
    const src = readFileSync(`src/integrations/supabase/${file}`, "utf8");
    const fix = `أعاد Lovable توليد ${file}: أعد استيراد ${limited} وإرجاعه في createSupabaseFetch`;
    expect(src, fix).toContain(`import { ${limited} } from "@/lib/fetch-timeout";`);
    expect(src, fix).toContain(`return ${limited}(input, { ...init, headers });`);
    // ولا طلب يخرج من غير هذا الباب.
    expect(src.match(/createSupabaseFetch\(SUPABASE_\w+!?\)/g), fix).toHaveLength(1);
    expect(src, fix).not.toMatch(/return fetch\(/);
  });
});
