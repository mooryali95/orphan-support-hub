import { isNotFound } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { assertOrphanId, isUuid } from "@/lib/orphan-id";

describe("orphan route id guard", () => {
  it("a non-UUID id resolves to 404 (notFound), not a thrown validation error", () => {
    let caught: unknown;
    try {
      assertOrphanId("DEMO-TD-01");
    } catch (e) {
      caught = e;
    }
    expect(isNotFound(caught)).toBe(true);
  });
  it("a UUID passes", () => {
    expect(isUuid("00000000-0000-4000-8001-000000000001")).toBe(true);
    expect(() => assertOrphanId("00000000-0000-4000-8001-000000000001")).not.toThrow();
  });
});
