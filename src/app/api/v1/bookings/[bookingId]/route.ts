import { etag, isUuid, notFound, parseIfMatch, problem, withUser } from "@/lib/api/http";
import { bookingInput } from "@/lib/api/schemas";
import { deleteBooking, findActive, putBooking, toBooking } from "@/lib/bookings";
import { scheduleReminders } from "@/lib/reminders";
import { report } from "@/lib/report";

type Params = { bookingId: string };

export const GET = withUser<Params>(async (_req, userId, { bookingId }) => {
  const row = isUuid(bookingId) && (await findActive(userId, bookingId));
  if (!row) return notFound();
  return Response.json(toBooking(row), { headers: { etag: etag(row.version) } });
});

export const PUT = withUser<Params>(async (req, userId, { bookingId }) => {
  if (!isUuid(bookingId)) return notFound();
  const result = await putBooking(userId, bookingId, bookingInput.parse(await req.json()), parseIfMatch(req));
  if (result.outcome === "created" || result.outcome === "updated") await scheduleReminders({ userId }).catch((error) => report(error, req));
  switch (result.outcome) {
    case "created":
    case "updated":
    case "unchanged":
      return Response.json(result.booking, {
        status: result.outcome === "created" ? 201 : 200,
        headers: { etag: etag(result.booking.version) },
      });
    case "conflict":
      return Response.json(result.booking, { status: 412, headers: { etag: etag(result.booking.version) } });
    case "precondition-required":
      return problem(428, "If-Match required", "This booking exists. Send its version in If-Match.");
    case "kind-changed":
      return problem(422, "Kind cannot change");
    case "invalid-details":
      return problem(422, "Invalid details", result.detail);
    case "not-found":
      return notFound();
  }
});

export const DELETE = withUser<Params>(async (req, userId, { bookingId }) => {
  if (!isUuid(bookingId)) return new Response(null, { status: 204 });
  const result = await deleteBooking(userId, bookingId, parseIfMatch(req));
  if (result.outcome === "conflict") return Response.json(result.booking, { status: 412 });
  return new Response(null, { status: 204 });
});
