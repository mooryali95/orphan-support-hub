import { describe, expect, it } from "vitest";

import { onePerCountry } from "./marker-shapes";

describe("onePerCountry", () => {
  it("keeps the largest shape of a repeated code, in order", () => {
    const tiny = { c: "AU", b: [1, 1, 1, 1] as [number, number, number, number] };
    const main = { c: "AU", b: [0, 0, 50, 40] as [number, number, number, number] };
    const eg = { c: "EG", b: [0, 0, 5, 5] as [number, number, number, number] };
    expect(onePerCountry([tiny, eg, main])).toEqual([eg, main]);
  });
});
