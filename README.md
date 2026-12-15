# Ticket Tracker

Offline-first app for travel ticket PDFs. Add a ticket, see it on a calendar, open it with no signal, and keep the schedule for the ride. Indian Railways (IRCTC) first; built to add other ticket types.

- Plan: [docs/plan.md](docs/plan.md)
- Design: [docs/design.md](docs/design.md)
- Test plan: [docs/test-plan.md](docs/test-plan.md)
- API contract: [api/openapi.yaml](api/openapi.yaml)
- Working rules: [AGENTS.md](AGENTS.md)

## Run locally

```bash
docker compose up -d          # Postgres and an S3 stand-in for R2
cp .env.example .env.local    # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
npm install
npm run db:migrate
npm run storage:init
npm run dev
```

Open http://localhost:3000/sign-in and sign in with any username and a password of 8+ characters.

Tests need the same two services (`npm run test` creates its own database and bucket):

```bash
createdb -h localhost -U app tickets_test
npm run test
```

`npm run e2e` opens every screen in a desktop browser and on a phone, against `next dev` on port 3100
(first time: `npx playwright install chromium`). Run it on its own: it resets the same test database.

## Deploy (Vercel)

1. Create a Postgres database (for example Neon) and an R2 bucket with an R2 API token
   (Object Read & Write on that bucket).
2. Create a Google OAuth client. Authorised redirect URI:
   `https://<your domain>/api/auth/callback/google`.
3. In Vercel, import the repository and set these environment variables:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Postgres connection string |
   | `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
   | `BETTER_AUTH_URL` | `https://<your domain>` |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From step 2 |
   | `S3_ENDPOINT` | `https://<account id>.r2.cloudflarestorage.com` |
   | `S3_REGION` | `auto` |
   | `S3_BUCKET` | Bucket name |
   | `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | From the R2 API token |
   | `RAILRADAR_API_KEY` | From railradar.in. Train timetables come from it |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `npx web-push generate-vapid-keys`. Reminders use them |
   | `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` | Upstash console, QStash. Reminders are queued there |
   | `CRON_SECRET` | `openssl rand -base64 32`. The daily job (`vercel.json`: retention and reminders) runs only with it |

   Do not set `DEV_LOGIN`. Password sign-in is refused on Vercel anyway.
4. Deploy. The build runs the database migrations (`vercel-build`).
5. Let the app upload to the bucket. In Cloudflare: R2, the bucket, Settings, CORS policy:

   ```json
   [{ "AllowedOrigins": ["https://<your domain>"], "AllowedMethods": ["GET", "PUT"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 86400 }]
   ```
6. Open the site on your phone and add it to the Home Screen (Safari: Share, Add to Home Screen.
   Chrome: Install app).
