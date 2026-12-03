// POST /api/bookings/check: runs every check and returns the duration, the checks,
// whether it fits and suggestions. Saves nothing.
import { ensureSampleDataCurrent } from "@/data/store";
import { evaluateBooking } from "@/lib/api/evaluate";
import { badRequest, parseBooking } from "@/lib/api/schemas";
import type { CheckResponse } from "@/lib/scheduling/types";

export async function POST(request: Request) {
  const parsed = await parseBooking(request);
  if ("response" in parsed) return parsed.response;

  // Check against current sample data, also when no schedule was loaded today.
  await ensureSampleDataCurrent();
  const result = await evaluateBooking(parsed.data, { withSuggestions: true });
  if ("unknown" in result) {
    return badRequest([{ path: [`${result.unknown}Id`], message: `Unknown ${result.unknown}` }]);
  }

  const { durationMinutes, checks, feasible, suggestions } = result.evaluation;
  const response: CheckResponse = { durationMinutes, checks, feasible, suggestions };
  return Response.json(response);
}
