// GET /api/schedule?date=YYYY-MM-DD: cleaners and their visits for one day,
// plus the customers of those visits (for names) and the rule settings.
import { ensureSampleDataCurrent, getCustomers, getDay, getReferenceData } from "@/data/store";
import { badRequest, dateSchema } from "@/lib/api/schemas";
import type { ScheduleResponse } from "@/lib/scheduling/types";

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date");
  const result = dateSchema.safeParse(date);
  if (!result.success) return badRequest(result.error.issues);

  // On a new Helsinki day, bring the sample visits up to date first (keeps bookings).
  await ensureSampleDataCurrent();
  const day = await getDay(result.data);
  const { settings } = await getReferenceData();
  // Only the customers that appear on this day, not the whole customer list.
  const customerIds = new Set(day.visits.map((v) => v.customerId));
  const customers = (await getCustomers()).filter((c) => customerIds.has(c.id));

  const response: ScheduleResponse = { ...day, customers, settings };
  return Response.json(response);
}
