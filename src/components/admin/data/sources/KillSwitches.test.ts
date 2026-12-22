import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { SecuritySwitches } from "@/lib/kill-switch.functions";

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain: Record<string, unknown> = {};
    chain["middleware"] = () => chain;
    chain["validator"] = () => chain;
    chain["handler"] = () => async () => null;
    return chain;
  },
  createIsomorphicFn: () => ({
    client: () => ({ server: () => () => "ar" }),
    server: () => ({ client: () => () => "ar" }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const { FreezeControl } = await import("./KillSwitches");
const ID = "22222222-2222-4222-8222-222222222222";

function render(frozen: SecuritySwitches["frozen"]) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  qc.setQueryData(["security-switches", ID], {
    ok: true,
    data: { ok: true, sso_disabled: false, frozen },
  });
  return renderToStaticMarkup(
    createElement(QueryClientProvider, { client: qc }, createElement(FreezeControl, { id: ID })),
  );
}

describe("شاشة إيقاف الملفّ", () => {
  // ما تعيده القاعدة لمديرٍ ليس مسؤول حماية، في المراجعة وفي الحماية معاً
  it("المدير يقرأ «قيد المراجعة» بلا ملاحظة ولا زرّ رفع، ويُقال له من يرفعه", () => {
    const html = render({
      code: "review",
      reason: null,
      at: "2026-12-20T00:00:00Z",
      can_lift: false,
    });
    expect(html).toContain("قيد المراجعة");
    expect(html).toContain("يرفع هذا الإيقاف مسؤول حماية الطفل.");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<bdi");
  });

  it("المسؤول يقرأ السبب والملاحظة ويرفع", () => {
    const html = render({
      code: "safeguarding",
      reason: "ملاحظة المسؤول",
      at: "2026-12-20T00:00:00Z",
      can_lift: true,
    });
    expect(html).toContain("حماية الطفل");
    expect(html).toContain("ملاحظة المسؤول");
    expect(html).toContain("ارفع التجميد");
  });

  it("النموذج يطلب سبباً من ثلاثةٍ وملاحظة، ويقول من يرفع قبل الضغط", () => {
    const html = render(null);
    expect([...html.matchAll(/<option value="(\w+)"/g)].map((m) => m[1])).toEqual([
      "review",
      "documents",
      "safeguarding",
    ]);
    expect(html).toContain("الوثائق الناقصة ترفعها الإدارة، وما سواها يرفعه مسؤول حماية الطفل.");
    expect(html).toMatch(/<button[^>]*disabled/);
  });
});
