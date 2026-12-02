// Suggestions when a requested booking does not fit. Every suggestion has passed
// all checks (checkAll), so the UI never offers a time that would then fail.
import { checkAll, neighbours, travelMinutes } from "./checks";
import { nextWeekdays, SLOT_MINUTES } from "./time";
import type { PlacedVisit, Settings, SuggestInput, Suggestion, TravelTime } from "./types";

// PLAN.md: show up to 3 other times for the same cleaner.
const MAX_SAME_CLEANER = 3;
// PLAN.md: search the next 5 weekdays for the same cleaner.
const OTHER_DAYS_TO_SEARCH = 5;

// The cleaner's visits on one day, in the shape the checks expect.
function visitsOf(input: SuggestInput, cleanerId: string, date: string): PlacedVisit[] {
  return input.visits
    .filter((v) => v.cleanerId === cleanerId && v.date === date)
    .map(({ startMinute, durationMinutes, areaId }) => ({ startMinute, durationMinutes, areaId }));
}

// True if the requested visit passes every check for this cleaner, day and start.
function fits(input: SuggestInput, cleanerId: string, date: string, startMinute: number): boolean {
  const { request, travelTimes, settings } = input;
  const newVisit = { startMinute, durationMinutes: request.durationMinutes, areaId: request.areaId };
  const existing = visitsOf(input, cleanerId, date);
  return checkAll({ date, newVisit, existing, travelTimes, settings }).feasible;
}

// Every start time in 15-min steps where the visit stays inside working hours.
function candidateStarts(input: SuggestInput): number[] {
  const { settings, request } = input;
  const starts: number[] = [];
  const lastStart = settings.workEndMinute - request.durationMinutes;
  for (let start = settings.workStartMinute; start <= lastStart; start += SLOT_MINUTES) {
    starts.push(start);
  }
  return starts;
}

// Same cleaner, same day, another time: closest to the requested time first.
// At equal distance the earlier time wins (08:45 before 09:15), so results are stable.
export function suggestSameCleaner(input: SuggestInput): Suggestion[] {
  const { cleanerId, date, startMinute: requested } = input.request;
  const distance = (start: number) => Math.abs(start - requested);

  return candidateStarts(input)
    .filter((start) => start !== requested)
    .sort((a, b) => distance(a) - distance(b) || a - b)
    .filter((start) => fits(input, cleanerId, date, start))
    .slice(0, MAX_SAME_CLEANER)
    .map((startMinute) => ({
      kind: "sameCleaner",
      cleanerId,
      date,
      startMinute,
      messageKey: "suggestion.sameCleaner",
      params: {},
    }));
}

// Same cleaner, another day: for each of the next 5 weekdays, the requested time if
// it fits, otherwise the earliest time that fits. Days with no room are left out.
export function suggestOtherDays(input: SuggestInput): Suggestion[] {
  const { cleanerId, date: requestedDate, startMinute: requested } = input.request;
  const suggestions: Suggestion[] = [];

  for (const date of nextWeekdays(requestedDate, OTHER_DAYS_TO_SEARCH)) {
    const startMinute = fits(input, cleanerId, date, requested)
      ? requested
      : candidateStarts(input).find((start) => fits(input, cleanerId, date, start));
    if (startMinute === undefined) continue;

    suggestions.push({
      kind: "otherDay",
      cleanerId,
      date,
      startMinute,
      messageKey: "suggestion.otherDay",
      params: {},
    });
  }
  return suggestions;
}

// Extra travel a cleaner's day gets if the new visit is slotted in.
// Only travel between actual visits counts (travel from home is excluded, PLAN.md):
// - between two visits: prev → new + new → next − the prev → next travel they had anyway
// - no previous visit: new → next
// - no next visit: prev → new
// - no visits that day: 0
export function addedTravelMinutes(
  newVisit: PlacedVisit,
  existing: PlacedVisit[],
  travelTimes: TravelTime[],
  settings: Settings,
): number {
  const { previous, next } = neighbours(newVisit, existing);
  const travel = (from: PlacedVisit, to: PlacedVisit) =>
    travelMinutes(from.areaId, to.areaId, travelTimes, settings);

  if (previous && next) return travel(previous, newVisit) + travel(newVisit, next) - travel(previous, next);
  if (next) return travel(newVisit, next);
  if (previous) return travel(previous, newVisit);
  return 0;
}

// Same time, another cleaner: every other cleaner the visit fits for, ranked by
// least added travel, then fewest visits that day, then name (so the order is stable).
export function suggestOtherCleaners(input: SuggestInput): Suggestion[] {
  const { request, cleaners, travelTimes, settings } = input;
  const newVisit = {
    startMinute: request.startMinute,
    durationMinutes: request.durationMinutes,
    areaId: request.areaId,
  };

  const ranked = cleaners
    .filter((c) => c.id !== request.cleanerId)
    .filter((c) => fits(input, c.id, request.date, request.startMinute))
    .map((cleaner) => {
      const existing = visitsOf(input, cleaner.id, request.date);
      return {
        cleaner,
        addedTravel: addedTravelMinutes(newVisit, existing, travelTimes, settings),
        visitCount: existing.length,
      };
    })
    .sort(
      (a, b) =>
        a.addedTravel - b.addedTravel ||
        a.visitCount - b.visitCount ||
        a.cleaner.name.localeCompare(b.cleaner.name),
    );

  return ranked.map(({ cleaner, addedTravel, visitCount }) => ({
    kind: "otherCleaner",
    cleanerId: cleaner.id,
    date: request.date,
    startMinute: request.startMinute,
    // The UI shows this as e.g. "Adds 10 min travel, 1 visit that day".
    messageKey: "suggestion.otherCleaner",
    params: { addedTravelMinutes: addedTravel, visitCount },
  }));
}
