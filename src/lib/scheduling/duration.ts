// First-visit duration: a first cleaning takes longer than a regular one.
import { SLOT_MINUTES } from "./time";

// Returns regular × (1 + extraPercent / 100), always rounded up to 15 minutes.
// Rounding also applies at 0%, so a 100-min regular visit gives 105 min.
export function firstVisitDuration(regularMinutes: number, extraPercent: number): number {
  // Guard against nonsense input. The API also validates with zod,
  // but the engine should never quietly return a wrong duration.
  if (!Number.isFinite(regularMinutes) || regularMinutes < 0) {
    throw new RangeError(`regularMinutes must be a finite number >= 0, got ${regularMinutes}`);
  }
  if (!Number.isFinite(extraPercent) || extraPercent < 0) {
    throw new RangeError(`extraPercent must be a finite number >= 0, got ${extraPercent}`);
  }

  // Multiply first and divide once, so whole-number inputs avoid
  // floating-point errors like 90 * 1.15 = 103.49999999999999.
  // Dividing by 100 * SLOT_MINUTES gives the length in 15-minute slots.
  const slots = Math.ceil((regularMinutes * (100 + extraPercent)) / (100 * SLOT_MINUTES));
  return slots * SLOT_MINUTES;
}
