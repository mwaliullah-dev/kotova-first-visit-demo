// Display arithmetic for the day timeline: where a block sits and which hour lines to draw.
// Positions only, no scheduling rules (those live in src/lib/scheduling/).
// All times are minutes from midnight; the range is the part of the day the timeline shows.

export type BlockPosition = {
  topPercent: number; // distance from the top of the timeline, as % of its height
  heightPercent: number; // block height, as % of the timeline height
};

// Percentages (not pixels) so the CSS alone decides how tall an hour is.
export function blockPosition(
  startMinute: number,
  durationMinutes: number,
  rangeStart: number,
  rangeEnd: number,
): BlockPosition {
  const span = rangeEnd - rangeStart;
  return {
    topPercent: ((startMinute - rangeStart) / span) * 100,
    heightPercent: (durationMinutes / span) * 100,
  };
}

// Every full hour inside the range, both ends included, e.g. 8.00, 9.00 … 17.00.
// Starts at the first full hour, so a range starting at 8.30 gets lines from 9.00.
export function hourMarks(rangeStart: number, rangeEnd: number): number[] {
  const marks: number[] = [];
  for (let minute = Math.ceil(rangeStart / 60) * 60; minute <= rangeEnd; minute += 60) {
    marks.push(minute);
  }
  return marks;
}
