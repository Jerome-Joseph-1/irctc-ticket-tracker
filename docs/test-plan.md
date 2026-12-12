# Test plan — hard cases

Each case names the requirement it protects, what to do, and what must happen. "API" means `api/openapi.yaml`. Dates are Asia/Kolkata unless stated.

Legend: **U** unit · **I** integration (app + API) · **E** end-to-end on a real phone/PWA · **C** contract (spec)

## 1. Adding tickets and reading the PDF (R1)

| ID | Type | Case | Expected |
|---|---|---|---|
| T-01 | U | Standard IRCTC e-ticket (ERS) PDF, 1 passenger, CNF | Travel date, train, PNR, from/to, class, departure and arrival, and the passenger are filled in. No field is flagged. |
| T-02 | U | Ticket with 6 passengers, mixed CNF / RAC / WL, one child (age 8), one senior | All 6 passengers are extracted in order. Statuses are parsed (`CNF/B4/23/LOWER` → coach B4, berth 23, LOWER; `RAC/12`; `WL/34`). Raw text is kept. |
| T-03 | U | Scanned or image-only PDF (no text layer) | The ticket still saves. Date is empty, so it goes to "Needs a date". Dates found anywhere in the PDF are offered first. Nothing is mandatory. |
| T-04 | U | PDF where "Date of Journey" and "Boarding date" differ (boarding at an intermediate station after midnight) | Travel date = **boarding** date at the boarding station. Purge date follows it. |
| T-05 | U | Booking date, printing date and journey date all printed on the ticket | Only the journey or boarding date is used. Booking and print dates are never chosen. |
| T-06 | U | Date formats `13-Dec-2026`, `13/12/2026`, `13-12-26` | All parse to 2026-12-13. `03/04/2026` is read as DD/MM (3 April), never MM/DD. |
| T-07 | I | Same PDF added twice (same SHA-256), including from a second phone | No second copy is stored or uploaded. The user sees "Already saved" and can open the existing booking. `upload-url` returns `duplicate` with `existingBookingId`. |
| T-08 | I | New PDF with the **same PNR** as an existing ticket (rebooked, or charted with a new berth) | The user picks **Replace** or **Keep both**. Nothing is silently overwritten. Replace uses `If-Match`. |
| T-09 | U | Password-protected, corrupt, zero-byte, or renamed `.jpg` → `.pdf` file | Rejected on the phone with a plain message. Never queued for upload. If one reaches storage anyway, `document/complete` returns `415` and deletes the object. |
| T-10 | I | 10.1 MB PDF | Refused before upload. `upload-url` returns `413`, and the presigned PUT is bound to the declared length and checksum. |
| T-11 | E | Add from a date: tap 20 Dec, then **Add Ticket for 20 Dec**, with a PDF that says 21 Dec | The PDF date wins and the user is told: "This ticket is for 21 Dec". One tap moves it back to 20 Dec. |
| T-12 | E | Edit any field after saving, including clearing it | Saves offline. Field shows as user-edited. Clearing sends `null`. |
| T-13 | U | Train number typed by hand with 4 digits or letters | Not accepted (`^[0-9]{5}$`). PNR must be 10 digits. Both stay optional. |

## 2. Offline storage and retention (R2.1, R2.4)

| ID | Type | Case | Expected |
|---|---|---|---|
| T-14 | E | Airplane mode from install onwards (after first sign-in), open app, open a ticket PDF | Calendar, Trips, ticket details, PDF and saved schedule all open. Nothing spins. |
| T-15 | U | Purge boundary: travel 13 Dec. Device date 19 Dec 23:59 IST, then 20 Dec 00:00 IST | PDF is kept at 23:59. Removed on the first start or sync on or after 20 Dec 00:00 IST. |
| T-16 | U | Device time zone set to America/Los_Angeles, same instants as T-15 | Same result as T-15. Purge uses the IST calendar date, never device local time. |
| T-17 | U | Device clock wrong by +30 days | No early purge. `serverTime` from the last sync is used when they differ by more than 24 h. With no sync yet, the app waits. |
| T-18 | U | User edits the travel date from 13 Dec to 26 Dec after the original purge day passed but before purge ran | Purge date moves to 2 Jan. PDF is not deleted. |
| T-19 | E | Browser storage pressure (storage not persisted) evicts IndexedDB | The app detects missing blobs, shows "Downloading your tickets again", and fetches the PDFs still within the window from the server. |
| T-20 | I | Booking past `localPurgeOn`: Archive lists it offline, opening needs internet | Offline: "You're offline. Connect to the internet to open these tickets." Online: `GET /document` gives a 60-second URL and the PDF opens. It is not saved back to the phone. |
| T-21 | I | `serverDeleteOn` reached (purge + 1 year) | The cron deletes the R2 object. The booking leaves the Archive on next sync (`deleted` list). `GET /document` → `410`. |
| T-22 | U | Undated ticket ("Needs a date") | Kept locally for 120 days from adding. Shown in "Needs a date" until it is dated. |
| T-23 | E | Two tickets on the same day leave the phone on the same purge day | Both are purged. Other days are untouched. |

## 3. Sync, conflicts and auth (R2.2, R2.3)

| ID | Type | Case | Expected |
|---|---|---|---|
| T-24 | I | Add 3 tickets offline, go online | For each: `PUT /bookings/{id}`, `upload-url`, PUT to R2, `complete`. Then one `GET /sync`. No other calls. Status changes from orange to green. |
| T-25 | I | Network drops in the middle of a PDF upload, then returns | The retry asks for a new `upload-url` with the same SHA-256. The object key is the SHA-256, so there is one copy. Retries use exponential backoff with jitter, capped at 5 minutes. |
| T-26 | I | Same `PUT` delivered twice (duplicate request from a flaky proxy) | Second response is `200`, same version. No duplicate ticket. |
| T-27 | I | Edit the same ticket on two phones while both are offline, then both sync | Second writer gets `412` with the server copy. Different fields merge automatically. The same field changed on both asks the user. |
| T-28 | I | Delete on phone A while phone B edits offline | B's edit gets `412`, then sync shows the ticket as deleted. B asks "Restore this ticket?". It is never revived silently. |
| T-29 | I | Session expires while offline for 3 days | Everything still opens. On reconnect, sync gets `401`, the app shows "Sign in to back up", and local data and the outbox stay. |
| T-30 | U | Dev login guard: `DEV_LOGIN=true` with `VERCEL=1`, or with `NODE_ENV=production` | The Credentials provider is **not** registered. `/api/auth/callback/credentials` fails. A unit test covers every combination. |
| T-31 | E | Sign out | Local data for that user is wiped after confirmation. If the outbox is not empty, the user is warned first. |
| T-32 | E | Second Google account signs in on the same phone | Data is partitioned by user id. The second user never sees the first user's tickets or PDFs. |
| T-33 | I | Request for another user's booking, its `upload-url`, `complete` or `document` | `404` (not `403`, so ids cannot be probed). `complete` with a SHA-256 uploaded by another user fails, because object keys are `users/<ownId>/…`. |
| T-34 | I | `GET /sync` with a cursor older than server change-log retention | `410`, then the app does a full sync with no cursor and reconciles. Local-only unsent items are kept. |
| T-35 | I | 500 changed bookings in one sync (heavy user) | Paged (`limit` ≤ 500, `hasMore`). The UI stays responsive. |

## 4. Train schedules (R3)

| ID | Type | Case | Expected |
|---|---|---|---|
| T-36 | I | First sign-in on a device | One `changes` call with no `since` returns a snapshot pointer. The snapshot downloads once (gzip, about 2 MB), then any train number works offline. |
| T-37 | I | App opens online, timetable 3 days old | **One** `GET /timetables/rail.in.irctc/changes?since=<v>` returns only the trains changed since. No per-train calls. |
| T-38 | I | Device far behind (older than the kept change history) | `changes` returns a new snapshot pointer instead of a long list. The device replaces its timetable. |
| T-39 | I | Ticket saved offline for a train missing from the timetable | Ticket screen: "Schedule downloads when you're online". On reconnect, one `services/{number}` call fetches it, and the train reaches other devices through `changes`. |
| T-40 | I | Train number that does not exist, or upstream down | `404` or `503`. The ticket shows "No schedule for this train" and keeps the ticket's own times. No retry within 24 h. |
| T-41 | U | Boarding at an intermediate station (Kota) on day 2 of the run | The schedule highlights Kota as **Board** and shows calendar dates per stop from the travel date and `dayOffset`. |
| T-42 | U | Timetable revision (`validFrom` after the travel date) | The schedule that applies on the travel date is used. |
| T-43 | I | 1,000 users open the app at 09:00 | Snapshot downloads come from the CDN cache. The server makes at most one upstream call per train per 24 h. |

## 5. Calendar, Trips and date picking (UI)

| ID | Type | Case | Expected |
|---|---|---|---|
| T-44 | E | Month view: fling-scroll from Dec 2026 to Mar 2027 and back | 60 fps on a mid-range Android phone and an iPhone. No layout jumps. **Today** turns into a filled red button when December leaves view and back to plain when it returns. |
| T-45 | E | Tap 13 Dec | Panel slides up with 13 Dec and the next 7 days (13, 16, 20 × 3). **Show more** adds 30 days and scrolls. Close returns to the full calendar. |
| T-46 | E | 3 tickets on 20 Dec, two overlapping (06:20–11:35 and 06:40–13:40) | Month: 3 dots. 3 Days / Day: the overlapping two share the width side by side, and the 21:40 train takes the full width. Week and Trips list all 3. |
| T-47 | E | Day / 3 Days: swipe sideways across a month boundary and into 2027 | Snaps a day at a time. The header stays in step with the columns. |
| T-48 | E | Year view: scroll to 2027, tap Feb | Opens Month view at February 2027 with its two tickets. |
| T-49 | E | Trips: filters "Train 12951" + "After 1 Jan" + search "Delhi" | Only matching trips, grouped by month. Clear resets all. An empty result shows "No trips found" with Clear. |
| T-50 | E | Date picker: Dropdowns 31 / 02 / 2027 | Day clamps to 28. The written date updates. Switching to Calendar shows Feb 2027 with 28 selected. |
| T-51 | E | VoiceOver / TalkBack across all screens | Every control has a name. Calendar days read like "Sunday 20 December 2026, 3 tickets". Segmented controls report the selected item. |
| T-52 | E | Dynamic Type at the largest size | No clipped text. Lines wrap. Buttons keep 44 px minimum. |
| T-53 | E | Reduced motion on | Fades only, no slide or spring. |

## 6. API efficiency and caching (D4, D5)

| ID | Type | Case | Expected |
|---|---|---|---|
| T-54 | I | Cold start, online, 40 tickets, 8 trains, all PDFs already local | Exactly: 1 × `/sync`, 1 × `schedules:lookup`. **0** PDF downloads. |
| T-55 | I | Fresh install on a new phone, 40 tickets of which 6 are within their window | 1 × `/sync`, 6 PDF downloads (only those not past `localPurgeOn`), 1 × `schedules:lookup`. |
| T-56 | I | Booking whose PDF SHA-256 is already in IndexedDB | No `GET /document` call at all. |
| T-57 | I | Burst of 50 requests per second from one user | `429` with `Retry-After`. The app backs off and does not loop. |
| T-58 | C | Spec | `swagger-cli validate` and `redocly lint` both pass in CI. Every operation declares 4xx responses. |
| T-59 | C | Server responses vs. spec | Contract tests (e.g. Schemathesis or Dredd) run against staging for every operation, including problem+json errors. |

## 7. Security

| ID | Type | Case | Expected |
|---|---|---|---|
| T-60 | I | Google account with `email_verified=false` | Sign-in refused. No user is created. |
| T-61 | I | Presigned upload URL reused after 5 minutes, or with a different body | R2 rejects it (expired, or checksum mismatch). |
| T-62 | I | Uploaded object's size or SHA-256 differs from what `upload-url` declared | `complete` returns `422` and deletes the object. |
| T-63 | I | PDF with embedded JavaScript or links | Stored as-is, but served with `Content-Disposition: inline`, `X-Content-Type-Options: nosniff` and a CSP sandbox, from a separate download host. The in-app viewer never runs PDF scripts. |
| T-64 | U | Passenger names and PNRs in logs | Never logged. Error reports have PII scrubbed. |

## 8. Extensibility

| ID | Type | Case | Expected |
|---|---|---|---|
| T-65 | U | Register a test provider (`kind: test.flight`) in the provider list only | Its PDFs are detected, saved, synced and shown on the calendar with no change to core code. |
| T-66 | I | `PUT /bookings/{id}` with an unknown `kind`, or `details` that break the provider's schema | `422`. |
| T-67 | U | A PDF that two providers both claim | The provider with the higher `detect()` score wins. The user can change the kind on the review screen. |
