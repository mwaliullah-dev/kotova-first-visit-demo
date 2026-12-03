// Unit tests for the in-memory store, including the worked example loaded from it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkAll } from "../lib/scheduling/checks";
import { firstVisitDuration } from "../lib/scheduling/duration";
import { suggestOtherCleaners, suggestSameCleaner } from "../lib/scheduling/suggest";
import { nextWeekdays } from "../lib/scheduling/time";
import type { Customer, Visit } from "../lib/scheduling/types";
import { WORKED_EXAMPLE } from "./sample";
import {
  addVisit,
  getCustomer,
  getCustomers,
  getDay,
  getNewCustomers,
  getReferenceData,
  getVisits,
  resetDemo,
  withBookingLock,
} from "./store";

const TODAY = "2026-12-02"; // Wednesday, so it is also the worked-example day

beforeEach(async () => {
  // Fix the clock (only Date) so the store builds the sample data for TODAY.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T08:00:00Z")); // 10:00 in Helsinki
  await resetDemo();
});

afterEach(() => {
  vi.useRealTimers();
});

// Visits as the engine sees them: start, duration and the customer's area.
function withArea(visits: Visit[], customers: Customer[]) {
  return visits.map((v) => ({
    cleanerId: v.cleanerId,
    date: v.date,
    startMinute: v.startMinute,
    durationMinutes: v.durationMinutes,
    areaId: customers.find((c) => c.id === v.customerId)!.areaId,
  }));
}

describe("worked example, loaded from the store", () => {
  async function load() {
    const day = await getDay(TODAY);
    const customers = await getCustomers();
    const { settings, travelTimes } = await getReferenceData();
    const customer = (await getCustomer(WORKED_EXAMPLE.customerId))!;
    const durationMinutes = firstVisitDuration(customer.regularMinutes, settings.firstVisitExtraPercent);
    const c1Visits = day.visits.filter((v) => v.cleanerId === WORKED_EXAMPLE.cleanerId);
    const check = (startMinute: number) =>
      checkAll({
        date: TODAY,
        newVisit: { startMinute, durationMinutes, areaId: customer.areaId },
        existing: withArea(c1Visits, customers),
        travelTimes,
        settings,
      });
    return { day, customers, settings, travelTimes, customer, durationMinutes, check };
  }

  it("has c1's 12:15 visit and a 3-h first visit for the new customer", async () => {
    const { day, durationMinutes } = await load();
    const c1Visits = day.visits.filter((v) => v.cleanerId === WORKED_EXAMPLE.cleanerId);
    expect(c1Visits.map((v) => [v.startMinute, v.durationMinutes])).toEqual([[735, 120]]);
    expect(durationMinutes).toBe(180);
  });

  it("09:00 fails on lunch with 0 min available", async () => {
    const { check } = await load();
    const result = check(540);
    expect(result.feasible).toBe(false);
    expect(result.checks.filter((c) => !c.passed).map((c) => c.id)).toEqual(["lunch"]);
    expect(result.checks[3].params).toEqual({ availableMinutes: 0, requiredMinutes: 30 });
  });

  it("08:30 passes all checks", async () => {
    const { check } = await load();
    const result = check(510);
    expect(result.feasible).toBe(true);
    expect(result.checks.every((c) => c.passed)).toBe(true);
  });

  it("suggests 08:30 first, and ranks the other cleaners by added travel", async () => {
    const { customers, settings, travelTimes, customer, durationMinutes } = await load();
    const input = {
      request: {
        cleanerId: WORKED_EXAMPLE.cleanerId,
        date: TODAY,
        startMinute: 540,
        durationMinutes,
        areaId: customer.areaId,
      },
      cleaners: (await getDay(TODAY)).cleaners,
      visits: withArea(await getVisits([TODAY, ...nextWeekdays(TODAY, 5)]), customers),
      travelTimes,
      settings,
    };
    expect(suggestSameCleaner(input)[0].startMinute).toBe(510);
    expect(suggestOtherCleaners(input).map((s) => [s.cleanerId, s.params.addedTravelMinutes])).toEqual([
      ["c2", 10],
      ["c3", 15],
    ]);
  });
});

describe("store", () => {
  it("lists the new customers", async () => {
    expect((await getNewCustomers()).map((c) => c.id)).toEqual(["n1", "n2", "n3", "n4"]);
  });

  it("returns only the requested dates' visits", async () => {
    const visits = await getVisits(["2026-12-03"]);
    expect(visits.length).toBeGreaterThan(0);
    expect(visits.every((v) => v.date === "2026-12-03")).toBe(true);
  });

  it("returns undefined for an unknown customer", async () => {
    expect(await getCustomer("nobody")).toBeUndefined();
  });

  it("booking a first visit saves it and removes the customer from the new list", async () => {
    const saved = await addVisit({
      customerId: "n1",
      cleanerId: "c1",
      date: TODAY,
      startMinute: 510,
      durationMinutes: 180,
      kind: "first",
    });
    expect(saved.id).toBeTruthy();
    expect((await getDay(TODAY)).visits.some((v) => v.id === saved.id)).toBe(true);
    expect((await getNewCustomers()).map((c) => c.id)).not.toContain("n1");
    expect((await getCustomer("n1"))!.isNew).toBe(false);
  });

  it("rejects a visit for an unknown customer", async () => {
    await expect(
      addVisit({ customerId: "nobody", cleanerId: "c1", date: TODAY, startMinute: 510, durationMinutes: 60, kind: "first" }),
    ).rejects.toThrow("Unknown customer");
  });

  it("returns copies, so changing a result does not change the store", async () => {
    const day = await getDay(TODAY);
    day.visits.length = 0;
    expect((await getDay(TODAY)).visits.length).toBeGreaterThan(0);
  });

  it("resetDemo restores the sample data", async () => {
    const before = await getDay(TODAY);
    await addVisit({ customerId: "n1", cleanerId: "c1", date: TODAY, startMinute: 510, durationMinutes: 180, kind: "first" });
    await resetDemo();
    expect(await getDay(TODAY)).toEqual(before);
    expect((await getNewCustomers()).map((c) => c.id)).toContain("n1");
  });

  it("resetDemo returns the worked-example date of the data it built", async () => {
    expect(await resetDemo()).toBe(TODAY); // a Wednesday is its own worked-example day

    // On a Saturday the worked example moves to Monday, and the data agrees.
    vi.setSystemTime(new Date("2026-12-05T08:00:00Z"));
    const date = await resetDemo();
    expect(date).toBe("2026-12-07");
    const aino = (await getDay(date)).visits.filter((v) => v.cleanerId === WORKED_EXAMPLE.cleanerId);
    expect(aino.map((v) => v.startMinute)).toEqual([735]); // only the 12:15 visit
  });
});

describe("withBookingLock", () => {
  // Real timers: only Date is faked in this file, so setTimeout really waits.
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("runs locked operations one at a time, in call order", async () => {
    const events: string[] = [];
    const slow = withBookingLock(async () => {
      events.push("a start");
      await wait(20); // without the lock, b would start during this wait
      events.push("a end");
      return "a";
    });
    const fast = withBookingLock(async () => {
      events.push("b start");
      events.push("b end");
      return "b";
    });
    expect(await Promise.all([slow, fast])).toEqual(["a", "b"]);
    expect(events).toEqual(["a start", "a end", "b start", "b end"]);
  });

  it("releases the lock when an operation throws", async () => {
    const failing = withBookingLock(async () => {
      await wait(5);
      throw new Error("boom");
    });
    const next = withBookingLock(async () => "ran");
    await expect(failing).rejects.toThrow("boom"); // the caller still sees the error
    expect(await next).toBe("ran"); // and the next operation is not stuck
  });
});
