// Shared types for the scheduling engine, the data store and the API.
// Times of day are minutes from midnight (local Helsinki time), never Date objects,
// so there are no time zone bugs. Dates are "YYYY-MM-DD" strings.

export type Area = {
  id: string;
  name: string;
};

// Travel time between two areas. Pairs missing from the table use
// Settings.defaultTravelMinutes as a fallback.
export type TravelTime = {
  fromAreaId: string;
  toAreaId: string;
  minutes: number;
};

export type Cleaner = {
  id: string;
  name: string;
};

export type Customer = {
  id: string;
  name: string;
  areaId: string;
  // How long a normal cleaning takes for this customer.
  regularMinutes: number;
  // True until the customer's first visit has been booked.
  isNew: boolean;
};

// "first" is a new customer's first cleaning (Ensikäynti), which takes longer.
export type VisitKind = "regular" | "first";

export type Visit = {
  id: string;
  customerId: string;
  cleanerId: string;
  date: string; // YYYY-MM-DD
  startMinute: number; // minutes from midnight, e.g. 540 = 09:00
  durationMinutes: number;
  kind: VisitKind;
};

// Rule defaults. Passed into the engine as an argument so the engine stays pure.
export type Settings = {
  firstVisitExtraPercent: number; // e.g. 50 means +50%
  lunchMinutes: number;
  defaultTravelMinutes: number;
  workStartMinute: number; // e.g. 480 = 08:00
  workEndMinute: number; // e.g. 1020 = 17:00
};

// A visit as the checks see it: only its time and its area matter.
// The store and API look up each visit's area from its customer before calling the engine.
export type PlacedVisit = {
  startMinute: number;
  durationMinutes: number; // for a first visit, already includes the +50%
  areaId: string;
};

// Everything the checks need to judge one proposed visit.
// Assumption: `existing` already forms a valid schedule (no overlaps, enough travel
// between them), so the checks only judge how the new visit fits around them.
export type CheckInput = {
  date: string; // YYYY-MM-DD
  newVisit: PlacedVisit;
  existing: PlacedVisit[]; // the cleaner's other visits on `date`, in any order
  travelTimes: TravelTime[];
  settings: Settings;
};

export type CheckId = "workingHours" | "overlap" | "travel" | "lunch";

// Message params are plain values the UI puts into a translated sentence.
export type MessageParams = Record<string, string | number>;

// The result of one check. The engine returns a message key, never a sentence,
// so the UI can show it in Finnish or English.
export type CheckResult = {
  id: CheckId;
  passed: boolean;
  messageKey: string;
  params: MessageParams;
};

// The result of running every check on one proposed visit.
export type CheckAllResult = {
  checks: CheckResult[]; // always all four, in the order workingHours, overlap, travel, lunch
  feasible: boolean; // true only if every check passed
};

export type SuggestionKind = "sameCleaner" | "otherCleaner" | "otherDay";

// An alternative booking that passes every check.
export type Suggestion = {
  kind: SuggestionKind;
  cleanerId: string;
  date: string; // YYYY-MM-DD
  startMinute: number;
  messageKey: string;
  params: MessageParams;
};

// All demo data, shaped like the future database tables (PLAN.md section 3).
export type ScheduleData = {
  areas: Area[];
  travelTimes: TravelTime[];
  cleaners: Cleaner[];
  customers: Customer[];
  visits: Visit[];
  settings: Settings;
};

// Response of GET /api/schedule. `customers` holds the customers of that day's visits
// (so the UI can show names) and `settings` the rule defaults the UI needs.
export type ScheduleResponse = {
  date: string; // YYYY-MM-DD
  cleaners: Cleaner[];
  visits: Visit[];
  customers: Customer[];
  settings: Settings;
};

// Response of POST /api/bookings/check.
export type CheckResponse = {
  durationMinutes: number;
  checks: CheckResult[];
  feasible: boolean;
  suggestions: {
    sameCleaner: Suggestion[];
    otherCleaners: Suggestion[];
    otherDays: Suggestion[];
  };
};

// A visit placed on a specific cleaner's specific day.
export type ScheduledVisit = PlacedVisit & {
  cleanerId: string;
  date: string; // YYYY-MM-DD
};

// Everything the suggestion functions need. `visits` must cover every cleaner on
// the requested date and on the next 5 weekdays (for the another-day search).
export type SuggestInput = {
  request: {
    cleanerId: string;
    date: string; // YYYY-MM-DD
    startMinute: number; // assumed to be on a 15-min step (the API validates this)
    durationMinutes: number; // already includes the +50%
    areaId: string;
  };
  cleaners: Cleaner[];
  visits: ScheduledVisit[];
  travelTimes: TravelTime[];
  settings: Settings;
};
