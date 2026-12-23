import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { claimStorageKey } from "@/lib/claim-token";
import { CLAIM_LINK_VALID_DAYS } from "@/lib/claim-validity";
import { wipeUserData } from "@/lib/client-state";
import { forgetClaim, keepClaim, latestKeptClaim, readClaim } from "@/lib/kept-claim";

class Store {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key = (i: number) => [...this.data.keys()][i] ?? null;
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => void this.data.set(k, v);
  removeItem = (k: string) => void this.data.delete(k);
}

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const T = 1_800_000_000_000;
const DAY = 86_400_000;
let local: Store;
const openTab = () => vi.stubGlobal("window", { localStorage: local, sessionStorage: new Store() });

beforeEach(() => {
  local = new Store();
  openTab();
});
afterEach(() => void vi.unstubAllGlobals());

describe("إيصال من دفع بلا حساب على جهازه", () => {
  it("يبقى بعد إغلاق الصفحة بقدر صلاحية رمزه، ثم يزول من نفسه", () => {
    expect(keepClaim(A, "token-a", T)).toBe(true);
    openTab();
    expect(readClaim(A, T + (CLAIM_LINK_VALID_DAYS - 1) * DAY)).toBe("token-a");
    expect(readClaim(A, T + CLAIM_LINK_VALID_DAYS * DAY)).toBeNull();
    expect(local.length).toBe(0);
  });

  it("العودة إلى الصفحة لا تمدّ مدّته، ورمزٌ جديد من البريد يحلّ محلّ القديم", () => {
    keepClaim(A, "token-a", T);
    keepClaim(A, "token-a", T + 10 * DAY);
    expect(latestKeptClaim(T + CLAIM_LINK_VALID_DAYS * DAY)).toBeNull();
    keepClaim(A, "token-b", T + 11 * DAY);
    expect(readClaim(A, T + 12 * DAY)).toBe("token-b");
  });

  it("`/claim` بلا رابط يفتح أحدث إيصالٍ محفوظ، ولا شيء بعد ربطه", () => {
    expect(latestKeptClaim(T)).toBeNull();
    keepClaim(A, "token-a", T);
    keepClaim(B, "token-b", T + DAY);
    expect(latestKeptClaim(T + 2 * DAY)).toBe(B);
    forgetClaim(B);
    expect(latestKeptClaim(T + 2 * DAY)).toBe(A);
    forgetClaim(A);
    expect(latestKeptClaim(T + 2 * DAY)).toBeNull();
  });

  it("يُمحى بالخروج من أيّ حسابٍ على الجهاز المشترك", () => {
    keepClaim(A, "token-a", T);
    wipeUserData(local);
    expect(local.getItem(claimStorageKey(A))).toBeNull();
  });

  it("تخزينٌ محجوب: يقول إنه لن يبقى، ولا يسقط شيء", () => {
    const blocked = () => {
      throw new Error("denied");
    };
    vi.stubGlobal("window", {
      get localStorage() {
        return blocked();
      },
      get sessionStorage() {
        return blocked();
      },
    });
    expect(keepClaim(A, "token-a", T)).toBe(false);
    expect(readClaim(A, T)).toBeNull();
    expect(latestKeptClaim(T)).toBeNull();
    expect(() => forgetClaim(A)).not.toThrow();
  });
});
