// Small helpers for times of day stored as minutes from midnight.
// Pure functions: no Date objects and no time zones.

// Bookings start on 15-minute steps and durations round up to 15 minutes.
export const SLOT_MINUTES = 15;

// Rounds up to the next 15-minute step; values already on a step stay the same.
export function roundUpToSlot(minutes: number): number {
  return Math.ceil(minutes / SLOT_MINUTES) * SLOT_MINUTES;
}

// The minute a visit ends, e.g. endMinute(540, 180) = 720 (09:00 + 3 h = 12:00).
export function endMinute(startMinute: number, durationMinutes: number): number {
  return startMinute + durationMinutes;
}

// True for Monday–Friday. `date` is "YYYY-MM-DD".
// Uses Date only to find the weekday of a calendar day: building it in UTC means
// the server's time zone cannot shift the day. Times of day never use Date.
export function isWeekday(date: string): boolean {
  return dayOfWeek(date) <= 5;
}

// Day of the week, Finnish style: 1 = Monday … 7 = Sunday.
export function dayOfWeek(date: string): number {
  const weekday = toUtcDate(date).getUTCDay(); // JavaScript: 0 = Sunday … 6 = Saturday
  return weekday === 0 ? 7 : weekday;
}

// The date `days` days after `date` (negative goes back). Rolls over months and years.
export function addDays(date: string, days: number): string {
  const result = toUtcDate(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10); // back to YYYY-MM-DD
}

// The next `count` weekdays after `date` (not including `date`), skipping weekends.
// Used by the another-day suggestion search.
export function nextWeekdays(date: string, count: number): string[] {
  const days: string[] = [];
  const day = toUtcDate(date);
  while (days.length < count) {
    day.setUTCDate(day.getUTCDate() + 1); // also rolls over months and years
    const next = day.toISOString().slice(0, 10); // back to YYYY-MM-DD
    if (isWeekday(next)) days.push(next);
  }
  return days;
}

// Parses "YYYY-MM-DD" as midnight UTC, so the server's time zone cannot shift the day.
function toUtcDate(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const result = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(result.getTime())) {
    throw new RangeError(`date must be YYYY-MM-DD, got "${date}"`);
  }
  return result;
}

// True if the ranges [aStart, aEnd) and [bStart, bEnd) share any time.
// The ranges are half-open, so a visit ending at 12:00 and one starting at 12:00
// do not overlap. Whether there is enough gap between them is the travel check's job.
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}
