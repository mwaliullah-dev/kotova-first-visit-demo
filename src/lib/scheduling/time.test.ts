// Unit tests for the minute helpers.
import { describe, expect, it } from "vitest";
import { endMinute, overlaps, roundUpToSlot } from "./time";

describe("roundUpToSlot", () => {
  it.each([
    [0, 0],
    [1, 15],
    [15, 15],
    [16, 30],
  ])("rounds %i up to %i", (input, expected) => {
    expect(roundUpToSlot(input)).toBe(expected);
  });
});

describe("endMinute", () => {
  it("adds the duration to the start (09:00 + 3 h = 12:00)", () => {
    expect(endMinute(540, 180)).toBe(720);
  });
});

describe("overlaps", () => {
  it("is true for a partial overlap", () => {
    expect(overlaps(540, 720, 700, 800)).toBe(true);
  });

  it("is true when one range contains the other", () => {
    expect(overlaps(540, 720, 600, 660)).toBe(true);
  });

  it("is false when ranges only touch (12:00 end, 12:00 start)", () => {
    expect(overlaps(540, 720, 720, 840)).toBe(false);
  });

  it("is false for separate ranges", () => {
    expect(overlaps(540, 720, 735, 855)).toBe(false);
  });
});
