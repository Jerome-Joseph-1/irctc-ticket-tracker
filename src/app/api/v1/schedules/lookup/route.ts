import { withUser } from "@/lib/api/http";
import { scheduleLookup } from "@/lib/api/schemas";
import { lookupSchedules } from "@/lib/schedules";

export const POST = withUser(async (req) => Response.json(await lookupSchedules(scheduleLookup.parse(await req.json()))));
