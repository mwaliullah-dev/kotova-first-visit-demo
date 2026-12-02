// Unit tests for the fictional sample data and the Helsinki "today".
import { describe, expect, it } from "vitest";
import { checkAll } from "../lib/scheduling/checks";
import { isWeekday } from "../lib/scheduling/time";
import {
  buildSampleData,
  sampleDates,
  todayInHelsinki,
  WORKED_EXAMPLE,
  workedExampleDate,
} from "./sample";

const TODAY = "2026-12-02"; // a Wednesday

describe("todayInHelsinki", () => {
  it("is already the next day in Helsinki late in the UTC evening", () => {
    // 23:30 UTC on 1.12. is 01:30 on 2.12. in Helsinki (UTC+2 in winter).
    expect(todayInHelsinki(new Date("2026-12-01T23:30:00Z"))).toBe("2026-12-02");
  });

  it("is the same day earlier in the UTC evening", () => {
    expect(todayInHelsinki(new Date("2026-12-01T21:59:00Z"))).toBe("2026-12-01");
  });
});

describe("sampleDates", () => {
  it("covers the weekdays of this week and next week", () => {
    expect(sampleDates(TODAY)).toEqual([
      "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04",
      "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11",
    ]);
  });

  it("puts the worked example on the next weekday when today is a weekend", () => {
    expect(sampleDates("2026-12-05")).toEqual(sampleDates(TODAY)); // Saturday: same two weeks
    expect(workedExampleDate("2026-12-05")).toBe("2026-12-07"); // next Monday
    expect(workedExampleDate(TODAY)).toBe(TODAY);
  });
});

describe("buildSampleData", () => {
  const data = buildSampleData(TODAY);
  const areaOf = (customerId: string) => data.customers.find((c) => c.id === customerId)!.areaId;

  it("only has visits on the sample weekdays", () => {
    const dates = new Set(sampleDates(TODAY));
    expect(data.visits.length).toBeGreaterThan(0);
    expect(data.visits.every((v) => dates.has(v.date) && isWeekday(v.date))).toBe(true);
  });

  it("gives regular visits their regular duration, without the first-visit increase", () => {
    for (const v of data.visits) {
      const customer = data.customers.find((c) => c.id === v.customerId)!;
      expect(v.kind).toBe("regular");
      expect(v.durationMinutes).toBe(customer.regularMinutes);
    }
  });

  it("is a valid schedule: every visit passes all checks against its own day", () => {
    // Each visit is checked as if newly placed, using its stored regular duration.
    for (const v of data.visits) {
      const others = data.visits.filter(
        (o) => o.id !== v.id && o.cleanerId === v.cleanerId && o.date === v.date,
      );
      const toPlaced = (x: typeof v) => ({
        startMinute: x.startMinute,
        durationMinutes: x.durationMinutes,
        areaId: areaOf(x.customerId),
      });
      const result = checkAll({
        date: v.date,
        newVisit: toPlaced(v),
        existing: others.map(toPlaced),
        travelTimes: data.travelTimes,
        settings: data.settings,
      });
      expect(result.feasible, `visit ${v.id}`).toBe(true);
    }
  });

  it("finishes every sample visit by 17:00", () => {
    // A fixed 17:00 (not settings.workEndMinute), so a later settings change
    // cannot quietly weaken this requirement from PLAN.md.
    const SEVENTEEN = 17 * 60;
    for (const v of data.visits) {
      expect(v.startMinute + v.durationMinutes, `visit ${v.id}`).toBeLessThanOrEqual(SEVENTEEN);
    }
  });

  it("reproduces the worked example on its day", () => {
    const date = workedExampleDate(TODAY);
    const c1Visits = data.visits.filter((v) => v.date === date && v.cleanerId === WORKED_EXAMPLE.cleanerId);
    expect(c1Visits).toHaveLength(1);
    expect(c1Visits[0]).toMatchObject({ startMinute: 735, durationMinutes: 120 }); // 12:15, 2 h

    const newCustomer = data.customers.find((c) => c.id === WORKED_EXAMPLE.customerId)!;
    expect(newCustomer).toMatchObject({ isNew: true, regularMinutes: 120 });
    // Same area as the 12:15 visit, with no table entry, so travel is the 15-min default.
    expect(newCustomer.areaId).toBe(areaOf(c1Visits[0].customerId));
  });

  it("has new customers with no visits yet", () => {
    const newCustomers = data.customers.filter((c) => c.isNew);
    expect(newCustomers).toHaveLength(4);
    for (const c of newCustomers) {
      expect(data.visits.some((v) => v.customerId === c.id)).toBe(false);
    }
  });

  it("returns a fresh copy each time", () => {
    const first = buildSampleData(TODAY);
    first.customers[0].isNew = true;
    first.settings.lunchMinutes = 0;
    expect(buildSampleData(TODAY).customers[0].isNew).toBe(false);
    expect(buildSampleData(TODAY).settings.lunchMinutes).toBe(30);
  });
});
