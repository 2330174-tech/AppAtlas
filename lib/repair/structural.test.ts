import { describe, it, expect } from "vitest";
import { structuralRepair } from "@/lib/repair/structural";

describe("structuralRepair", () => {
  it("strips code fences and leading prose, then parses", () => {
    const result = structuralRepair('Here you go:\n```json\n{"a":1}\n```');
    expect(result.recovered).toEqual({ a: 1 });
  });

  it("balances and closes a truncated array+object", () => {
    const result = structuralRepair('{"appName":"X","features":["a"');
    expect(result.recovered).not.toBeNull();
    expect(result.recovered).toEqual({ appName: "X", features: ["a"] });
  });

  it("returns null when there are no JSON delimiters", () => {
    const result = structuralRepair("total garbage no braces");
    expect(result.recovered).toBeNull();
    expect(result.note).toBe("no JSON delimiters");
  });

  it("parses cleanly when input is already valid JSON", () => {
    const result = structuralRepair('{"a":1,"b":[2,3]}');
    expect(result.recovered).toEqual({ a: 1, b: [2, 3] });
    expect(result.note).toBe("parsed cleanly");
  });

  it("trims trailing prose after the last closer", () => {
    const result = structuralRepair('{"a":1} and that is the answer');
    expect(result.recovered).toEqual({ a: 1 });
  });

  it("removes a trailing comma before a closer when balancing", () => {
    const result = structuralRepair('{"a":1,"b":2,');
    expect(result.recovered).toEqual({ a: 1, b: 2 });
  });

  it("closes an open string then closes brackets", () => {
    const result = structuralRepair('{"appName":"Untitled');
    expect(result.recovered).toEqual({ appName: "Untitled" });
  });

  it("handles a truncated nested structure", () => {
    const result = structuralRepair('{"a":{"b":[1,2,{"c":3');
    expect(result.recovered).not.toBeNull();
    expect(result.recovered).toEqual({ a: { b: [1, 2, { c: 3 }] } });
  });
});
