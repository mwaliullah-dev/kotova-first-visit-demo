// Connects the store to the scheduling engine for one booking request.
// Shared by POST /api/bookings/check and POST /api/bookings, so both run exactly
// the same checks. No rules here: every rule lives in src/lib/scheduling/.
import {
  getCleaners,
  getCustomer,
  getCustomers,
  getReferenceData,
  getVisits,
  type DbExecutor,
} from "@/data/store";
import { checkAll } from "@/lib/scheduling/checks";
import { firstVisitDuration } from "@/lib/scheduling/duration";
import {
  suggestOtherCleaners,
  suggestOtherDays,
  suggestSameCleaner,
} from "@/lib/scheduling/suggest";
import { nextWeekdays } from "@/lib/scheduling/time";
import type {
  CheckResult,
  Customer,
  ScheduledVisit,
  Suggestion,
  Visit,
} from "@/lib/scheduling/types";
import type { BookingRequest } from "./schemas";

export type Evaluation = {
  customer: Customer;
  durationMinutes: number;
  checks: CheckResult[];
  feasible: boolean;
  suggestions: {
    sameCleaner: Suggestion[];
    otherCleaners: Suggestion[];
    otherDays: Suggestion[];
  };
};

// Returns the evaluation, or a reason the request refers to unknown data (-> 400).
// `withSuggestions: false` skips the suggestion search for callers that never return it
// (POST /api/bookings); the suggestion lists are then empty.
// `db` is the booking transaction when the result decides a save (POST /api/bookings),
// so the checks read the same locked data the save writes to. Otherwise the shared pool.
export async function evaluateBooking(
  request: BookingRequest,
  { withSuggestions, db }: { withSuggestions: boolean; db?: DbExecutor },
): Promise<{ evaluation: Evaluation } | { unknown: "customer" | "cleaner" }> {
  const customer = await getCustomer(request.customerId, db);
  if (!customer) return { unknown: "customer" };
  const cleaners = await getCleaners(db);
  if (!cleaners.some((c) => c.id === request.cleanerId)) return { unknown: "cleaner" };

  const { settings, travelTimes } = await getReferenceData(db);
  const customers = await getCustomers(db);
  const durationMinutes = firstVisitDuration(customer.regularMinutes, request.extraPercent);

  // The requested day plus the next 5 weekdays, which the another-day search needs.
  const visits = withAreas(
    await getVisits([request.date, ...nextWeekdays(request.date, 5)], db),
    customers,
  );
  const dayVisits = visits.filter(
    (v) => v.cleanerId === request.cleanerId && v.date === request.date,
  );
  const newVisit = {
    startMinute: request.startMinute,
    durationMinutes,
    areaId: customer.areaId,
  };

  const { checks, feasible } = checkAll({
    date: request.date,
    newVisit,
    existing: dayVisits,
    travelTimes,
    settings,
  });

  const evaluation = { customer, durationMinutes, checks, feasible };

  // Suggestions are only needed when the requested time does not fit,
  // and only by callers that return them.
  if (feasible || !withSuggestions) {
    const none = { sameCleaner: [], otherCleaners: [], otherDays: [] };
    return { evaluation: { ...evaluation, suggestions: none } };
  }

  const suggestInput = {
    request: { ...newVisit, cleanerId: request.cleanerId, date: request.date },
    cleaners,
    visits,
    travelTimes,
    settings,
  };
  const suggestions = {
    sameCleaner: suggestSameCleaner(suggestInput),
    otherCleaners: suggestOtherCleaners(suggestInput),
    otherDays: suggestOtherDays(suggestInput),
  };
  return { evaluation: { ...evaluation, suggestions } };
}

// The engine works with areas, so each stored visit gets its customer's area.
// A visit whose customer is missing means the data is broken. Skipping it would let
// the checks ignore that visit (and allow an overlap), so fail loudly instead (-> 500).
function withAreas(visits: Visit[], customers: Customer[]): ScheduledVisit[] {
  return visits.map((v) => {
    const customer = customers.find((c) => c.id === v.customerId);
    if (!customer) {
      throw new Error(`Visit ${v.id} refers to unknown customer ${v.customerId}`);
    }
    return {
      cleanerId: v.cleanerId,
      date: v.date,
      startMinute: v.startMinute,
      durationMinutes: v.durationMinutes,
      areaId: customer.areaId,
    };
  });
}
