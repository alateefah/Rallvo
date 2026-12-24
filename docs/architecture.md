# Architecture

How the code is laid out and the rules new code follows. For how it is deployed, see
[deployment.md](deployment.md); for the product and UI rules, see [DESIGN.md](DESIGN.md).

## Shape

```
apps/web            Next.js (App Router). Public site, /demo, and later the organizer pages.
apps/api            NestJS 11 on Express 5. The only thing that talks to the database or Stripe.
packages/database   Prisma schema, migrations and the generated client.
packages/shared     Types and constants both apps use (e.g. GROUP_PASS price, formatCad).
```

- The web app and the API deploy independently (Vercel and a container). The web app never
  holds secrets and never talks to the database; it calls the API.
- Shared code flows one way: `apps/*` import from `packages/*`, never the reverse, and the
  two apps never import from each other.

## API

### Request pipeline

Set up once in `src/app.setup.ts` (`configureApp`), which both `main.ts` and the integration
tests call, so tests exercise exactly what runs in production:

1. **Request id and request log.** The first middleware, ahead of body parsing, so it covers
   every request, including unknown routes and bodies that fail to parse. Each request gets
   a new UUID, returned in the `X-Request-Id` response header and in error bodies
   (`requestId`), and put on every log line written while handling it. A well-formed
   incoming `X-Request-Id` is logged as `clientRequestId` but never replaces ours: any caller
   can send any value.
2. **Security headers** (Helmet) and **CORS** limited to `FRONTEND_URL`.
3. **Validation.** A global `ValidationPipe` strips and rejects unknown fields.
4. **Routing.** Every application route lives under `/v1`. `/health` stays at the root for
   container and load-balancer probes.
5. **Errors.** One global filter (`common/http-exception.filter.ts`) returns
   `{ statusCode, message, path, requestId, timestamp }`. Server errors never reveal their
   internal message; query strings are never echoed back.

### Logging

JSON lines via `nestjs-pino` (`src/logging/`). Use Nest's `Logger`
(`private readonly logger = new Logger(MyService.name)`); it is routed through pino.

- Request logs carry the method, the route pattern (`/v1/outings/:id`, or `<unmatched>`
  when no route matched), the status and the request id. Failures log at `warn` (4xx) and
  `error` (5xx); a thrown error is logged by its type only. `/health` probes are not logged.
- Server errors log the route pattern plus the error's message and stack, with the
  request's path values and query values replaced by `[redacted]`.
- Pass extra detail as an object: `this.logger.error({ detail }, 'message')`. pino drops a
  second string argument.
- Never log query strings, headers, bodies, tokens, or personal details (names, emails,
  phone numbers, anything about a child). Log ids instead.
- `LOG_LEVEL` sets the level (default `info`); tests run silent.

### Error monitoring (Sentry)

`src/instrument.ts` starts Sentry before anything else; options live in
`src/observability/sentry-options.ts`. It stays off without `SENTRY_DSN`, and a production
API refuses to start without `SENTRY_DSN` and a `SENTRY_ENVIRONMENT` of `staging` or
`production`.

- Nothing is collected automatically (`dataCollection` is all off). Errors, spans and logs
  are scrubbed again before they leave (`scrubSentry*` in `@rallvo/shared`): no URLs, query
  strings, headers, user agents or IPs; the API keeps only the route pattern.
- SDK 11 streams spans, so span scrubbing must go in `beforeSendSpan`;
  `beforeSendTransaction` is never called.
- The exception filter reports 5xx errors itself, as a copy with path and query values
  redacted. `/health` is not traced. Only `warn` and above reach Sentry Logs.

### Module layout

Every feature is a Nest module under `src/<feature>/`, with the same folders even when a
folder starts with one file:

```
src/outings/
  outings.module.ts
  outings.controller.ts      # HTTP only: routing, guards, DTOs in and out
  outings.service.ts         # use-cases; talks to Prisma and integrations
  outings.service.spec.ts    # unit tests next to the code
  dto/                       # request/response shapes, one per file, kebab-case *.dto.ts
    create-outing.dto.ts     #   request DTOs: classes with class-validator decorators
    outing-response.dto.ts   #   response DTOs: may be interfaces
  domain/                    # pure logic: no Nest, no Prisma; unit-tested in isolation
    compute-outing-status.ts
```

- Controller and service files contain only their class. No types, DTOs or large
  constants inline: those get their own files (`dto/`, `domain/`, `*.constants.ts`).
- Third-party services (Stripe, email) live in `src/integrations/<name>/` behind an
  interface the feature modules depend on, with their own `dto/`. A test double implements
  the same interface, so feature tests never call the real service.
- Configuration is read through `ConfigService` and validated at boot in
  `src/config/env.validation.ts`. A bad value stops the API from starting.

### Tests

- `pnpm test`: unit tests (`src/**/*.spec.ts`) and app-level tests in `test/` that need no
  database.
- `pnpm test:integration` (arrives with Phase 1): tests against a real PostgreSQL database whose name must end in
  `_test`; the setup refuses any other database.
- Every fix ships with a regression test.

## Web

- Pages and components follow [DESIGN.md](DESIGN.md) (tokens, copy rules, accessibility).
- When the web app starts calling the API, calls go through one client module; components never build API URLs themselves.
- Unit tests with Jest and Testing Library; journeys with Playwright (`apps/web/e2e`).

## Database

Models, migrations and the seed arrive with Phase 1; these rules apply from then on.

- The schema and migrations live in `packages/database/prisma`. Every schema change is a
  committed migration; production only ever runs `prisma migrate deploy`.
- Seed data is fictional and the seed refuses to run unless `APP_ENV=local` is set and the database host is localhost or 127.0.0.1.
