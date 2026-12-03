// POST /api/bookings: saves a first visit. The server re-runs every check itself,
// so a client cannot book a time that does not fit (never trust the client).
import { addVisit, refreshSampleDataIfStale, withBookingLock } from "@/data/store";
import { evaluateBooking } from "@/lib/api/evaluate";
import { badRequest, parseBooking } from "@/lib/api/schemas";

export async function POST(request: Request) {
  // Validation needs no lock: it reads only the request.
  const parsed = await parseBooking(request);
  if ("response" in parsed) return parsed.response;
  const booking = parsed.data;

  // Check-then-save must not interleave with another booking or a reset. Otherwise two
  // requests could both see the customer as new (or the slot as free) and both save.
  // The lock, the checks and the save all use the same transaction `tx`, on every server
  // instance (step 10).
  return withBookingLock(async (tx) => {
    // On a new Helsinki day, refresh the sample visits first, in this same locked
    // transaction (no second lock), so the checks below see current data.
    await refreshSampleDataIfStale(tx);
    // This route never returns suggestions, so it skips the suggestion search.
    const result = await evaluateBooking(booking, { withSuggestions: false, db: tx });
    if ("unknown" in result) {
      return badRequest([{ path: [`${result.unknown}Id`], message: `Unknown ${result.unknown}` }]);
    }
    const { customer, durationMinutes, checks, feasible } = result.evaluation;

    // A customer gets only one first visit.
    if (!customer.isNew) {
      return Response.json({ error: "alreadyBooked" }, { status: 409 });
    }
    if (!feasible) {
      return Response.json(
        { error: "doesNotFit", failedChecks: checks.filter((c) => !c.passed) },
        { status: 409 },
      );
    }

    const visit = await addVisit({
      customerId: booking.customerId,
      cleanerId: booking.cleanerId,
      date: booking.date,
      startMinute: booking.startMinute,
      durationMinutes,
      kind: "first",
    }, tx);
    return Response.json({ visit }, { status: 201 });
  });
}
