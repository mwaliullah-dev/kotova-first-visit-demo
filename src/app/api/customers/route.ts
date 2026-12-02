// GET /api/customers?new=true: new customers who still need a first visit.
// A customer leaves this list once their first visit is booked.
import { z } from "zod";
import { getNewCustomers } from "@/data/store";
import { badRequest } from "@/lib/api/schemas";

// PLAN.md only defines the new-customer list, so `new=true` is required.
const querySchema = z.literal("true");

export async function GET(request: Request) {
  const result = querySchema.safeParse(new URL(request.url).searchParams.get("new"));
  if (!result.success) return badRequest(result.error.issues);

  return Response.json({ customers: await getNewCustomers() });
}
