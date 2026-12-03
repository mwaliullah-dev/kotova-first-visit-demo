// Database tables, written as Drizzle TypeScript. drizzle-kit reads this file to write
// the SQL migrations in drizzle/ (`npm run db:generate`). The tables mirror the shared
// types in src/lib/scheduling/types.ts (and PLAN.md section 3).
import { sql } from "drizzle-orm";
import { boolean, check, date, integer, pgTable, primaryKey, text, uniqueIndex } from "drizzle-orm/pg-core";

// IDs are text, as in the sample data ("c1", "n1", "v-2026-12-02-c1-1"); new visits
// get a UUID string from the app.
export const areas = pgTable("areas", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});

// One row per listed pair of areas. Missing pairs use settings.defaultTravelMinutes.
export const travelTimes = pgTable(
  "travel_times",
  {
    fromAreaId: text("from_area_id")
      .notNull()
      .references(() => areas.id),
    toAreaId: text("to_area_id")
      .notNull()
      .references(() => areas.id),
    minutes: integer("minutes").notNull(),
  },
  (t) => [primaryKey({ columns: [t.fromAreaId, t.toAreaId] })],
);

export const cleaners = pgTable("cleaners", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});

export const customers = pgTable("customers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  areaId: text("area_id")
    .notNull()
    .references(() => areas.id),
  regularMinutes: integer("regular_minutes").notNull(),
  // True until the customer's first visit is booked.
  isNew: boolean("is_new").notNull(),
});

export const visits = pgTable(
  "visits",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id),
    cleanerId: text("cleaner_id")
      .notNull()
      .references(() => cleaners.id),
    // mode "string": Drizzle returns "YYYY-MM-DD" text, never a JS Date, so no time
    // zone conversion can shift the day (CLAUDE.md: no Date maths for dates).
    date: date("date", { mode: "string" }).notNull(),
    startMinute: integer("start_minute").notNull(), // minutes from midnight, Helsinki time
    durationMinutes: integer("duration_minutes").notNull(),
    // `enum` only narrows the TypeScript type; the check below enforces it in SQL.
    kind: text("kind", { enum: ["regular", "first"] }).notNull(),
  },
  (t) => [
    check("visits_kind_check", sql`${t.kind} in ('regular', 'first')`),
    // A customer gets only one first visit: the database itself refuses a second one,
    // even if two server instances try at the same moment. Regular visits are not limited.
    // Plain SQL, so the generated migration shows exactly this predicate.
    uniqueIndex("visits_one_first_visit_per_customer")
      .on(t.customerId)
      .where(sql`kind = 'first'`),
  ],
);

// The rule defaults. Exactly one row: `id` is always 1, so a second row is refused.
export const settings = pgTable(
  "settings",
  {
    id: integer("id").primaryKey().default(1),
    firstVisitExtraPercent: integer("first_visit_extra_percent").notNull(),
    lunchMinutes: integer("lunch_minutes").notNull(),
    defaultTravelMinutes: integer("default_travel_minutes").notNull(),
    workStartMinute: integer("work_start_minute").notNull(),
    workEndMinute: integer("work_end_minute").notNull(),
    // The Helsinki day ("YYYY-MM-DD") the sample visits were last built for. When it is
    // not today, the sample visits are refreshed (step 11). Nullable: a database seeded
    // before this column existed has no value, which simply counts as out of date.
    sampleDataDate: date("sample_data_date", { mode: "string" }),
  },
  (t) => [check("settings_single_row", sql`${t.id} = 1`)],
);
