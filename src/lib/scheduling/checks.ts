// The scheduling checks. Each takes a CheckInput and returns a CheckResult with a
// message key and params (never a finished sentence), so the UI can explain it in
// Finnish or English. Assumption: the existing visits already form a valid schedule.
import { endMinute, isWeekday, overlaps } from "./time";
import type {
  CheckAllResult,
  CheckInput,
  CheckResult,
  PlacedVisit,
  Settings,
  TravelTime,
} from "./types";

// Travel minutes between two areas. The table may list a pair in one direction only,
// so the reverse direction is tried too (travel is assumed symmetric).
// Pairs not in the table, including the same area, use the default from Settings.
export function travelMinutes(
  fromAreaId: string,
  toAreaId: string,
  travelTimes: TravelTime[],
  settings: Settings,
): number {
  const exact = travelTimes.find((t) => t.fromAreaId === fromAreaId && t.toAreaId === toAreaId);
  if (exact) return exact.minutes;

  const reverse = travelTimes.find((t) => t.fromAreaId === toAreaId && t.toAreaId === fromAreaId);
  if (reverse) return reverse.minutes;

  return settings.defaultTravelMinutes;
}

// The visit must be on a weekday and inside working hours (from Settings).
export function checkWorkingHours(input: CheckInput): CheckResult {
  const { date, newVisit, settings } = input;
  const end = endMinute(newVisit.startMinute, newVisit.durationMinutes);

  if (!isWeekday(date)) {
    return { id: "workingHours", passed: false, messageKey: "workingHours.weekend", params: {} };
  }
  if (newVisit.startMinute < settings.workStartMinute) {
    return {
      id: "workingHours",
      passed: false,
      messageKey: "workingHours.tooEarly",
      params: { workStartMinute: settings.workStartMinute },
    };
  }
  // Ending exactly at the end of the working day is allowed.
  if (end > settings.workEndMinute) {
    return {
      id: "workingHours",
      passed: false,
      messageKey: "workingHours.tooLate",
      params: { endMinute: end, workEndMinute: settings.workEndMinute },
    };
  }
  return { id: "workingHours", passed: true, messageKey: "workingHours.ok", params: {} };
}

// The visit must not share any time with the cleaner's existing visits.
export function checkOverlap(input: CheckInput): CheckResult {
  const { newVisit, existing } = input;
  const newEnd = endMinute(newVisit.startMinute, newVisit.durationMinutes);

  const clash = existing.find((v) =>
    overlaps(newVisit.startMinute, newEnd, v.startMinute, endMinute(v.startMinute, v.durationMinutes)),
  );
  if (clash) {
    return {
      id: "overlap",
      passed: false,
      messageKey: "overlap.conflict",
      params: {
        otherStartMinute: clash.startMinute,
        otherEndMinute: endMinute(clash.startMinute, clash.durationMinutes),
      },
    };
  }
  return { id: "overlap", passed: true, messageKey: "overlap.ok", params: {} };
}

// Free minutes between two consecutive visits, and the travel needed between them.
function gapBetween(first: PlacedVisit, second: PlacedVisit, input: CheckInput) {
  return {
    gapMinutes: second.startMinute - endMinute(first.startMinute, first.durationMinutes),
    requiredMinutes: travelMinutes(first.areaId, second.areaId, input.travelTimes, input.settings),
  };
}

// The visits just before and just after the new one, by start time (either may be missing).
// Shared by the travel check and the added-travel ranking in suggest.ts.
export function neighbours(
  newVisit: PlacedVisit,
  existing: PlacedVisit[],
): { previous?: PlacedVisit; next?: PlacedVisit } {
  const day = [...existing, newVisit].sort((a, b) => a.startMinute - b.startMinute);
  const index = day.indexOf(newVisit);
  return { previous: day[index - 1], next: day[index + 1] };
}

// The gaps to the visits just before and just after the new one must each cover
// the travel time between their areas. Gaps between existing visits are not
// re-checked, because the existing schedule is assumed valid.
export function checkTravel(input: CheckInput): CheckResult {
  const { newVisit, existing } = input;
  const { previous, next } = neighbours(newVisit, existing);

  const gaps = [];
  if (previous) gaps.push(gapBetween(previous, newVisit, input));
  if (next) gaps.push(gapBetween(newVisit, next, input));

  const tooShort = gaps.find((g) => g.gapMinutes < g.requiredMinutes);
  if (tooShort) {
    return { id: "travel", passed: false, messageKey: "travel.tooShort", params: tooShort };
  }
  return { id: "travel", passed: true, messageKey: "travel.ok", params: {} };
}

// With 2 or more visits that day, at least one gap between consecutive visits must
// leave lunchMinutes free after travel. Lunch before the first or after the last
// visit is not counted (a stated simplification in PLAN.md).
export function checkLunch(input: CheckInput): CheckResult {
  const { newVisit, existing, settings } = input;
  const requiredMinutes = settings.lunchMinutes;
  const day = [...existing, newVisit].sort((a, b) => a.startMinute - b.startMinute);

  if (day.length < 2) {
    return { id: "lunch", passed: true, messageKey: "lunch.notNeeded", params: {} };
  }

  // Free time in each gap = gap - travel. Keep the best one.
  let bestFree = -Infinity;
  for (let i = 1; i < day.length; i++) {
    const { gapMinutes, requiredMinutes: travel } = gapBetween(day[i - 1], day[i], input);
    bestFree = Math.max(bestFree, gapMinutes - travel);
  }
  // Never report negative minutes; a too-short gap is the travel check's problem.
  const availableMinutes = Math.max(0, bestFree);

  const passed = availableMinutes >= requiredMinutes;
  return {
    id: "lunch",
    passed,
    messageKey: passed ? "lunch.ok" : "lunch.noRoom",
    params: { availableMinutes, requiredMinutes },
  };
}

// Runs every check. All four always run, even after a failure,
// so the UI can explain every reason at once.
export function checkAll(input: CheckInput): CheckAllResult {
  const checks = [
    checkWorkingHours(input),
    checkOverlap(input),
    checkTravel(input),
    checkLunch(input),
  ];
  return { checks, feasible: checks.every((c) => c.passed) };
}
