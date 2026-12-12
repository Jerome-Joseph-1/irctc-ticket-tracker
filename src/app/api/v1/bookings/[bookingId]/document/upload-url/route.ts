import { isUuid, notFound, parseIfMatch, problem, withUser } from "@/lib/api/http";
import { MAX_DOCUMENT_BYTES, documentUploadRequest } from "@/lib/api/schemas";
import { startUpload } from "@/lib/documents";

export const POST = withUser<{ bookingId: string }>(async (req, userId, { bookingId }) => {
  if (!isUuid(bookingId)) return notFound();
  const { sha256, sizeBytes } = documentUploadRequest.parse(await req.json());
  if (sizeBytes > MAX_DOCUMENT_BYTES) return problem(413, "PDF too large", "The limit is 10 MB.");
  const result = await startUpload(userId, bookingId, sha256, sizeBytes, parseIfMatch(req));
  switch (result.outcome) {
    case "not-found":
      return notFound();
    case "replace-needs-version":
      return problem(412, "Version required", "Another PDF is attached. Send the booking version in If-Match.");
    case "stored":
      return Response.json({ result: "stored" });
    case "duplicate":
      return Response.json({ result: "duplicate", existingBookingId: result.existingBookingId });
    case "upload":
      return Response.json({
        result: "upload",
        url: result.url,
        headers: { "content-type": "application/pdf" },
        expiresAt: result.expiresAt,
      });
  }
}, "upload");
