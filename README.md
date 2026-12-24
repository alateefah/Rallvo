# Rallvo

Rallvo is a guest experience and family coordination platform. The product helps travelling families share voluntary whereabouts updates and confirm which trusted adult is accompanying a child.

Rallvo is not GPS tracking. Children do not need phones, devices, or accounts. Rallvo is not a substitute for adult supervision, emergency response, or venue safety procedures.

**Brand position:** Better experiences, together.

## Repository structure

pnpm workspaces + Turborepo. The web app and the API are deployed independently.

| Path                 | What it is                                                           |
| -------------------- | -------------------------------------------------------------------- |
| `apps/web`           | Next.js 15 (App Router) marketing site and interactive `/demo`       |
| `apps/api`           | NestJS 11 API: auth, outings, payments, config, `/health`            |
| `packages/database`  | Prisma 6 + PostgreSQL package: schema and migrations                 |
| `packages/shared`    | Shared TypeScript types (currently the demo's status/activity types) |
| `docker-compose.yml` | Local PostgreSQL and Mailpit for development                         |
| `.github/workflows`  | CI: format check, lint, typecheck, unit/integration tests, build     |

## Implemented vs placeholder

**Implemented**

- Marketing site (`/`), `robots.txt`, `sitemap.xml`.
- `/demo`: an interactive demo with fictional people. All state lives in the browser; nothing is sent to the API or stored.
- API foundation: environment config, CORS restricted to `FRONTEND_URL`, global validation pipe, a global error filter that returns a consistent JSON error shape and logs unexpected errors, JSON request logs tagged with a request id, application routes under `/v1`, and `GET /health`. See [docs/architecture.md](docs/architecture.md).
- Local PostgreSQL via Docker Compose, and Prisma CLI connectivity to it.
- Organizer app, behind the `ORGANIZER_APP_ENABLED` flag (off by default): passwordless email sign-in, outings, and Group Pass payment through Stripe Checkout. See [Organizer app](#organizer-app-local).

**Placeholder / not built yet**

- Invitations, guest access, real-time updates, notifications and AWS infrastructure.
- Partner and early-access buttons are `mailto:` links.

## Requirements

- **Node.js 26** (pinned in `.nvmrc` and `engines`: `>=26 <27`). `.npmrc` sets `engine-strict`, so other versions fail at install.
- **pnpm 9.15.4** (pinned in `packageManager`). Node 25+ no longer ships Corepack, so install pnpm yourself, e.g. `npm install -g pnpm@9.15.4`.
- **Docker** with Compose, for the local database.

## First-time setup

```bash
nvm use                          # or otherwise switch to Node 26
pnpm install --frozen-lockfile

# Environment files: each app reads its own (none are committed).
cp .env.example .env                                   # Docker Compose
cp apps/web/.env.example apps/web/.env.local           # Next.js
cp apps/api/.env.example apps/api/.env                 # NestJS
cp packages/database/.env.example packages/database/.env  # Prisma CLI

pnpm db:up                       # start PostgreSQL and wait until healthy
pnpm db:status                   # Prisma connects to the database
```

## Environment variables

Templates hold local, fictional values only. Never commit real secrets.

| File                     | Variable                                                                                              | Purpose                                                                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env`                   | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`                                                   | Local database credentials                                                                                                                     |
| `.env`                   | `POSTGRES_PORT`                                                                                       | Host port for the database (default **5433**, to avoid a local Postgres on 5432)                                                               |
| `apps/web/.env.local`    | `NEXT_PUBLIC_APP_URL`                                                                                 | Public site URL for metadata, robots and sitemap (default `https://rallvo.com`)                                                                |
| `apps/web/.env.local`    | `NEXT_PUBLIC_SITE_ENV`                                                                                | `production` allows search indexing; anything else (default) sends noindex. On Vercel, unset + production deployment also counts as production |
| `apps/api/.env`          | `PORT`                                                                                                | API port (default 3001)                                                                                                                        |
| `apps/api/.env`          | `FRONTEND_URL`                                                                                        | Origin allowed by CORS; must match where the web app runs                                                                                      |
| `apps/api/.env`          | `DATABASE_URL`                                                                                        | PostgreSQL connection string                                                                                                                   |
| `apps/api/.env`          | `APP_ENV`, `ORGANIZER_APP_ENABLED`, `PAYMENTS_PROVIDER`, `STRIPE_*`, `EMAIL_*`, `SMTP_URL`, `WEB_URL` | Organizer app, payments and email; see [Organizer app](#organizer-app-local) and `apps/api/.env.example`                                       |
| `packages/database/.env` | `DATABASE_URL`                                                                                        | Used by the Prisma CLI                                                                                                                         |

## Organizer app (local)

The organizer routes (`/sign-in`, `/outings`, checkout) are off by default and answer 404. To try them locally:

1. Start the services: `pnpm db:up` (PostgreSQL and Mailpit), then apply migrations: `pnpm --filter @rallvo/database migrate:deploy`.
2. In `apps/api/.env` set `ORGANIZER_APP_ENABLED=true`, and either `PAYMENTS_PROVIDER=fake` (no Stripe account needed) or your Stripe test-mode keys. In `apps/web/.env.local` set `ORGANIZER_APP_ENABLED=true` and `NEXT_PUBLIC_ORGANIZER_APP_ENABLED=true`.
3. Run `pnpm dev`, then open `/sign-in` and enter any address.

**Sign-in email.** Local email goes to Mailpit, not the internet. Open http://localhost:8025, open the newest message and follow the link. Links work once and last 15 minutes. A new organizer is asked for a name, then lands on `/outings`.

**Payments.**

- `PAYMENTS_PROVIDER=fake` works only with `APP_ENV=local` (the API refuses to start otherwise). "Pay with Stripe" then opens a plain test page with three buttons (pay, decline, cancel) and takes no card. Its routes, `/v1/test-only/fake-checkout/...`, answer 404 in any other setup. The page is served through the web app (a local-only rewrite in `apps/web/next.config.ts`), so the browser's Origin matches `FRONTEND_URL`.
- `PAYMENTS_PROVIDER=stripe` uses Stripe test mode. Set `STRIPE_SECRET_KEY`, `STRIPE_PRICE_GROUP_PASS` and `STRIPE_WEBHOOK_SECRET` in `apps/api/.env`, and forward webhooks with the Stripe CLI. Print the signing secret with `stripe listen --print-secret` and use it as `STRIPE_WEBHOOK_SECRET`:

  ```bash
  stripe listen --forward-to localhost:3001/v1/payments/stripe/webhook
  ```

- A live key is refused unless `APP_ENV=production` and `PAYMENTS_LIVE_ENABLED=true`. `ORGANIZER_APP_ENABLED=true` is refused in production for now.

## Development

```bash
pnpm dev                          # web + API together (Turborepo)
pnpm --filter @rallvo/web dev     # web only
pnpm --filter @rallvo/api dev     # API only (watch mode)
```

- Web: http://localhost:3000 · Demo: http://localhost:3000/demo
- API: http://localhost:3001 · Health: http://localhost:3001/health

If port 3000 is taken, run the web app on another port and set `FRONTEND_URL` in `apps/api/.env` to match, for example:

```bash
pnpm --filter @rallvo/web exec next dev --port 3100
```

## Database

```bash
pnpm db:up          # start PostgreSQL (data persists in the rallvo-postgres-data volume)
pnpm db:down        # stop it, keeping data
docker compose down -v   # stop and delete all local data
pnpm db:generate    # generate the Prisma client
pnpm db:status      # check Prisma can reach the database and see migration status
pnpm --filter @rallvo/database migrate:dev -- --name <name>   # create a migration after editing the schema
pnpm --filter @rallvo/database migrate:deploy                 # apply existing migrations
```

Models live in `packages/database/prisma/schema.prisma`.

## Quality checks

The same checks CI runs:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test          # web unit tests + API unit and integration tests
pnpm build
```

Integration tests need the `rallvo_test` database (see `apps/api/.env.example`):

```bash
pnpm db:up
TEST_DATABASE_URL=postgresql://rallvo:rallvo@localhost:5433/rallvo_test pnpm test:integration
```

Browser tests (Playwright). They start their own API (fake payments, email to Mailpit, no Sentry) and web server, so `pnpm db:up` must be running, migrations applied, and `DATABASE_URL` set in `apps/api/.env`:

```bash
pnpm --filter @rallvo/web exec playwright install chromium
pnpm --filter @rallvo/web test:e2e
PLAYWRIGHT_PORT=3100 pnpm --filter @rallvo/web test:e2e   # if port 3000 is taken
pnpm --filter @rallvo/web test:e2e:no-api                 # build with no API: mailto line, no form (needs no database); defaults to port 3100
PLAYWRIGHT_PORT=3300 pnpm --filter @rallvo/web test:e2e:no-api   # PLAYWRIGHT_PORT overrides that default
```

Playwright never reuses a running server, because the servers need the settings in `apps/web/playwright.config.ts`. Free ports 3001 (API; `PLAYWRIGHT_API_PORT` to change) and the web port first. E2E tests are not run in CI yet.

## Frontend deployment (Vercel)

Deploy `apps/web` as its own Vercel project:

1. Import the repository in Vercel.
2. Set the root directory to `apps/web`.
3. Set `NEXT_PUBLIC_APP_URL` to the public site URL.
4. Use the standard Next.js build settings. The Node version comes from `engines` in `apps/web/package.json`.

Leave the Install, Build and Output Directory overrides off. With the root directory set to `apps/web`, an output directory of `apps/web/.next` makes Vercel look in `apps/web/apps/web/.next` and the deployment fails.

## API deployment

Build and run the API on its own:

```bash
pnpm --filter @rallvo/api build
pnpm --filter @rallvo/api start      # node dist/main.js
```

Set `PORT` and `FRONTEND_URL` in the target environment, plus the variables in [docs/deployment.md](docs/deployment.md#environment-variables-api). No cloud infrastructure is defined in this repository yet.
