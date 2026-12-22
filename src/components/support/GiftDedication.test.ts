import { createElement } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { read, set } = vi.hoisted(() => ({ read: vi.fn(), set: vi.fn() }));
vi.mock("@tanstack/react-start", async (original) => ({
  ...(await original<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/gift-dedication.functions", () => ({
  getMyGiftDedications: read,
  setMyGiftDedication: set,
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
// the real platform's address: outside the trial, so the server functions above are the ones called
vi.stubGlobal(
  "window",
  Object.assign(new EventTarget(), {
    location: { pathname: "/dashboard" },
    sessionStorage: { getItem: () => null },
  }),
);

const { GiftDedication } = await import("./GiftDedication");

const MINE = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const mounted: ReactTestRenderer[] = [];
async function open(id = MINE, source: "sponsorship" | "pledge" = "sponsorship") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let r: ReactTestRenderer | undefined;
  await act(async () => {
    r = create(
      createElement(QueryClientProvider, { client }, createElement(GiftDedication, { source, id })),
    );
  });
  await act(async () => void (await new Promise((done) => setTimeout(done, 5))));
  mounted.push(r!);
  return r!;
}
const text = (n: ReactTestInstance | string): string =>
  typeof n === "string" ? n : n.children.map(text).join("");
const button = (r: ReactTestRenderer, label: string) =>
  r.root.findAll((n) => n.type === "button" && text(n) === label)[0]!;
const press = async (n: ReactTestInstance) => {
  await act(async () => void n.props["onClick"]?.());
  // the editor is a chunk of its own
  await act(async () => void (await vi.dynamicImportSettled()));
};
const pick = (r: ReactTestRenderer, value: string) =>
  act(async () =>
    r.root
      .find((n) => n.type === "input" && n.props["value"] === value)
      .props["onChange"]({ target: { checked: true } }),
  );

beforeEach(async () => {
  for (const r of mounted.splice(0)) await act(async () => r.unmount());
  read.mockReset().mockResolvedValue({
    ok: true,
    items: { sponsorships: [{ id: MINE, relation: "mother" }], pledges: [] },
  });
  set.mockReset().mockResolvedValue({ ok: true, relation: null });
});

describe("«هذا العطاء عن والدتك» في «أثري»", () => {
  it("shows the saved line beside «عدّل», and a quiet door on a gift that has none", async () => {
    const mine = await open();
    expect(text(mine.root)).toContain("هذا العطاء عن والدتك");
    expect(button(mine, "عدّل")).toBeTruthy();
    const other = await open(OTHER);
    expect(text(other.root)).toBe("أضف: هذا العطاء عن…");
    // the same id under the other source is another gift
    const pledge = await open(MINE, "pledge");
    expect(text(pledge.root)).toBe("أضف: هذا العطاء عن…");
  });

  it("draws nothing until the choices are read, and nothing when the read fails", async () => {
    read.mockResolvedValue({ ok: false, items: { sponsorships: [], pledges: [] } });
    expect((await open()).toJSON()).toBeNull();
    read.mockRejectedValue(new Error("down"));
    expect((await open()).toJSON()).toBeNull();
  });

  it("changes the relation, says it at once, and never asks for a name", async () => {
    const r = await open();
    await press(button(r, "عدّل"));
    const inputs = r.root.findAllByType("input");
    expect(inputs.map((i) => i.props["type"])).toEqual(["radio", "radio", "radio", "radio"]);
    expect(inputs.find((i) => i.props["checked"])?.props["value"]).toBe("mother");
    await pick(r, "father");
    // the arrows of a radio group move the choice: nothing is sent before «احفظ»
    expect(set).not.toHaveBeenCalled();
    await press(button(r, "احفظ"));
    expect(set).toHaveBeenCalledExactlyOnceWith({
      data: { source: "sponsorship", id: MINE, relation: "father" },
    });
    expect(text(r.root)).toContain("هذا العطاء عن والدك");
    expect(r.root.findAllByType("input")).toHaveLength(0);
  });

  it("«عنّي» removes it, and cancelling sends nothing", async () => {
    const r = await open();
    await press(button(r, "عدّل"));
    await pick(r, "dear");
    await press(button(r, "إلغاء"));
    expect(set).not.toHaveBeenCalled();
    expect(text(r.root)).toContain("هذا العطاء عن والدتك");
    await press(button(r, "عدّل"));
    await pick(r, "me");
    await press(button(r, "احفظ"));
    expect(set).toHaveBeenCalledExactlyOnceWith({
      data: { source: "sponsorship", id: MINE, relation: null },
    });
    expect(text(r.root)).toContain("أضف: هذا العطاء عن…");
    expect(text(r.root)).not.toContain("والدتك");
  });

  it("a failed save says so and keeps the choice open", async () => {
    set.mockResolvedValue({ ok: false, relation: null });
    const r = await open(OTHER);
    await press(button(r, "أضف: هذا العطاء عن…"));
    await pick(r, "dear");
    await press(button(r, "احفظ"));
    expect(text(r.root.findByProps({ role: "alert" }))).toBe("لم يُحفظ اختيارك. أعد المحاولة.");
    expect(r.root.findAllByType("input").find((i) => i.props["checked"])?.props["value"]).toBe(
      "dear",
    );
    expect(text(r.root)).not.toContain("شخص عزيز عليك");
  });
});
