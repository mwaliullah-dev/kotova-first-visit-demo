// Loads the fictional sample data into the database. Used by `npm run db:seed` and,
// from step 10d, by the store's resetDemo().
//
// It always replaces every row (delete, then insert), so running it twice gives the same
// data, never duplicates. It runs inside the caller's transaction: if any insert fails,
// the deletes are rolled back too and the old data stays.
import { buildSampleData, workedExampleDate } from "../data/sample";
import type { Tx } from "./index";
import { areas, cleaners, customers, settings, travelTimes, visits } from "./schema";

// Replaces all data with the sample data for the given Helsinki "today" (YYYY-MM-DD)
// and returns that data's worked-example date. Taking `today` as an argument keeps the
// Step 9a rule: the data and the returned date always come from the same "today".
export async function replaceWithSampleData(tx: Tx, today: string): Promise<string> {
  const data = buildSampleData(today);

  // Children before parents, so no foreign key is broken mid-way.
  await tx.delete(visits);
  await tx.delete(customers);
  await tx.delete(travelTimes);
  await tx.delete(cleaners);
  await tx.delete(areas);
  await tx.delete(settings);

  // Parents before children, for the same reason.
  await tx.insert(settings).values({ id: 1, ...data.settings });
  await tx.insert(areas).values(data.areas);
  await tx.insert(cleaners).values(data.cleaners);
  await tx.insert(travelTimes).values(data.travelTimes);
  await tx.insert(customers).values(data.customers);
  await tx.insert(visits).values(data.visits);

  return workedExampleDate(today);
}
