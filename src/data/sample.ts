// Fictional sample data for the demo. Every name and area is made up.
// Dates are built from "today" in Helsinki, so the demo never goes stale.
import { addDays, dayOfWeek, isWeekday } from "../lib/scheduling/time";
import type { Customer, ScheduleData, Settings, Visit } from "../lib/scheduling/types";

// Today's date (YYYY-MM-DD) in Helsinki. Vercel and CI run in UTC, so the server's
// own time zone would give the wrong day between 22:00 and 24:00 UTC.
// `now` is passed in so tests can use a fixed instant.
export function todayInHelsinki(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Helsinki",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// The weekdays of this week and next week (10 dates), starting from this week's Monday.
export function sampleDates(today: string): string[] {
  const monday = addDays(today, 1 - dayOfWeek(today));
  return Array.from({ length: 14 }, (_, i) => addDays(monday, i)).filter(isWeekday);
}

// The worked example (PLAN.md) happens on the first weekday from today onwards,
// so it is on screen when the demo opens.
export function workedExampleDate(today: string): string {
  let date = today;
  while (!isWeekday(date)) date = addDays(date, 1);
  return date;
}

// IDs the tests and the demo script refer to.
export const WORKED_EXAMPLE = { cleanerId: "c1", customerId: "n1" };

const settings: Settings = {
  firstVisitExtraPercent: 50,
  lunchMinutes: 30,
  defaultTravelMinutes: 15,
  workStartMinute: 8 * 60,
  workEndMinute: 18 * 60,
};

const customers: Customer[] = [
  // Regular customers (already visited, so not new). Durations are multiples of 15.
  { id: "r1", name: "Asiakas Koivu", areaId: "north", regularMinutes: 120, isNew: false },
  { id: "r2", name: "Asiakas Mänty", areaId: "south", regularMinutes: 120, isNew: false },
  { id: "r3", name: "Asiakas Kuusi", areaId: "east", regularMinutes: 90, isNew: false },
  { id: "r4", name: "Asiakas Pihlaja", areaId: "west", regularMinutes: 150, isNew: false },
  { id: "r5", name: "Asiakas Vaahtera", areaId: "north", regularMinutes: 180, isNew: false },
  { id: "r6", name: "Asiakas Leppä", areaId: "south", regularMinutes: 90, isNew: false },
  { id: "r7", name: "Asiakas Haapa", areaId: "west", regularMinutes: 120, isNew: false },
  // New customers waiting for a first visit (Ensikäynti).
  // n1 is the worked example: 2 h regular -> 3 h first visit, same area as r1 (15 min travel).
  { id: "n1", name: "Uusi Asiakas Lumi", areaId: "north", regularMinutes: 120, isNew: true },
  { id: "n2", name: "Uusi Asiakas Sade", areaId: "south", regularMinutes: 90, isNew: true },
  { id: "n3", name: "Uusi Asiakas Tuuli", areaId: "east", regularMinutes: 150, isNew: true },
  { id: "n4", name: "Uusi Asiakas Halla", areaId: "west", regularMinutes: 60, isNew: true },
];

// A cleaner's day as [customerId, startMinute]. Durations come from the customer.
type DayPlan = [customerId: string, startMinute: number][];

// Four valid day plans (enough gap for travel and a 30-min lunch). Each cleaner gets a
// different plan each day, and three neighbouring plans never share a customer.
const DAY_PLANS: DayPlan[] = [
  [["r1", 480], ["r2", 660]], // 08:00 north, 11:00 south (60-min gap: 20 travel + 40 free)
  [["r3", 540], ["r5", 720]], // 09:00 east, 12:00 north (90-min gap: 10 travel + 80 free)
  [["r7", 600]], // 10:00 west
  [["r6", 510], ["r4", 780]], // 08:30 south, 13:00 west (180-min gap: 10 travel)
];

// The worked-example day. c1 has only the 12:15 visit; c2 and c3 have room at 09:00,
// so the other-cleaner suggestion has two cleaners to rank (c2 adds 10 min, c3 adds 15).
const WORKED_EXAMPLE_DAY: Record<string, DayPlan> = {
  c1: [["r1", 735]], // 12:15–14:15 north
  c2: [["r3", 780]], // 13:00–14:30 east
  c3: [["r4", 840]], // 14:00–16:30 west
};

const CLEANER_IDS = ["c1", "c2", "c3"];

function visitsFor(date: string, cleanerId: string, plan: DayPlan): Visit[] {
  return plan.map(([customerId, startMinute], n) => {
    const customer = customers.find((c) => c.id === customerId);
    if (!customer) throw new Error(`Unknown sample customer ${customerId}`);
    return {
      id: `v-${date}-${cleanerId}-${n + 1}`,
      customerId,
      cleanerId,
      date,
      startMinute,
      // Regular visits use the regular duration; only first visits get the +50%.
      durationMinutes: customer.regularMinutes,
      kind: "regular",
    };
  });
}

// Builds a fresh copy of all demo data for the given Helsinki "today".
export function buildSampleData(today: string): ScheduleData {
  const exampleDate = workedExampleDate(today);
  const visits = sampleDates(today).flatMap((date, dayIndex) =>
    CLEANER_IDS.flatMap((cleanerId, cleanerIndex) => {
      const plan =
        date === exampleDate
          ? WORKED_EXAMPLE_DAY[cleanerId]
          : DAY_PLANS[(dayIndex + cleanerIndex) % DAY_PLANS.length];
      return visitsFor(date, cleanerId, plan);
    }),
  );

  return {
    areas: [
      { id: "north", name: "Alue Pohjoinen" },
      { id: "south", name: "Alue Etelä" },
      { id: "east", name: "Alue Itä" },
      { id: "west", name: "Alue Länsi" },
    ],
    // Fictional travel times. Missing pairs (including the same area) use the 15-min default.
    travelTimes: [
      { fromAreaId: "north", toAreaId: "east", minutes: 10 },
      { fromAreaId: "north", toAreaId: "south", minutes: 20 },
      { fromAreaId: "south", toAreaId: "west", minutes: 10 },
      { fromAreaId: "east", toAreaId: "west", minutes: 25 },
    ],
    cleaners: [
      { id: "c1", name: "Aino Esimerkki" },
      { id: "c2", name: "Veikko Testinen" },
      { id: "c3", name: "Liisa Malli" },
    ],
    // Copies, so changing the returned data never changes the module's sample data.
    customers: customers.map((c) => ({ ...c })),
    visits,
    settings: { ...settings },
  };
}
