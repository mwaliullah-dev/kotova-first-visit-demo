// Zod schemas for API input, plus small helpers for the standard error responses.
// Validation only: the scheduling rules themselves live in src/lib/scheduling/.
import { z } from "zod";
import { SLOT_MINUTES } from "@/lib/scheduling/time";

const DATE_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

// True if "YYYY-MM-DD" is a real calendar day. Date.UTC silently rolls over bad days
// (2026-02-30 becomes 2026-03-02), so converting back and comparing catches them.
// It checks the format itself because zod 4 still runs .refine() after .regex() fails,
// and toISOString() throws a RangeError on an invalid date (that would be a 500).
function isRealDate(value: string): boolean {
  if (!DATE_FORMAT.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(date.getTime())) return false;
  return date.toISOString().slice(0, 10) === value;
}

export const dateSchema = z
  .string()
  .regex(DATE_FORMAT, "Use the format YYYY-MM-DD")
  .refine(isRealDate, "Not a real calendar date");

// Minutes from midnight, on a 15-min step (bookings start every 15 minutes).
export const startMinuteSchema = z
  .number()
  .int()
  .min(0)
  .max(24 * 60 - 1)
  .refine((m) => m % SLOT_MINUTES === 0, "Must be on a 15-minute step");

// Body of POST /api/bookings/check and POST /api/bookings.
// extraPercent: any finite number >= 0, matching what firstVisitDuration() accepts
// (z.number() already rejects NaN and Infinity).
export const bookingSchema = z.object({
  customerId: z.string().min(1),
  cleanerId: z.string().min(1),
  date: dateSchema,
  startMinute: startMinuteSchema,
  extraPercent: z.number().min(0),
});

export type BookingRequest = z.infer<typeof bookingSchema>;

// 400 with the zod issues, as PLAN.md section 5 asks.
export function badRequest(issues: unknown) {
  return Response.json({ error: "invalidInput", issues }, { status: 400 });
}

// Reads and validates a JSON body. Returns the data, or a ready 400 response.
export async function parseBooking(
  request: Request,
): Promise<{ data: BookingRequest } | { response: Response }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { response: badRequest([{ message: "Body must be valid JSON" }]) };
  }
  const result = bookingSchema.safeParse(body);
  if (!result.success) return { response: badRequest(result.error.issues) };
  return { data: result.data };
}
