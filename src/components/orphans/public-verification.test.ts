import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { beforeAll, expect, it, vi } from "vitest";

const ask = vi.hoisted(() => vi.fn(async () => ({ level: "two_sources", month: null })));
vi.mock("@/lib/data-port", () => ({
  useDataFn: () => ask,
  useDataKey: (key: unknown[]) => key,
}));

import { usePublicVerification } from "@/components/orphans/public-verification";

beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));

/** كان الخادم يُسأل عن ملفٍّ بلا معرّف مع كلّ فتحٍ لصفحة الكفالة، فيردّ بخطأٍ يعيده المتصفّح. */
it("the badge waits for the child's id, then asks once", async () => {
  const client = new QueryClient();
  const Badge = ({ id }: { id: string }) => usePublicVerification(id).data?.level ?? null;
  const at = (id: string) =>
    createElement(QueryClientProvider, { client }, createElement(Badge, { id }));
  let page!: ReturnType<typeof create>;
  await act(async () => {
    page = create(at(""));
  });
  expect(ask).not.toHaveBeenCalled();
  const child = "3f0f4a52-6d0e-4b61-9c57-0c5a4a1f7a11";
  await act(async () => page.update(at(child)));
  expect(ask.mock.calls).toEqual([[{ data: { orphanId: child } }]]);
});
