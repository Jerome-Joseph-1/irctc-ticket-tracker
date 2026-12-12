import { isUuid, notFound, problem, withUser } from "@/lib/api/http";
import { documentCompleteRequest } from "@/lib/api/schemas";
import { completeUpload } from "@/lib/documents";

export const POST = withUser<{ bookingId: string }>(async (req, userId, { bookingId }) => {
  if (!isUuid(bookingId)) return notFound();
  const result = await completeUpload(userId, bookingId, documentCompleteRequest.parse(await req.json()).sha256);
  switch (result.outcome) {
    case "attached":
      return Response.json(result.booking);
    case "not-found":
      return notFound();
    case "missing":
      return problem(409, "Nothing uploaded", "Upload the file first, or ask for a new upload URL.");
    case "duplicate":
      return problem(409, "Already attached elsewhere", "This PDF is attached to another booking.");
    case "not-pdf":
      return problem(415, "Not a PDF");
    case "mismatch":
      return problem(422, "Checksum mismatch", "The uploaded file does not match its SHA-256.");
  }
});
