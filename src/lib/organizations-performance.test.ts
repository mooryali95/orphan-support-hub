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
import { clearPublicCache } from "./public-cache";

function invoke(fn: unknown): Promise<unknown> {
  return (fn as () => Promise<unknown>)();
}

beforeEach(() => {
  clearPublicCache();
  vi.clearAllMocks();
  mocks.query.mockResolvedValue({ data: [{ id: "org-1" }], error: null });
  mocks.rpc.mockResolvedValue({ data: [{ id: "office-1" }], error: null });
});

describe("anonymous directory request reduction", () => {
  it("serves twenty overlapping organisation reads with one query and reads later updates immediately", async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => invoke(listPublicOrganizations)),
    );
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(results).toEqual(
      Array.from({ length: 20 }, () => ({ organizations: [{ id: "org-1" }], error: null })),
    );
    mocks.query.mockResolvedValue({ data: [], error: null });
    expect(await invoke(listPublicOrganizations)).toEqual({ organizations: [], error: null });
    expect(mocks.query).toHaveBeenCalledTimes(2);
  });

  it("shares overlapping office reads without retaining a deactivated office", async () => {
    await Promise.all(Array.from({ length: 20 }, () => invoke(listOfficesMap)));
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith("public_offices_map");
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    expect(await invoke(listOfficesMap)).toEqual({ offices: [], error: null });
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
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
