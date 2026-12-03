// Loads the fictional sample data into the database. Used by `npm run db:seed` and the
// store's resetDemo() (replace everything), and by the daily sample-data refresh
// (replace only generated sample visits, keep bookings).
//
// Both run inside the caller's transaction: if any statement fails, everything rolls
// back and the old data stays.
import { and, eq, inArray } from "drizzle-orm";
import { buildSampleData, workedExampleDate } from "../data/sample";
import type { Tx } from "./index";
import { areas, cleaners, customers, settings, travelTimes, visits } from "./schema";

// Replaces all data with the sample data for the given Helsinki "today" (YYYY-MM-DD)
// and returns that data's worked-example date. Taking `today` as an argument keeps the
// Step 9a rule: the data and the returned date always come from the same "today".
// It always replaces every row (delete, then insert), so running it twice gives the
// same data, never duplicates.
export async function replaceWithSampleData(tx: Tx, today: string): Promise<string> {
  const data = buildSampleData(today);

  // Children before parents, so no foreign key is broken mid-way.
  await tx.delete(visits);
  await tx.delete(customers);
  await tx.delete(travelTimes);
  await tx.delete(cleaners);
  await tx.delete(areas);
  await tx.delete(settings);

  // Parents before children, for the same reason. The sample data is built for `today`.
  await tx.insert(settings).values({ id: 1, ...data.settings, sampleDataDate: today });
  await tx.insert(areas).values(data.areas);
  await tx.insert(cleaners).values(data.cleaners);
  await tx.insert(travelTimes).values(data.travelTimes);
  await tx.insert(customers).values(data.customers);
  await tx.insert(visits).values(data.visits);

  return workedExampleDate(today);
}

// Brings the sample visits up to date for the given Helsinki "today", keeping every
// booking. Only generated sample visits (kind "regular": users can only book "first"
// visits) are replaced, and only on cleaner-days without a booking. A cleaner-day with a
// booking keeps all its visits, so the booking keeps the schedule it was checked against.
// Customers, cleaners, areas and settings values are not touched.
// The caller must hold the booking lock (see the store), so this never overlaps a booking.
export async function refreshSampleData(tx: Tx, today: string): Promise<void> {
  // The cleaner-days that hold a booking, as "date|cleanerId".
  const booked = await tx
    .selectDistinct({ date: visits.date, cleanerId: visits.cleanerId })
    .from(visits)
    .where(eq(visits.kind, "first"));
  const bookedDays = new Set(booked.map((b) => `${b.date}|${b.cleanerId}`));
  const isFree = (v: { date: string; cleanerId: string }) => !bookedDays.has(`${v.date}|${v.cleanerId}`);

  // Delete the old sample visits on free cleaner-days (any date, so old weeks go too).
  const oldSample = await tx
    .select({ id: visits.id, date: visits.date, cleanerId: visits.cleanerId })
    .from(visits)
    .where(eq(visits.kind, "regular"));
  const toDelete = oldSample.filter(isFree).map((v) => v.id);
  if (toDelete.length > 0) {
    await tx.delete(visits).where(and(eq(visits.kind, "regular"), inArray(visits.id, toDelete)));
  }

  // Insert today's sample plan on the same free cleaner-days.
  const fresh = buildSampleData(today).visits.filter(isFree);
  if (fresh.length > 0) await tx.insert(visits).values(fresh);

  await tx.update(settings).set({ sampleDataDate: today });
}
