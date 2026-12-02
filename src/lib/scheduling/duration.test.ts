// Unit tests for firstVisitDuration().
import { describe, expect, it } from "vitest";
import { firstVisitDuration } from "./duration";

describe("firstVisitDuration", () => {
  // The default +50% from PLAN.md.
  it.each([
    [120, 180],
    [90, 135],
    [100, 150],
  ])("%i min at 50%% gives %i min", (regular, expected) => {
    expect(firstVisitDuration(regular, 50)).toBe(expected);
  });

  it("returns the regular duration at 0% when it is already on a 15-min step", () => {
    expect(firstVisitDuration(120, 0)).toBe(120);
  });

  it("still rounds up to 15 min at 0%", () => {
    expect(firstVisitDuration(100, 0)).toBe(105);
  });

  it("rounds up, never down, to the next 15 min", () => {
    expect(firstVisitDuration(100, 10)).toBe(120); // 110 -> 120
    expect(firstVisitDuration(60, 1)).toBe(75); // 60.6 -> 75
  });

  it("does not round a result already on a 15-min step", () => {
    expect(firstVisitDuration(120, 25)).toBe(150);
  });

  it("rejects negative input", () => {
    expect(() => firstVisitDuration(-1, 50)).toThrow(RangeError);
    expect(() => firstVisitDuration(120, -10)).toThrow(RangeError);
  });

  it.each([NaN, Infinity, -Infinity])("rejects a non-finite duration (%s)", (value) => {
    expect(() => firstVisitDuration(value, 50)).toThrow(RangeError);
  });

  it.each([NaN, Infinity, -Infinity])("rejects a non-finite percentage (%s)", (value) => {
    expect(() => firstVisitDuration(120, value)).toThrow(RangeError);
  });
});
