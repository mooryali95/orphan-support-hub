import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ handler: (fn: unknown) => fn }),
}));

import { listPublicOrganizations } from "./organizations.functions";
import { listPrograms } from "./programs.functions";

/**
 * قاعدةٌ متوقّفة ترفض فوراً، ومكتبة Supabase تعيد القراءة وحدها ثلاث مرّات (ثانية ثم ثانيتان ثم أربع):
 * فكان كلّ زائرٍ لصفحة الجهات ينتظر ستّ ثوانٍ ليقرأ «تعذّر التحميل». للصفحة زرُّ إعادةٍ، فالرفض يصلها كما وقع.
 */
describe("public reads while the database refuses", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "http://db.test");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  for (const [name, read] of [
    ["organisations", listPublicOrganizations],
    ["programs", listPrograms],
  ] as const)
    for (const [how, answer] of [
      ["answers 503", async () => new Response("down", { status: 503 })],
      ["cannot be reached", async () => Promise.reject(new TypeError("fetch failed"))],
    ] as const)
      it(`${name}: says so at once when it ${how}`, async () => {
        const fetched = vi.fn(answer);
        vi.stubGlobal("fetch", fetched);
        const late = new Promise((r) => setTimeout(r, 700, "still waiting"));
        const said = await Promise.race([
          (read as unknown as () => Promise<{ error: string | null }>)(),
          late,
        ]);
        expect(said).toMatchObject({ error: expect.any(String) });
        expect(fetched).toHaveBeenCalledTimes(1);
      });
});
