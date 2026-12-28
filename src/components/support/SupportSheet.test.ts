import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MapStats } from "@/components/map/demo-stats";
import { SupportSheet } from "./SupportSheet";

const { submit, account, fns } = vi.hoisted(() => ({
  submit: vi.fn(async (_: unknown) => ({ ok: true })),
  account: vi.fn(async (_: unknown) => ({ ok: false, error: "x" }) as unknown),
  fns: { account: Symbol("startAccountCheckout") },
}));
// the signed-in payment has its own server function; the pledge and the guest share one spy
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => (fn === fns.account ? account : submit),
}));
vi.mock("@tanstack/react-router", () => ({ Link: "a" }));
vi.mock("@/lib/support.functions", () => ({ createPledge: vi.fn() }));
vi.mock("@/lib/guest-checkout.functions", () => ({
  startGuestCheckout: vi.fn(),
  startAccountCheckout: fns.account,
}));
vi.mock("@/lib/fund-offices.functions", () => ({ getFundOffices: vi.fn() }));
const route = vi.hoisted(() => ({
  choice: { provider: "creem", method: "card", payerCountry: null } as {
    provider: string;
    method: string;
    payerCountry: string | null;
  } | null,
  // what the panel reports: still loading, or loaded with or without an online method
  state: { loaded: true, online: true, manual: false } as {
    loaded: boolean;
    online: boolean;
    manual: boolean;
    failed?: boolean;
    country?: string | null;
  },
  currencies: { list: [] as string[], suggested: null as string | null },
  // whether the sheet lets the panel say «you are charged», and whether the sheet says why not
  charging: undefined as boolean | undefined,
  explained: undefined as boolean | undefined,
  retry: vi.fn(),
  signIn: vi.fn(),
}));
vi.mock("@/components/payments/PayRoutePanel", async () => {
  const { useEffect } = await import("react");
  return {
    PayRoutePanel: ({
      charging,
      explained,
      currency,
      onMethod,
      onState,
      onCurrencies,
    }: {
      charging?: boolean;
      explained?: boolean;
      currency: string;
      onMethod: (c: typeof route.choice) => void;
      onState?: (s: typeof route.state & { currency: string; retry: () => void }) => void;
      onCurrencies?: (list: string[], suggested: string | null) => void;
    }) => {
      route.charging = charging;
      route.explained = explained;
      useEffect(() => onMethod(route.choice), [onMethod, currency]);
      useEffect(
        () => onState?.({ ...route.state, currency, retry: route.retry }),
        [onState, currency],
      );
      useEffect(
        () => onCurrencies?.(route.currencies.list, route.currencies.suggested),
        [onCurrencies],
      );
      return null;
    },
  };
});
vi.mock("@/components/auth/AuthDialog", () => ({
  AuthDialog: ({ trigger }: { trigger: (open: () => void) => unknown }) => trigger(route.signIn),
}));
vi.mock("@/components/SupporterModeGate", () => ({
  SupporterModeGate: ({ children }: { children: unknown }) => children,
  useMayPledge: () => true,
}));
vi.mock("@/components/kit/Celebrate", () => ({ CelebrateMark: () => null }));
vi.mock("@/lib/locale", () => ({
  defineCopy: (_key: string, copy: unknown) => copy,
  copyOf: (copy: { en: unknown }) => copy.en,
  pluralOf: () => (n: number) => `${n} children`,
  useCopy: (copy: { en: unknown }) => copy.en,
  useLocale: () => "en",
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const stats: MapStats = {
  AL: {
    value: "Albania",
    total: 20,
    sponsored: 8,
    waiting: 12,
    small: false,
    gap: 420,
    currency: "EUR",
    delivered: null,
    regions: {},
  },
};
const props = {
  ctx: { code: "AL", countryValue: "Albania", regionValue: null, regionName: null },
  stats,
  catalog: {
    countries: [],
    regions: [],
    groups: [],
    institutions: [
      { id: "institution-1", name: "Institution", kind: null, country: "AL", region: null },
    ],
  },
  signedIn: false,
  openedAt: 0,
};

const CARD = { provider: "creem", method: "card", payerCountry: null };
beforeEach(() => {
  submit.mockReset();
  submit.mockResolvedValue({ ok: true });
  account.mockReset();
  account.mockResolvedValue({ ok: false, error: "x" });
  route.choice = CARD;
  route.state = { loaded: true, online: true, manual: false };
  route.currencies = { list: [], suggested: null };
  route.explained = undefined;
  route.retry.mockReset();
  route.signIn.mockReset();
});
/** no online method published for the payer's country */
const noRoute = () => {
  route.choice = null;
  route.state = { loaded: true, online: false, manual: false };
};
/** the amount is the one number field; the radios of «on whose behalf» are inputs too */
const amountInput = (sheet: ReactTestRenderer) =>
  sheet.root.find((n) => n.type === "input" && n.props["type"] === "number");
const one = (sheet: ReactTestRenderer, attr: string) =>
  sheet.root.findAll((n) => n.type === "button" && n.props[attr] !== undefined)[0];
const textOf = (n: { children: unknown[] } | undefined): string =>
  (n?.children ?? [])
    .map((c) => (typeof c === "string" ? c : textOf(c as { children: unknown[] })))
    .join("")
    .replace(/[\u2066-\u2069]/g, "");
const textOfAll = (sheet: ReactTestRenderer) => textOf(sheet.root as never);
/** what is said right above the act, and stays in view with it */
const noteOf = (sheet: ReactTestRenderer) =>
  textOf(sheet.root.findAll((n) => n.props["data-act-note"] !== undefined)[0] as never);
const press = (sheet: ReactTestRenderer, attr: string, value?: string) =>
  act(async () => {
    sheet.root
      .findAll(
        (n) =>
          n.type === "button" &&
          n.props[attr] !== undefined &&
          (value === undefined || n.props[attr] === value),
      )[0]!
      .props["onClick"]();
  });

async function chosenSheet(more: Partial<Parameters<typeof SupportSheet>[0]> = {}) {
  let renderer: ReactTestRenderer | undefined;
  await act(async () => {
    renderer = create(createElement(SupportSheet, { ...props, ...more }));
  });
  if (!renderer) throw new Error("Sheet did not mount");
  const sheet = renderer;
  await act(async () => {
    sheet.root
      .findAllByType("button")
      .find((b) => b.children.includes("Institution"))
      ?.props["onClick"]();
  });
  await act(async () => {
    amountInput(sheet).props["onChange"]({ target: { value: "73" } });
  });
  return sheet;
}

describe("support choices survive same-place renders", () => {
  it("keeps the institution when map context and catalog objects are recreated", async () => {
    const sheet = await chosenSheet();
    await act(async () => {
      sheet.update(
        createElement(SupportSheet, {
          ...props,
          ctx: { ...props.ctx },
          catalog: { ...props.catalog },
        }),
      );
    });
    expect(
      sheet.root.findAllByType("button").find((b) => b.children.includes("Institution"))?.props[
        "aria-pressed"
      ],
    ).toBe(true);
    await act(async () => {
      sheet.unmount();
    });
  });

  it("keeps 73 after sign-in and an equivalent stats refresh, and submits the chosen recipient", async () => {
    noRoute();
    const sheet = await chosenSheet();
    await act(async () => {
      sheet.update(
        createElement(SupportSheet, {
          ...props,
          signedIn: true,
          ctx: { ...props.ctx },
          stats: { AL: { ...stats["AL"] } } as MapStats,
        }),
      );
    });
    expect(amountInput(sheet).props["value"]).toBe(73);
    await act(async () => {
      sheet.root
        .findAllByType("button")
        .find((b) => b.props["className"]?.includes("w-full"))
        ?.props["onClick"]();
    });
    expect(submit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        targetType: "institution",
        target: "institution-1",
        amount: 73,
        kind: "in_kind",
      }),
    });
    await act(async () => {
      sheet.unmount();
    });
  });

  it("a guest pays first with the chosen recipient and amount, never blocked by sign-in", async () => {
    submit.mockResolvedValue({ ok: false, unavailable: true, error: "on hold" } as never);
    const sheet = await chosenSheet();
    const pay = sheet.root.findAll((n) => n.props["data-guest-pay"] === true)[0];
    expect(pay).toBeDefined();
    await act(async () => {
      pay!.props["onClick"]();
    });
    expect(submit).toHaveBeenCalledWith({
      data: expect.objectContaining({
        targetType: "institution",
        target: "institution-1",
        amount: 73,
        country: "AL",
        // the method shown and chosen goes to the server, which re-checks it
        provider: "creem",
        method: "card",
      }),
    });
    expect(sheet.root.findAll((n) => n.props["role"] === "alert")[0]?.children).toContain(
      "on hold",
    );
    await act(async () => {
      sheet.unmount();
    });
  });

  it("a guest cannot pay without a shown method: no fallback to another provider", async () => {
    route.choice = null;
    const sheet = await chosenSheet();
    const pay = sheet.root.findAll((n) => n.props["data-guest-pay"] === true)[0];
    expect(pay!.props["disabled"]).toBe(true);
    await act(async () => {
      pay!.props["onClick"]();
    });
    expect(submit).not.toHaveBeenCalled();
    await act(async () => {
      sheet.unmount();
    });
  });
});

describe("who pays and who pledges", () => {
  const mounted: ReactTestRenderer[] = [];
  const open = async (more: Partial<Parameters<typeof SupportSheet>[0]> = {}) => {
    const sheet = await chosenSheet(more);
    mounted.push(sheet);
    return sheet;
  };
  const pickCountry = async (sheet: ReactTestRenderer) =>
    act(async () => {
      sheet.root
        .findAll((n) => n.type === "button" && n.props["data-scope"] === "country")[0]!
        .props["onClick"]();
    });
  afterEach(async () => {
    await act(async () => {
      for (const s of mounted.splice(0)) s.unmount();
    });
    vi.unstubAllGlobals();
  });

  it("a guest pays once, and the button names the place", async () => {
    const sheet = await open();
    expect(textOf(one(sheet, "data-guest-pay"))).toBe("Support Institution with €73");
    expect(textOfAll(sheet)).toContain("Amount, one payment");
    expect(textOfAll(sheet)).not.toContain("Monthly amount");
    expect(one(sheet, "data-pledge")).toBeUndefined();
    // the note is saved with a pledge only, so a payer is not asked for one
    expect(sheet.root.findAllByType("textarea")).toHaveLength(0);
    await pickCountry(sheet);
    expect(textOf(one(sheet, "data-guest-pay"))).toBe("Support Albania with €73");
  });

  it("a signed-in donor pays the same way, through the account's own server function", async () => {
    const assign = vi.fn();
    const setItem = vi.fn();
    vi.stubGlobal("window", {
      sessionStorage: { setItem },
      localStorage: { getItem: () => null, setItem: vi.fn() },
      location: { assign },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    account.mockResolvedValue({
      ok: true,
      checkoutUrl: "https://pay.test/x",
      guestId: "g1",
      token: "T",
    });
    const sheet = await open({ signedIn: true });
    expect(one(sheet, "data-guest-pay")).toBeUndefined();
    expect(one(sheet, "data-pledge")).toBeUndefined();
    const pay = one(sheet, "data-account-pay");
    expect(textOf(pay)).toBe("Support Institution with €73");
    expect(textOfAll(sheet)).toContain("Amount, one payment");
    expect(route.charging).toBe(true);
    expect(sheet.root.findAllByType("textarea")).toHaveLength(0);
    await act(async () => {
      pay!.props["onClick"]();
    });
    expect(account).toHaveBeenCalledWith({
      data: expect.objectContaining({
        targetType: "institution",
        target: "institution-1",
        amount: 73,
        provider: "creem",
        method: "card",
      }),
    });
    // the account is the session's: the browser never names it
    expect(Object.keys((account.mock.calls[0]![0] as { data: object }).data)).not.toContain(
      "account",
    );
    expect(submit).not.toHaveBeenCalled();
    expect(setItem).toHaveBeenCalledWith(expect.stringContaining("g1"), "T");
    expect(assign).toHaveBeenCalledWith("https://pay.test/x");
  });

  it("a signed-in donor with no published method records a pledge, as today", async () => {
    noRoute();
    const sheet = await open({ signedIn: true, routes: "closed" });
    expect(one(sheet, "data-account-pay")).toBeUndefined();
    const pledge = one(sheet, "data-pledge");
    expect(textOf(pledge)).toBe("Record my support of €73 for Institution");
    expect(textOfAll(sheet)).toContain("Monthly amount");
    expect(textOfAll(sheet)).toContain("nothing is charged until online collection opens");
    // so the panel does not say «you are charged» beside it
    expect(route.charging).toBe(false);
    expect(sheet.root.findAllByType("textarea")).toHaveLength(1);
    await act(async () => {
      pledge!.props["onClick"]();
    });
    expect(account).not.toHaveBeenCalled();
    expect(submit).toHaveBeenCalledWith({
      data: expect.objectContaining({ target: "institution-1", amount: 73 }),
    });
    expect(textOfAll(sheet)).toContain(
      "Payments are not open yet. Please come back to this page later.",
    );
    // nothing sends a message when collection opens, so nothing says it will
    expect(textOfAll(sheet)).not.toMatch(/let you know|will open soon/);
  });

  it("collection is promised only when no route is published: any other pledge promises nothing", async () => {
    const promise = /collection opens|let you know|not open yet|come back to this page/;
    const pledgeIn = async (more: Partial<Parameters<typeof SupportSheet>[0]>) => {
      const sheet = await open({ signedIn: true, ...more });
      expect(textOfAll(sheet)).toContain("Recorded as a pledge; nothing is charged.");
      expect(textOfAll(sheet)).not.toMatch(promise);
      await act(async () => {
        one(sheet, "data-pledge")!.props["onClick"]();
      });
      expect(textOfAll(sheet)).toContain("nothing was charged");
      expect(textOfAll(sheet)).not.toMatch(promise);
    };
    // the page read a published route (a manual one, say), or could not read
    noRoute();
    await pledgeIn({ routes: "open" });
    await pledgeIn({ routes: "unknown" });
    // a route in this currency exists, but not for this amount
    route.currencies = { list: ["EUR"], suggested: null };
    await pledgeIn({ routes: "closed" });
    // the panel's own read failed
    route.currencies = { list: [], suggested: null };
    route.state = { loaded: false, online: false, manual: false, failed: true };
    await pledgeIn({ routes: "closed" });
  });

  it("a country whose collection is not open yet offers the pledge at once, with no pay panel", async () => {
    const catalog = {
      ...props.catalog,
      countries: [{ code: "AL", name: "Albania", payable: false }],
    };
    route.charging = undefined;
    const sheet = await open({ signedIn: true, catalog });
    expect(one(sheet, "data-account-pay")).toBeUndefined();
    expect(one(sheet, "data-pledge")!.props["disabled"]).toBe(false);
    expect(route.charging).toBeUndefined();
    await act(async () => {
      one(sheet, "data-pledge")!.props["onClick"]();
    });
    expect(account).not.toHaveBeenCalled();
    expect(submit).toHaveBeenCalledWith({
      data: expect.objectContaining({ target: "institution-1", amount: 73 }),
    });
    // the server refuses a guest's payment there every time: the act is the sign in to pledge
    route.charging = undefined;
    const guest = await open({ catalog });
    expect(one(guest, "data-guest-pay")).toBeUndefined();
    expect(route.charging).toBeUndefined();
    expect(noteOf(guest)).toBe(
      "Collection has not opened in this country yet, and nothing is charged now.",
    );
    await press(guest, "data-guest-pledge");
    expect(route.signIn).toHaveBeenCalledTimes(1);
    expect(textOfAll(guest)).not.toMatch(/receipt|one-time payment/);
  });

  it("a guest with no published method is offered the pledge, and told no charge or receipt", async () => {
    noRoute();
    const sheet = await open({ routes: "closed" });
    expect(one(sheet, "data-guest-pay")).toBeUndefined();
    expect(noteOf(sheet)).toBe("Online collection has not opened yet, and nothing is charged now.");
    const pledge = one(sheet, "data-guest-pledge");
    expect(textOf(pledge)).toBe("Record your support as a pledge with your account");
    expect(pledge!.props["disabled"]).toBe(false);
    // what they sign in to record is monthly, and the amount says so before they do
    expect(textOfAll(sheet)).toContain("Monthly amount");
    expect(textOfAll(sheet)).not.toMatch(/receipt|one-time payment|one payment/);
    expect([route.explained, submit.mock.calls.length]).toEqual([true, 0]);
    // the page read a published route, or could not read: nothing is said about opening
    const other = await open({ routes: "unknown" });
    expect(noteOf(other)).toBe(
      "No online payment method is available for this amount and currency right now.",
    );
    // a method in this currency exists, for other amounts
    route.currencies = { list: ["EUR"], suggested: null };
    expect(noteOf(await open())).toMatch(/do not take this amount right now\. Change it to pay/);
  });

  it("a method in another currency only: the switch stands above the act, for guest and donor", async () => {
    route.currencies = { list: ["GBP"], suggested: null };
    for (const signedIn of [false, true]) {
      noRoute();
      const sheet = await open({ signedIn });
      const pay = signedIn ? "data-account-pay" : "data-guest-pay";
      expect(one(sheet, pay)!.props["disabled"]).toBe(true);
      expect(noteOf(sheet)).toMatch(/^Payment here is in another currency/);
      route.choice = CARD;
      route.state = { loaded: true, online: true, manual: false };
      await press(sheet, "data-pay-in");
      expect(textOf(one(sheet, pay))).toBe("Support Institution with £73");
      expect(one(sheet, pay)!.props["disabled"]).toBe(false);
      expect(noteOf(sheet)).toBe("");
    }
  });

  it("the way to a published currency is read before anything says there is none", async () => {
    noRoute();
    route.currencies = { list: ["GBP"], suggested: null };
    const sheet = await open();
    // the panel has not answered for the new currency yet
    route.state = { loaded: false, online: false, manual: false };
    await press(sheet, "data-pay-in");
    expect(one(sheet, "data-guest-pledge")).toBeUndefined();
    expect(one(sheet, "data-guest-pay")!.props["disabled"]).toBe(true);
  });

  it("a failed read is said above the act with a retry, and promises the guest no receipt", async () => {
    route.choice = null;
    route.state = { loaded: false, online: false, manual: false, failed: true };
    const guest = await open();
    expect(one(guest, "data-guest-pay")!.props["disabled"]).toBe(true);
    expect(noteOf(guest)).toMatch(/^Payment methods could not be loaded\./);
    expect(textOfAll(guest)).not.toContain("receipt");
    expect(textOfAll(guest)).toContain("Record your support as a pledge with your account");
    await press(guest, "data-routes-retry");
    expect(route.retry).toHaveBeenCalledTimes(1);
    // the donor's pledge stays open, with the same way back to paying
    const donor = await open({ signedIn: true });
    expect(one(donor, "data-pledge")!.props["disabled"]).toBe(false);
    expect(one(donor, "data-routes-retry")).toBeDefined();
  });

  it("the office level waits for an office, and says so above the act", async () => {
    submit.mockResolvedValue([{ id: "o1", name: "Tirana office" }] as never);
    const sheet = await open();
    await pickCountry(sheet);
    await press(sheet, "data-level", "office");
    expect(one(sheet, "data-guest-pay")!.props["disabled"]).toBe(true);
    expect(noteOf(sheet)).toBe("Choose the office your support goes to.");
    await act(async () => {
      sheet.root.findByType("select").props["onChange"]({ target: { value: "o1" } });
    });
    expect(textOf(one(sheet, "data-guest-pay"))).toBe("Support Tirana office with €73");
    expect(noteOf(sheet)).toBe("");
    submit.mockResolvedValue([] as never);
    const none = await open();
    await pickCountry(none);
    await press(none, "data-level", "office");
    expect(noteOf(none)).toBe("No active office here yet. Choose another level.");
  });

  it("offices that could not be read are said so with a retry, never «no office here»", async () => {
    submit.mockRejectedValue(new Error("network"));
    const sheet = await open();
    await pickCountry(sheet);
    await press(sheet, "data-level", "office");
    expect(noteOf(sheet)).toMatch(/^The offices could not be loaded\./);
    expect(textOfAll(sheet)).toContain("This country's offices could not be loaded.");
    expect(textOfAll(sheet)).not.toContain("No active office");
    expect(one(sheet, "data-guest-pay")!.props["disabled"]).toBe(true);
    // while it is read again the retry stays, and a second press asks once
    let answer!: (list: unknown) => void;
    submit.mockReset();
    submit.mockReturnValue(new Promise((ok) => (answer = ok)) as never);
    await press(sheet, "data-offices-retry");
    expect(one(sheet, "data-offices-retry")!.props["aria-disabled"]).toBe(true);
    await press(sheet, "data-offices-retry");
    expect(submit).toHaveBeenCalledTimes(1);
    await act(async () => answer([{ id: "o1", name: "Tirana office" }]));
    expect(one(sheet, "data-offices-retry")).toBeUndefined();
    expect(noteOf(sheet)).toBe("Choose the office your support goes to.");
    expect(sheet.root.findAllByType("option")).toHaveLength(2);
  });

  it("the act never runs for another number than the field shows", async () => {
    const sheet = await open();
    const type = (value: string) =>
      act(async () => {
        amountInput(sheet).props["onChange"]({ target: { value } });
      });
    for (const wrong of ["0", "", "5000000"]) {
      await type(wrong);
      expect(amountInput(sheet).props["value"]).toBe(wrong);
      expect(one(sheet, "data-guest-pay")!.props["disabled"]).toBe(true);
      expect(noteOf(sheet)).toBe("Correct the amount you typed first.");
    }
    expect(submit).not.toHaveBeenCalled();
    await type("50");
    await type("0");
    // the suggested amount already chosen takes the field back too
    await act(async () => {
      sheet.root
        .findAll((n) => n.type === "button" && textOf(n as never) === "€50")[0]!
        .props["onClick"]();
    });
    expect(amountInput(sheet).props["value"]).toBe(50);
    expect(one(sheet, "data-guest-pay")!.props["disabled"]).toBe(false);
    expect(noteOf(sheet)).toBe("");
  });

  it("a refusal leaves when what it answered changes", async () => {
    const alerts = (s: ReactTestRenderer) =>
      s.root.findAll((n) => n.type === "p" && n.props["role"] === "alert").length;
    submit.mockResolvedValue({ ok: false, error: "This target is not open now." } as never);
    const sheet = await open();
    const change: Array<() => Promise<void>> = [
      () =>
        act(async () => {
          amountInput(sheet).props["onChange"]({ target: { value: "60" } });
        }),
      () => pickCountry(sheet),
      () => press(sheet, "data-level", "wamy_general"),
    ];
    for (const next of change) {
      await press(sheet, "data-guest-pay");
      expect(alerts(sheet)).toBe(1);
      await next();
      expect(alerts(sheet)).toBe(0);
    }
  });

  it("a recorded pledge brings its thanks into view and focus", async () => {
    noRoute();
    const pane = { scrollTo: vi.fn() };
    const thanks = {
      closest: (sel: string) => (sel === "[data-sheet-scroll]" ? pane : null),
      scrollIntoView: vi.fn(),
      focus: vi.fn(),
    };
    let sheet!: ReactTestRenderer;
    await act(async () => {
      sheet = create(createElement(SupportSheet, { ...props, signedIn: true }), {
        createNodeMock: (el) =>
          (el.props as Record<string, unknown>)["data-pledge-done"] !== undefined ? thanks : null,
      });
    });
    mounted.push(sheet);
    expect(thanks.focus).not.toHaveBeenCalled();
    await press(sheet, "data-pledge");
    expect(pane.scrollTo).toHaveBeenCalledWith({ top: 0 });
    expect(thanks.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(thanks.focus).toHaveBeenCalledTimes(1);
  });

  it("a page brought back by the browser's Back does not keep its act busy", async () => {
    const on: Record<string, (e: { persisted: boolean }) => void> = {};
    vi.stubGlobal("window", {
      sessionStorage: { setItem: vi.fn() },
      localStorage: { getItem: () => null, setItem: vi.fn() },
      location: { assign: vi.fn() },
      addEventListener: (type: string, fn: (typeof on)[string]) => (on[type] = fn),
      removeEventListener: vi.fn(),
    });
    submit.mockResolvedValue({
      ok: true,
      checkoutUrl: "https://pay.test/x",
      guestId: "g1",
      token: "T",
    } as never);
    const sheet = await open();
    const pay = () => one(sheet, "data-guest-pay")!.props;
    await press(sheet, "data-guest-pay");
    // busy, not disabled: the keyboard keeps its focus on it, and a second press does nothing
    expect([pay()["aria-disabled"], pay()["disabled"]]).toEqual([true, false]);
    await press(sheet, "data-guest-pay");
    expect(submit).toHaveBeenCalledTimes(1);
    // an ordinary load says nothing about the payment that is under way
    await act(async () => on["pageshow"]!({ persisted: false }));
    expect(pay()["aria-disabled"]).toBe(true);
    await act(async () => on["pageshow"]!({ persisted: true }));
    expect(pay()["aria-disabled"]).toBeUndefined();
    await press(sheet, "data-guest-pay");
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("a control that leaves with its own press hands its focus on", async () => {
    const theAct = { focus: vi.fn() };
    const first = { focus: vi.fn() };
    let sheet!: ReactTestRenderer;
    account.mockResolvedValue({ ok: false, unavailable: true, error: "on hold" });
    await act(async () => {
      sheet = create(createElement(SupportSheet, { ...props, signedIn: true }), {
        createNodeMock: (el) => {
          const p = el.props as Record<string, unknown>;
          if (p["data-pledge"] !== undefined || p["data-account-pay"] !== undefined) return theAct;
          if (p["data-sheet-body"] === undefined) return null;
          return {
            querySelector: (sel: string) => (sel === '[aria-pressed="true"]' ? first : null),
          };
        },
      });
    });
    mounted.push(sheet);
    // «Try paying again» leaves with the refusal: the focus goes to the act it brought back
    await press(sheet, "data-account-pay");
    expect(theAct.focus).not.toHaveBeenCalled();
    await press(sheet, "data-pay-again");
    expect(one(sheet, "data-account-pay")).toBeDefined();
    expect(theAct.focus).toHaveBeenCalledTimes(1);
    // «Support again» leaves with the thanks: the focus goes to the form's first choice
    await press(sheet, "data-account-pay");
    await press(sheet, "data-pledge");
    expect(first.focus).not.toHaveBeenCalled();
    await press(sheet, "data-again");
    expect(first.focus).toHaveBeenCalledTimes(1);
  });

  it("an amount below the online minimum gets a clear answer, for a donor and a guest", async () => {
    for (const signedIn of [true, false]) {
      submit.mockClear();
      const sheet = await open({ signedIn });
      await act(async () => {
        amountInput(sheet).props["onChange"]({ target: { value: "3" } });
      });
      const attr = signedIn ? "data-account-pay" : "data-guest-pay";
      await act(async () => {
        one(sheet, attr)!.props["onClick"]();
      });
      expect(textOf(sheet.root.findAll((n) => n.props["role"] === "alert")[0] as never)).toBe(
        "Online payment starts at €5. Raise the amount and try again.",
      );
      expect(one(sheet, attr)).toBeDefined();
      expect(account).not.toHaveBeenCalled();
      expect(submit).not.toHaveBeenCalled();
    }
  });

  it("while the methods load the pay button waits disabled: the pledge never flashes", async () => {
    route.choice = null;
    route.state = { loaded: false, online: false, manual: false };
    const sheet = await open({ signedIn: true });
    expect(one(sheet, "data-pledge")).toBeUndefined();
    expect(one(sheet, "data-account-pay")!.props["disabled"]).toBe(true);
  });

  it("methods that cannot be read leave the pledge open rather than a dead button", async () => {
    route.choice = null;
    route.state = { loaded: false, online: false, manual: false, failed: true };
    const sheet = await open({ signedIn: true });
    expect(one(sheet, "data-pledge")!.props["disabled"]).toBe(false);
  });

  it("a method that charges in another currency keeps the pay button, for the panel's switch", async () => {
    noRoute();
    route.currencies = { list: ["GBP"], suggested: null };
    const sheet = await open({ signedIn: true });
    expect(one(sheet, "data-pledge")).toBeUndefined();
    expect(one(sheet, "data-account-pay")!.props["disabled"]).toBe(true);
  });

  it("when the server says payment is unavailable, the donor can pledge at once", async () => {
    account.mockResolvedValue({ ok: false, unavailable: true, error: "on hold" });
    const sheet = await open({ signedIn: true });
    await act(async () => {
      one(sheet, "data-account-pay")!.props["onClick"]();
    });
    expect(sheet.root.findAll((n) => n.props["role"] === "alert")[0]?.children).toContain(
      "on hold",
    );
    expect(one(sheet, "data-account-pay")).toBeUndefined();
    // they chose one payment: the same number is now monthly, and the button says so
    expect(textOf(one(sheet, "data-pledge"))).toBe(
      "Record a monthly pledge of €73 for Institution",
    );
    // another amount does not lift the hold: the reason stays with the pledge it explains
    await act(async () => {
      amountInput(sheet).props["onChange"]({ target: { value: "60" } });
    });
    expect(sheet.root.findAll((n) => n.props["role"] === "alert")).toHaveLength(1);
    expect(textOf(one(sheet, "data-pledge"))).toMatch(/monthly pledge of €60/);
    // and they can try paying again, for a passing fault
    await act(async () => {
      one(sheet, "data-pay-again")!.props["onClick"]();
    });
    expect(one(sheet, "data-account-pay")!.props["disabled"]).toBe(false);
    expect(one(sheet, "data-pledge")).toBeUndefined();
    expect(sheet.root.findAll((n) => n.props["role"] === "alert")).toHaveLength(0);
  });

  it("a pledge that replaces an offered payment for this amount says it is monthly too", async () => {
    route.choice = null;
    route.state = { loaded: true, online: false, manual: false };
    route.currencies = { list: ["EUR"], suggested: null };
    const sheet = await open({ signedIn: true });
    expect(textOf(one(sheet, "data-pledge"))).toBe(
      "Record a monthly pledge of €73 for Institution",
    );
  });

  it("a start that breaks without an answer leaves the donor the pledge; the guest keeps paying", async () => {
    account.mockRejectedValue(new Error("network"));
    const sheet = await open({ signedIn: true });
    await act(async () => {
      one(sheet, "data-account-pay")!.props["onClick"]();
    });
    expect(one(sheet, "data-pledge")!.props["disabled"]).toBe(false);
    expect(one(sheet, "data-pay-again")).toBeDefined();
    submit.mockRejectedValue(new Error("network"));
    const guest = await open();
    await act(async () => {
      one(guest, "data-guest-pay")!.props["onClick"]();
    });
    expect(one(guest, "data-guest-pay")!.props["disabled"]).toBe(false);
  });

  it("the payer's own currency applies to the signed-in donor too, and to a pledge in it", async () => {
    route.choice = null;
    route.state = { loaded: true, online: false, manual: false, country: "GB" };
    route.currencies = { list: ["GBP"], suggested: "GBP" };
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(createElement(SupportSheet, { ...props, signedIn: true }));
    });
    mounted.push(renderer!);
    const pledge = one(renderer!, "data-pledge");
    expect(textOf(pledge)).toMatch(/£\d+ for Albania/);
    await act(async () => {
      pledge!.props["onClick"]();
    });
    // the database accepts a route's currency only when it knows the payer's country
    expect(submit).toHaveBeenCalledWith({
      data: expect.objectContaining({ currency: "GBP", payerCountry: "GB" }),
    });
  });
});

describe("on whose behalf the gift is", () => {
  const mounted: ReactTestRenderer[] = [];
  const open = async (more: Partial<Parameters<typeof SupportSheet>[0]> = {}) => {
    const sheet = await chosenSheet(more);
    // the choice is its own chunk
    await act(async () => {
      await import("./DedicationChoice");
    });
    expect(choice(sheet)).toHaveLength(1);
    mounted.push(sheet);
    return sheet;
  };
  const choice = (sheet: ReactTestRenderer) =>
    sheet.root.findAll(
      (n) => typeof n.type === "string" && n.props["data-dedication-choice"] !== undefined,
    );
  const radios = (sheet: ReactTestRenderer) =>
    sheet.root.findAll((n) => n.type === "input" && n.props["type"] === "radio");
  const pick = (sheet: ReactTestRenderer, value: string) =>
    act(async () => {
      radios(sheet)
        .find((n) => n.props["value"] === value)!
        .props["onChange"]();
    });
  const line = (sheet: ReactTestRenderer) =>
    textOf(
      sheet.root.findAll(
        (n) => typeof n.type === "string" && n.props["data-dedication-line"] !== undefined,
      )[0] as never,
    );
  const browser = () =>
    vi.stubGlobal("window", {
      sessionStorage: { setItem: vi.fn() },
      localStorage: { getItem: () => null, setItem: vi.fn() },
      location: { assign: vi.fn() },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  const started = { ok: true, checkoutUrl: "https://pay.test/x", guestId: "g1", token: "T" };
  const sent = (spy: { mock: { calls: unknown[][] } }) =>
    (spy.mock.calls[0]![0] as { data: object }).data;
  afterEach(async () => {
    await act(async () => {
      for (const s of mounted.splice(0)) s.unmount();
    });
    vi.unstubAllGlobals();
  });

  it("starts at «from me», folded, with four choices, no name field, and sends nothing", async () => {
    browser();
    submit.mockResolvedValue(started as never);
    const sheet = await open();
    expect(choice(sheet)[0]!.type).toBe("details");
    expect(choice(sheet)[0]!.props["open"]).toBeUndefined();
    expect(radios(sheet).map((n) => n.props["value"])).toEqual(["me", "mother", "father", "dear"]);
    expect(radios(sheet).filter((n) => n.props["checked"])).toHaveLength(1);
    expect(radios(sheet)[0]!.props["checked"]).toBe(true);
    expect(sheet.root.findAll((n) => n.type === "input" && n.props["type"] === "text")).toEqual([]);
    // never in the way: the act is ready before anything is chosen here
    expect(one(sheet, "data-guest-pay")!.props["disabled"]).toBe(false);
    await act(async () => one(sheet, "data-guest-pay")!.props["onClick"]());
    expect(sent(submit)).not.toHaveProperty("dedication");
  });

  it("travels with the guest's payment and the account's", async () => {
    browser();
    submit.mockResolvedValue(started as never);
    account.mockResolvedValue(started);
    const guest = await open();
    await pick(guest, "mother");
    await act(async () => one(guest, "data-guest-pay")!.props["onClick"]());
    expect(sent(submit)).toMatchObject({ dedication: "mother", amount: 73 });
    const mine = await open({ signedIn: true });
    await pick(mine, "dear");
    await act(async () => one(mine, "data-account-pay")!.props["onClick"]());
    expect(sent(account)).toMatchObject({ dedication: "dear" });
    // «from me» again sends nothing
    account.mockClear();
    const back = await open({ signedIn: true });
    await pick(back, "father");
    await pick(back, "me");
    await act(async () => one(back, "data-account-pay")!.props["onClick"]());
    expect(sent(account)).not.toHaveProperty("dedication");
  });

  it("a recorded pledge says it, only as saved, and the next gift starts without it", async () => {
    noRoute();
    submit.mockResolvedValue({ ok: true, dedication: "father" } as never);
    const sheet = await open({ signedIn: true });
    await pick(sheet, "father");
    await act(async () => one(sheet, "data-pledge")!.props["onClick"]());
    expect(sent(submit)).toMatchObject({ dedication: "father" });
    expect(line(sheet)).toBe("Given on behalf of your father");
    await act(async () => one(sheet, "data-again")!.props["onClick"]());
    expect(radios(sheet).find((n) => n.props["checked"])!.props["value"]).toBe("me");

    submit.mockResolvedValue({ ok: true, dedication: null } as never);
    const lost = await open({ signedIn: true });
    await pick(lost, "mother");
    await act(async () => one(lost, "data-pledge")!.props["onClick"]());
    expect(line(lost)).toMatch(/was not saved/);
    expect(textOfAll(lost)).not.toContain("your mother");

    submit.mockResolvedValue({ ok: true, dedication: null } as never);
    const plain = await open({ signedIn: true });
    await act(async () => one(plain, "data-pledge")!.props["onClick"]());
    expect(line(plain)).toBe("");
  });

  it("a guest who must sign in to pledge is not asked what is not sent yet", async () => {
    noRoute();
    const sheet = await chosenSheet();
    mounted.push(sheet);
    await act(async () => {
      await import("./DedicationChoice");
    });
    expect(one(sheet, "data-guest-pledge")).toBeDefined();
    expect(choice(sheet)).toHaveLength(0);
  });
});
