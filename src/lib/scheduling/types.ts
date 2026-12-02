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
  workEndMinute: number; // e.g. 1080 = 18:00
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
