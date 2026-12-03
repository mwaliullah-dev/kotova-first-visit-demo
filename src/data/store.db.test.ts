// Database integration tests for the store (`npm run test:db`): the worked example loaded
// from PostgreSQL, saving and resetting, and the booking lock across concurrent requests.
// They need the local test database; src/db/test-setup.ts checks it first.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postBooking } from "@/app/api/bookings/route";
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

const reset = () => withBookingLock((tx) => resetDemo(tx));

beforeEach(async () => {
  // Fix the clock (only Date) so the store builds the sample data for TODAY.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T08:00:00Z")); // 10:00 in Helsinki
  await reset();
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

// A first visit for TODAY, as the booking route saves it.
const firstVisit = (customerId: string, cleanerId: string, startMinute: number, durationMinutes = 180) => ({
  customerId,
  cleanerId,
  date: TODAY,
  startMinute,
  durationMinutes,
  kind: "first" as const,
});

// Calls the real POST /api/bookings handler, as a client would.
async function book(customerId: string, cleanerId: string, startMinute: number) {
  const response = await postBooking(
    new Request("http://localhost/api/bookings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ customerId, cleanerId, date: TODAY, startMinute, extraPercent: 50 }),
    }),
  );
  return { status: response.status, body: await response.json() };
}

const firstVisitsOf = async (customerId: string) =>
  (await getVisits([TODAY])).filter((v) => v.customerId === customerId && v.kind === "first");

describe("worked example, loaded from the database", () => {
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

  it("returns only the requested dates' visits, with dates as YYYY-MM-DD text", async () => {
    const visits = await getVisits(["2026-12-03"]);
    expect(visits.length).toBeGreaterThan(0);
    expect(visits.every((v) => v.date === "2026-12-03")).toBe(true);
  });

  it("returns undefined for an unknown customer", async () => {
    expect(await getCustomer("nobody")).toBeUndefined();
  });

  it("booking a first visit saves it and removes the customer from the new list", async () => {
    const saved = await withBookingLock((tx) => addVisit(firstVisit("n1", "c1", 510), tx));
    expect(saved.id).toBeTruthy();
    expect((await getDay(TODAY)).visits.some((v) => v.id === saved.id)).toBe(true);
    expect((await getNewCustomers()).map((c) => c.id)).not.toContain("n1");
    expect((await getCustomer("n1"))!.isNew).toBe(false);
  });

  it("rejects a visit for an unknown customer", async () => {
    await expect(withBookingLock((tx) => addVisit(firstVisit("nobody", "c1", 510, 60), tx))).rejects.toThrow(
      "Unknown customer",
    );
  });

  it("resetDemo restores the sample data", async () => {
    const before = await getDay(TODAY);
    await withBookingLock((tx) => addVisit(firstVisit("n1", "c1", 510), tx));
    await reset();
    expect(await getDay(TODAY)).toEqual(before);
    expect((await getNewCustomers()).map((c) => c.id)).toContain("n1");
  });

  it("resetDemo returns the worked-example date of the data it built", async () => {
    expect(await reset()).toBe(TODAY); // a Wednesday is its own worked-example day

    // On a Saturday the worked example moves to Monday, and the data agrees.
    vi.setSystemTime(new Date("2026-12-05T08:00:00Z"));
    const date = await reset();
    expect(date).toBe("2026-12-07");
    const aino = (await getDay(date)).visits.filter((v) => v.cleanerId === WORKED_EXAMPLE.cleanerId);
    expect(aino.map((v) => v.startMinute)).toEqual([735]); // only the 12:15 visit
  });
});

// The requests below run at the same time on separate pool connections. To PostgreSQL
// that is the same as two server instances, so this tests the cross-instance protection.
describe("concurrent bookings", () => {
  it("two first visits for the same customer at once: one is saved, the other gets 409", async () => {
    // Each would fit on its own: c1 at 08:30 and c2 at 09:00.
    const results = await Promise.all([book("n1", "c1", 510), book("n1", "c2", 540)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)!.body.error).toBe("alreadyBooked");
    expect(await firstVisitsOf("n1")).toHaveLength(1);
  });

  it("two customers in the same cleaner's slot at once: one is saved, the other overlaps", async () => {
    // n1 (3 h) and n2 (2 h 15 min) each fit c1 at 08:30 on their own, but not together.
    const results = await Promise.all([book("n1", "c1", 510), book("n2", "c1", 510)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const rejected = results.find((r) => r.status === 409)!.body;
    expect(rejected.error).toBe("doesNotFit");
    expect(rejected.failedChecks.map((c: { id: string }) => c.id)).toContain("overlap");
    const c1At0830 = (await getDay(TODAY)).visits.filter((v) => v.cleanerId === "c1" && v.startMinute === 510);
    expect(c1At0830).toHaveLength(1);
  });
});

describe("withBookingLock", () => {
  // Real timers: only Date is faked in this file, so setTimeout really waits.
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it("a second locked operation waits until the first one has finished", async () => {
    const events: string[] = [];
    let signalInside!: () => void;
    const firstIsInside = new Promise<void>((resolve) => (signalInside = resolve));

    const first = withBookingLock(async () => {
      events.push("a start");
      signalInside();
      await wait(200); // without the lock, b would start during this wait
      events.push("a end");
    });
    await firstIsInside; // a holds the lock now
    const second = withBookingLock(async () => {
      events.push("b start");
    });
    await Promise.all([first, second]);
    expect(events).toEqual(["a start", "a end", "b start"]);
  });

  it("a failing operation rolls back its writes and releases the lock", async () => {
    const failing = withBookingLock(async (tx) => {
      await addVisit(firstVisit("n1", "c1", 510), tx);
      throw new Error("boom");
    });
    await expect(failing).rejects.toThrow("boom"); // the caller still sees the error
    expect(await firstVisitsOf("n1")).toHaveLength(0); // the insert was rolled back
    expect((await getCustomer("n1"))!.isNew).toBe(true); // and so was the update
    expect(await withBookingLock(async () => "ran")).toBe("ran"); // the lock is free
  });

  it("the database itself refuses a second first visit for a customer", async () => {
    // addVisit does not check isNew, so this shows the partial unique index is the backstop.
    await withBookingLock((tx) => addVisit(firstVisit("n1", "c1", 510), tx));
    const error: unknown = await withBookingLock((tx) => addVisit(firstVisit("n1", "c2", 540), tx)).catch(
      (e: unknown) => e,
    );
    // Drizzle wraps the driver's error; 23505 is PostgreSQL's unique-violation code.
    const cause = (error as { cause?: { code?: string } }).cause;
    expect(cause?.code).toBe("23505");
    expect(await firstVisitsOf("n1")).toHaveLength(1);
  });
});
