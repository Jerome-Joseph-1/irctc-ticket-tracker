import { etag, isUuid, notFound, parseIfMatch, withUser } from "@/lib/api/http";
import { findActive } from "@/lib/bookings";
import { removeDocument } from "@/lib/documents";
import { DOWNLOAD_SECONDS, documentKey, presignDownload } from "@/lib/storage";

type Params = { bookingId: string };

export const GET = withUser<Params>(async (_req, userId, { bookingId }) => {
  const row = isUuid(bookingId) && (await findActive(userId, bookingId));
  if (!row || !row.documentSha256) return notFound();
  return Response.json(
    {
      url: await presignDownload(documentKey(userId, row.documentSha256)),
      expiresAt: new Date(Date.now() + DOWNLOAD_SECONDS * 1000).toISOString(),
      sha256: row.documentSha256,
    },
    { headers: { "cache-control": "no-store" } },
  );
});

export const DELETE = withUser<Params>(async (req, userId, { bookingId }) => {
  if (!isUuid(bookingId)) return notFound();
  const result = await removeDocument(userId, bookingId, parseIfMatch(req));
  if (result.outcome === "not-found") return notFound();
  return Response.json(result.booking, {
    status: result.outcome === "conflict" ? 412 : 200,
    headers: { etag: etag(result.booking.version) },
  });
});
