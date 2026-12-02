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

// True if the ranges [aStart, aEnd) and [bStart, bEnd) share any time.
// The ranges are half-open, so a visit ending at 12:00 and one starting at 12:00
// do not overlap. Whether there is enough gap between them is the travel check's job.
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}
