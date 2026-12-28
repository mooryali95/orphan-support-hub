import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * لا شاشة ولا بريد ولا إشعار يقول «لم يُخصم منك شيء» عن دفعةٍ بدأت: قد يصل مالُها بعد لحظة، وقد
 * يكون وصل وننوي ردّه. يُقال ما نعرفه (حالُ الطلب، وما وصل)، وما يصل يظهر في مكانه. والمسموح:
 * المحاكاة، وتعهّدٌ سُجّل بلا دفع. ورسمُ الصفحات كلّها في `request-state.test.ts`.
 */
const SAID =
  /لم (يُخصم|يُدفع شيء|نحصّل|نخصم)|\b[Nn]othing (more )?(was|has been) (charged|paid)|\bnot (been )?charged/;
const ALLOWED = /محاكاة|التجربة|[Ss]imulat|\btrial\b|تعهّداً|\bpledge\b/;
const SKIP = /^src\/(components\/try|lib\/hall|i18n|integrations)\//;

describe("«لم يُخصم منك شيء»", () => {
  it("لا يقولها نصٌّ عن دفعةٍ بدأت", () => {
    const root = join(__dirname, "../..");
    const said = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" })
      .map((f) => `src/${f}`)
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !SKIP.test(f))
      .flatMap((f) =>
        readFileSync(join(root, f), "utf8")
          .split("\n")
          .filter((l) => SAID.test(l) && !ALLOWED.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l))
          .map((l) => `${f}: ${l.trim()}`),
      );
    expect(said).toEqual([]);
  });
});
