import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

// @ts-expect-error سكربت .mjs بلا أنواع
import { answer, standIn } from "../../scripts/visual-backend.mjs";

describe("قاعدة اللقطات البديلة", () => {
  it("سجلّ المكاتب ثابت، وما لا تحتاجه اللقطات خطأٌ لا اتصال", () => {
    const [status, body] = answer("/rest/v1/rpc/public_offices_map");
    expect(status).toBe(200);
    expect(JSON.parse(body).length).toBeGreaterThan(30);
    expect(answer("/rest/v1/orphans")[0]).toBe(503);
  });

  it("تجيب عن القاعدة وحدها", async () => {
    const real = vi.fn(async () => new Response("real"));
    const f = standIn(real as never, () => "https://db.test");
    expect((await f("https://db.test/rest/v1/care_organizations")).status).toBe(200);
    expect(real).not.toHaveBeenCalled();
    expect(await (await f("https://else.test/x")).text()).toBe("real");
  });

  it("تُشغّلها اللقطات وحدها، ولا تمسّ جولات الأدوار", () => {
    const visual = readFileSync("scripts/e2e-visual.mjs", "utf8");
    expect(visual).toContain('process.env.E2E_ROLES !== "1"');
    const uses = readFileSync(".github/workflows/ci.yml", "utf8");
    expect(uses).not.toContain("VISUAL_BACKEND");
  });
});
