// Unit tests for the minute helpers.
import { describe, expect, it } from "vitest";
import {
  addDays,
  dayOfWeek,
  endMinute,
  isWeekday,
  nextWeekdays,
  overlaps,
  roundUpToSlot,
} from "./time";

describe("dayOfWeek", () => {
  it.each([
    ["2026-11-30", 1], // Monday
    ["2026-12-02", 3], // Wednesday
    ["2026-12-06", 7], // Sunday
  ])("%s -> %i", (date, expected) => {
    expect(dayOfWeek(date)).toBe(expected);
  });
});

describe("addDays", () => {
  it("moves forwards and backwards", () => {
    expect(addDays("2026-12-02", 1)).toBe("2026-12-03");
    expect(addDays("2026-12-02", -2)).toBe("2026-11-30");
  });

  it("rolls over the end of the year", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("nextWeekdays", () => {
  it("returns the following weekdays, not including the start date", () => {
    expect(nextWeekdays("2026-12-02", 2)).toEqual(["2026-12-03", "2026-12-04"]); // Wed -> Thu, Fri
  });

  it("skips the weekend", () => {
    // Friday -> Monday–Friday of the next week.
    expect(nextWeekdays("2026-12-04", 5)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ]);
  });

  it("rolls over the end of the year", () => {
    expect(nextWeekdays("2026-12-31", 2)).toEqual(["2027-01-01", "2027-01-04"]); // Thu -> Fri, Mon
  });
});

describe("isWeekday", () => {
  it.each([
    ["2026-11-30", true], // Monday
    ["2026-12-04", true], // Friday
    ["2026-12-05", false], // Saturday
    ["2026-12-06", false], // Sunday
  ])("%s -> %s", (date, expected) => {
    expect(isWeekday(date)).toBe(expected);
  });

  it("rejects a malformed date", () => {
    expect(() => isWeekday("not-a-date")).toThrow(RangeError);
  });
});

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
