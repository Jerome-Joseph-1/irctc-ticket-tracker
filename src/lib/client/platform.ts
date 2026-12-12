import { api } from "./api";
import { db } from "./db";

/**
 * Opens a booking's PDF: the copy on this device, else a short-lived link from the server.
 * The window opens first, inside the tap, so browsers do not block it. Native shells replace this module.
 */
export async function openPdf(bookingId: string, sha256: string) {
  const win = window.open("", "_blank");
  const file = await db.files.get(sha256);
  if (file) {
    const url = URL.createObjectURL(file.blob);
    if (win) win.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  }
  try {
    const { data } = await api.GET("/bookings/{bookingId}/document", { params: { path: { bookingId } } });
    if (data && win) win.location.href = data.url;
    if (!data) win?.close();
    return Boolean(data);
  } catch {
    win?.close();
    return false;
  }
}
