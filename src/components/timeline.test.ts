// Tests for the timeline position helpers (display arithmetic only).
import { describe, expect, it } from "vitest";
import { blockPosition, hourMarks } from "./timeline";

const DAY_START = 8 * 60; // 08:00
const DAY_END = 17 * 60; // 17:00

describe("blockPosition", () => {
  it("puts a visit at the start of the day at the top", () => {
    expect(blockPosition(DAY_START, 60, DAY_START, DAY_END)).toEqual({
      topPercent: 0,
      heightPercent: (60 / 540) * 100,
    });
  });

  it("places the worked-example visit (12:15, 2 h) by its share of the 9-hour day", () => {
    const { topPercent, heightPercent } = blockPosition(735, 120, DAY_START, DAY_END);
    expect(topPercent).toBeCloseTo(47.22, 2); // 255 of 540 minutes
    expect(heightPercent).toBeCloseTo(22.22, 2); // 120 of 540 minutes
  });

  it("makes a visit that ends at 17:00 reach the bottom", () => {
    const { topPercent, heightPercent } = blockPosition(14 * 60, 180, DAY_START, DAY_END);
    expect(topPercent + heightPercent).toBeCloseTo(100, 10);
  });
});

describe("hourMarks", () => {
  it("lists every hour from 08:00 to 17:00, both included", () => {
    expect(hourMarks(DAY_START, DAY_END)).toEqual([480, 540, 600, 660, 720, 780, 840, 900, 960, 1020]);
  });

  it("starts at the first full hour when the range starts mid-hour", () => {
    expect(hourMarks(8 * 60 + 30, 10 * 60)).toEqual([540, 600]);
  });
});
