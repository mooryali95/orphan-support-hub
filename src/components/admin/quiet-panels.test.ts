import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { beforeAll, describe, expect, it, vi } from "vitest";

const textOf = (n: ReactTestInstance | string): string =>
  typeof n === "string" ? n : n.children.map(textOf).join("");

type Answer = () => Promise<unknown>;
const server = vi.hoisted(() => ({ answers: {} as Record<string, Answer> }));
vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: string) => () => server.answers[fn]!(),
}));
vi.mock("@/lib/demo-mode", () => ({ useDemo: () => false }));
vi.mock("@/lib/manual-payments.functions", () => ({ listAwaitingTransfers: "awaiting" }));
vi.mock("@/lib/guest-review.functions", () => ({
  listGuestReviews: "reviews",
  listClaimTransfers: "claims",
  resolveGuestReview: "resolve",
}));
vi.mock("@/lib/fund-allocations.functions", async (real) => ({
  ...(await real<object>()),
  adminFundAllocations: "fund",
}));
vi.mock("@/components/admin/TransferReconcile", () => ({ TransferReconcile: () => null }));

const { AwaitingTransfers } = await import("@/components/admin/AwaitingTransfers");
const { GuestReviewPanel } = await import("@/components/admin/GuestReviewPanel");
const { QuietPanels } = await import("@/components/admin/QuietPanels");
const { default: FundAllocationsAdmin } = await import("@/components/admin/FundAllocationsAdmin");

const none = async () => ({ allowed: true, total: 0, rows: [], more: false });
const row = {
  id: "s1",
  name: "طفل",
  code: "LK-0101",
  amount: 35,
  currency: "USD",
  type: "monthly",
  created_at: "2026-12-01T00:00:00Z",
  mark: "recorded",
};

/** تبويب التحويلات تحت الدفعة المفتوحة، بما يجيب به الخادم. */
async function tab(answers: Record<string, Answer>) {
  server.answers = {
    awaiting: none,
    reviews: none,
    claims: none,
    fund: async () => ({ ok: true, data: { items: [] } }),
    ...answers,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let page!: ReactTestRenderer;
  await act(async () => {
    page = create(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          QuietPanels,
          null,
          createElement(AwaitingTransfers),
          createElement(GuestReviewPanel),
          createElement(FundAllocationsAdmin),
        ),
      ),
    );
  });
  // الردود كلّها فوريّة: دوراتٌ من حلقة الأحداث لا وقتٌ يُقاس
  for (let i = 0; i < 10; i++)
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
  const lines = page.root.findAll((n) => n.props["data-quiet-panels"] === true);
  const states = page.root
    .findAll((n) => typeof n.type === "string" && n.props["data-panel-state"] !== undefined)
    .filter((n) => {
      for (let p = n.parent; p; p = p.parent) if (p.props["hidden"] === true) return false;
      return true;
    })
    .map((n) => n.props["data-panel-state"] as string);
  return { line: lines.map(textOf).join("|"), states, text: textOf(page.root) };
}

describe("اللوحات الخاوية تحت الدفعة المفتوحة", () => {
  beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));

  it("سطرٌ واحد يسمّيها، ولا صندوق فراغٍ لأيٍّ منها، ونموذج الصرف باقٍ", async () => {
    const seen = await tab({});
    expect(seen.states).toEqual([]);
    expect(seen.line).toMatch(/^لا شيء الآن في: [^|]*\.$/);
    for (const name of [
      "تحويلات بانتظار التأكيد",
      "دعمٌ بلا حساب يحتاج مراجعة",
      "تخصيص الدعم (بانتظار الاعتماد)",
      "تخصيص الدعم (معتمد مؤخّراً)",
    ])
      expect(seen.line).toContain(name);
    expect(seen.text).toContain("تسجيل صرفٍ جديد");
    expect(seen.text).not.toContain("لا شيء هنا.");
  });

  it("ما فيه عملٌ يظهر كاملاً ولا يُسمّى خاوياً", async () => {
    const seen = await tab({ awaiting: async () => ({ allowed: true, total: 140, rows: [row] }) });
    // العدد عددُ من ينتظر كلّهم، لا ما اتّسعت له القائمة
    expect(seen.text).toContain("تحويلات بانتظار التأكيد (140)");
    expect(seen.text).toContain("سُجّل من كشف البنك، وينتظر مديراً ثانياً");
    expect(seen.line).not.toContain("تحويلات بانتظار التأكيد");
  });

  it("ما تعذّرت قراءته أو لم يصل بعد ليس فراغاً", async () => {
    const seen = await tab({
      awaiting: async () => Promise.reject(new Error("down")),
      reviews: () => new Promise(() => {}),
      fund: async () => ({ ok: false, error: "x" }),
    });
    expect(seen.states).toEqual(["error", "loading"]);
    expect(seen.text).toContain("تعذّر التحميل.");
    expect(seen.line).not.toMatch(/بانتظار التأكيد|يحتاج مراجعة|تخصيص الدعم/);
  });
});
