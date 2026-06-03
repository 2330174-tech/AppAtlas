import { describe, it, expect } from "vitest";
import { estimateCost, COST_TABLE } from "@/lib/gateway/cost";

describe("estimateCost", () => {
  it("returns a positive cost for a priced model", () => {
    expect(estimateCost("gpt-4o-mini", 1000, 1000)).toBeGreaterThan(0);
  });

  it("returns 0 for the mock model", () => {
    expect(estimateCost("mock", 1000, 1000)).toBe(0);
  });

  it("returns 0 for an unknown model", () => {
    expect(estimateCost("does-not-exist", 1000, 1000)).toBe(0);
  });

  it("has a defined gpt-4o entry", () => {
    expect(COST_TABLE["gpt-4o"]).toBeDefined();
  });
});
