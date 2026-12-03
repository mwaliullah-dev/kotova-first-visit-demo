// POST /api/demo/reset: restores the fictional sample data and drops demo bookings.
import { resetDemo, withBookingLock } from "@/data/store";

export async function POST() {
  // Same lock as bookings, so a reset never lands in the middle of a check-then-save.
  const workedExampleDate = await withBookingLock(() => resetDemo());
  // `ok` stays as before; the date is extra, for clients that need the demo's day.
  return Response.json({ ok: true, workedExampleDate });
}
