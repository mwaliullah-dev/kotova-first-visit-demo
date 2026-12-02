// POST /api/bookings/check: runs every check and returns the duration, the checks,
// whether it fits and suggestions. Saves nothing.
import { evaluateBooking } from "@/lib/api/evaluate";
import { badRequest, parseBooking } from "@/lib/api/schemas";

export async function POST(request: Request) {
  const parsed = await parseBooking(request);
  if ("response" in parsed) return parsed.response;

  const result = await evaluateBooking(parsed.data, { withSuggestions: true });
  if ("unknown" in result) {
    return badRequest([{ path: [`${result.unknown}Id`], message: `Unknown ${result.unknown}` }]);
  }

  const { durationMinutes, checks, feasible, suggestions } = result.evaluation;
  return Response.json({ durationMinutes, checks, feasible, suggestions });
}
