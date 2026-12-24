# Landing page cleanup: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (chosen; Sonnet implementers) to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A shorter homepage for families and resorts side by side, where every call to action works,
with one resort contact form handled by Rallvo's own API, and Privacy and Terms pages.

**Architecture:** The API gains a public `contact` module (`POST /v1/contact`). It stores a
`ContactRequest` row and sends one plain-text email to `CONTACT_NOTIFY_TO`. The throttler moves out
of `AuthModule` into one shared rate-limit module. The web homepage is rebuilt from small landing
components. The form is a client component that renders only when `NEXT_PUBLIC_API_URL` was set at
build time. Founder-only legal facts live in one file, guarded by a test.

**Tech stack:** Node 26, pnpm 9.15.4, NestJS 11, `@nestjs/throttler` 6, Prisma 6 + PostgreSQL,
`class-validator`, `@sentry/nestjs`, Next.js 15 App Router, Tailwind (DESIGN.md tokens), Jest +
Testing Library, Playwright (+ `@axe-core/playwright`, new dev dependency, see Task 10).

**Spec:** `docs/superpowers/specs/2026-12-23-landing-page-cleanup.md` (approved; §9 copy is
verbatim). UI rules: `docs/DESIGN.md`. Mockup (version 3):
https://claude.ai/artifact/RVNKJqi8XU8j5mh3EJkfDe (`after.html` = homepage, `privacy.html` = legal
layout).

**Branch / worktree:** `feature/landing-cleanup` in `/Users/alateefah/Documents/repos/Rallvo-landing`
(from `feature/phase-1-organizer-payment` at 6639f36). Never touch `/Users/alateefah/Documents/repos/Rallvo`.

## Global Constraints

- **pnpm only** (never npm or yarn). **Node 26.**
- **Ports:** web on **3100**, API on **3001**. **Never use port 3000.** Playwright runs with
  `PLAYWRIGHT_PORT=3100`.
- **Postgres** in Docker on `127.0.0.1:5433`. Integration tests (`pnpm --filter @rallvo/api
test:integration`) use `TEST_DATABASE_URL` (database `rallvo_test`) only.
- **Copy** never uses the words **safe, tracked, guaranteed, found, monitor** (whole words,
  case-insensitive: `/\b(safe|tracked|guaranteed|found|monitor)\b/i`). §9 text is used verbatim.
  Money comes from `@rallvo/shared` (`GROUP_PASS`, `formatCad`), never typed.
- **No PII in logs, Sentry or URLs.** Logs carry ids and event names only: never name, email,
  organisation or message. The provider's error object is never logged or rethrown.
- **Test data:** no real names, emails or phone numbers. Emails use `example.com`
  (e.g. `pilot-<uuid>@example.com`); names are obviously fictional ("Test Person").
- **Every fix and feature gets regression tests** in the same task.
- **Adoption measure:** the count of `ContactRequest` rows. The founder's query selects ids and
  dates only.
- **Database:** one Prisma migration, for `ContactRequest` only. No other table changes.
- **NestJS layout** (`repos/CLAUDE.md`): no types or DTOs inside `*.service.ts` / `*.controller.ts`;
  request DTOs are `class-validator` classes in `dto/*.dto.ts`; response DTOs may be interfaces;
  pure logic in `domain/` (no Nest/Prisma imports); large copy (email text) in its own file.
- **`packages/shared/src/index.ts` stays a single file** with no relative imports.
- **UI:** DESIGN.md tokens only (no new colours or fonts); 44 px touch targets, 48 px primary
  buttons; visible `<label>` on every input; errors `coral-deep` on `coral-tint` with
  `role="alert"`; status `role="status"`; works at 390 px.
- **Legal-values gate:** `apps/web/lib/legal.test.ts` runs only when `LEGAL_VALUES_REQUIRED=1`
  (otherwise `describe.skip`). CI sets the flag on the `pnpm test` step, and the release check runs
  with it. Plain local `pnpm test` therefore stays green, and every other failure still shows. CI on
  this branch fails until the founder fills `apps/web/lib/legal.ts` and `CONTACT_RETENTION_MONTHS`
  in `@rallvo/shared` (Task 7), so the branch cannot merge with blanks. Reviewers never "fix" it by
  filling values.
- **Env vars under `NODE_ENV=production` (staging too):** the API requires `CONTACT_NOTIFY_TO`,
  `EMAIL_FROM` (and `SMTP_URL` for smtp) and `TRUST_PROXY`. They must be set in **both** the staging
  and production API config before this branch merges.
- **Cross-branch note (founder handles it):** the staging Terraform (`infra/envs/staging`, on
  another branch) needs a `CONTACT_NOTIFY_TO` entry. Nothing on this branch edits it.
- **Founder decisions (2026-12-23), overriding or extending the spec:**
  - The Pricing card keeps `PRICE_TAX_NOTE` ("+ applicable taxes") beside the price, **overriding
    §9**, which omits it (the Group Pass is tax-exclusive, decided 2026-12-22). The families-card
    point stays verbatim §9.
  - Old enquiries are deleted automatically: a job (shortly after boot, then hourly) removes `ContactRequest` rows older than
    `CONTACT_RETENTION_MONTHS` (`@rallvo/shared`). The Privacy page shows the same constant.
  - Length errors read "Use {n} characters or fewer."
  - In production the API requires `CONTACT_NOTIFY_TO`, `EMAIL_FROM` (and `SMTP_URL` for smtp) and
    `TRUST_PROXY`, even with the organizer app off.
  - `@axe-core/playwright` is approved as a web-only dev dependency.
- **Commits:** every task ends with "Commit, after founder approval". Show the diff and the
  proposed message; never `git commit` without the founder's explicit yes.

## Review Focus

1. **Slow email provider.** The visitor's enquiry is stored, but SMTP/SES hangs past the browser's
   15 s timeout, so the visitor sees "Failed" and resends. Expected: the API stops waiting after
   10 s and answers 202. The send carries on: a late success sets `notifiedAt` with no alert, and a
   late failure alerts once.
   Test in Task 5.
2. **Double submit.** Pressing Enter twice or double-clicking Send. Expected: exactly one request.
   Test in Task 8.
3. **Whitespace-only fields** (`"   "`). Expected: treated as empty, on the client and on the
   server (400 with the "Enter your …" message). Tests in Tasks 5 and 8.
4. **Body that is not an object** (`null`, an array, a string, unknown keys). Expected: 400, never
   500, nothing stored. Test in Task 5.
5. **Behind the load balancer with `TRUST_PROXY` unset.** Every visitor shares one IP, so the
   contact form would allow 5 enquiries an hour for everyone. Expected: the API refuses to start on
   staging/production without `TRUST_PROXY`, now that a public rate-limited route exists. Test in
   Task 3.

---

## File structure

**API (`apps/api`)**

- `src/common/rate-limit/rate-limit.module.ts` (new): the one `ThrottlerModule.forRoot`.
- `src/common/rate-limit/rate-limit.constants.ts` (new): throttler names `ip`, `email`.
- `src/auth/auth.module.ts`: throttler config removed.
- `src/app.module.ts`: imports `RateLimitModule`, `ContactModule`.
- `src/app.setup.ts`: CORS `origin: [frontendUrl]` (see Task 5).
- `src/common/http-exception.filter.ts`: passes a 400's `fields` map through.
- `src/integrations/email/dto/send-email.dto.ts`: `html?`, `replyTo?`.
- `src/integrations/email/{smtp,ses,fake}-email.provider.ts`: plain text when `html` is absent;
  Reply-To.
- `src/config/configuration.ts`, `src/config/env.validation.ts`: `CONTACT_NOTIFY_TO`, production
  email rules, `TRUST_PROXY` on staging/production.
- `src/contact/` (new): `contact.module.ts`, `contact.controller.ts`, `contact.service.ts`,
  `contact.constants.ts`, `contact-emails.ts`, `contact-alerts.ts`, `parse-contact-request.ts`,
  `dto/create-contact-request.dto.ts`, `dto/contact-response.dto.ts`,
  `dto/contact-field-errors.dto.ts`, `domain/is-honeypot-filled.ts`, `domain/single-line.ts`,
  `domain/retention-cutoff.ts`, `contact-cleanup.timer.ts`, specs.
- `test/contact.e2e-spec.ts`, `test/contact-sentry.e2e-spec.ts`, `test/contact-cleanup.e2e-spec.ts` (new).

**Database:** `packages/database/prisma/schema.prisma` (model `ContactRequest`),
`packages/database/prisma/migrations/20261223120000_contact_request/migration.sql` (new).

**Shared:** `packages/shared/src/index.ts`: `CONTACT_LIMITS`, `CONTACT_RETENTION_MONTHS`.

**Web (`apps/web`)**

- `lib/legal.ts`, `lib/legal.test.ts` (new); `app/privacy/page.tsx`, `app/terms/page.tsx`,
  `components/legal-page.tsx` (new); `app/sitemap.ts`.
- `lib/contact-validation.ts`, `lib/contact-api.ts` (+ tests) (new);
  `components/contact-form.tsx` (+ test) (new).
- `components/landing/`: `site-nav.tsx`, `hero.tsx`, `audience-split.tsx`, `how-it-works.tsx`,
  `contact-section.tsx`, `questions.tsx`, `site-footer.tsx` (new);
  `components/pricing-section.tsx` (rewritten); `app/page.tsx` (rewritten); `app/page.test.tsx`.
- `e2e/landing.spec.ts`, `e2e/landing-no-api.spec.ts`, `e2e/landing-checks.ts`,
  `playwright.no-api.config.ts` (new); `playwright.config.ts`, `e2e/demo.spec.ts`.
- Docs: `docs/DESIGN.md` §9 row; `docs/deployment.md` and `apps/api/.env.example`
  (`CONTACT_NOTIFY_TO`).

---

### Task 1: One shared rate limiter for the API

**Files:**

- Create: `apps/api/src/common/rate-limit/rate-limit.module.ts`, `rate-limit.constants.ts`,
  `rate-limit.module.spec.ts`
- Modify: `apps/api/src/auth/auth.module.ts`, `apps/api/src/app.module.ts`
- Test: existing `apps/api/test/auth.e2e-spec.ts` (sign-in limit tests, unchanged)

**Interfaces:**

- Produces: `RateLimitModule` (imported once in `AppModule`; `ThrottlerModule` is `@Global`, so
  `@UseGuards(ThrottlerGuard)` works in any module). Constants `THROTTLER_IP = 'ip'`,
  `THROTTLER_EMAIL = 'email'`. Defaults stay `SIGN_IN_WINDOW_MS`, `SIGN_IN_LIMIT_PER_IP` (20),
  `SIGN_IN_LIMIT_PER_EMAIL` (5) from `auth/auth.constants.ts`, and the same `getTracker`s (IP via
  `req.ip`; email via `normalizeEmail(req.body.email)`, falling back to the IP).

- [ ] **Step 1: Write the failing unit test** `rate-limit.module.spec.ts`: compile a testing
      module with `RateLimitModule`, read the `THROTTLER:MODULE_OPTIONS` provider
      (`getOptionsToken()` from `@nestjs/throttler`) and assert:

```ts
expect(opts.throttlers.map((t) => [t.name, t.ttl, t.limit])).toEqual([
  ['ip', 15 * 60 * 1000, 20],
  ['email', 15 * 60 * 1000, 5],
]);
const email = opts.throttlers[1].getTracker;
expect(await email({ body: { email: ' A@Example.com ' }, ip: '10.0.0.1' })).toBe('a@example.com');
expect(await email({ body: { email: 'not-an-email' }, ip: '10.0.0.1' })).toBe('10.0.0.1');
```

- [ ] **Step 2: Run it, expect FAIL** (module missing):
      `pnpm --filter @rallvo/api test -- rate-limit`
- [ ] **Step 3: Move the `ThrottlerModule.forRoot({...})` block** from `AuthModule` into
      `RateLimitModule` unchanged (names from the constants); `AuthModule` keeps `EmailModule` only;
      `AppModule` imports `RateLimitModule` before `AuthModule`.
- [ ] **Step 4: Run, expect PASS:** `pnpm --filter @rallvo/api test -- rate-limit`, then
      `pnpm --filter @rallvo/api test:integration -- auth` (the "rate limited per email (5/15 min)" and
      "per IP (20/15 min)" tests pass unchanged: that is the spec's "sign-in limits unchanged" proof).
- [ ] **Step 5: Commit, after founder approval.**
      `refactor(api): one shared rate-limit module for the whole API`

---

### Task 2: Plain-text email with Reply-To

**Files:**

- Modify: `apps/api/src/integrations/email/dto/send-email.dto.ts`, `smtp-email.provider.ts`,
  `ses-email.provider.ts`
- Test: `apps/api/src/integrations/email/email-providers.spec.ts`

**Interfaces:**

- Produces: `SendEmail { to: string; subject: string; text: string; html?: string; replyTo?: string }`.
  Sign-in emails are unchanged (they still pass `html`).

- [ ] **Step 1: Write the failing tests** in `email-providers.spec.ts`:
  - `SMTP sends text only, with Reply-To, when no html is given`:
    `expect(sendMail).toHaveBeenCalledWith({ from, to, subject, text, replyTo: 'pilot@example.com' })`
    and `expect(sendMail.mock.calls[0][0]).not.toHaveProperty('html')`.
  - `SES sends a Text body only, with ReplyToAddresses, when no html is given`: the command input
    has `Content.Simple.Body` equal to `{ Text: { Data: text, Charset: 'UTF-8' } }` and
    `ReplyToAddresses: ['pilot@example.com']`.
  - Both also run `expectNothingSensitiveLogged()` with the Reply-To address added to the checks.
- [ ] **Step 2: Run, expect FAIL:** `pnpm --filter @rallvo/api test -- email-providers`
- [ ] **Step 3: Implement.** Make `html` and `replyTo` optional; SMTP adds `html` / `replyTo` keys
      only when defined; SES adds `Html` and `ReplyToAddresses` only when defined.
- [ ] **Step 4: Run, expect PASS** (whole email folder):
      `pnpm --filter @rallvo/api test -- integrations/email`
- [ ] **Step 5: Commit, after founder approval.**
      `feat(email): plain-text messages with an optional Reply-To`

---

### Task 3: ContactRequest model, migration, and config

**Files:**

- Modify: `packages/database/prisma/schema.prisma`, `packages/shared/src/index.ts`,
  `apps/api/src/config/configuration.ts`, `apps/api/src/config/env.validation.ts`,
  `apps/api/.env.example`, `docs/deployment.md` (env table + rules paragraph)
- Create: `packages/database/prisma/migrations/20261223120000_contact_request/migration.sql`
- Test: `apps/api/src/config/env.validation.spec.ts`, `apps/api/src/config/configuration.spec.ts`,
  `apps/api/test/prisma.e2e-spec.ts`

**Interfaces:**

- Produces:
  - Prisma `ContactRequest { id String @id @default(uuid()); name String; email String;
organisation String; message String?; createdAt DateTime @default(now()); notifiedAt DateTime? }`.
  - `@rallvo/shared`: `export const CONTACT_LIMITS = { name: 80, email: 254, organisation: 120, message: 2000 } as const;`
  - `@rallvo/shared`: `export const CONTACT_RETENTION_MONTHS: number = 0;` (founder fills it in, e.g.
    24; `0` means "not set").
  - config keys `contactNotifyTo: string | undefined` (from `CONTACT_NOTIFY_TO`) and
    `contact.cleanupEnabled: boolean` (from `CONTACT_CLEANUP_ENABLED`). It uses the same rule as
    `payments.reconcileEnabled`: the flag when set, otherwise `process.env.NODE_ENV !== 'test'`.

- [ ] **Step 1: Write the failing tests** in `env.validation.spec.ts` (each starts from the file's
      existing valid production env):
  - `requires CONTACT_NOTIFY_TO when NODE_ENV=production` → throws `/CONTACT_NOTIFY_TO is required in production/`.
  - `CONTACT_NOTIFY_TO must be an email address` (`'not-an-email'`) → throws
    `/CONTACT_NOTIFY_TO must be an email address/` (check with `normalizeEmail`; never echo the value).
  - `requires EMAIL_FROM (and SMTP_URL for smtp) when NODE_ENV=production, even with the organizer app off`
    → throws `/EMAIL_FROM is required in production/`.
  - `requires TRUST_PROXY on staging and production, even with the organizer app off` → throws
    `/TRUST_PROXY must be set explicitly on staging and production/`; `APP_ENV=local` without it
    passes.
  - In `configuration.spec.ts`: `CONTACT_NOTIFY_TO` maps to `contactNotifyTo`; `contact.cleanupEnabled`
    is `false` under `NODE_ENV=test` unless `CONTACT_CLEANUP_ENABLED=true`, `true` otherwise unless
    `CONTACT_CLEANUP_ENABLED=false` (mirror the existing `reconcileEnabled` cases).
  - In `prisma.e2e-spec.ts`: `stores a ContactRequest with notifiedAt null by default`.
- [ ] **Step 2: Run, expect FAIL:** `pnpm --filter @rallvo/api test -- config`
- [ ] **Step 3: Implement.**
  - Add the model; write `migration.sql` by hand in Prisma's style:
    `CREATE TABLE "ContactRequest" ("id" TEXT NOT NULL, "name" TEXT NOT NULL, "email" TEXT NOT NULL,
"organisation" TEXT NOT NULL, "message" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT
CURRENT_TIMESTAMP, "notifiedAt" TIMESTAMP(3), CONSTRAINT "ContactRequest_pkey" PRIMARY KEY ("id"));`
  - Run `pnpm db:generate` and `pnpm --filter @rallvo/database validate`.
  - Add `CONTACT_LIMITS` and `CONTACT_RETENTION_MONTHS` to shared after `PRICE_TAX_NOTE`, the
    latter with the comment "Founder sets this; the cleanup job and the Privacy page both read it."
  - `.env.example` and `deployment.md` also document `CONTACT_CLEANUP_ENABLED` (default on; off
    under Jest).
  - The `TRUST_PROXY` rule drops its `organizerOn &&` condition. The existing message and table
    row stay.
  - `.env.example` gets a commented, empty `CONTACT_NOTIFY_TO=` ("where resort enquiries are sent;
    required in production; set in deploy config").
  - `deployment.md` gets a `CONTACT_NOTIFY_TO` row (local: empty or an `example.com` address;
    staging/production: "the founder's inbox (deploy config)"). The rules paragraph gets the new
    rules and says plainly: "`NODE_ENV=production` covers staging too: `CONTACT_NOTIFY_TO`,
    `EMAIL_FROM` (plus `SMTP_URL` for smtp) and `TRUST_PROXY` must be set on **both** the staging
    and the production API before the landing-cleanup branch merges, or the API will not start."
  - In the same file's Vercel env table, set `NEXT_PUBLIC_API_URL` on **Production** and
    **Staging**, and leave it **unset on Preview**, so previews never show a form the API would
    refuse. Add a note: "If staging is itself a Preview deployment of branch `staging`, set
    `NEXT_PUBLIC_API_URL` as a branch-scoped Preview variable for `staging` only; other Preview
    branches stay unset." Also update the line "When the web app starts calling the API…" to
    match.
- [ ] **Step 4: Run, expect PASS:** `pnpm --filter @rallvo/api test -- config`, then
      `pnpm --filter @rallvo/api test:integration -- prisma` (global setup applies the migration to
      `rallvo_test`).
- [ ] **Step 5: Commit, after founder approval.**
      `feat(api): ContactRequest model and CONTACT_NOTIFY_TO config`

---

### Task 4: Contact domain rules and email copy (pure)

**Files:**

- Create: `apps/api/src/contact/domain/is-honeypot-filled.ts`, `domain/single-line.ts`,
  `contact-emails.ts`, and their `*.spec.ts`

**Interfaces:**

- Produces:
  - `isHoneypotFilled(body: unknown): boolean`: true when `body` is an object whose `website` is a
    string with non-whitespace content, or any other non-null, non-empty-string value.
  - `singleLine(value: string): string`: each run of `\r` / `\n` becomes one space; then trimmed.
  - `contactNotificationEmail(input: { id: string; name: string; organisation: string; email: string; message: string | null }): { subject: string; text: string }`.

- [ ] **Step 1: Write the failing tests.**
  - `isHoneypotFilled`: `{website:'x'}` → true; `{website:'  '}`, `{website:''}`, `{}`, `null`,
    `[]`, `'str'` → false; `{website: 1}` → true.
  - `singleLine('Ann\r\nBcc: x@example.com')` → `'Ann Bcc: x@example.com'`; `'a\n\nb'` → `'a b'`.
  - `contactNotificationEmail` with `name: 'Test <b>Person</b>\r\nInjected'`,
    `organisation: 'Splash Bay'`, `email: 'pilot@example.com'`, `message: 'Line 1\nLine 2'`,
    `id: 'id-1'`:

```ts
expect(mail.subject).toBe('New pilot enquiry');
expect(mail.text).toBe(
  [
    'New pilot enquiry',
    '',
    'Name: Test <b>Person</b> Injected',
    'Organisation: Splash Bay',
    'Email: pilot@example.com',
    'Message:',
    'Line 1\nLine 2',
    '',
    'Enquiry id: id-1',
  ].join('\n'),
);
expect(mail).not.toHaveProperty('html');
```

    With `message: null` the message line reads `Message: (none)` with no block after it.

- [ ] **Step 2: Run, expect FAIL:** `pnpm --filter @rallvo/api test -- contact`
- [ ] **Step 3: Implement** the three files. Markup stays literal (plain text, nothing escaped).
- [ ] **Step 4: Run, expect PASS:** `pnpm --filter @rallvo/api test -- contact`
- [ ] **Step 5: Commit, after founder approval.**
      `feat(contact): honeypot, single-line and notification email rules`

---

### Task 5: Contact API (`POST /v1/contact`)

**Files:**

- Create: `apps/api/src/contact/contact.module.ts`, `contact.controller.ts`, `contact.service.ts`,
  `contact.constants.ts`, `contact-alerts.ts`, `parse-contact-request.ts`,
  `dto/create-contact-request.dto.ts`, `dto/contact-response.dto.ts`,
  `dto/contact-field-errors.dto.ts`, `contact.service.spec.ts`, `parse-contact-request.spec.ts`
- Modify: `apps/api/src/app.module.ts`, `apps/api/src/app.setup.ts`,
  `apps/api/src/common/http-exception.filter.ts` (+ its spec)
- Test: `apps/api/test/contact.e2e-spec.ts`, `apps/api/test/contact-sentry.e2e-spec.ts`

**Interfaces:**

- Consumes: `isHoneypotFilled`, `contactNotificationEmail` (Task 4); `SendEmail` with `replyTo`
  (Task 2); `ContactRequest`, `CONTACT_LIMITS`, `contactNotifyTo` (Task 3); `ThrottlerGuard` and
  the `ip` / `email` names (Task 1); `normalizeEmail` (`auth/domain/normalize-email.ts`).
- Produces (the web relies on these, Task 8):
  - `202 { status: 'received' }` (`ContactResponse` interface).
  - Field errors: `400 { statusCode: 400, message: 'Check the highlighted fields.', fields: { name?: string; email?: string; organisation?: string; message?: string }, path, requestId, timestamp }`.
  - `contact.constants.ts`: `CONTACT_THROTTLE = { ip: { limit: 5, ttl: 60 * 60 * 1000 }, email: { limit: 3, ttl: 24 * 60 * 60 * 1000 } }`,
    `CONTACT_NOTIFY_TIMEOUT_MS = 10_000`, the field messages below.
  - `CreateContactRequestDto { name: string; email: string; organisation: string; message?: string; website?: string }`.
    It is trimmed via a type-safe `@Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))`,
    which never calls a string method on a non-string. Then `IsString`, `IsNotEmpty` and
    `MaxLength(CONTACT_LIMITS.x)`. `message` and `website` are `IsOptional`; an empty trimmed
    `message` becomes `undefined`. A non-string value fails `IsString` and gets the field's
    "Enter …" message. `normalizeEmail` is called only after `IsString` has passed.
  - `parseContactRequest(body: unknown): CreateContactRequestDto`: uses `plainToInstance` +
    `validateSync({ whitelist: true, forbidNonWhitelisted: true })` and checks email with
    `normalizeEmail` (stores the normalised value). It throws `BadRequestException({ message,
fields })` with the first message per field. A body that is not an object, or has unknown keys,
    throws `BadRequestException('Invalid contact request')` with no `fields`.
  - `ContactService.submit(dto: CreateContactRequestDto): Promise<void>`.
  - `reportContactNotifyFailed(contactRequestId: string): void` in `contact-alerts.ts`:
    `Sentry.captureMessage('Contact notification failed', { level: 'error', extra: { contactRequestId } })`.

**Field messages** (server; the first four are §9 copy):

| Case                     | Message                                                          |
| ------------------------ | ---------------------------------------------------------------- |
| name empty               | `Enter your name.`                                               |
| email empty              | `Enter your email so we can reply.`                              |
| email invalid            | `Enter a valid email address.`                                   |
| organisation empty       | `Enter your resort or attraction.`                               |
| any field over its limit | `Use {limit} characters or fewer.` (founder-approved 2026-12-23) |

**Flow:**

- Controller `@Controller('contact')`, `@Post()`, `@HttpCode(202)`,
  `@UseGuards(ThrottlerGuard)`, `@Throttle(CONTACT_THROTTLE)`. No `OrganizerAppEnabledGuard`.
- The body param is typed `Record<string, unknown>`, so the global `ValidationPipe` skips it.
- The controller checks `isHoneypotFilled(body)` first. If true, it logs
  `{ event: 'contact_honeypot' }` and calls `reportContactHoneypot()` (in `contact-alerts.ts`):
  `Sentry.captureMessage('Contact honeypot hit', { level: 'warning' })`, with **no extra, tags, ids
  or PII**. Then it returns `{ status: 'received' }`. Chosen counter: the Sentry warning's event
  count, next to the `ContactRequest` row count (no new table). Otherwise it calls
  `parseContactRequest`, then `submit`.
- `submit` does the following:
  - creates the row and logs `{ event: 'contact_request_received', contactRequestId }`;
  - starts the send `{ to: contactNotifyTo, replyTo: dto.email, ...contactNotificationEmail(row) }`
    and attaches its outcome handlers to that promise:
    - success sets `notifiedAt` (also when it lands late);
    - failure logs `{ event: 'contact_notify_failed', contactRequestId }` at `error` and calls
      `reportContactNotifyFailed(id)`;
    - neither ever rethrows;
  - waits for the outcome for at most `CONTACT_NOTIFY_TIMEOUT_MS`. The timer is cleared as soon as
    the send settles. On timeout it logs `{ event: 'contact_notify_slow', contactRequestId }` at
    `warn` and returns, so the request answers 202. The send keeps running, and its handlers decide
    later. No Sentry issue is raised for a send that eventually succeeds;
  - when `contactNotifyTo` is unset, logs `contact_notify_failed` and alerts at once, without sending.
- **Filter:** for status 400 only, copy `body.fields` to the response when it is a plain object
  whose keys match `/^[a-zA-Z]{1,32}$/` and whose values are strings.
- **CORS:** change `app.enableCors({ origin: config.getOrThrow('frontendUrl'), … })` to
  `origin: [frontendUrl]`. With a string origin the `cors` package sends
  `Access-Control-Allow-Origin: <FRONTEND_URL>` to every origin. With an array it sends the header
  only when the request's Origin matches, which the spec's CORS test requires.

- [ ] **Step 1: Write the failing unit tests.**
  - `parse-contact-request.spec.ts`:
    - each field-message case above;
    - `'   '` counts as empty;
    - email `' Pilot@Example.com '` → `'pilot@example.com'`;
    - `null`, `[]`, `'x'` and `{…valid, extra: 1}` throw with no `fields`;
    - `it.each` over every field (`name`, `email`, `organisation`, `message`, `website`) × the
      values `42`, `{}`, `['a']` and `null`: it throws `BadRequestException` (never a `TypeError`).
      Required fields get their "Enter …" message in `fields`. A non-string `message` gets a 400
      (a `fields` entry is optional; the browser never sends one), except `null`, which
      `IsOptional` treats as absent. For `website`, non-string values are honeypot hits upstream,
      so assert `isHoneypotFilled` is true for them (except `null`, which is treated as absent).
  - `contact.service.spec.ts` (Prisma and the email provider faked; `jest.mock('@sentry/nestjs')`):
    - happy path: one `send` with `replyTo` and no `html`, then `notifiedAt` set;
    - send rejects with `Error('550 <pilot@example.com>')`: no throw, `notifiedAt` untouched,
      `captureMessage` called once with
      `('Contact notification failed', { level: 'error', extra: { contactRequestId: id } })`, and the
      captured logs contain `contact_notify_failed` and not `pilot@example.com`;
    - `late success`: fake timers. The send resolves only after 10 000 ms. `submit` resolves at
      10 000 ms with `notifiedAt` not yet set and the `contact_notify_slow` log. Then resolve the
      send: `notifiedAt` is set, and `captureMessage` was **never** called;
    - `timeout, then failure`: the same, but the send rejects after the timeout. `captureMessage`
      is called exactly once and `notifiedAt` stays null;
    - `fast send clears the timer`: after a quick success, `jest.getTimerCount()` is 0;
    - `contactNotifyTo` unset: same as failure, `send` not called.
  - `http-exception.filter.spec.ts`: a 400 with `fields: { name: 'Enter your name.' }` keeps
    `fields`; a 400 with `fields: { 'bad key': 1 }` drops it; a 500 never has `fields`.
- [ ] **Step 2: Write the failing integration tests** `test/contact.e2e-spec.ts`. Copy the `buildApp`
      harness from `auth.e2e-spec.ts` with env `APP_ENV=local`, `EMAIL_PROVIDER=fake`,
      `ORGANIZER_APP_ENABLED=false`, `CONTACT_NOTIFY_TO=pilots@example.com`, `FRONTEND_URL`,
      `TRUST_PROXY=1`, and a fresh `X-Forwarded-For` per request. Tests:
  - `stores one row and sends one plain-text notification, with the organizer app off`: 202
    `{status:'received'}`, one row with normalised email, `fake.sent` has one message `to`
    `pilots@example.com`, `replyTo` the submitter, no `html`, `notifiedAt` set.
  - `markup in name and message arrives as literal text`; `CR/LF in name and organisation become spaces`.
  - `validation 400s carry per-field messages` (each table row) and store nothing.
  - `non-object bodies and unknown keys return 400, never 500`.
  - `non-string field values return 400, never 500`: each of `name`, `email`, `organisation` and
    `message` set to `42`, `{}`, `['a']` and `null`, one request each. The one exception is
    `message: null`, which is treated as absent and answers 202. No request ever gets a 5xx.
  - `honeypot hits raise one PII-free Sentry warning`: with `@sentry/nestjs` `captureMessage`
    spied, it is called with `('Contact honeypot hit', { level: 'warning' })` and nothing else.
  - `a filled honeypot returns 202 and stores and sends nothing, even with otherwise invalid fields`
    (`{ website: 'x' }` alone), and the logs contain `contact_honeypot`.
  - `limits: 5 per IP per hour` (6th from one IP → 429) and `3 per email per day` (4th for one
    email from fresh IPs → 429).
  - `the contact limits do not change sign-in limits`: in its own harness with
    `ORGANIZER_APP_ENABLED=true`, one IP hits the contact limit (429), then a sign-in from that same
    IP still gets 202. The existing auth limit tests stay green.
  - `wrong or missing Origin returns 403`.
  - `CORS preflight is allowed only for FRONTEND_URL`: `OPTIONS /v1/contact` with
    `Origin: FRONTEND_URL`, `Access-Control-Request-Method: POST`,
    `Access-Control-Request-Headers: content-type` → 204 with `access-control-allow-origin` equal to
    `FRONTEND_URL`; from `https://evil.example.com` → no `access-control-allow-origin` header.
  - `a failed notification still answers 202, keeps the row with notifiedAt null, and logs no name or email`.
  - `the Sentry event for a failed notification carries only the enquiry id` (own file
    `test/contact-sentry.e2e-spec.ts`, so `Sentry.init` does not leak into other suites):
    - `Sentry.init({ ...buildSentryOptions({ SENTRY_DSN: 'https://public@o0.ingest.sentry.io/0',
NODE_ENV: 'development', SENTRY_ENVIRONMENT: 'local' }), transport: <in-memory transport
that records envelopes> })`. Use the real options builder, not a mock.
    - Post a contact request (name "Test Person", `pilot@example.com`, organisation "Splash Bay",
      message "Secret plan") through a harness whose email provider rejects. Then
      `await Sentry.flush()`.
    - Assert that one event has message `Contact notification failed` and
      `extra.contactRequestId === <the row id>`.
    - Assert that `JSON.stringify(envelopes)` contains none of `Test Person`, `pilot@example.com`,
      `Splash Bay` or `Secret plan`, and that the event has no `request.data`, no `request.headers`
      and no `user`.
    - If it fails, fix `buildSentryOptions`: add `sendDefaultPii: false`, and make the `beforeSend`
      wrapper delete `event.request.data` before `scrubSentryEvent`. Cover that with a
      `sentry-options.spec.ts` case.
- [ ] **Step 3: Run, expect FAIL:** `pnpm --filter @rallvo/api test -- contact http-exception` and
      `pnpm --filter @rallvo/api test:integration -- contact`
- [ ] **Step 4: Implement** the files listed; register `ContactModule` (imports `EmailModule`) in
      `AppModule`.
- [ ] **Step 5: Run, expect PASS:** `pnpm --filter @rallvo/api test`,
      `pnpm --filter @rallvo/api test:integration`, `pnpm --filter @rallvo/api typecheck`,
      `pnpm --filter @rallvo/api lint`.
- [ ] **Step 6: Commit, after founder approval.**
      `feat(contact): public POST /v1/contact for resort pilot enquiries`

---

### Task 6: Automatic cleanup of old enquiries (startup, then hourly)

**Files:**

- Create: `apps/api/src/contact/domain/retention-cutoff.ts` (+ spec),
  `apps/api/src/contact/contact-cleanup.timer.ts` (+ spec), `apps/api/test/contact-cleanup.e2e-spec.ts`
- Modify: `apps/api/src/contact/contact.module.ts`, `apps/api/src/contact/contact.constants.ts`,
  `apps/api/src/contact/contact.service.ts`

**Interfaces:**

- Consumes: `CONTACT_RETENTION_MONTHS` and `contact.cleanupEnabled` (Task 3); `CLOCK` from
  `common/clock.ts`; the `ReconcileTimer` pattern (`payments/reconcile.timer.ts`).
- Produces:
  - `retentionCutoff(now: Date, months: number): Date | null`. It returns `now` minus `months`
    calendar months in UTC, clamped to the month's last day (31 Mar − 1 month = 28/29 Feb). It
    returns `null` when `months` is not an integer ≥ 1.
  - `ContactService.deleteExpired(now: Date): Promise<number>`. It runs
    `deleteMany({ where: { createdAt: { lt: cutoff } } })` and returns the count, or 0 without a
    query when the cutoff is `null`. A row exactly at the cutoff is kept: "older than" is strict.
  - `ContactCleanupTimer` (`OnModuleInit` / `OnModuleDestroy`) works like `ReconcileTimer`:
    - it starts only when `contact.cleanupEnabled === true`;
    - one sweep `CONTACT_CLEANUP_STARTUP_DELAY_MS` after `onModuleInit` (`setTimeout`, `unref()`),
      then `setInterval(tick, CONTACT_CLEANUP_INTERVAL_MS)` with `unref()`; both are cleared on
      destroy. The delete is idempotent and runs under the lock, so frequent runs are harmless;
    - a `running` guard;
    - one instance at a time via `pg_try_advisory_xact_lock(CONTACT_CLEANUP_LOCK_KEY)`;
    - `tick()` never throws.
  - Constants: `CONTACT_CLEANUP_STARTUP_DELAY_MS = 60_000`, `CONTACT_CLEANUP_INTERVAL_MS = 60 * 60 * 1000`
    (hourly), `CONTACT_CLEANUP_LOCK_KEY`
    (a new arbitrary bigint, different from `RECONCILE_LOCK_KEY`).
  - Logs, counts only:
    - `{ event: 'contact_cleanup', deleted: n }`;
    - `{ event: 'contact_cleanup_skipped', reason: 'retention_not_set' }` (at `warn`) when the cutoff
      is `null`;
    - on error, `{ event: 'contact_cleanup_failed', error: <error.name> }`.

- [ ] **Step 1: Write the failing tests.**
  - `retention-cutoff.spec.ts`:
    - `(2027-03-15T10:00Z, 24)` → `2025-03-15T10:00Z`;
    - `(2027-03-31T00:00Z, 1)` → `2027-02-28T00:00Z`;
    - `0`, `-1` and `1.5` → `null`.
  - `contact-cleanup.timer.spec.ts`. Copy `reconcile.timer.spec.ts`'s harness, with fake timers, a
    mocked `$transaction`/`$queryRaw` and a mocked `deleteExpired`. Tests:
    - `runs one sweep shortly after boot`: nothing at 59 999 ms, then one call at 60 000 ms;
    - `then runs hourly, and stops on destroy` (including a pending startup timer destroyed before
      it fires);
    - `does not start when the config says no`;
    - `skips the sweep when another instance holds the lock`;
    - `a failing sweep is logged by error name only and the next tick runs`;
    - `an overlapping tick is skipped while one is running`;
    - `logs carry counts only`: the captured log output matches `{ event: 'contact_cleanup', deleted: 2 }`.
  - `contact-cleanup.e2e-spec.ts` (real `rallvo_test`; months = 24 passed in through a seam, e.g.
    `deleteExpired(now, months = CONTACT_RETENTION_MONTHS)`, so the test does not depend on the
    founder's value). It seeds three rows with `createdAt` set to the cutoff exactly, the cutoff
    − 1 ms and the cutoff + 1 ms:
    - `deletes only rows older than the retention period`: returns 1, and the boundary row and the
      newer row remain;
    - `with retention not set (0) deletes nothing`.
- [ ] **Step 2: Run, expect FAIL:** `pnpm --filter @rallvo/api test -- retention-cutoff contact-cleanup`
      and `pnpm --filter @rallvo/api test:integration -- contact-cleanup`
- [ ] **Step 3: Implement** the files above; register `ContactCleanupTimer` in `ContactModule` and
      provide `CLOCK` there the way `PaymentsModule` does.
- [ ] **Step 4: Run, expect PASS:** the same commands, plus `pnpm --filter @rallvo/api test` and
      `pnpm --filter @rallvo/api typecheck`.
- [ ] **Step 5: Commit, after founder approval.**
      `feat(contact): automatic cleanup of enquiries past the retention period`

---

### Task 7: Privacy and Terms pages

**Files:**

- Create: `apps/web/lib/legal.ts`, `apps/web/lib/legal.test.ts`, `apps/web/components/legal-page.tsx`,
  `apps/web/app/privacy/page.tsx`, `apps/web/app/terms/page.tsx`, `apps/web/app/legal-pages.test.tsx`
- Modify: `apps/web/app/sitemap.ts`, `.github/workflows/ci.yml`

**Interfaces:**

- Produces:
  - `LEGAL: { businessName: string; province: string; hosting: string; contactRetention: string; lastUpdated: string }`.
    `businessName`, `province`, `hosting` and `lastUpdated` are `''` until the founder fills them.
    `contactRetention` is **derived, not typed**:
    `formatRetention(CONTACT_RETENTION_MONTHS)`, giving `'24 months'` (or `'1 month'`), or `''`
    when the constant is < 1. The page and the cleanup job therefore cannot disagree.
  - `LegalPage({ eyebrow, title, sections }: { eyebrow: string; title: string; sections: { id: string; heading: string; body: React.ReactNode }[] })`:
    the mockup's layout. That is: max width 680 px; nav with the brand and a "← Back to home" link to
    `/`; the eyebrow; an `h1`; "Last updated {LEGAL.lastUpdated}"; an "On this page" list linking
    to each section id; then the sections and the footer from Task 9 (until Task 9 lands, a
    minimal footer with the Privacy / Terms / email links).

- [ ] **Step 1: Write the failing tests.**
  - `legal.test.ts`, wrapped in `(process.env.LEGAL_VALUES_REQUIRED === '1' ? describe : describe.skip)('legal values', …)`:
    `it.each(Object.entries(LEGAL))('%s is filled in', (_k, v) => expect(v.trim()).not.toBe(''))`,
    plus `formatRetention(24)` → `'24 months'`, `formatRetention(1)` → `'1 month'`,
    `formatRetention(0)` → `''`, and `LEGAL.contactRetention === formatRetention(CONTACT_RETENTION_MONTHS)`.
    The `formatRetention` cases sit outside the gated block, so they always run.
  - `.github/workflows/ci.yml`: the `pnpm test` step gets `env: { LEGAL_VALUES_REQUIRED: '1' }`.
  - `legal-pages.test.tsx`:
    - both pages render an `h1`;
    - every "On this page" link targets an existing id;
    - the rendered text has no banned word;
    - Privacy contains no `Stripe`, `organizer account` or `outing details` (only what is live);
    - `sitemap()` includes `/privacy` and `/terms`.
- [ ] **Step 2: Run, expect FAIL:** `pnpm --filter @rallvo/web test -- legal`
- [ ] **Step 3: Implement** with this draft copy (plain language; the founder arranges the
      lawyer's review). `{X}` is `LEGAL.X`.

  **Privacy** (eyebrow "Privacy policy", title "How Rallvo handles your information"):
  - _Who we are:_ "Rallvo is run by {businessName}, {province}, Canada. Questions about privacy go
    to hello@rallvo.com."
  - _What we collect:_
    - "**When you contact us through the resort form:** your name, work email, the resort or
      attraction you represent, and your message."
    - "**When you try the demo:** nothing. The demo uses fictional people and runs in your browser."
    - "**When something goes wrong:** error reports with technical details about the problem. We
      have switched off IP-address storage, and we don't record your screen or what you type."
  - _Why we use it:_ "To reply to your enquiry and set up a call about a pilot, and to fix problems
    with the site. We don't sell your information or use it for advertising."
  - _Who we share it with:_ "Only the services that run Rallvo: hosting ({hosting}), our email
    delivery service, which sends your enquiry to our inbox, and Sentry, for error reports."
  - _How long we keep it:_ "Contact enquiries: {contactRetention}, then they are deleted
    automatically. Error reports: as long as Sentry
    keeps them under our plan's retention period."
  - _Children:_ "The website doesn't ask for any information about children."
  - _Your choices:_ "You can ask to see, correct or delete your information by emailing
    hello@rallvo.com."
  - _Changes:_ "If we change this policy, we'll update the date above."

  **Terms** (eyebrow "Terms of use", title "Using the Rallvo website"):
  - _What Rallvo is and isn't:_ "Rallvo helps travelling families coordinate: adults share
    updates about who is with a child and when. It is not supervision, a way to locate a child, or
    an emergency service. Always follow venue procedures and call local emergency services in an
    emergency."
  - _The demo:_ "The demo shows fictional outings so you can see how Rallvo works. Nothing you do
    in it is saved."
  - _Using the contact form:_ "Use the form to tell us about your resort or attraction. Please
    don't send information about children or anyone else's personal details."
  - _Liability:_ "The website is provided as it is. To the extent the law allows, Rallvo isn't
    liable for losses from using it."
  - _Governing law:_ "These terms are governed by the laws of {province} and the federal laws of
    Canada that apply there."
  - _Contact:_ "Questions about these terms go to hello@rallvo.com."

  Add `/privacy` and `/terms` (`changeFrequency: 'yearly'`, `priority: 0.3`) to the sitemap.

- [ ] **Step 4: Run.** `pnpm --filter @rallvo/web test -- legal` PASSES (gated block skipped).
      `LEGAL_VALUES_REQUIRED=1 pnpm --filter @rallvo/web test -- legal.test` **FAILS by design** (empty
      values) until the founder supplies them (Global Constraints).
- [ ] **Step 5: Commit, after founder approval.** `feat(web): Privacy and Terms pages`

---

### Task 8: Contact form (web)

**Files:**

- Create: `apps/web/lib/contact-validation.ts`, `apps/web/lib/contact-api.ts`,
  `apps/web/components/contact-form.tsx`, and `contact-validation.test.ts`,
  `contact-api.test.ts`, `contact-form.test.tsx`

**Interfaces:**

- Consumes: `CONTACT_LIMITS` (Task 3); the API's 202 / 400 `fields` contract (Task 5).
- Produces:
  - `type ContactField = 'name' | 'email' | 'organisation' | 'message'`;
    `interface ContactInput { name: string; email: string; organisation: string; message: string; website: string }`.
    The honeypot `<input>` is named and id'd `hp_field`, which autofill does not recognise.
    `submitContactRequest` maps it to the server key `website`, and sends `website` only when it is
    non-empty.
  - `validateContact(input: ContactInput): Partial<Record<ContactField, string>>`. It trims values
    and uses the §9 messages. The email pattern is `/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/`, the same as
    the API's `normalizeEmail`.
  - `getContactApiUrl(raw = process.env.NEXT_PUBLIC_API_URL): string | null`. It strips trailing
    slashes and returns `null` when empty, with **no localhost fallback** (unlike `getApiUrl`).
  - `type ContactResult = { kind: 'sent' } | { kind: 'invalid'; fields: Partial<Record<ContactField, string>> } | { kind: 'failed' }`.
  - `submitContactRequest(apiUrl: string, input: ContactInput, timeoutMs = 15_000): Promise<ContactResult>`.
    It calls `fetch(`${apiUrl}/v1/contact`, { method: 'POST', headers: { 'Content-Type':
'application/json' }, body, signal: AbortSignal.timeout(timeoutMs) })` with no `credentials`
    option. It sends trimmed values and omits `message` when empty. It never throws.
  - `ContactForm({ apiUrl }: { apiUrl: string })` (`'use client'`).

**Copy (verbatim §9):** labels "Your name", "Work email", "Resort or attraction", "Message
(optional)"; button "Send" / "Sending…"; note "We use your details only to reply to you. See our
[Privacy policy](/privacy)."; Sent "Thanks, {name}. Your message is with us." / "We'll reply by
email to {email}."; Failed "That didn't go through. Try again, or email hello@rallvo.com." (the
address is also a `mailto:hello@rallvo.com` link).

- [ ] **Step 1: Write the failing tests.**
  - `contact-validation.test.ts`:
    - all empty (and all `'   '`) → the three required messages;
    - `email: 'a@b'` → `Enter a valid email address.`;
    - valid input → `{}`.
  - `contact-api.test.ts` (mock `global.fetch`):
    - 202 → `sent`;
    - `hp_field` maps to `website` in the body, and an empty honeypot sends no `website` key;
    - 400 with `fields` → `invalid` with those fields;
    - 400 without `fields`, 403, 429, 500, non-JSON body, rejected fetch, and abort → `failed`;
    - the request has no `credentials`, goes to `https://api.example.com/v1/contact`, and its body
      has trimmed values;
    - `getContactApiUrl('')` and `getContactApiUrl(undefined)` → `null`;
    - `getContactApiUrl('https://api.example.com/')` → `'https://api.example.com'`.
  - `contact-form.test.tsx` (user-event; `submitContactRequest` mocked):
    - `client errors show inline with role=alert and focus the first invalid field`: submit with
      only a name; the email input has focus, `aria-invalid="true"`, and an alert with "Enter your
      email so we can reply."; submit is not called.
    - `sending disables the button and a second submit sends nothing`: a pending promise; the button
      reads "Sending…" and is disabled; click it again and press Enter in a field; the mock was
      called exactly once.
    - `sent replaces the form with a status panel showing the typed name and email as text`: name
      `<b>Test</b>` appears literally and there is no `<b>` element; no `form` remains.
    - `server field errors show inline`.
    - `failed keeps the fields' values and shows the alert`.
    - `failed, then retry, then success`: the mock resolves `failed` first, then `sent`. Click Send,
      see the alert, click Send again; the mock was called twice and the Sent panel shows.
    - `the honeypot is not focusable`: input `name="hp_field"` (no input named `website`) has `tabIndex -1`,
      `autoComplete "off"`, an `aria-hidden="true"` wrapper, and is not `display:none`; tabbing
      through the form never focuses it.
    - every input has a visible label (`getByLabelText` for the four labels) and the `maxLength`
      values from `CONTACT_LIMITS`.
- [ ] **Step 2: Run, expect FAIL:** `pnpm --filter @rallvo/web test -- contact`
- [ ] **Step 3: Implement.**
  - Use `components/ui` `Input`, `Label` and `Button` (default variant: coral-ink, 48 px, full
    width), and a `<textarea>` styled like `Input`.
  - Errors are a `<p role="alert">` under the field, classes `bg-coral-tint text-coral-deep
rounded-xl px-3 py-2 text-sm`, linked with `aria-describedby`.
  - A `useRef` flag blocks re-entry before the state update lands. It is reset in a `finally` after
    **every** settled attempt (sent, invalid or failed), so a retry is possible.
  - The honeypot wrapper is `absolute -left-[10000px] h-px w-px overflow-hidden`.
  - The sent panel is `bg-teal-tint text-teal-deep` and uses `break-words` for long values.
- [ ] **Step 4: Run, expect PASS:** `pnpm --filter @rallvo/web test -- contact`
- [ ] **Step 5: Commit, after founder approval.** `feat(web): resort contact form`

---

### Task 9: The new homepage

**Files:**

- Create: `apps/web/components/landing/site-nav.tsx`, `hero.tsx`, `audience-split.tsx`,
  `how-it-works.tsx`, `contact-section.tsx`, `questions.tsx`, `site-footer.tsx`;
  `apps/web/app/page.test.tsx`
- Modify: `apps/web/app/page.tsx` (rewrite), `apps/web/components/pricing-section.tsx` (rewrite) and
  `pricing-section.test.tsx`, `apps/web/components/legal-page.tsx` (use `SiteFooter`),
  `docs/DESIGN.md` §9

**Interfaces:**

- Consumes: `ContactForm`, `getContactApiUrl` (Task 8); `GROUP_PASS`, `formatCad`,
  `PRICE_TAX_NOTE`.
- Produces:
  - `ContactSection({ apiUrl }: { apiUrl: string | null })`. When `apiUrl` is set it renders the
    form. When it is `null` it renders the no-API line, with `hello@rallvo.com` as visible text and
    a `mailto:hello@rallvo.com` link.
  - `page.tsx` passes `getContactApiUrl()`, which is read at build time.
  - `SiteFooter()` (reused by `LegalPage`).

**Structure and copy:** exactly spec §4 in order, with §9 copy verbatim; visual reference
`after.html`.

- Removed entirely: "The coordination gap", the "See the group view in action" panel, the coral
  early-access band, the old `#families` / `#partners` sections, the dark partner card in Pricing,
  every `mailto:` with `?subject=`, and the unused `faqs` entries.
- Section ids: `how`, `families`, `partners`, `pricing`, `contact`.
- The audience split is `grid gap-5 md:grid-cols-2`: `#families` (`bg-sand`, ✓ in `coral-deep`)
  first and `#partners` (`bg-ink`, white text, ✓ in `coral-light`) second. Cards are rounded-3xl.
- The families price point is built as ```One payment of ${formatCad(GROUP_PASS.amountMinor)}
  covers the whole group for up to ${GROUP_PASS.maxDurationDays} days.` ``.
- How it works cards: the pain line `text-lg font-bold`, a `border-t border-line-soft` rule, the
  lead-in `font-bold text-teal-deep`, then the sentence.
- Pricing has `{GROUP_PASS.name}` as its `h2` and `data-testid="group-pass-price"`. It keeps
  `PRICE_TAX_NOTE` beside the price (founder decision, overrides §9), then "one time · per group", the sentence
  (with `{maxDurationDays}`), "Available when sign-up opens.", and the button "Explore the demo →"
  → `/demo`. There is no badge.
- Questions: `h2` "Questions" (as in the mockup) and three `<details>` items with the §9 text.
- Footer: `© {new Date().getFullYear()} Rallvo. All rights reserved.`

- [ ] **Step 1: Write the failing tests** `app/page.test.tsx` (render `HomePage` with
      `NEXT_PUBLIC_API_URL` set, then unset; `ContactForm` real):
  - `every link goes somewhere that works`: every `a[href]` is in
    `['/demo', '#contact', '#how', '#families', '#partners', '#pricing', '/privacy', '/terms', '/', 'mailto:hello@rallvo.com']`
    and none contains `subject=`.
  - `every in-page anchor has a matching id`.
  - `spot-checks the approved copy`: headings "Better experiences, together.", "Everyone on the
    trip knows who has the kids.", "A calmer day for families, and for your staff.", "“Wait, who
    has Mia?” Now you can just check.", "Bring Rallvo to your guests."; buttons/links "Explore the
    demo →", "Resorts: talk to us", "Talk to us about a pilot →", "Try the demo"; families point
    text contains `C$14.99` and `up to 7 days`.
  - `the removed sections are gone`: no "The coordination gap", "See the group view in action",
    "Join early access" or "Early access".
  - `no banned word in the page text`.
  - `renders the form when NEXT_PUBLIC_API_URL is set` (four labels present) and `renders the no-API
line and no form when it is empty` ("Tell us about your property at hello@rallvo.com and we'll
    set up a short call about a pilot.", `container.querySelector('form')` null).
  - `pricing-section.test.tsx` rewritten: price `C$14.99`, `+ applicable taxes`, `one time · per
group`, "Available when sign-up opens.", the only link is `/demo` with text "Explore the demo
    →", no "Early access", no `form`. Keep `rejects invalid amounts`.
- [ ] **Step 2: Run, expect FAIL:** `pnpm --filter @rallvo/web test -- page pricing-section`
- [ ] **Step 3: Implement** the components and the rewritten page. Add the DESIGN.md §9 row:
      `| Landing page cleanup: homepage, contact form, Privacy and Terms | Approved 2026-12-23, built | https://claude.ai/artifact/RVNKJqi8XU8j5mh3EJkfDe |`.
- [ ] **Step 4: Run, expect PASS:** `pnpm --filter @rallvo/web test`,
      `pnpm --filter @rallvo/web typecheck`, `pnpm --filter @rallvo/web lint`, `pnpm format:check`.
- [ ] **Step 5: Commit, after founder approval.** `feat(web): landing page for families and resorts`

---

### Task 10: Browser tests, two builds

**Files:**

- Create: `apps/web/e2e/landing-checks.ts`, `apps/web/e2e/landing.spec.ts`,
  `apps/web/e2e/landing-no-api.spec.ts`, `apps/web/playwright.no-api.config.ts`
- Modify: `apps/web/playwright.config.ts` (`testIgnore: ['**/landing-no-api.spec.ts']`),
  `apps/web/e2e/demo.spec.ts` (the old pricing test), `apps/web/package.json`
  (`@axe-core/playwright` dev dependency; script `"test:e2e:no-api": "playwright test --config
playwright.no-api.config.ts"`), `README.md` (the new script)

**Interfaces:**

- Produces: `runLandingChecks(page: Page): Promise<void>` in `landing-checks.ts`. It runs these
  checks:
  - every `a[href^="#"]` target exists;
  - `/privacy` and `/terms` respond 200;
  - at 390 px, `document.documentElement.scrollWidth <= 390` on `/`, `/privacy` and `/terms`;
  - `new AxeBuilder({ page }).withRules(['color-contrast']).analyze()` has 0 violations on those
    three pages.
- `playwright.no-api.config.ts`: web server only (`next dev --port ${PLAYWRIGHT_PORT || 3100}`),
  env `NEXT_PUBLIC_API_URL: ''`, `NEXT_PUBLIC_SITE_ENV: 'local'`, organizer flags off,
  `NEXT_PUBLIC_SENTRY_DSN: ''`; `testMatch: 'landing-no-api.spec.ts'`; the same `mobile` and
  `desktop` projects.

- [ ] **Step 1: Write the tests.**
  - `landing.spec.ts`:
    - `the form submits and shows Sent`: `page.route('**/v1/contact', r => r.fulfill({ status:
202, json: { status: 'received' } }))`; fill name "Test Person",
      `pilot@example.com` and organisation "Splash Bay"; Send; the status panel reads "Thanks, Test
      Person. Your message is with us.";
    - `a 500 shows Failed and keeps the values`;
    - `landing checks pass` (`runLandingChecks`).
  - `landing-no-api.spec.ts`:
    - `the no-API line shows and no form renders` (`page.locator('#contact form')` count 0);
    - `landing checks pass`.
  - `demo.spec.ts` pricing test: the only link in `#pricing` is `/demo`, "Available when sign-up
    opens." is visible, and there is no `form`.
- [ ] **Step 2: Run, expect PASS** (needs `pnpm db:up`; ports 3100 and 3001 free; run one after the
      other):
      `PLAYWRIGHT_PORT=3100 pnpm --filter @rallvo/web test:e2e` and
      `PLAYWRIGHT_PORT=3100 pnpm --filter @rallvo/web test:e2e:no-api`. Fix any contrast violation with
      DESIGN.md tokens, never new colours.
- [ ] **Step 3: Full verification:** `pnpm typecheck`, `pnpm lint`, `pnpm test` (green), then
      `LEGAL_VALUES_REQUIRED=1 pnpm --filter @rallvo/web test -- legal.test` (fails until the founder
      fills the values), `pnpm --filter @rallvo/api test:integration`, `pnpm format:check`.
      Take 390 px and 1280 px after-screenshots of `/`, `/privacy` and the form states for the founder.
- [ ] **Step 4: Commit, after founder approval.** `test(web): landing e2e for API and no-API builds`

---

## Handover to the founder (not a repo file)

- **Lookup query** for a failed notification (ids and dates only; open the row by hand):
  `SELECT id, "createdAt", "notifiedAt" FROM "ContactRequest" WHERE id = '<enquiry id from Sentry>';`
- **Adoption count:** `SELECT count(id), max("createdAt") FROM "ContactRequest";`
- **Release checklist:** spec §8, plus `CONTACT_NOTIFY_TO`, `EMAIL_FROM` and `TRUST_PROXY` set on
  the production API, `CONTACT_RETENTION_MONTHS` set, and one `contact_cleanup` log line seen on
  staging.
