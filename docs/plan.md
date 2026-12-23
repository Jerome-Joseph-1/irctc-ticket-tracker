# Implementation plan

Status: P0 is built and deployed. P1 is in progress (see section 13).

## 1. Architecture

```
Phone / browser (PWA)                               Vercel (Next.js)                      Data
┌──────────────────────────────┐   /api/v1 (JSON)   ┌──────────────────────────┐   ┌────────────────┐
│ React UI  ── reads ──> Dexie │ ─────────────────> │ Route handlers           │──>│ Postgres       │
│ (IndexedDB: bookings, PDFs,  │   sync, batch      │  auth (Better Auth)      │   │ users,bookings │
│  schedules, outbox)          │                    │  bookings / sync         │   │ schedules      │
│ Service worker (Serwist)     │ ── PUT (presigned) ────────────────────────────>│ R2: PDFs       │
│ pdf.js worker -> provider    │ <─ GET (presigned, after ownership check) ──────│ users/<id>/... │
│   extract()                  │                    │ Vercel Cron: retention   │   └────────────────┘
└──────────────────────────────┘                    │ Schedule source adapter  │──> railway data API
                                                    └──────────────────────────┘
```

- The UI always renders from IndexedDB, so it behaves the same online and offline.
- PDFs go **straight to R2** using presigned URLs. Vercel functions accept at most 4.5 MB per
  request, and the server should not relay files it never needs to read.
- PDFs are read **on the device** (pdf.js). Detection works offline and is instant. The server never
  parses PDFs. It only checks size, checksum and the `%PDF-` signature.

## 2. Libraries (and what each replaces)

| Concern | Library | Why |
|---|---|---|
| App, API routes, deploy | `next` | Required (Vercel) |
| Auth (Google, dev login) | `better-auth` (Drizzle adapter) | OAuth, sessions, CSRF, password hashing for dev login. Stable, unlike Auth.js v5 |
| Database | `drizzle-orm`, `drizzle-kit`, `postgres` | Typed SQL and migrations, works with Neon on Vercel |
| PDF storage | `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | R2 and the local S3 server speak S3 |
| Validation | `zod` | Request and provider validation |
| API types from spec | `openapi-typescript`, `openapi-fetch` | Types generated from `api/openapi.yaml`. The client is typed. Server zod schemas are checked against these types, so drift fails the build |
| On-device store | `dexie`, `dexie-react-hooks` | IndexedDB with live queries for the UI |
| Offline / PWA | `@serwist/turbopack`, `serwist` | Service worker and precaching. Works with Turbopack builds. Sync runs on the triggers in section 7 |
| PDF text | `pdfjs-dist` | Runs in a Web Worker |
| Dates and time zones | `date-fns`, `@date-fns/tz` | IST calendar-date maths |
| Styling | `tailwindcss` | Matches the board with little CSS |
| Bottom sheets | `vaul` | iOS-like sheets, drag to dismiss |
| Motion | `motion` | Springs, respects reduced motion |
| Date picker | `@daypicker/react` | Calendar with month and year dropdowns |
| Short messages | `sonner` | "Ticket added", "Already added" |
| Long lists / calendar | `@tanstack/react-virtual` | Smooth scrolling across years of months |
| Reminders | `web-push`, `@upstash/qstash` | Web Push (VAPID). QStash fires each reminder at its exact time (Vercel Hobby cron runs once a day) |
| Tests | `vitest`, `@playwright/test` | Unit, API and offline end-to-end |
| Spec checks | `@apidevtools/swagger-cli`, `@redocly/cli` | Already in place |

## 3. Extensibility: providers

A **booking** is generic: when, from where, to where, a service number, a reference, travellers.
Anything specific to one ticket type is a **provider**.

```ts
// src/providers/types.ts
export interface Provider {
  kind: string;                 // "rail.in.irctc", later "flight", "rail.uk.national-rail", ...
  label: string;                // "Indian Railways (IRCTC)"
  details: z.ZodType;           // provider-specific extra fields
  parse?(items: TextItem[]): ParsedTicket | null; // reads a PDF's positioned text, null if not ours
}
```

- `src/providers/index.ts` is the only list of providers. Adding flights means a new folder and one
  line there.
- The API carries `kind` on every booking. Generic fields are shared; `details` holds the
  provider's extras and is validated by that provider's schema.
- Schedules are keyed by `(kind, serviceNumber)`, so flight schedules or other railways fit the same
  table and endpoints.
- A **schedule source** (the upstream data API) is an adapter behind `ScheduleSource`. Local
  development and tests use a fixture source.

## 4. Data model (Postgres)

| Table | Columns (main) | Notes |
|---|---|---|
| `user`, `session`, `account`, `verification` | Owned by Better Auth (`src/lib/db/auth-schema.ts`, generated with `npm run db:auth-schema`) | Google and dev users are rows in `user`. Linked logins live in `account` |
| `bookings` | `id` (client UUID), `user_id`, `kind`, `version`, `travel_date`, `service_number`, `reference`, `data` (jsonb: generic fields, travellers, details), `document_sha256`, `document_size`, `document_uploaded_at`, `local_purge_on`, `server_delete_on`, `change_seq`, `created_at`, `updated_at`, `deleted_at` | `change_seq` comes from one sequence and is set on every write; it is the `/sync` cursor. Unique `(user_id, document_sha256)` where not deleted. Indexes `(user_id, change_seq)`, `(user_id, travel_date)` |
| `schedules` | `kind`, `service_number`, `etag`, `data` (jsonb), `fetched_at` | Primary key `(kind, service_number)`. Shared by all users |
| `routes` | `kind`, `service_number`, `data` (jsonb, null when the source has no route), `fetched_at` | Primary key `(kind, service_number)`. Shared by all users |

R2 object key: `users/<userId>/<sha256>.pdf`. Users never see other users' keys.

## 5. Auth

- Better Auth with the Google provider and database sessions. The session cookie is httpOnly and
  works for same-origin API calls. The app shell does not need the server, so the app opens offline.
- Dev login: Better Auth's email + password sign-in is enabled only when `DEV_LOGIN=true`,
  `NODE_ENV !== "production"` and `VERCEL` is unset (`src/lib/dev-login.ts`). A username signs in as
  `<username>@dev.local`. The first sign-in with a new username creates that user. `next build`
  sets `NODE_ENV=production`, so even a local production build refuses it. The guard and the
  refusal are tested.

## 6. Retention

- Phone: on start and after sync, delete PDF blobs whose `localPurgeOn` (IST date) has passed.
  `localPurgeOn = travelDate + 7`. Undated bookings: added date + 120.
- Server: Vercel Cron, daily, calls `/api/cron/daily` (protected by `CRON_SECRET`). It deletes
  R2 objects and marks bookings deleted where `server_delete_on <= today`, where
  `server_delete_on = localPurgeOn + 1 year`. Tombstones are kept 90 days for sync, then removed.
- Limits: each user may make 300 API calls a minute and 60 upload requests an hour (`429` with
  `Retry-After`), counted in Postgres because serverless instances share no memory. Sign-in limits
  are Better Auth's, also stored in Postgres.
- Errors: unexpected server errors are logged as one JSON line with the route (ids replaced) and a
  stack with quoted values, emails, numbers and query parameters removed. Vercel keeps the logs.

## 7. Sync

- Triggers: app open, app back in front, network back, right after any local change. No timers.
- One `GET /sync` call returns everything changed since the device's cursor. Then the device
  downloads PDFs for bookings inside their device window, at most once each (keyed by SHA-256).
- Status pill in the top-left of Calendar and Trips: Offline, Syncing, Synced. It hides 1.5 s
  after a sync ends.
- Trips: pull down at the top of the list to sync. The Calendar has no pull to refresh, because
  pulling down there scrolls back through past months.
- Settings: last synced time, changes waiting to upload, Sync now, download upcoming tickets again,
  update timetable. These are the manual fallbacks when something fails.

## 8. Reading ticket PDFs (IRCTC)

Runs on the device. The server never reads PDF content.

1. `pdfjs-dist` (in a Web Worker) returns text items with positions.
2. Items are grouped into lines by y, and each line keeps x positions.
3. Detect: "Electronic Reservation Slip" and a 10-digit PNR. Two layouts are known: the browser
   printed ERS (2021, "Label: value" on one line) and the emailed ERS (2023, label above value).
4. One rule reads both: a label's value is the text after it on the same line, else the text in
   the same column on the next line.
   - Fields: PNR, train number and name, class, quota, distance, booking date, start date,
     departure and arrival (time and date), from, boarding at, to.
   - Stations match `NAME (CODE)`. In the 2023 layout the three station columns are booked from,
     boarding and destination.
   - The travel date is the departure date at the boarding station, not the train's start date.
5. Passengers: rows of the table after "Passenger Details", split by the header columns (Name,
   Age, Sex or Gender, Booking Status, Current Status), until "Acronyms", "Transaction ID" or the
   GST section. Statuses parse into status, coach, seat, seat type and waitlist number
   (`CNF/B5/55/SIDE LOWER`, `RAC/12`, `WL/34`, `RLWL/5`, `PQWL/3`, `CAN`).
6. Never read: mobile number, address, fare, transaction id, GST details.
7. Values that fail validation (PNR not 10 digits, train not 5 digits, impossible dates) are left
   empty. "N.A." times are left empty and filled from the timetable.
8. Tests use anonymised fixtures: the positioned text items of real tickets with names, PNR and
   transaction id replaced. Real PDFs are never committed.

## 9. Timetables

- Devices keep timetables only for the services on their bookings (the PDF window), not whole
  timetables: the full IRCTC dataset is about 6.4 MB gzipped and 45 MB on the device, too much for
  a phone and over Vercel's 4.5 MB response limit.
- After each sync the device sends one `POST /schedules/lookup` a day with the etags it has, and
  gets only new or changed timetables. A service it lacks is asked for at the next sync; one the
  source does not know waits for the next daily check. Timetables no booking needs are dropped.
- The server keeps one copy per service in `schedules`, shared by all users, and asks the
  provider's `ScheduleSource` again when its copy is a day old. When the source is down it serves
  the older copy.
- IRCTC source: RailRadar train details (`haltsOnly=true`) with `RAILRADAR_API_KEY`. Without a key,
  local development and tests use a sample of train 12951.
- Coach position (the order of coaches from the engine) comes with each stop of the timetable, as
  it can change where a train reverses. The Ticket screen shows it at the boarding station with the
  travellers' coaches marked; the Schedules tab shows it too. It rides in the same cached
  timetable, so it costs no extra calls.
- The Ticket screen shows the traveller's stops with arrival and departure times, with all stops one
  tap away. The ticket's own departure and arrival stay as printed.
- **Schedules tab.** Anyone can look up a train that is not on their tickets: by number or name
  (`GET /services?q=`), or among the trains between two stations (`GET /services?from=&to=`, with
  stations from `GET /places?q=`). Picking one fetches its timetable through
  `POST /schedules/lookup`, so it is stored once for everyone. A provider offers this with a
  `Finder`; RailRadar answers are cached on the server for a day. Searching needs a network; the
  screen says so when it has none.

### Route map

- **Route map** on a ticket and in the Schedules tab shows the whole route on a map (MapLibre) to pan
  and zoom: the track, every stop with its times on a tap, and the traveller's part in green. Zoomed
  in, the stations the train passes without a stop show in purple.
- A route is downloaded once and kept. `POST /routes/lookup` gives the track (an encoded polyline)
  and where its places are. The device asks at the next sync after a ticket is added, or when a map
  opens, and again only when its copy is 30 days old. The server keeps one copy per service in
  `routes`, refreshed at the same age, so a train costs one upstream call a month. Signing out
  removes the device's copies.
- The background map is OpenFreeMap (OpenStreetMap data, no key). It is asked for straight from the
  device, so that host sees the area on screen, never ticket details. Opening a map saves the area
  along the route in Cache Storage (`src/lib/client/map-cache.ts`), about 4 MB for 1,400 km, down to
  the size of towns. Closer views are saved as they are looked at. Files are asked for again after
  30 days, and the saved ones serve while that fails. Without any, the route shows on a plain
  background.
- A glowing dot shows where the train should be now: between two stops, the share of time passed is
  the share of the track passed (`src/lib/journey.ts`). It uses the timetable and the clock only, so
  it works offline and knows nothing of delays; the screen says so. A ticket shows its own run, the
  Schedules tab every run on its way.
- Country borders are left out, as the map data draws disputed ones its own way.

## 10. Reminders

- Web Push (`web-push`, VAPID). On iPhone this needs the app on the Home Screen (iOS 16.4+).
  Settings turns reminders on per device with one or more lead times: 1, 3, 6, 12, 18, 24 or 48
  hours (default 3).
- Each device's subscription is a row in `push_subscriptions`. When a booking or subscription
  changes, and in the daily job, the server queues a QStash message for every trip leaving within
  78 hours (the longest lead plus a day and a margin), at departure minus each lead time. Of the
  times already past when a trip is added, only the latest is queued, to send at once.
  `reminders` records what was queued, so each device gets one reminder per booking, departure
  time and lead time.
- QStash calls `/api/jobs/reminder` (signature checked). The server re-checks the booking, its
  departure and the device before sending, so edits and deletes need no cancelling. The push TTL
  runs to departure, so a late reminder is dropped. A device the push service no longer knows is
  removed.
- Payload: train number, time and station only. No names or PNR. Tapping it opens the ticket.
- Offline: a banner above the tabs shows a trip leaving within 12 hours, from the device's store.
- Without `QSTASH_TOKEN` (local development) nothing is queued; tests pass their own queue.

## 11. Native apps (Android, iOS)

Possible with Capacitor, without a rewrite. The code is kept ready for it now. The native shells
are added only if the web app is not enough.

- The UI is client-only: pages are client components that read from IndexedDB and call the API.
  No server components fetch user data, and no server actions.
- `next.config.ts` switches on `NATIVE_BUILD=1` to `output: "export"` with
  `pageExtensions: ["tsx"]`. Route handlers are always `route.ts`, so the static export for the
  native shell leaves the API out. The web build on Vercel is unchanged.
- The API base URL comes from `NEXT_PUBLIC_API_URL` (empty on the web, the Vercel URL in the
  shell). Better Auth's `bearer` plugin lets the shell send a token instead of a cookie. Google
  sign-in in the shell uses a native Google sign-in plugin and Better Auth's ID-token sign-in.
- Device features go through one small `platform` module: notifications (Web Push on the web,
  local notifications in the shell, which also work offline) and opening a PDF. Only the web
  version is written until the shell exists.
- Costs if we ship: Apple Developer ($99 a year), Google Play ($25 once), store reviews.

## 12. Local development

```bash
docker compose up -d          # Postgres and an S3 stand-in for R2
cp .env.example .env.local    # DEV_LOGIN=true, local URLs. Set BETTER_AUTH_SECRET
npm install
npm run db:migrate
npm run storage:init
npm run dev                   # sign in with any username and a password of 8+ characters
```

The service worker only precaches in a production build (`npm run build && npm start`). Dev login
is off there, so test offline with a session cookie made on the dev server first.

## 13. Build order

Each item is one branch, merged into `main` when its checks pass.

**P0: a usable app to deploy.**
1. Foundation (done). Next.js, Drizzle schema and migrations, Better Auth with guarded dev login, CI.
2. API (done): `/me`, `/sync`, `/bookings`, documents (upload, download, remove), ownership checks.
   Integration tests against Postgres and a local S3 server.
3. IRCTC provider (done): PDF reading as in section 8, both known layouts, several passengers.
4. Offline core (done): Dexie store, outbox, sync loop and status pill, service worker, PDF cache,
   device purge, installable manifest.
5. Screens (done): Sign in, Calendar month view with the tapped-day list, Add ticket (choose PDF, check
   details, date picker), Ticket (open PDF), Edit and delete, Trips list with filters and pull to
   refresh, Settings (sync now, download again, sign out). Buttons show a spinner and ignore
   repeat taps while they work; failed Google sign-in and unreachable server have their own screens.

**P1: the rest of the requirements.**
6. Timetables (done): batched lookup, RailRadar source, schedule on the Ticket screen, Settings rows.
7. Calendar Day, 3 Days, Week and Year views (done, with the view switcher). Archive tab (done).
8. Reminders (done): push subscriptions, settings, QStash scheduling, offline banner.
9. Server retention cron, rate limits, error reporting with personal data scrubbed (done).
10. Schedules tab (done): look up any train by number, name, or between two stations.
11. Route map (done): the track, the stops and the train's estimated position, offline too.

**P2: later.**
12. Native shells (Capacitor) if the web app is not enough.
13. OCR for scanned tickets, more providers (flights, other railways), swipe to delete.

**P3: parked.**
14. Share a PDF to the app. Android works through the manifest share target; iOS needs a native
    shell with a share extension, since an iOS web app cannot appear in the share sheet.

## 14. Open questions

1. **More sample tickets.** A 2024 to 2026 ticket and one with RAC or waitlist.
2. **Postgres host.** Neon through the Vercel marketplace is assumed.
