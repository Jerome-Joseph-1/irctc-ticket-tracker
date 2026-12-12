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
