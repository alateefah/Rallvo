# Rallvo

Rallvo is a guest experience and family coordination platform. The product helps travelling families share voluntary whereabouts updates and confirm which trusted adult is accompanying a child.

Rallvo is not GPS tracking. Children do not need phones, devices, or accounts. Rallvo is not a substitute for adult supervision, emergency response, or venue safety procedures.

**Brand position:** Better experiences, together.

## Repository structure

- `apps/web` — Next.js App Router marketing site and interactive `/demo`
- `apps/api` — NestJS API foundation and health endpoint
- `packages/database` — reserved Prisma/PostgreSQL package
- `packages/shared` — shared TypeScript types and utilities
- `.github/workflows` — continuous integration

## Requirements

- Node.js 20+
- pnpm 9+
- PostgreSQL is optional for Phase 1; the database package is reserved and not connected

## Setup

```bash
pnpm install
cp .env.example .env
```

The demo uses only browser state and does not collect or transmit children’s information.

## Development

Run all applications:

```bash
pnpm dev
```

Run the applications independently:

```bash
pnpm --filter @rallvo/web dev
pnpm --filter @rallvo/api dev
```

- Web: `http://localhost:3000`
- Demo: `http://localhost:3000/demo`
- API: `http://localhost:3001`
- Health: `http://localhost:3001/health`

## Quality

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm format:check
```

Browser tests:

```bash
pnpm --filter @rallvo/web exec playwright install --with-deps
pnpm --filter @rallvo/web test:e2e
```

## Frontend deployment

Deploy `apps/web` as an independent Next.js project on Vercel:

1. Import the monorepo in Vercel.
2. Set the root directory to `apps/web`.
3. Set `NEXT_PUBLIC_APP_URL` to the public site URL.
4. Use the standard Next.js build settings.

The root `vercel.json` documents the monorepo build commands, while the independent root-directory deployment remains the recommended setup.

## API deployment

Build and run the NestJS API independently:

```bash
pnpm --filter @rallvo/api build
pnpm --filter @rallvo/api start
```

The API foundation contains no production authentication or database integration.

## Environment variables

Use `.env.example` as the template. Never commit real credentials or secrets.

## Phase 2

Production authentication and authorization, persistent database models, real-time communication, notifications, hospitality integrations, payment infrastructure, and cloud deployment can follow after customer validation.
