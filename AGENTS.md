# AGENTS.md

Rules for anyone, human or AI tool, changing this repository.

## Product
An offline-first web app (PWA) that stores travel tickets (PDFs), reads their details, shows them
on a calendar, and keeps them usable with no internet. Indian Railways (IRCTC) e-tickets come first.
The design must allow other ticket types later (other countries' trains, flights, buses) without
touching core code. See `docs/plan.md`.

## Stack
- Next.js (App Router, TypeScript), deployed on Vercel.
- Postgres for users and booking metadata (Drizzle ORM).
- Cloudflare R2 for PDFs (S3 API). MinIO stands in for R2 locally.
- Auth.js: Google OAuth in every environment. Username + password exists **only** for local
  development and tests (see Security).

## Principles
- **Plan before code.** Larger changes start as an update to `docs/plan.md` or `api/openapi.yaml`.
- **Spec first.** `api/openapi.yaml` is the API contract. Change it first, run
  `npm run spec:validate` and `npm run spec:lint`, then implement.
- **Use libraries.** Prefer a well-maintained library over hand-written code. Add a dependency only
  when it removes real code.
- **Minimal code.** No dead code, no speculative options, no commented-out blocks, no placeholder
  files. Delete what is unused.
- **Extensible by registration.** Anything specific to one ticket type (PDF parsing, field rules,
  schedules) lives in its own folder under `src/providers/<kind>/` and is registered in one list.
  Core code never imports a provider directly.
- **Offline first.** The UI reads from the on-device store (IndexedDB). The network is only for sync.
  Every write is idempotent and safe to retry.
- **Few API calls.** Batch where the spec allows (`/sync`, `/schedules/lookup`). Never poll per item.

## Security
- A PDF is readable only by the user who uploaded it. Every document read and write checks
  ownership on the server. Storage keys are namespaced by user id. Download URLs are short-lived.
- Username + password login is enabled only when **all** of these hold: `DEV_LOGIN=true`,
  `NODE_ENV` is not `production`, and `VERCEL` is unset. A test enforces this. Never weaken it.
- Never log passenger names, PNRs or document contents.
- Secrets live in environment variables only. Never commit `.env*` files except `.env.example`.

## Git
- Work on short-lived branches named for the change (`feat/…`, `fix/…`, `docs/…`).
- When a branch is complete and checks pass, merge it into `main` and push. No pull requests.
- Commit messages: imperative, short subject, body only when it adds context.
- Do not mention AI tools or assistants in commits, branch names, code, comments or docs.

## Checks before merging
```bash
npm run lint
npm run typecheck
npm run test
npm run spec:validate && npm run spec:lint
```
