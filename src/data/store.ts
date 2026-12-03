// The data store: the only place API routes get data from (CLAUDE.md).
// Step 10 keeps the function names and return types of the in-memory store, but the data
// now lives in PostgreSQL (via Drizzle), so it survives restarts and is shared by every
// server instance (serverless functions on Vercel do not share memory).
//
// Reads take an optional `db`: the shared pool by default, or the transaction of
// withBookingLock(). Inside that transaction every read and write must use the
// transaction itself. A query on the shared pool would run outside the lock and could
// wait for a free connection forever while this transaction holds one.
// Writes (addVisit, resetDemo) only accept a transaction, so they always run under the lock.
import { asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "../db/index";
import { areas, cleaners, customers, settings, travelTimes, visits } from "../db/schema";
import { refreshSampleData, replaceWithSampleData } from "../db/seed";
import type { Cleaner, Customer, ScheduleData, Visit } from "../lib/scheduling/types";
import { todayInHelsinki } from "./sample";

// The shared pool or a transaction: both can run the same queries.
export type DbExecutor = Db | Tx;

// Visits sorted the same way everywhere, so results are stable.
const visitOrder = [asc(visits.date), asc(visits.cleanerId), asc(visits.startMinute), asc(visits.id)];

// Cleaners and all their visits on one day.
export async function getDay(
  date: string,
  db: DbExecutor = getDb(),
): Promise<{ date: string; cleaners: Cleaner[]; visits: Visit[] }> {
  return {
    date,
    cleaners: await getCleaners(db),
    visits: await db.select().from(visits).where(eq(visits.date, date)).orderBy(...visitOrder),
  };
}

// Visits on any of the given dates (the suggestions also look at the next 5 weekdays).
export async function getVisits(dates: string[], db: DbExecutor = getDb()): Promise<Visit[]> {
  if (dates.length === 0) return [];
  return db.select().from(visits).where(inArray(visits.date, dates)).orderBy(...visitOrder);
}

export async function getCleaners(db: DbExecutor = getDb()): Promise<Cleaner[]> {
  return db.select().from(cleaners).orderBy(asc(cleaners.id));
}

// All customers. The API needs them to look up each visit's area for the engine.
export async function getCustomers(db: DbExecutor = getDb()): Promise<Customer[]> {
  return db.select().from(customers).orderBy(asc(customers.id));
}

export async function getCustomer(id: string, db: DbExecutor = getDb()): Promise<Customer | undefined> {
  const rows = await db.select().from(customers).where(eq(customers.id, id));
  return rows[0];
}

// New customers who still need a first visit.
export async function getNewCustomers(db: DbExecutor = getDb()): Promise<Customer[]> {
  return db.select().from(customers).where(eq(customers.isNew, true)).orderBy(asc(customers.id));
}

// Rule settings, areas and travel times: the fixed inputs the engine needs.
export async function getReferenceData(
  db: DbExecutor = getDb(),
): Promise<Pick<ScheduleData, "settings" | "areas" | "travelTimes">> {
  const [row] = await db.select().from(settings);
  // Without settings no check can run; this means the database was never seeded.
  if (!row) throw new Error("No settings row: run `npm run db:seed`.");
  return {
    // Every column except `id`, which is only the single-row key.
    settings: {
      firstVisitExtraPercent: row.firstVisitExtraPercent,
      lunchMinutes: row.lunchMinutes,
      defaultTravelMinutes: row.defaultTravelMinutes,
      workStartMinute: row.workStartMinute,
      workEndMinute: row.workEndMinute,
    },
    areas: await db.select().from(areas).orderBy(asc(areas.id)),
    travelTimes: await db.select().from(travelTimes).orderBy(asc(travelTimes.fromAreaId), asc(travelTimes.toAreaId)),
  };
}

// Saves a visit. It does not check the schedule: the API re-runs every check first, in
// the same transaction. A first visit also marks the customer as no longer new, so they
// leave the new-customer list; both writes commit or roll back together.
export async function addVisit(visit: Omit<Visit, "id">, tx: Tx): Promise<Visit> {
  const customer = await getCustomer(visit.customerId, tx);
  if (!customer) throw new Error(`Unknown customer ${visit.customerId}`);

  const [saved] = await tx
    .insert(visits)
    .values({ ...visit, id: crypto.randomUUID() })
    .returning();
  if (saved.kind === "first") {
    await tx.update(customers).set({ isNew: false }).where(eq(customers.id, visit.customerId));
  }
  return saved;
}

// Any fixed number works; every booking and reset uses the same one, so they all queue
// for the same lock. (Advisory locks are named by numbers, not strings.)
const BOOKING_LOCK_ID = 20261001;

// Runs `fn` in one database transaction that first takes a transaction-level advisory
// lock. Bookings and resets on every server instance wait for each other here, so a
// "check, then save" can never interleave with another one. The lock is released
// automatically when the transaction commits or rolls back (also when `fn` throws).
// A transaction-level lock is used because Neon's pooled connections do not keep
// session-level locks between transactions.
export function withBookingLock<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${BOOKING_LOCK_ID})`);
    return fn(tx);
  });
}

// Refreshes the sample visits if they were built for an earlier Helsinki day (or never
// dated: a database from before step 11). For code that already holds the booking lock,
// such as POST /api/bookings, so the booking is checked against current sample data
// without a second (nested) lock. See refreshSampleData() for what a refresh keeps.
export async function refreshSampleDataIfStale(tx: Tx, today: string = todayInHelsinki(new Date())): Promise<void> {
  const [row] = await tx.select({ sampleDataDate: settings.sampleDataDate }).from(settings);
  if (!row) throw new Error("No settings row: run `npm run db:seed`.");
  if (row.sampleDataDate === today) return;
  await refreshSampleData(tx, today);
}

// Makes sure the sample visits are current before a request reads them
// (GET /api/schedule, POST /api/bookings/check). On most requests this is one small
// read. On the first request of a new day it refreshes under the booking lock, and
// re-checks the date inside the lock: concurrent requests then refresh only once, and
// a refresh never runs during a booking or a reset.
export async function ensureSampleDataCurrent(): Promise<void> {
  const today = todayInHelsinki(new Date());
  const [row] = await getDb().select({ sampleDataDate: settings.sampleDataDate }).from(settings);
  if (row?.sampleDataDate === today) return;
  await withBookingLock((tx) => refreshSampleDataIfStale(tx, today));
}

// Restores the sample data, dropping every booking made in the demo. Runs inside
// withBookingLock(), so it never lands in the middle of a booking. Also stores today as
// the sample-data date, so no refresh follows it on the same day.
// Returns the worked-example date of the new data, so callers (the API tests) use the
// server's day instead of working out "today" again, which could differ after midnight.
export async function resetDemo(tx: Tx): Promise<string> {
  // One "today" for both the data and the returned date, so they always match (step 9a).
  const today = todayInHelsinki(new Date());
  return replaceWithSampleData(tx, today);
}
