# Phase 2a: group onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Organizers share an invite link, adults ask to join with a display name, the organizer
(or one co-organizer) approves them, approved devices get an outing-scoped guest session, and the
organizer adds children with a guardian.

**Architecture:** One new NestJS module `apps/api/src/group/` (organizer/co-organizer routes, public
invitation routes, guest routes, a `GroupActorGuard`), new Prisma models in one migration, shared
response types in `@rallvo/shared`, a Group section on the organizer outing page, and two guest
pages (`/join`, `/g/[outingId]`) in a new `(guest)` route group.

**Tech Stack:** NestJS 11, Prisma 6 / PostgreSQL, Next.js 15 / React 19, Tailwind, Jest, Supertest,
Playwright + axe. pnpm 9, Node 26.

**Spec:** `docs/superpowers/specs/2026-12-25-phase-2a-group-onboarding-design.md` (read it whole; it
is the authority. Its "Decisions" list is binding.)

## Global Constraints

- **Never run `git commit`, `git add`, `git stash`, `git checkout` or `git reset`.** Leave changes in
  the working tree. The controller snapshots each task.
- **Never touch `infra/bootstrap/versions.tf`** (the founder's uncommitted edit) and never read any
  `.env` / `.env.local` file.
- Port 3000 is someone else's service: never use it. Integration DB:
  `TEST_DATABASE_URL=postgresql://rallvo:rallvo@localhost:5433/rallvo_test`.
- pnpm only (`pnpm --filter @rallvo/api ...`, `pnpm --filter @rallvo/web ...`).
- NestJS layout (CLAUDE.md): no types or DTOs in `*.service.ts` / `*.controller.ts`. Request DTOs are
  `class-validator` classes in `dto/*.dto.ts`; response shapes are interfaces (shared ones in
  `packages/shared/src/index.ts`); pure logic in `domain/` with no Nest/Prisma imports.
- TDD: write the failing test first and run it to see it fail, then implement.
- Every "now" comes from the injected `CLOCK` (`apps/api/src/common/clock.ts`), never `new Date()` in
  services.
- Logs: ids and event names only (spec "Logs"). Never tokens, display names, child names.
- Copy never uses "safe", "tracked", "guaranteed", "found", "monitor". Headings end without a full
  stop. Sentence case. Exact copy strings are in the spec; use them verbatim.
- UI follows `docs/DESIGN.md` (Gallery): reuse `components/organizer/gallery/*`
  (`GalleryButton`, `Notice`, `Field`, `TextInput`, `SelectInput`, `CARD_CLASS`, `TITLE_CLASS`),
  one shadowed card per screen, 44 px touch targets, `role="alert"` errors, `role="status"`
  confirmations, IBM Plex Mono (`font-home-mono`) only for times/ages like "asked 2 min ago".
- Limits (env, with defaults): `GROUP_MAX_ADULTS=50`, `GROUP_MAX_PENDING=20`,
  `GROUP_MAX_CHILDREN=30`. Join throttle: 30 per 15 min per IP. Name length 1–40 after trim.
- Cookie: `rallvo_guest_<outingId>`, httpOnly, SameSite=Lax, Secure unless `appEnv === 'local'`,
  path `/`, Max-Age = outing `endsAt − now + 24 h`. GuestSession `expiresAt = endsAt`.
- Names: request DTOs carry only `@IsString()` for `displayName` / `name` (no `@MaxLength`,
  `@IsNotEmpty`); services call `parseGroupName` and map `GroupNameError` to `invalidName()`. The web
  checks the limit with `[...value.trim()].length` (code points), never HTML `maxLength`.
- Commands: Prisma client `pnpm db:generate` (root). Web checks run separately:
  `pnpm --filter @rallvo/web lint` then `pnpm --filter @rallvo/web typecheck`. Never run
  `prisma migrate dev`; hand-write migration SQL and apply it with
  `DATABASE_URL=postgresql://rallvo:rallvo@localhost:5433/rallvo_test pnpm --filter @rallvo/database exec prisma migrate deploy`
  (the integration setup also applies migrations).

## Review Focus

1. A guest who opens the invite link on a phone whose browser drops the URL fragment on share
   (some in-app browsers) → `/join` with no token shows "This invite link isn't working. Ask the
   organizer for a new one." rather than a blank page (Task 7 test).
2. An organizer who opens their own invite link while signed in → it behaves as a guest join (the
   organizer is not special on `/join`) and nothing breaks; the organizer can decline themselves
   (Task 5 integration test: organizer cookie present, join still creates a pending member).
3. Whitespace-only or emoji-only names: `"   "` is rejected with the 1–40 message; `"👋🏽"` is
   accepted (length counted in code points, not UTF-16 units) (Task 2 unit test).
4. The guest page polled after the outing ends mid-session → shows "This outing has ended." without
   a reload loop or error (Task 7 test with `closedReason: 'ended'`).
5. A device that already joined reopens the invite link → it goes straight to its status page,
   not a second "Ask to join" (Task 5: preview with the cookie returns `existing.outingId`; Task 7:
   `/join` redirects). Sequential double joins with the cookie return the same member.

---

## File structure

API (`apps/api/src/group/`):

- `group.module.ts` — imports PrismaModule, AuthModule (for `AuthService`), EntitlementsModule.
- `group.controller.ts` — `/outings/:id/group`, `/outings/:id/invitation`, members, requests,
  co-organizer (organizer + co-organizer via `GroupActorGuard`).
- `children.controller.ts` — `/outings/:id/children` (organizer only, `SessionGuard`).
- `invitations.controller.ts` — `/invitations/preview`, `/invitations/join` (public, throttled).
- `guest.controller.ts` — `/guest/outings/:id`, `/guest/outings/:id/leave`.
- `group-actor.guard.ts`, `group-actor.decorator.ts`.
- `group.service.ts` (invitation + membership writes, group read), `children.service.ts`,
  `guest-access.service.ts` (preview, join, guest read, leave, session resolution).
- `group-exceptions.ts` — HttpException factories with `{ message, code }`.
- `group.constants.ts` — cookie prefix, throttle config, decline-all etc.
- `domain/`: `display-name.ts`, `setup-state.ts`, `same-name.ts`, `guest-cookie.ts`,
  `permissions.ts` (+ specs).
- `dto/`: `join.dto.ts`, `preview.dto.ts`, `set-co-organizer.dto.ts`, `create-child.dto.ts`,
  `update-child.dto.ts`, `group-actor.dto.ts`.
- Tests: `apps/api/test/group.e2e-spec.ts`, `apps/api/test/guest.e2e-spec.ts`,
  `apps/api/test/children.e2e-spec.ts`.

Database: `packages/database/prisma/schema.prisma`, new migration
`packages/database/prisma/migrations/20261225120000_phase_2a_group/migration.sql`.

Shared: `packages/shared/src/index.ts` (group types, `AGE_RANGES`, `GROUP_NAME_MAX = 40`).

Web:

- `apps/web/components/organizer/group/`: `group-section.tsx`, `invite-link-card.tsx`,
  `requests-list.tsx`, `adults-list.tsx`, `children-section.tsx`, `child-form.tsx`,
  `inline-confirm.tsx`, plus tests.
- `apps/web/lib/group-api.ts` (typed calls), `apps/web/lib/use-polling.ts`,
  `apps/web/lib/relative-time.ts`, `apps/web/lib/outing-errors.ts` (new codes).
- `apps/web/app/(organizer)/outings/[id]/page.tsx` (mount the section),
  `.../checkout/success/page.tsx` (link to `#group`).
- `apps/web/app/(guest)/layout.tsx`, `app/(guest)/join/page.tsx`, `app/(guest)/g/[outingId]/page.tsx`,
  `apps/web/components/guest/*`.
- `apps/web/e2e/group-onboarding.spec.ts`.
- `docs/DESIGN.md` §9 rows.

---

### Task 1: Schema, migration, shared types, config

**Files:**

- Modify: `packages/database/prisma/schema.prisma`
- Create: `packages/database/prisma/migrations/20261225120000_phase_2a_group/migration.sql`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/api/src/config/configuration.ts`, `apps/api/src/config/env.validation.ts`
  (+ their specs), `apps/api/.env.example` if it exists (non-secret defaults only)
- Test: `apps/api/test/partial-index.e2e-spec.ts` (extend)

**Interfaces — Produces:**

- Prisma models/enums exactly as the spec's "Data model" (with `guardianConfirmedAt DateTime?`),
  plus back-relations on `Outing` (`invitations Invitation[]`, `members Member[]`,
  `children Child[]`).
- Migration: generated SQL plus two hand-written partial unique indexes:
  `CREATE UNIQUE INDEX "invitation_one_active_per_outing" ON "Invitation"("outingId") WHERE "revokedAt" IS NULL;`
  `CREATE UNIQUE INDEX "member_one_co_organizer_per_outing" ON "Member"("outingId") WHERE "role" = 'co_organizer' AND "status" = 'approved';`
- Shared exports:
  ```ts
  export const GROUP_NAME_MAX = 40;
  export const AGE_RANGES = [
    { value: 'under_3', label: 'Under 3' },
    { value: 'age_3_5', label: '3–5' },
    { value: 'age_6_8', label: '6–8' },
    { value: 'age_9_12', label: '9–12' },
    { value: 'age_13_plus', label: '13+' },
  ] as const;
  export type AgeRangeValue = (typeof AGE_RANGES)[number]['value'];
  export type MemberStatusValue = 'pending' | 'approved' | 'declined' | 'removed' | 'left';
  export type MemberRoleValue = 'guest' | 'co_organizer';
  export type GroupClosedReason = 'ended' | 'pass_inactive' | 'unpaid';
  export interface GroupInvitation {
    token: string;
    expiresAt: string;
  }
  export interface GroupRequest {
    id: string;
    displayName: string;
    requestedAt: string;
    sameNameAsOther: boolean;
  }
  export interface GroupAdult {
    id: string;
    displayName: string;
    role: MemberRoleValue;
    approvedAt: string;
  }
  export interface GroupChild {
    id: string;
    name: string;
    ageRange: AgeRangeValue | null;
    guardian:
      { kind: 'organizer' } | { kind: 'member'; memberId: string; displayName: string } | null;
  }
  export interface GroupResponse {
    organizerName: string;
    open: boolean;
    canManage: boolean;
    canEditChildren: boolean;
    canSetCoOrganizer: boolean;
    closedReason: GroupClosedReason | null;
    invitation: GroupInvitation | null;
    requests: GroupRequest[];
    adults: GroupAdult[];
    children: GroupChild[];
  }
  export interface InvitePreview {
    organizerName: string;
    startsAt: string;
    endsAt: string;
    timeZone: string;
  }
  export interface JoinResponse {
    outingId: string;
    status: MemberStatusValue;
  }
  export interface GuestMe {
    memberId: string;
    displayName: string;
    status: MemberStatusValue;
    role: MemberRoleValue;
  }
  export interface GuestOutingResponse {
    me: GuestMe;
    organizerName: string;
    closedReason: GroupClosedReason | null;
    outing: { name: string; startsAt: string; endsAt: string; timeZone: string } | null;
    adults: GroupAdult[] | null;
    children: GroupChild[] | null;
    manage: GroupResponse | null; // co-organizer only
  }
  ```
  (`guardian: null` = "guardian needed". For guests, `GroupChild.guardian` is always included.)
- Config: `limits.groupMaxAdults`, `limits.groupMaxPending`, `limits.groupMaxChildren` via `intOr`
  with defaults 50/20/30; env validation accepts positive integers for `GROUP_MAX_ADULTS`,
  `GROUP_MAX_PENDING`, `GROUP_MAX_CHILDREN`.

- [ ] **Step 1:** Extend `partial-index.e2e-spec.ts` with two failing tests:
      `allows only one active invitation per outing` (second insert with `revokedAt: null` throws
      P2002; after setting the first's `revokedAt` the insert succeeds) and
      `allows only one approved co-organizer per outing` (second approved co_organizer throws; a
      pending member with role co_organizer does not). Add config spec cases for the three defaults and
      overrides.
- [ ] **Step 2:** Run `pnpm --filter @rallvo/api test:integration -- partial-index` and
      `pnpm --filter @rallvo/api test -- configuration`; expect FAIL.
- [ ] **Step 3:** Edit the schema; hand-write `migration.sql` (enums, tables, FKs, indexes matching
      the schema, plus the two partial indexes; follow `20261223024908_phase_1/migration.sql` style);
      check it with `pnpm --filter @rallvo/database exec prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url postgresql://rallvo:rallvo@localhost:5433/rallvo_shadow --exit-code`
      (create `rallvo_shadow` first with `docker compose exec` / `psql` if missing; exit code 0 = no
      drift); `pnpm db:generate`; add shared exports and config.
- [ ] **Step 4:** Re-run both; expect PASS. Run `pnpm -w typecheck`.

---

### Task 2: Domain functions

**Files:**

- Create: `apps/api/src/group/domain/{display-name,setup-state,same-name,guest-cookie,permissions}.ts`
  and a `.spec.ts` for each.

**Interfaces — Produces:**

- `parseGroupName(raw: unknown): string` — trims, rejects non-strings, empty, more than 40 **code
  points** (`[...s].length`), or any control character (`/[\u0000-\u001F\u007F-\u009F]/`); throws
  `GroupNameError` (a plain class in the same file). Used for display names and child names.
- `setupState(input: { outingStatus: string; endsAt: Date; entitlement: { suspendedAt: Date | null; revokedAt: Date | null } | null }, now: Date): { open: boolean; closedReason: GroupClosedReason | null }` —
  callers 404 canceled outings before calling it. Order: no entitlement → `unpaid`; suspended/revoked → `pass_inactive`; `now >= endsAt` →
  `ended`; else open. (Entitlement `startsAt` ignored — spec.)
- `hasValidPass(e): boolean` — exported from the same file: entitlement exists, not suspended, not
  revoked.
- `nameKey(name: string): string` — lower-cased, NFKC, inner whitespace collapsed, trimmed.
- `guestCookieName(outingId: string): string` → `` `rallvo_guest_${outingId}` ``.
- `type GroupActor = { kind: 'organizer'; organizerId: string } | { kind: 'co_organizer'; memberId: string }`
  (in `dto/group-actor.dto.ts`), and in `permissions.ts`:
  `canRemoveMember(actor: GroupActor, target: { id: string; role: MemberRoleValue }): boolean` —
  organizer: any; co-organizer: only `role === 'guest'` and `target.id !== actor.memberId`.

- [ ] **Step 1:** Write specs: names (`'  Ada  '`→`'Ada'`, `'   '` throws, 40 code points ok, 41
      throws, `'👋🏽'` ok, `'a\u0007b'` throws, `42` throws); setupState (each reason, open with
      `startsAt` in the future, `now === endsAt` → ended); `nameKey('  Aunt   SARA ') === nameKey('aunt sara')`;
      cookie name; `canRemoveMember` table (organizer→co-organizer true; co-organizer→guest true,
      →self false, →other co_organizer false).
- [ ] **Step 2:** Run `pnpm --filter @rallvo/api test -- group/domain`; FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Re-run; PASS.

---

### Task 3: Organizer + co-organizer group API

**Files:**

- Create: `group.module.ts`, `group.controller.ts`, `group.service.ts`, `group-actor.guard.ts`,
  `group-actor.decorator.ts`, `group-exceptions.ts`, `group.constants.ts`,
  `dto/set-co-organizer.dto.ts`, `dto/group-actor.dto.ts`
- Modify: `apps/api/src/app.module.ts` (import `GroupModule`), `apps/api/src/auth/auth.module.ts`
  (export `AuthService` if not already)
- Test: `apps/api/test/group.e2e-spec.ts` (copy the harness pattern from `outings.e2e-spec.ts`:
  fake clock `T0`, `FRONTEND_URL` Origin header on writes, fake payments; create a paid outing by
  inserting an `Entitlement` row directly with Prisma)

**Interfaces:**

- Consumes: Task 1 types/models, Task 2 functions, `AuthService.authenticate(raw)`, `SESSION_COOKIE`,
  `hashToken`, `newToken` (`auth/domain/tokens.ts`).
- Produces (used by Tasks 4–5):
  - `GroupService.lockOuting(tx, outingId): Promise<void>` —
    `` tx.$queryRaw`SELECT id FROM "Outing" WHERE id = ${outingId} FOR UPDATE` ``.
  - `GroupService.loadGroup(outingId: string, actor: GroupActor | null, now: Date): Promise<GroupResponse>`
    — builds the response; `canManage = open && actor !== null`; `canEditChildren = open && actor.kind === 'organizer'`;
    `canSetCoOrganizer` likewise; requests ordered by `requestedAt`, adults by `decidedAt`;
    `sameNameAsOther` via `nameKey` against other pending + approved members.
  - `GroupService.endMembership(tx, member, status: 'removed' | 'left', now)` — sets status,
    `endedAt`, role → `guest`, and the guardian rule (children with this `guardianMemberId` →
    `guardianMemberId: null, guardianConfirmedAt: null`). Task 5 calls it for leave.
  - `GroupActorGuard` puts `req.groupActor: GroupActor` (type `GroupActorRequest` in
    `dto/group-actor.dto.ts`); `@CurrentGroupActor()` decorator.
  - `GuestSessionsService` (`guest-sessions.service.ts`, created here, used by Task 5):
    `resolve(raw: string, outingId: string, now: Date): Promise<{ sessionId: string; member: Member; expired: boolean } | null>`
    — hashes `raw`, loads the session + member, returns null unless `member.outingId === outingId`
    and `now < session.expiresAt + 24 h`; `expired = now >= session.expiresAt`. The guard treats
    `expired` as no actor. `readGuestCookie(req, outingId): string | null` lives beside it.
- Routes (all `@UseGuards(OrganizerAppEnabledGuard, GroupActorGuard)` except `PUT co-organizer`,
  which is `SessionGuard` + own-outing):
  `GET /outings/:id/group`, `POST /outings/:id/invitation` (201, returns `GroupResponse`),
  `DELETE /outings/:id/invitation` (200 `GroupResponse`), `POST /outings/:id/members/:memberId/approve`,
  `POST .../decline`, `POST /outings/:id/requests/decline-all`, `DELETE /outings/:id/members/:memberId`,
  `PUT /outings/:id/co-organizer` body `{ memberId: string | null }`. Every write returns the fresh
  `GroupResponse`.
- Guard behaviour exactly as spec "API" steps 1–3. Organizer-but-not-owner, or no valid actor:
  404 `NotFoundException` when there is no guest cookie for this outing, 403 `not_a_member` when
  there is one that fails a check.
- Every write: `$transaction` → `lockOuting` → re-read outing + entitlement → `setupState` must be
  open else 409 `group_closed` → act. Approve checks the approved count `< groupMaxAdults` else 409
  `group_full`. Rotation: revoke the active invitation (`revokedAt = now`), decline its pending
  members (`decidedAt = endedAt = now`), create a new one with `token = newToken().raw`,
  `expiresAt = outing.endsAt`.
- Exceptions (`group-exceptions.ts`, each `{ message, code }`): `groupClosed()` 409, `groupFull()`
  409, `tooManyRequests()` 429, `notAMember()` 403, `memberNotPending()` 409, `memberNotApproved()`
  409, `inviteUnavailable()` 404, `invalidGuardian()` 400, `childLimit()` 409, `invalidName()` 400
  (message "Use 1 to 40 characters.").

- [ ] **Step 1:** Failing integration tests (one `describe` per route), including:
      unpaid outing → 409 `group_closed` on POST invitation but GET returns `open:false,
closedReason:'unpaid'`; ended outing → GET works read-only (`canManage:false`); another
      organizer → 404; rotate declines pending; decline-all; approve at cap → `group_full`; two
      concurrent approves of one member (`Promise.all`) → one 200, one 409 `member_not_pending`;
      co-organizer (guest cookie) can approve, cannot `PUT co-organizer` (404/403), cannot remove
      themselves or the organizer-only routes; co-organizer cookie of outing A used on outing B → 404;
      demote mid-session → next approve 403; removing a guardian sets their children's guardian to
      null; the co-organizer's `GroupResponse` includes the invitation token (they share the link) and
      has `canEditChildren:false, canSetCoOrganizer:false`.
- [ ] **Step 2:** Run `pnpm --filter @rallvo/api test:integration -- group.e2e`; FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Re-run; PASS. `pnpm --filter @rallvo/api test` and `lint` stay green.

---

### Task 4: Children API

**Files:**

- Create: `children.controller.ts`, `children.service.ts`, `dto/create-child.dto.ts`,
  `dto/update-child.dto.ts`
- Test: `apps/api/test/children.e2e-spec.ts`

**Interfaces:**

- Consumes: `GroupService.lockOuting`, `GroupService.loadGroup`, `setupState`, `parseGroupName`.
- Produces: `POST /outings/:id/children` (201), `PATCH /outings/:id/children/:childId`,
  `DELETE /outings/:id/children/:childId`, all `SessionGuard` + own-outing (404 otherwise), all
  returning `GroupResponse`.
- DTOs: create `{ name: string; ageRange?: AgeRangeValue | null; guardianMemberId: string | null; guardianConfirmed: true }`;
  update: all optional, but if `guardianMemberId` is present `guardianConfirmed: true` is required
  (else 400 `guardian_confirmation_required`, message "Confirm that the guardian agreed.").
  `guardianConfirmed !== true` on create → same 400.
- Rules: guardian null or an approved member of this outing, else 400 `invalid_guardian`; count
  `< groupMaxChildren` else 409 `child_limit`; `guardianConfirmedAt = now` when a guardian is set or
  re-confirmed; delete is a hard delete.

- [ ] **Step 1:** Failing tests: add/edit/delete happy path; co-organizer cookie → 404; guardian from
      another outing → 400; pending member as guardian → 400; missing confirmation → 400; cap →
      `child_limit`; two parallel adds at cap-1 → exactly one succeeds; closed outing → 409
      `group_closed`; re-picking a guardian for a "guardian needed" child sets `guardianConfirmedAt`.
- [ ] **Step 2:** Run; FAIL. **Step 3:** Implement. **Step 4:** Run; PASS.

---

### Task 5: Invitations and guest API

**Files:**

- Create: `invitations.controller.ts`, `guest.controller.ts`, `guest-access.service.ts`,
  `dto/preview.dto.ts`, `dto/join.dto.ts`
- Modify: `group.constants.ts` (`JOIN_THROTTLE = { ip: { limit: 10, ttl: 15 * 60 * 1000 }, email: { limit: 10, ttl: 15 * 60 * 1000 } }`,
  `PREVIEW_THROTTLE` the same with `limit: 30`; both throttlers are overridden because the global
  `email` throttler falls back to the IP with a limit of 5)
- Test: `apps/api/test/guest.e2e-spec.ts`

**Interfaces:**

- Consumes: Tasks 2–3.
- Produces:
  - `POST /invitations/preview` `{ token }` → `InvitePreview` (`@UseGuards(OrganizerAppEnabledGuard, ThrottlerGuard)`,
    `@Throttle(PREVIEW_THROTTLE)`). 404 `invite_unavailable` unless the invitation exists, is not
    revoked, `expiresAt > now`, and setup is open. If the request carries this outing's guest cookie
    resolving (not expired) to a pending or approved member, the body also has
    `existing: { outingId }` (`InvitePreview.existing?: { outingId: string }` — add to the shared type).
  - `POST /invitations/join` `{ token, displayName }` → `JoinResponse`,
    `@UseGuards(OrganizerAppEnabledGuard, ThrottlerGuard)` + `@Throttle(JOIN_THROTTLE)`.
    In one locked transaction: re-validate the invitation; if the request carries
    `rallvo_guest_<outingId>` resolving to a pending or approved member → return it (no new row);
    else pending count `< groupMaxPending` (429 `too_many_requests`) and approved count
    `< groupMaxAdults` (409 `group_full`); create Member + GuestSession (`expiresAt = outing.endsAt`);
    set the cookie (Max-Age `endsAt − now + 24 h`).
  - `GET /guest/outings/:id` → `GuestOutingResponse` exactly as the spec's table (no cookie or no
    live session → 404 `not_a_member`; declined/removed → `me` with that status, everything else
    null).
  - `POST /guest/outings/:id/leave` → 204; pending or approved → `left` via
    `GroupService.endMembership(..., 'left')` (pending: just status + `endedAt`); delete this
    session; `res.clearCookie(guestCookieName(id), same options)`.
  - Guest routes use `GuestSessionsService.resolve` from Task 3. `GET` with an `expired` session →
    `me` + `closedReason:'ended'`, everything else null.

- [ ] **Step 1:** Failing tests: preview body keys are exactly
      `['endsAt','organizerName','startsAt','timeZone']` (no outing name); preview of revoked, expired,
      unpaid → 404; join creates pending + sets `rallvo_guest_<id>` cookie (httpOnly); a second device
      (no cookie) with the same token gets its own pending member and **cannot** read the first's
      group; pending GET has `outing: null, adults: null, children: null`; approved GET has the lists;
      declined/removed GET returns status with lists null and group writes → 403; leave clears cookie
      and the next GET → 404; join with an existing pending cookie returns the same `memberId`; join
      with the organizer's session cookie present still creates a pending member; a join started
      concurrently with a rotate ends either declined or `invite_unavailable` (never pending on a
      revoked invitation); pending cap → 429; the 11th join from one IP in 15 min → 429 (use a fresh
      app so counters start at 0); cookie `Max-Age` equals seconds to `endsAt` + 86 400; after `endsAt`
      (advance the fake clock) GET returns `closedReason:'ended'` with lists null and group writes 403,
      and 25 h after `endsAt` GET is 404; preview with a pending cookie returns `existing.outingId`;
      `displayName: "   "` → 400 `invalid_name`; log lines never contain the display name (spy on the
      Nest logger).
- [ ] **Step 2:** Run; FAIL. **Step 3:** Implement. **Step 4:** Run; PASS.

---

### Task 6: Organizer Group section (web)

**Files:**

- Create: `apps/web/components/organizer/group/*` (see File structure), `apps/web/lib/group-api.ts`,
  `apps/web/lib/use-polling.ts`, `apps/web/lib/relative-time.ts` (+ tests)
- Modify: `apps/web/lib/outing-errors.ts` (+ test), `apps/web/app/(organizer)/outings/[id]/page.tsx`,
  `apps/web/app/(organizer)/outings/[id]/checkout/success/page.tsx` (+ test)

**Interfaces:**

- Consumes: shared types (Task 1), routes (Tasks 3–4).
- Produces (Task 7 reuses these with plain `apiFetch`, so **no component below `GroupSection` may
  import `useAuthedApi` or `useApiData`**):
  - `type ApiCall = <T>(path: string, init?: RequestInit) => Promise<T>` in `lib/group-api.ts`.
  - `<InviteLinkCard outingId group call onChanged />`, `<RequestsList outingId group call onChanged />`,
    `<AdultsList outingId group call onChanged youLabel />` — props
    `{ outingId: string; group: GroupResponse; call: ApiCall; onChanged: (g: GroupResponse) => void; youLabel?: string }`
    (`youLabel` defaults to "You (organizer)"; the guest view passes the organizer's name).
    `<ChildrenSection outingId group call onChanged />` same props.
  - `<InlineConfirm question confirmLabel cancelLabel pending onConfirm onCancel />` —
    `{ question: string; confirmLabel: string; cancelLabel: string; pending: boolean; onConfirm: () => void; onCancel: () => void }`.
  - `<GroupSection outingId={string} />` loads with `useAuthedApi()` and passes it as `call`; mounted between `<PayCard>`/`<DeleteDraft>` and
    Payment history, wrapped in `<section id="group" aria-labelledby="group-title">` with an `h2`
    "Group". `usePolling(fn: () => void, intervalMs: number)` — calls `fn` every interval only while
    `document.visibilityState === 'visible'`, and once on becoming visible. `formatAsked(iso, now)` →
    "asked just now" (< 1 min), "asked N min ago", "asked N h ago".
- Behaviour and copy: spec "Organizer: outing page" items 1–4, verbatim. Share button only when
  `typeof navigator.share === 'function'`; Copy uses `navigator.clipboard.writeText` and shows
  "Link copied" (`role="status"`) for 3 s. The link is `` `${window.location.origin}/join#${token}` ``.
  Inline confirms follow `delete-draft.tsx` (focus management, Escape to cancel); put the shared
  pattern in `inline-confirm.tsx`. Unpaid / pass_inactive / ended copy from the spec. Errors map
  through `outing-errors.ts` (codes from Task 3, plus `guardian_confirmation_required`).
  Polls `GET /outings/:id/group` every 10 000 ms. The success page's "Go to my outing" →
  `/outings/${id}#group`.
- Child form: Name (`TextInput`, code-point check, see Global Constraints), Age range (`SelectInput`, first option "Not given"
  = null, then `AGE_RANGES`), Guardian (`SelectInput`: "You" then approved adults). Required
  checkbox, label exactly: organizer chosen → "I'm this child's guardian or have their guardian's
  agreement"; member chosen → "<name> agreed to add this child". Save disabled until the name and
  the checkbox are filled.

- [ ] **Step 1:** Failing component tests (Testing Library, mock `apiFetch` like existing tests):
      unpaid line; Create invite link → shows the URL with `#`; Share hidden without `navigator.share`;
      Copy → "Link copied"; Make a new link confirm copy; request row shows "asked 2 min ago" and the
      same-name hint; Approve calls the right path; Decline all only with ≥ 2 requests; adults list
      "You (organizer)" first, "Co-organizer" tag, Make/Remove co-organizer only when
      `canSetCoOrganizer`; children explanation panel text verbatim before the first child; "Choose a
      guardian" for `guardian: null`; checkbox copy for both guardian kinds; ended → no buttons;
      `usePolling` skips while hidden (fake timers); success page link has `#group`.
- [ ] **Step 2:** Run `pnpm --filter @rallvo/web test -- group`; FAIL. **Step 3:** Implement.
      **Step 4:** PASS; `pnpm --filter @rallvo/web lint` and `pnpm --filter @rallvo/web typecheck`.

---

### Task 7: Guest pages (web)

**Files:**

- Create: `apps/web/app/(guest)/layout.tsx`, `app/(guest)/join/page.tsx`,
  `app/(guest)/g/[outingId]/page.tsx`, `apps/web/components/guest/{join-form,guest-status,guest-group}.tsx`
  (+ tests)
- Modify: none of the organizer files except reusing components from `components/organizer/group/`
  for the co-organizer view.

**Interfaces:**

- Consumes: Task 6 components (`InviteLinkCard`, `RequestsList`, `AdultsList` with props driven by
  `GroupResponse` flags, and an `onChanged`/API-base prop so they call the same
  `/outings/:id/...` routes, which accept the guest cookie via `GroupActorGuard`), Task 5 routes.
- Layout: same flag and host gating as `app/(organizer)/layout.tsx` (extract the shared check into
  `apps/web/lib/organizer-gate.tsx` rather than copying it), `SiteNav tone="home"` without organizer
  links, `SiteFooter tone="home" photoCredit={false}`, `<main className="mx-auto w-full max-w-[640px]">`.
  `export const metadata = { title: 'Rallvo' }` on both pages (and no `generateMetadata`).
- `/join`: reads `window.location.hash.slice(1)`; empty → the "isn't working" message. Calls
  preview; `existing` → `router.replace('/g/' + existing.outingId)`; 429 → "Too many tries from this
  network. Wait a few minutes and try again."; otherwise shows spec copy; on join success `router.replace('/g/' + outingId)` (drops the
  fragment). Uses plain `apiFetch`, never `useAuthedApi`.
- `/g/[outingId]`: polls GET every 5 000 ms while pending, every 10 000 ms otherwise; renders the
  spec's states verbatim; Leave / Cancel request use `inline-confirm`; after leave shows the
  "not in this group on this device" message.

- [ ] **Step 1:** Failing tests: `/join` without hash → message; preview never renders an outing
      name (the mocked response has none, and the component has no field for it); join posts the
      trimmed name and replaces the route; each status in `/g` renders its spec copy; approved renders
      adults + children + "Coordination opens at the start time." before the start; co-organizer
      renders the management sections without Children editing; `closedReason:'ended'` → "This outing
      has ended."; 404 `not_a_member` → the "not in this group on this device" message.
      Also: preview with `existing` redirects; 429 copy.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS + lint + typecheck.

---

### Task 8: End-to-end, design doc rows, full checks

**Files:**

- Create: `apps/web/e2e/group-onboarding.spec.ts` (reuse `organizer-helpers.ts` and `mailpit.ts`
  for sign-in and the fake payment from `organizer-payment.spec.ts`)
- Modify: `docs/DESIGN.md` §9: add row "Phase 2a: Group section, invite, requests, adults,
  children, guest join and group pages | Built 2026-12-25, founder review pending | after-screenshots
  in the PR".

- [ ] **Step 1:** Write the spec: organizer signs in, creates + pays (fake) → Group section → Create
      invite link → read the URL from the field; a second `browser.newContext()` opens it, asks as
      "Sam" → waiting screen; organizer page shows Sam within 15 s → Approve; guest page shows the
      group; organizer adds child "Mia" (age 6–8, guardian Sam, checkbox) → guest sees "Mia"; organizer
      removes Sam → guest sees "You're no longer in this group." and Mia shows "Choose a guardian" on
      the organizer page. Run axe (as `organizer-checks.spec.ts` does) on `/join`, the waiting screen,
      the approved guest page and the organizer Group section, mobile and desktop projects.
- [ ] **Step 2:** Run in the second worktree as the controller directs:
      `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301 pnpm exec playwright test group-onboarding` from
      `apps/web`. PASS.
- [ ] **Step 3:** Full check: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm --filter @rallvo/api test:integration && pnpm build`. All green.
