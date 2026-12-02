// GET /api/schedule?date=YYYY-MM-DD: cleaners and their visits for one day.
import { getDay } from "@/data/store";
import { badRequest, dateSchema } from "@/lib/api/schemas";

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date");
  const result = dateSchema.safeParse(date);
  if (!result.success) return badRequest(result.error.issues);

  return Response.json(await getDay(result.data));
}
