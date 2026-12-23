# Rallvo

Rallvo is a guest experience and family coordination platform. The product helps travelling families share voluntary whereabouts updates and confirm which trusted adult is accompanying a child.

Rallvo is not GPS tracking. Children do not need phones, devices, or accounts. Rallvo is not a substitute for adult supervision, emergency response, or venue safety procedures.

**Brand position:** Better experiences, together.

## Repository structure

pnpm workspaces + Turborepo. The web app and the API are deployed independently.

| Path                 | What it is                                                           |
| -------------------- | -------------------------------------------------------------------- |
| `apps/web`           | Next.js 15 (App Router) marketing site and interactive `/demo`       |
| `apps/api`           | NestJS 11 API: config, CORS, validation, error filter, `/health`     |
| `packages/database`  | Prisma 6 + PostgreSQL package: datasource only, **no models yet**    |
| `packages/shared`    | Shared TypeScript types (currently the demo's status/activity types) |
| `docker-compose.yml` | Local PostgreSQL for development                                     |
| `.github/workflows`  | CI: format check, lint, typecheck, unit/integration tests, build     |

## Implemented vs placeholder

**Implemented**

- Marketing site (`/`), `robots.txt`, `sitemap.xml`.
- `/demo`: an interactive demo with fictional people. All state lives in the browser; nothing is sent to the API or stored.
- API foundation: environment config, CORS restricted to `FRONTEND_URL`, global validation pipe, a global error filter that returns a consistent JSON error shape and logs unexpected errors, JSON request logs tagged with a request id, application routes under `/v1`, and `GET /health`. See [docs/architecture.md](docs/architecture.md).
- Local PostgreSQL via Docker Compose, and Prisma CLI connectivity to it.

**Placeholder / not built yet**

- No database models, migrations or seed data. `schema.prisma` declares only the datasource, so there is nothing to migrate or seed. The API does not connect to the database.
- The web app does not call the API yet. Cross-origin access is configured and tested, but no page uses it.
- No authentication or authorisation, real-time updates, notifications, payments (Stripe), shadcn/ui components, or AWS infrastructure.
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

| File                     | Variable                                            | Purpose                                                                                                                                        |
| ------------------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env`                   | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Local database credentials                                                                                                                     |
| `.env`                   | `POSTGRES_PORT`                                     | Host port for the database (default **5433**, to avoid a local Postgres on 5432)                                                               |
| `apps/web/.env.local`    | `NEXT_PUBLIC_APP_URL`                               | Public site URL for metadata, robots and sitemap (default `https://rallvo.com`)                                                                |
| `apps/web/.env.local`    | `NEXT_PUBLIC_SITE_ENV`                              | `production` allows search indexing; anything else (default) sends noindex. On Vercel, unset + production deployment also counts as production |
| `apps/api/.env`          | `PORT`                                              | API port (default 3001)                                                                                                                        |
| `apps/api/.env`          | `FRONTEND_URL`                                      | Origin allowed by CORS; must match where the web app runs                                                                                      |
| `apps/api/.env`          | `DATABASE_URL`                                      | Read into config; not used yet                                                                                                                 |
| `packages/database/.env` | `DATABASE_URL`                                      | Used by the Prisma CLI                                                                                                                         |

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
pnpm --filter @rallvo/database migrate:dev -- --name <name>   # once models exist
```

There are no models yet, so `migrate:dev` would only create an empty migration. Add models to `packages/database/prisma/schema.prisma` first.

## Quality checks

The same checks CI runs:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test          # web unit tests + API unit and integration tests
pnpm build
```

Browser tests (Playwright; starts the web dev server if none is running):

```bash
pnpm --filter @rallvo/web exec playwright install chromium
pnpm --filter @rallvo/web test:e2e
PLAYWRIGHT_PORT=3100 pnpm --filter @rallvo/web test:e2e   # if port 3000 is taken
```

Playwright reuses a server already running on its port, so make sure that server is Rallvo. E2E tests are not run in CI yet.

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

Set `PORT` and `FRONTEND_URL` in the target environment. No cloud infrastructure is defined in this repository yet.
