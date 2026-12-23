# Design

How the requirements map to screens and the API. Build plan: [plan.md](plan.md). Hard cases: [test-plan.md](test-plan.md).

## Requirements

| # | Requirement | How it is met |
|---|---|---|
| R1.1 | Add a ticket for a chosen date, or let the app find the date | Tap a date, then **Add Ticket for 13 Dec** (date preset). The **+** button reads the date from the PDF. |
| R1.2 | Other details extracted, editable, never mandatory | The PDF is read on the device by the matching provider: service, reference (PNR), places, class, times, and **every traveller** (name, age, gender, booking and current status, coach, seat). Every field is optional and editable. Fields the reader is unsure of are flagged in orange. |
| R2.1 | PDFs stay on the device until travel date + 7 days | Stored in IndexedDB, with persistent storage requested. Removed on or after `localPurgeOn` (calendar date in the booking's time zone). |
| R2.2 | Sync when online | Outbox in IndexedDB, flushed on reconnect, app start and after edits. Idempotent writes. |
| R2.3 | Google sign-in | Better Auth, Google OAuth 2.0. Username + password exists only for local development and can never be enabled on a hosted build. |
| R2.4 | Server keeps PDFs for 1 year after they leave the device | `serverDeleteOn = localPurgeOn + 1 year`. Archive lists them offline and opens them online. |
| R3.1 | Train schedule, offline | Cached on the device. Refreshed only online, at most once per 24 h per service, in one batched call. |
| — | Only the uploader can read a PDF | Ownership check on every document call. Keys `users/<id>/<sha256>.pdf`. 60-second presigned URLs. |
| — | Other ticket types later | Providers: one folder plus one registry line per ticket type. |

## Screens

1. **Sign in.** One Google button.
2. **Calendar (home)** with Day, 3 Days, Week, Month and Year views.
   - Month scrolls smoothly across years. One dot per ticket.
   - Tapping a date opens a panel with that day and the next 7 days. **Show more** extends it.
   - Day and 3 Days show a 24-hour timeline that swipes sideways a day at a time. Overlapping tickets sit side by side.
   - Week is a continuous list. Year lists trip counts per month.
   - **Today** is highlighted whenever you are away from today.
3. **Trips.** All bookings in one list. Search (service, place, reference) and filters for Upcoming or Past, Train, and Date (On, After or Before).
4. **Add ticket.** Choose PDF, then the app reads it.
5. **Check details.** Travel date (calendar, or DD / MM / YYYY dropdowns), details, travellers. Unsure fields are orange.
6. **Ticket.** Times, class, reference, travellers with status, **Open Ticket** (offline), the schedule, and the route on a full-screen map.
7. **Archive.** Bookings the server keeps after they leave the device.

Look: iOS-native layout (large titles, grouped lists, sheets, tab bar) with a bright palette.
- Green is for primary actions and "on this device".
- Blue is for links.
- Orange is only for "needs attention".
- Grey is for archived.

Buttons are at least 44 px. Motion is spring-based and turns into fades under reduced motion.

### Desktop (1024 px and wider)

A sidebar with search (⌘K), **Add ticket**, the sections, offline status and the account. Mobile keeps its own layout and rounded corners.
- **Calendar.** The month grid shows each departure and arrival as a pill. A rail on the right shows the next trip, the trips that aren't confirmed yet, and the rest of the coming trips. Double-click a day to add a ticket for it.
- **Trips.** A table with one row per trip and month headings. Filters for Upcoming or Including past, Not confirmed, Train and Date.
- **Schedules.** Search on the left, with your own trains when the search box is empty. The timetable is on the right, with the stops you board and leave at marked.
- **Ticket.** Opens as a panel that slides in from the right, so the list or calendar stays visible behind it.

Look: gently rounded corners: 16 px on surfaces, 12 px on large buttons and banners, 10 px on buttons and fields, round chips. Surfaces sit on a grey desk with layered shadows. Inputs are inset. Primary buttons have a coloured bottom edge.
