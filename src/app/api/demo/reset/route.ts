// POST /api/demo/reset: restores the fictional sample data and drops demo bookings.
import { resetDemo, withBookingLock } from "@/data/store";

export async function POST() {
  // Same lock as bookings, so a reset never lands in the middle of a check-then-save.
  await withBookingLock(() => resetDemo());
  return Response.json({ ok: true });
}
