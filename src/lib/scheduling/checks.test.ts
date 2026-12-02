// Unit tests for the scheduling checks: each rule passing and failing.
import { describe, expect, it } from "vitest";
import {
  checkAll,
  checkLunch,
  checkOverlap,
  checkTravel,
  checkWorkingHours,
  travelMinutes,
} from "./checks";
import type { CheckInput, PlacedVisit, Settings, TravelTime } from "./types";

const settings: Settings = {
  firstVisitExtraPercent: 50,
  lunchMinutes: 30,
  defaultTravelMinutes: 15,
  workStartMinute: 480, // 08:00
  workEndMinute: 1080, // 18:00
};

// Fictional areas: A→B is in the table (10 min); everything else uses the 15-min default.
const travelTimes: TravelTime[] = [{ fromAreaId: "A", toAreaId: "B", minutes: 10 }];

const WEDNESDAY = "2026-12-02";
const SATURDAY = "2026-12-05";

function visit(startMinute: number, durationMinutes: number, areaId = "A"): PlacedVisit {
  return { startMinute, durationMinutes, areaId };
}

function input(newVisit: PlacedVisit, existing: PlacedVisit[] = [], date = WEDNESDAY): CheckInput {
  return { date, newVisit, existing, travelTimes, settings };
}

describe("travelMinutes", () => {
  it("uses the table value", () => {
    expect(travelMinutes("A", "B", travelTimes, settings)).toBe(10);
  });

  it("uses the reverse direction when only that is in the table", () => {
    expect(travelMinutes("B", "A", travelTimes, settings)).toBe(10);
  });

  it("falls back to the default for pairs not in the table, including the same area", () => {
    expect(travelMinutes("A", "C", travelTimes, settings)).toBe(15);
    expect(travelMinutes("A", "A", travelTimes, settings)).toBe(15);
  });
});

describe("checkWorkingHours", () => {
  it("passes inside working hours on a weekday", () => {
    expect(checkWorkingHours(input(visit(540, 180)))).toEqual({
      id: "workingHours",
      passed: true,
      messageKey: "workingHours.ok",
      params: {},
    });
  });

  it("fails on a weekend", () => {
    const result = checkWorkingHours(input(visit(540, 180), [], SATURDAY));
    expect(result.passed).toBe(false);
    expect(result.messageKey).toBe("workingHours.weekend");
  });

  it("fails when starting before the working day (07:45)", () => {
    const result = checkWorkingHours(input(visit(465, 60)));
    expect(result.passed).toBe(false);
    expect(result.messageKey).toBe("workingHours.tooEarly");
    expect(result.params).toEqual({ workStartMinute: 480 });
  });

  it("fails when ending after the working day (18:15)", () => {
    const result = checkWorkingHours(input(visit(915, 180))); // 15:15–18:15
    expect(result.passed).toBe(false);
    expect(result.messageKey).toBe("workingHours.tooLate");
    expect(result.params).toEqual({ endMinute: 1095, workEndMinute: 1080 });
  });

  it("passes when ending exactly at 18:00", () => {
    expect(checkWorkingHours(input(visit(900, 180))).passed).toBe(true); // 15:00–18:00
  });

  it("uses the working hours from Settings", () => {
    const later = { ...input(visit(480, 60)), settings: { ...settings, workStartMinute: 540 } };
    expect(checkWorkingHours(later).messageKey).toBe("workingHours.tooEarly");
  });
});

describe("checkOverlap", () => {
  it("passes with no other visits", () => {
    expect(checkOverlap(input(visit(540, 180))).passed).toBe(true);
  });

  it("fails when the new visit clashes with an existing one", () => {
    const result = checkOverlap(input(visit(540, 180), [visit(690, 120)])); // 09:00–12:00 vs 11:30
    expect(result.passed).toBe(false);
    expect(result.messageKey).toBe("overlap.conflict");
    expect(result.params).toEqual({ otherStartMinute: 690, otherEndMinute: 810 });
  });

  it("passes when visits only touch (12:00 end, 12:00 start)", () => {
    expect(checkOverlap(input(visit(540, 180), [visit(720, 120)])).passed).toBe(true);
  });
});

describe("checkTravel", () => {
  it("passes with no other visits", () => {
    expect(checkTravel(input(visit(540, 180))).passed).toBe(true);
  });

  it("passes when the gaps before and after cover the travel", () => {
    // 08:00–08:45 (A), new 09:00–12:00 (A), 12:15 (A): both gaps are 15 = default travel.
    const result = checkTravel(input(visit(540, 180), [visit(480, 45), visit(735, 120)]));
    expect(result.passed).toBe(true);
  });

  it("fails when the gap before the new visit is too short", () => {
    // Existing ends 08:50, new starts 09:00: 10 min gap, 15 needed.
    const result = checkTravel(input(visit(540, 180), [visit(480, 50)]));
    expect(result).toEqual({
      id: "travel",
      passed: false,
      messageKey: "travel.tooShort",
      params: { gapMinutes: 10, requiredMinutes: 15 },
    });
  });

  it("fails when the gap after the new visit is too short", () => {
    // New ends 12:00, next starts 12:10: 10 min gap, 15 needed.
    const result = checkTravel(input(visit(540, 180), [visit(730, 60)]));
    expect(result.passed).toBe(false);
    expect(result.params).toEqual({ gapMinutes: 10, requiredMinutes: 15 });
  });

  it("uses the travel table between areas", () => {
    // A → B takes 10 min, so a 10-min gap is enough.
    const result = checkTravel(input(visit(540, 180, "A"), [visit(730, 60, "B")]));
    expect(result.passed).toBe(true);
  });
});

describe("checkLunch", () => {
  it("is not needed with only one visit that day", () => {
    const result = checkLunch(input(visit(540, 180)));
    expect(result.passed).toBe(true);
    expect(result.messageKey).toBe("lunch.notNeeded");
  });

  it("passes when at least one gap leaves enough time after travel", () => {
    // 08:00–09:00, new 09:15–11:15 (15-min gap: 0 free), 12:00–14:00 (45-min gap: 30 free).
    const result = checkLunch(input(visit(555, 120), [visit(480, 60), visit(720, 120)]));
    expect(result).toEqual({
      id: "lunch",
      passed: true,
      messageKey: "lunch.ok",
      params: { availableMinutes: 30, requiredMinutes: 30 },
    });
  });

  it("fails when no gap leaves enough time after travel", () => {
    // 08:00–09:00, new 09:15–11:15, 11:45–13:45: best free time is 30 - 15 = 15 min.
    const result = checkLunch(input(visit(555, 120), [visit(480, 60), visit(705, 120)]));
    expect(result.passed).toBe(false);
    expect(result.messageKey).toBe("lunch.noRoom");
    expect(result.params).toEqual({ availableMinutes: 15, requiredMinutes: 30 });
  });
});

// The worked example from PLAN.md: the cleaner has a 2-h visit at 12:15,
// a 3-h first visit is requested, travel is 15 min and lunch 30 min.
describe("checkAll: worked example", () => {
  const existingAt1215 = visit(735, 120);

  it("09:00–12:00 fails only on lunch, with 0 min available", () => {
    const result = checkAll(input(visit(540, 180), [existingAt1215]));
    expect(result.feasible).toBe(false);
    expect(result.checks.map((c) => [c.id, c.passed])).toEqual([
      ["workingHours", true],
      ["overlap", true],
      ["travel", true], // the 15-min gap exactly covers 15 min travel
      ["lunch", false],
    ]);
    expect(result.checks[3]).toEqual({
      id: "lunch",
      passed: false,
      messageKey: "lunch.noRoom",
      params: { availableMinutes: 0, requiredMinutes: 30 },
    });
  });

  it("08:30–11:30 passes all checks", () => {
    const result = checkAll(input(visit(510, 180), [existingAt1215]));
    expect(result.feasible).toBe(true);
    expect(result.checks.every((c) => c.passed)).toBe(true);
    expect(result.checks[3].params).toEqual({ availableMinutes: 30, requiredMinutes: 30 });
  });

  it("runs every check even when several fail", () => {
    // Saturday, overlapping the 12:15 visit: working hours, overlap, travel and lunch all fail.
    const result = checkAll(input(visit(720, 120), [existingAt1215], SATURDAY));
    expect(result.feasible).toBe(false);
    expect(result.checks).toHaveLength(4);
    expect(result.checks.every((c) => !c.passed)).toBe(true);
  });
});
