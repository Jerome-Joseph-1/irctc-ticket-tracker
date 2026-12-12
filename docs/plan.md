# Implementation plan

Status: **draft, for review**. Nothing here is built yet.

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
| PDF storage | `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | R2 and MinIO speak S3 |
| Validation | `zod` | Request and provider validation |
| API types from spec | `openapi-typescript`, `openapi-fetch` | Types generated from `api/openapi.yaml`. The client is typed. Server zod schemas are checked against these types, so drift fails the build |
| On-device store | `dexie`, `dexie-react-hooks` | IndexedDB with live queries for the UI |
| Offline / PWA | `@serwist/next` | Service worker, precaching, Background Sync |
| PDF text | `pdfjs-dist` | Runs in a Web Worker |
| Dates and time zones | `date-fns`, `@date-fns/tz` | IST calendar-date maths |
| Styling | `tailwindcss` | Matches the board with little CSS |
| Bottom sheets | `vaul` | iOS-like sheets, drag to dismiss |
| Motion | `motion` | Springs, respects reduced motion |
| Long lists / calendar | `@tanstack/react-virtual` | Smooth scrolling across years of months |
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
  detect(text: string): number; // 0..1, confidence that this PDF belongs to the provider
  extract(text: string): Extraction;           // fields + per-field confidence
  details: z.ZodType;                         // provider-specific extra fields
  schedule?: ScheduleSource;                  // optional, server side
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
- Server: Vercel Cron, daily, calls `/api/cron/retention` (protected by `CRON_SECRET`). It deletes
  R2 objects and marks bookings deleted where `server_delete_on <= today`, where
  `server_delete_on = localPurgeOn + 1 year`. Tombstones are kept 90 days for sync, then removed.

## 7. Local development

```bash
docker compose up -d          # Postgres (MinIO, the R2 stand-in, comes with step 2)
cp .env.example .env.local    # DEV_LOGIN=true, local URLs. Set BETTER_AUTH_SECRET
npm install
npm run db:migrate
npm run dev                   # sign in with any username and a password of 8+ characters
```

## 8. Build order

Each step is one branch, merged into `main` when its checks pass.

1. **Foundation.** Next.js app, Tailwind, Drizzle schema and migrations, docker compose, `.env.example`,
   Better Auth (Google + guarded dev login, with its test), CI.
2. **API.** Route handlers for the spec: `/me`, `/sync`, `/bookings`, documents (presigned upload
   and download), with ownership checks. Integration tests against Postgres and MinIO.
3. **Offline core.** Dexie schema, outbox and sync loop, service worker, purge job. Playwright test
   in offline mode.
4. **IRCTC provider.** PDF text extraction and parsing, including multiple passengers and statuses.
   Unit tests on fixture PDFs.
5. **Screens.** Calendar (all five views), Trips with filters, Add ticket flow with the date picker,
   Ticket, Archive, Sign in, following the design board.
6. **Schedules.** Schedule source adapter, `/schedules` endpoints, offline cache on the device.
7. **Retention cron and hardening.** Rate limits, error reporting with personal data scrubbed, final
   pass over `docs/test-plan.md`.

## 9. Open questions

1. **Train schedule data.** IRCTC has no public schedule API. Which provider should we use (for
   example a RapidAPI IRCTC API or RailRadar), and will you provide a key? Until then a fixture
   source is used.
2. **Sample tickets.** A few real IRCTC e-ticket PDFs (personal data can be redacted) are needed to
   build and test the parser: single passenger, several passengers, RAC/WL, and a scanned one.
3. **Postgres host.** Neon through the Vercel marketplace is assumed.
