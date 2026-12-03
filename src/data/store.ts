// The data store: the only place API routes get data from (CLAUDE.md).
// Steps 5–9 keep the data in memory. Step 10 replaces only the inside of these
// functions with PostgreSQL, so every function is already async and callers
// (API routes) will not need to change.
import type { Cleaner, Customer, ScheduleData, Visit } from "../lib/scheduling/types";
import { buildSampleData, todayInHelsinki, workedExampleDate } from "./sample";

// Fresh sample data for today's Helsinki date.
function freshData(): ScheduleData {
  return buildSampleData(todayInHelsinki(new Date()));
}

// The in-memory "database". It is lost when the server restarts; that is why step 10
// moves it to PostgreSQL (serverless functions on Vercel do not share memory).
let data: ScheduleData = freshData();

// Return copies, like a database query would, so a caller that changes a result
// cannot change the store by accident.
function copy<T>(value: T): T {
  return structuredClone(value);
}

// Cleaners and all their visits on one day.
export async function getDay(date: string): Promise<{ date: string; cleaners: Cleaner[]; visits: Visit[] }> {
  return copy({
    date,
    cleaners: data.cleaners,
    visits: data.visits.filter((v) => v.date === date),
  });
}

// Visits on any of the given dates (the suggestions also look at the next 5 weekdays).
export async function getVisits(dates: string[]): Promise<Visit[]> {
  return copy(data.visits.filter((v) => dates.includes(v.date)));
}

export async function getCleaners(): Promise<Cleaner[]> {
  return copy(data.cleaners);
}

// All customers. The API needs them to look up each visit's area for the engine.
export async function getCustomers(): Promise<Customer[]> {
  return copy(data.customers);
}

export async function getCustomer(id: string): Promise<Customer | undefined> {
  return copy(data.customers.find((c) => c.id === id));
}

// New customers who still need a first visit.
export async function getNewCustomers(): Promise<Customer[]> {
  return copy(data.customers.filter((c) => c.isNew));
}

// Rule settings, areas and travel times: the fixed inputs the engine needs.
export async function getReferenceData(): Promise<Pick<ScheduleData, "settings" | "areas" | "travelTimes">> {
  return copy({ settings: data.settings, areas: data.areas, travelTimes: data.travelTimes });
}

// Saves a visit. It does not check the schedule: the API re-runs every check first.
// Booking a first visit also marks the customer as no longer new, so they leave the
// new-customer list (in step 10 both writes happen in one transaction).
export async function addVisit(visit: Omit<Visit, "id">): Promise<Visit> {
  const customer = data.customers.find((c) => c.id === visit.customerId);
  if (!customer) throw new Error(`Unknown customer ${visit.customerId}`);

  const saved: Visit = { ...visit, id: crypto.randomUUID() };
  data.visits.push(saved);
  if (saved.kind === "first") customer.isNew = false;
  return copy(saved);
}

// The end of the queue of locked operations. It never rejects (see below).
let lockTail: Promise<void> = Promise.resolve();

// Runs `fn` only after every earlier locked operation has finished, so booking writes
// and resets happen one at a time. Callers put "check, then save" inside it.
// This protects a single server process only; step 10 replaces the inside with a
// database transaction that also works across several server instances.
export function withBookingLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = lockTail.then(fn);
  // The next caller waits for this run whether it succeeds or throws, so an error
  // never leaves the lock stuck. The caller still gets the error from `run`.
  lockTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

// Restores the sample data, dropping every booking made in the demo.
// Returns the worked-example date of the new data, so callers (the API tests) use the
// server's day instead of working out "today" again, which could differ after midnight.
export async function resetDemo(): Promise<string> {
  // One "today" for both the data and the returned date, so they always match.
  const today = todayInHelsinki(new Date());
  data = buildSampleData(today);
  return workedExampleDate(today);
}
