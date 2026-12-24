import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn(), rpc: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({ handler: (fn: unknown) => fn }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ order: mocks.query }) }) }),
    rpc: mocks.rpc,
  }),
}));

import { listOfficesMap, listPublicOrganizations } from "./organizations.functions";

function invoke(fn: unknown): Promise<unknown> {
  return (fn as () => Promise<unknown>)();
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockResolvedValue({ data: [{ id: "org-1" }], error: null });
  mocks.rpc.mockResolvedValue({ data: [{ id: "office-1" }], error: null });
});

describe("anonymous directory reads", () => {
  it("answers each visitor alone, even beside one whose read never ends", async () => {
    mocks.query.mockReturnValueOnce(new Promise(() => {}));
    mocks.rpc.mockReturnValueOnce(new Promise(() => {}));
    void invoke(listPublicOrganizations);
    void invoke(listOfficesMap);
    expect(await invoke(listPublicOrganizations)).toEqual({
      organizations: [{ id: "org-1" }],
      error: null,
    });
    expect(await invoke(listOfficesMap)).toEqual({ offices: [{ id: "office-1" }], error: null });
  });

  it("reads later updates immediately, a deactivated office included", async () => {
    await invoke(listPublicOrganizations);
    await invoke(listOfficesMap);
    mocks.query.mockResolvedValue({ data: [], error: null });
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    expect(await invoke(listPublicOrganizations)).toEqual({ organizations: [], error: null });
    expect(await invoke(listOfficesMap)).toEqual({ offices: [], error: null });
    expect(mocks.rpc).toHaveBeenCalledWith("public_offices_map");
  });

  it("does not replay a failed directory read after recovery", async () => {
    mocks.query.mockResolvedValueOnce({ data: null, error: { message: "unavailable" } });
    expect(await invoke(listPublicOrganizations)).toEqual({
      organizations: [],
      error: "unavailable",
    });
    expect(await invoke(listPublicOrganizations)).toEqual({
      organizations: [{ id: "org-1" }],
      error: null,
    });
    expect(mocks.query).toHaveBeenCalledTimes(2);
  });

  it("keeps organisation and office work separate", async () => {
    const results = await Promise.all([invoke(listPublicOrganizations), invoke(listOfficesMap)]);
    expect(results).toEqual([
      { organizations: [{ id: "org-1" }], error: null },
      { offices: [{ id: "office-1" }], error: null },
    ]);
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
});
