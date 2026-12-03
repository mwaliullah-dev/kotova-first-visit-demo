// API tests: requests sent straight to the server, without the UI. They show the server
// re-runs every check itself and does not trust the client (CLAUDE.md).
import { expect, test } from "@playwright/test";
import { WORKED_EXAMPLE } from "../src/data/sample";

// The worked-example day, as the server reports it after each reset. Taken from the
// server (not worked out here) so a test running past midnight in Helsinki still matches.
let date: string;

// A valid worked-example booking; each test changes only what it needs.
const booking = (startMinute: number) => ({ ...WORKED_EXAMPLE, date, startMinute, extraPercent: 50 });

// Every test starts from the sample data.
test.beforeEach(async ({ request }) => {
  const reset = await request.post("/api/demo/reset");
  expect(reset.ok()).toBe(true);
  date = (await reset.json()).workedExampleDate;

  // Check it really is the worked-example day: the cleaner has only the 12:15 visit.
  const schedule = await request.get(`/api/schedule?date=${date}`);
  expect(schedule.ok()).toBe(true);
  const visits: { cleanerId: string; startMinute: number }[] = (await schedule.json()).visits;
  const ownStarts = visits.filter((v) => v.cleanerId === WORKED_EXAMPLE.cleanerId).map((v) => v.startMinute);
  expect(ownStarts).toEqual([12 * 60 + 15]);
});

test("09:00 is rejected with 409 because of lunch", async ({ request }) => {
  const response = await request.post("/api/bookings", { data: booking(9 * 60) });
  expect(response.status()).toBe(409);
  const body = await response.json();
  expect(body.error).toBe("doesNotFit");
  expect(body.failedChecks.map((c: { id: string }) => c.id)).toContain("lunch");
});

test("08:30 is booked with 201; a second first visit for the customer gets 409", async ({ request }) => {
  const first = await request.post("/api/bookings", { data: booking(8 * 60 + 30) });
  expect(first.status()).toBe(201);

  // A customer gets only one first visit, even in a free slot: cleaner c2 has room at 9.00.
  const second = await request.post("/api/bookings", { data: { ...booking(9 * 60), cleanerId: "c2" } });
  expect(second.status()).toBe(409);
  expect((await second.json()).error).toBe("alreadyBooked");

  // The customer has left the new-customer list.
  const list = await request.get("/api/customers?new=true");
  const ids = (await list.json()).customers.map((c: { id: string }) => c.id);
  expect(ids).not.toContain(WORKED_EXAMPLE.customerId);
});

test("reset after a booking restores the day's sample visits exactly", async ({ request }) => {
  const visitsOn = async (day: string) => (await (await request.get(`/api/schedule?date=${day}`)).json()).visits;
  const before = await visitsOn(date);

  const booked = await request.post("/api/bookings", { data: booking(8 * 60 + 30) });
  expect(booked.status()).toBe(201);
  expect(await visitsOn(date)).toHaveLength(before.length + 1);

  const reset = await request.post("/api/demo/reset");
  expect(reset.ok()).toBe(true);
  // Same visits, same IDs, same count: no duplicates, and the booking is gone.
  expect(await visitsOn(date)).toEqual(before);
});

test("bad input is rejected with 400", async ({ request }) => {
  const cases = [
    { name: "bad date", data: { ...booking(510), date: "2026-02-30" } },
    { name: "minute not on a 15-min step", data: { ...booking(515) } },
    { name: "negative %", data: { ...booking(510), extraPercent: -10 } },
    { name: "unknown customer", data: { ...booking(510), customerId: "no-such-customer" } },
  ];
  for (const { name, data } of cases) {
    const response = await request.post("/api/bookings", { data });
    expect(response.status(), name).toBe(400);
  }
});
