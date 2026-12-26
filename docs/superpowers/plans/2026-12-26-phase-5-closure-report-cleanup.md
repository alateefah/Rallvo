# Phase 5: closure, report and cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close outings (manual end and at the purchased end), give the original organizer a 24-hour report with a PDF, then delete the group's identifiable data; plus the founder's calmer status wording.

**Architecture:** New `closure` API module (domain functions `closeOuting`, `purgeOuting`, report state and selection, a 60 s sweep timer) and a `reports` module (JSON + on-demand pdfkit PDF + feedback), reusing the outing lock, `setupState`, push dispatch and the email provider. Web: organizer outing page sections, a report page, a closing banner, a guest "ended" state, disclosure copy and a wording change in `lib/coordination.ts`.

**Tech Stack:** NestJS 11, Prisma 6 / Postgres 17, Next.js 15 / React 19 / Tailwind, Jest, Supertest, Playwright + axe, pdfkit (new, API only).

**Spec:** `docs/superpowers/specs/2026-12-26-phase-5-closure-report-cleanup-design.md`

## Global Constraints

- `REPORT_WINDOW_HOURS = 24`, `CLOSING_WARNING_MINUTES = 15`, `CLOSING_BANNER_MINUTES = 30`, `FEEDBACK_COMMENT_MAX = 500`, `FEEDBACK_COMMENT_RETENTION_DAYS = 30` in `@rallvo/shared`.
- `closedAt = endedAt ?? endsAt`; set once, under `lockOuting`, by `closeOuting` (returns `boolean`). The report window is `[closedAt, closedAt + 24 h)`.
- Every closure/purge/warn unit of work is its own transaction with `lockOuting` + a re-check under the lock. No global advisory lock.
- Report routes: organizer `SessionGuard` + `getOwned` only (never `GroupActorGuard`/`ParticipantGuard`). Other organizer → 404. Report read under `shareLockOuting` with the state checked inside the transaction.
- Push payloads and logs carry no names, notes, places or outing names. The closing push body is exactly "Your Rallvo outing closes in 15 minutes."
- Every push send checks the outing is open (not `completed`, `closedAt` null, `now < endsAt`) right before sending. Receipts skip the write once `closedAt` is set.
- Purge keeps `Outing`, `Payment`, `Refund`, `Entitlement`, `ProcessedWebhookEvent`; renames the outing to "Outing on {d MMM}" (start date, outing time zone), clears `destination`/`venueContact`, clears `OrganizerFeedback.outingRef`; verification count > 0 → error log `outing.purge_incomplete`, `purgedAt` stays null.
- The Phase 4 after-end alert close (`allowEnded`, web `canCloseAlerts` for ended) is removed.
- Copy never uses safe, tracked, guaranteed, found, monitor; participants see "closes", not "expires". Report footer text verbatim from the spec.
- NestJS: no types in service/controller files (dto/ and domain/). Large constants (email copy, PDF strings) in their own files.
- pnpm only. Tests first (TDD). UI changes never remove information except the "Out of date" label the founder asked to remove.
- `OUTING_CLOSURE_ENABLED` (default on; off under Jest) in config and both `.env.example` files.

## Review Focus

1. A request in flight while closure commits (a report write, an alert raise, a push dispatch) must not succeed or send after closure → writes already lock the outing and re-check `setupState`; pushes re-check per send. Test: dispatch started, outing closed mid-batch, remaining sends skipped (Task 2).
2. Two API instances running the sweep, or the sweep racing a manual end → one closure, one email, one warning push. Test: `closeOuting` called twice returns true then false; warn claim twice sends once (Tasks 2, 3).
3. Deploy day: paid outings that ended long ago → closed with `closedAt = endsAt`, no email, purged by the next ticks. Test (Task 3).
4. A guest or co-organizer cookie, or another organizer, on every report route → 404/401, never data. Test (Task 5).
5. Purge partially failing → retried, never marks purged; never touches billing rows; second run is a no-op. Test (Task 4).

---

### Task 1: Shared types, schema, config and lifecycle rules

**Files:**

- Modify: `packages/shared/src/index.ts`, `packages/database/prisma/schema.prisma`
- Create: `packages/database/prisma/migrations/20261227100000_phase_5_closure/migration.sql`
- Modify: `apps/api/src/config/env.validation.ts`, `configuration.ts` (+ specs), `apps/api/src/outings/domain/compute-outing-status.ts` (+ spec), `apps/api/src/group/domain/setup-state.ts` (+ spec)
- Create: `apps/api/src/closure/domain/report-state.ts` (+ spec)

**Interfaces — Produces:**

- Shared constants above; `ReportState = 'none' | 'pending' | 'available' | 'deleted'`; `OutingResponse` gains `endedAt: string | null`, `closedAt: string | null`, `reportState: ReportState`, `reportAvailableUntil: string | null`; `OutingReport` (header, participants, children, totals, timeline entries `{ at, late, by, child, action, detail, outcome }`, `availableUntil`); `FeedbackRating = 'went_well' | 'mixed' | 'did_not_work'`; `CreateFeedbackBody`; `PushPayload` kind `'closing'`.
- Schema per spec "Data model"; `OrganizerFeedback` with `outingRef String?`, unique (organizerId, outingRef); indexes (`closedAt`, `purgedAt`), (`endsAt`, `closedAt`).
- `reportState(outing: { status; closedAt; purgedAt; hasEntitlement }, now): ReportState`; `reportAvailableUntil(closedAt)`.
- `setupState` returns closed `ended` when `status === 'completed'` or `closedAt` set; `computeOutingStatus` unchanged for `completed` (stored), still derives `expired`.
- Config `closure.enabled` from `OUTING_CLOSURE_ENABLED` (default true; false when `NODE_ENV=test`, like contact cleanup).

**Amendments (plan review, binding):**

- `OutingResponse` also gains `reportDeletedAt: string | null` (= `purgedAt`). Build all new fields in the real mapper `toOutingResponse` (outings `domain/`) and update its fixtures (API and web).
- `setupState` input gains `status` and `closedAt`; check closure **first** (`status === 'completed'` or `closedAt` set → closed `ended`), then unpaid / pass_inactive / time. Update all callers (grep `setupState(`; about 7) and their tests.
- Migrations: apply with `DATABASE_URL=<url> pnpm --filter @rallvo/database migrate:deploy` (dev and test URLs). `OUTING_CLOSURE_ENABLED` goes in `apps/api/.env.example` (the only one listing `CONTACT_CLEANUP_ENABLED`).

- [ ] **Step 1: Failing tests**: report-state table (each row of the spec table, boundary at exactly +24 h is `deleted`-eligible i.e. not `available`); setupState with `completed` before `endsAt` → closed `ended`; with `closedAt` set → closed; env validation default/explicit values.
- [ ] **Step 2–4:** FAIL → implement → PASS; migration applied to dev and test DBs (`pnpm db:migrate` against 5433 dev and test URLs); `pnpm db:generate`; web/API fixtures compile (`OutingResponse` new fields filled in `outings.service` mapping and web test fixtures).

### Task 2: Closure core, manual end, push and receipt guards

**Files:**

- Create: `apps/api/src/closure/closure.module.ts`, `closure.service.ts`, `domain/close-outing.ts` (+ spec), `dto/…` as needed, `apps/api/test/closure.e2e-spec.ts`
- Modify: `apps/api/src/outings/outings.controller.ts`/`outings.service.ts` (POST `/v1/outings/:id/end`), `outing-exceptions` (`outing_not_active`), `coordination-push.service.ts`, `notifications.service.ts` (test send), `push-receipts.service.ts`, `coordination.service.ts` + `alerts.service.ts` (remove `allowEnded`), `write-result.dto.ts`
- Modify (web, small): `apps/web/components/coordination/coordination-dashboard.tsx`, `coordination-context.ts`, `alert-card.tsx` (+ tests): remove `canCloseAlerts`; close rows only when `canAct`.

**Interfaces — Produces:** `ClosureService.closeOuting(tx, outingId, now): Promise<boolean>` (spec steps 1–5), `ClosureService.endNow(organizerId, outingId): Promise<OutingResponse>`; `ClosureService.afterClose(outingId)` sends the email (Task 3 provides the template; until then a no-op hook). `isOutingOpen(outing, now)` domain helper used by every push send.

**Amendments (plan review, binding):**

- **No change to `OutingsController`/`OutingsModule`** (it would make a module cycle Outings → Closure → Group → Outings). `POST /v1/outings/:id/end` lives in a new `ClosureController` in `ClosureModule`, with the same guards as organizer outing routes (`OrganizerAppEnabledGuard` + `SessionGuard`). `ClosureModule` imports `GroupModule` (for `lockOuting`) and `CoordinationModule`; export `CoordinationPushService` from `CoordinationModule`.
- End is allowed only when the outing is active **and** `setupState` is open (paid, valid pass, started, before `endsAt`); otherwise 409 `outing_not_active` (a suspended/revoked pass can't be ended early; it closes at `endsAt`).
- `OutingsService.update` (PATCH): take the outing lock (`SELECT ... FROM "Outing" WHERE id = $1 FOR UPDATE`, after the existing organizer lock) and re-check the lifecycle under it (closed or purged → `fieldLocked`/`datesLocked` as today for completed/expired). Test: a PATCH after closure and after purge is refused, and can't restore `destination`.
- Update the existing tests this breaks: `apps/api/test/alerts.e2e-spec.ts` (~line 139, organizer closes an alert after the end) → expect 409 `group_closed`, and add that closure records it `unresolved`; the `canCloseAlerts` tests in `alert-card.test.tsx` and `coordination-dashboard.test.tsx`.
- Extra tests: invite link after closure → `invite_unavailable`; an ended guest gets the guest read with `closedReason: 'ended'` and empty lists, and 403 on coordination routes (pin both); a warning claim racing a manual end sends nothing after the close (per-send open check).
- Closure transactions use an explicit `timeout` (30 s).

- [ ] **Step 1: Failing tests**:
  - integration: end → 200, status completed, endedAt/closedAt set; replay → 200; not active (scheduled before start, unpaid) → 409 `outing_not_active`; other organizer → 404.
  - closure effects: invitation revoked; guest session `expiresAt = at` and a guest read returns `closedReason: 'ended'` with empty lists; a guest write → 409/401; pending member declined; open alert and open question → `unresolved`, closedBy null/false, `closedAt = at`; `closeOuting` twice → true then false.
  - alert close after the end → 409 `group_closed` (was allowed in Phase 4).
  - push: a dispatch whose outing closes mid-batch skips the remaining sends (fake provider + closing between sends); notification test send refused after close; receipt after close leaves `deviceAt` null.
  - web: ended board shows no close rows.
- [ ] **Step 2–4:** FAIL → implement → PASS; api unit + integration, web tests, lint, typecheck.

### Task 3: Closure sweep, warning push, report-ready email

**Files:**

- Create: `apps/api/src/closure/outing-closure.timer.ts` (+ spec), `domain/select-due.ts` (+ spec), `closure.constants.ts`, `closure-email.ts` (email copy constants)
- Modify: `apps/api/src/coordination/coordination-push.service.ts` (or notifications) for the `closing` push, `apps/web/public/sw.js` + `lib/sw.test.ts` (kind `closing`: tag `rallvo-closing`, the fixed body, opens the payload url), `.env.example` files

**Interfaces — Consumes:** Task 2 `closeOuting`, `afterClose`. **Produces:** `OutingClosureTimer.tick()`; `PurgeRunner` call site (Task 4 fills `purgeOuting`; until then the purge step is a no-op behind an interface).

**Amendments (plan review, binding):**

- Push kind: extend `NotifyKind` in `apps/api/src/coordination/dto/push-kind.dto.ts` with `'closing'` (there is no shared `PushPayload`). The API sends `{kind:'closing', url}`; the body text lives in `sw.js` (exact "Your Rallvo outing closes in 15 minutes."), so the API test checks the payload and the sw test checks the body.
- Recipients = the same set as a question push: approved members with notifications ready (`notifyStatus` ready, a current subscription), plus the organizer if ready.

- [ ] **Step 1: Failing tests**:
  - selection (pure): warn window `[endsAt-15m, endsAt)`, not warned, open, paid; close: entitlement, closedAt null, `endsAt ≤ now`; purge: `closedAt + 24h ≤ now`, purgedAt null; limits 50/20; oldest first.
  - timer (integration, CLOCK injected): warn claims once across two ticks / two concurrent ticks; push body exact, no names; outing < 15 min long never warned; close stamps `closedAt = endsAt` even when the tick is late; email sent once for a fresh closure, not sent for an outing that ended > 24 h ago (deploy-day case, Review Focus 3); an outing failing to close doesn't stop the others; disabled by config → no timers.
  - email copy: subject/body exact, contains no outing name, links to My outings.
  - sw.js: `closing` shows the body and opens the url.
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 4: Purge and its verification

**Files:**

- Create: `apps/api/src/closure/domain/purge-plan.ts` (+ spec: table order), `apps/api/src/closure/purge.service.ts`, `apps/api/test/purge.e2e-spec.ts`
- Modify: timer purge step, feedback-comment clearing in the tick

**Interfaces — Produces:** `PurgeService.purgeOuting(outingId, now, { early }): Promise<'purged' | 'not_due' | 'already'>`; `neutralOutingName(startsAt, timeZone)` → "Outing on 27 Dec".

**Amendments (plan review, binding):**

- Delete order respects foreign keys: deliveries, recipients, responses, alerts; reminders, replies, questions; reports; taps; push subscriptions; guest sessions; children; **members before invitations** (`Member.invitationId` has no cascade); invitations.
- Purge transaction `timeout` 120 s.

- [ ] **Step 1: Failing tests**: a closed outing with every kind of row (members, sessions, invitation, children, reports, taps, questions/replies/reminders, alerts/responses/recipients/deliveries, push subscriptions for organizer and members) → all deleted; Payment/Refund/Entitlement/ProcessedWebhookEvent untouched; name → "Outing on {d MMM}", destination/venueContact null; `purgedAt` set; second run → `already`, no change; not closed → `not_due`; window not over and not early → `not_due`; early → purged + `reportDeletedEarly`; verification guard: simulated leftover (e.g. a row inserted by a spy after deletes) → `purgedAt` null + error log; feedback `outingRef` cleared, rating kept; comments older than 30 days cleared by the tick.
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 5: Report API, PDF and feedback

**Files:**

- Create: `apps/api/src/reports/reports.module.ts`, `reports.controller.ts`, `reports.service.ts`, `domain/build-report.ts` (+ spec), `domain/report-copy.ts`, `pdf/render-report-pdf.ts` (+ spec), `dto/create-feedback.dto.ts`, `apps/api/assets/fonts/HankenGrotesk-*.ttf` + `OFL.txt`, `apps/api/test/reports.e2e-spec.ts`
- Modify: `apps/api/package.json` (pdfkit, @types/pdfkit), Nest asset copy config so the font ships in `dist` (check `nest-cli.json` assets), the API Dockerfile if it copies only `dist`

**Interfaces — Produces:** routes per spec "API summary"; `buildReport(snapshot, timeZone): OutingReport`; `renderReportPdf(report): Promise<Buffer>`.

**Amendments (plan review, binding):**

- Routes live in `ReportsModule` with `OrganizerAppEnabledGuard` + `SessionGuard`. Log `feedback.submitted` with the rating only, and `report.viewed` / `report.downloaded` / `report.deleted` with the outing id only.
- **Font**: use static Hanken Grotesk Regular and Bold from the `@fontsource/hanken-grotesk` package (OFL; WOFF files, which fontkit reads), resolved with `require.resolve` at runtime, so they ship via `node_modules` in the Docker image (no asset copy). Add `fontkit` as a direct dependency (pnpm strictness) and `pdfkit`, `@types/pdfkit`. Extend the existing `RUN node -e` check in `apps/api/Dockerfile` to resolve both font files and `require('pdfkit')`.
- **Missing glyphs**: a pure `fitToFont(text, font): string` helper (uses fontkit's `hasGlyphForCodePoint`) replaces unsupported characters with "?" before drawing; unit-test the helper (pdfkit itself draws boxes, never throws, and its text is compressed, so don't assert "?" in the PDF bytes). Add an early test that pdfkit loads under Jest (CommonJS build, Node 26).
- PDF test: a report long enough for 3+ pages repeats the disclosure footer on every page (count pages via pdfkit's `bufferedPageRange` in the renderer, or `doc.on('pageAdded')`, and assert the footer was drawn per page in a renderer spy).

- [ ] **Step 1: Failing tests**:
  - `buildReport`: timeline oldest first by tapped time (receivedAt fallback), every entry type, "Sent late", end-closes read "Recorded as unresolved when the outing closed", "(left)", totals, ended-early header, footer text verbatim.
  - PDF: buffer starts with `%PDF`, non-empty, renders a name with a glyph outside the font as "?" without throwing.
  - integration: organizer 200 JSON and PDF in window (`Content-Type`, `Content-Disposition` filename `rallvo-report.pdf`, `Cache-Control: no-store`); before closure 404; after purge 404; other organizer 404; co-organizer cookie and guest cookie on all four routes → 401/404, no data (Review Focus 4); DELETE → 204 then 204, data gone; feedback POST validates rating/comment ≤ 500, replaces on second post, 404 outside window; a report read racing a purge returns either the full report or 404 (lock).
- [ ] **Step 2–4:** FAIL → implement → PASS; confirm `pnpm --filter @rallvo/api build` output contains the font (do not run root `pnpm build` while the 3100 dev server runs; the controller stops it if needed).

### Task 6: Web — end, report page, banner, guest ended state, disclosure

**Files:**

- Create: `apps/web/app/(organizer)/outings/[id]/report/page.tsx` (+ test), `apps/web/components/organizer/report/*` (report view, feedback form, delete row; + tests), `apps/web/components/coordination/closing-banner.tsx` (+ test), `apps/web/lib/report-api.ts` (+ test)
- Modify: organizer outing page (End outing row in Outing details while active; Report section), `lib/outing-state.ts`, guest page/guest-group (ended message), join page + add-child form copy, Privacy page paragraph, dashboard (banner)

**Interfaces — Consumes:** Task 1 types, Task 5 routes.

**Amendments (plan review, binding):**

- Organizer outing page: `completed` and `expired` (closed) both show the read-only board until purge; after purge (`reportDeletedAt` set) hide the group section and the dashboard and show "Report deleted on {date}". The PayCard/details "You can still change the name, destination and venue contact" line must not show for closed outings (the API refuses edits).
- The closing banner is hidden once the outing is `completed` or closed.
- "Report deleted on …" uses `reportDeletedAt`.

- [ ] **Step 1: Failing tests**: End row opens in place with the spec text, posts, page shows ended; Report section per state (`available`: link + window line; `deleted`: "Report deleted on …"; none otherwise); report page renders header, totals, timeline, footer text, Download PDF link (href to the API path), Delete row text, feedback choices and comment limit, thanks message; closing banner visible only in the last 30 minutes with the spec copy and outing time zone; guest page shows "This outing has ended. The group is closed." when the read returns `closedReason: 'ended'`; join and add-child disclosure copy; BANNED_COPY over new strings.
- [ ] **Step 2–4:** FAIL → implement → PASS; web test, lint, typecheck.

### Task 7: Calmer status wording (founder request)

**Files:**

- Modify: `apps/web/lib/coordination.ts` (+ test), `apps/web/lib/whereabouts.ts` if its stale helpers become unused, `coordination-dashboard.tsx` (remove the note), demo `children-card.tsx` (+ test), `landing/audience-split.tsx`, `landing/how-it-works.tsx` (+ tests/e2e landing text checks), badge tone styles

**Amendments (plan review, binding):** full list of sites and the exact wording.

- Sites: `lib/coordination.ts` (`badgeText`, `pillStatus`, `lastSeenLine`, tone), `components/coordination/child-panel.tsx` (screen-reader text, the hint "It goes out of date after 15 minutes." → removed, dashed amber "stale" styling → neutral), `coordination-dashboard.tsx` (note removed), `lib/demo/engine.ts`, `lib/demo/scenarios.ts`, `components/demo/children-card.tsx`, `components/landing/outing-card.tsx`, `audience-split.tsx`, `how-it-works.tsx`, and their tests plus `e2e/demo.spec.ts` / landing e2e text checks.
- Wording: past state badge/line = "{who} was with them · {ago}" (with_me; "You were with them · {ago}"), "{who} saw them · {ago}" (either sighting); when no statement is known, just "{ago}". Pill short status for the past state: "{ago}" (e.g. "40 min ago"). Demo/landing captions that say "out of date" are reworded to say the time ("40 min ago") without the label. A new helper `pastText(child, viewerId, now)` builds it (the old stale branch only knew the time).
- A test greps the rendered UI copy (web `components/`, `lib/` strings) for "out of date" (case-insensitive) and finds none.

- [ ] **Step 1: Failing tests**: past state text "Sam was with them · 40 min ago", "You were with them · 40 min ago", "Sam saw them · 40 min ago" (can_see and saw_earlier); fresh texts unchanged; tone neutral for the past state; alert last-seen line has no " · Out of date"; the 15-minute note absent from dashboard and demo; landing copy exact; no "out of date" string left in web UI copy (grep test or BANNED-style test).
- [ ] **Step 2–4:** FAIL → implement → PASS.

### Task 8: Docs, e2e and full run

**Files:**

- Create: `docs/data-retention.md`, `docs/incident-handoff.md`, `apps/web/e2e/closure.spec.ts`
- Modify: `docs/DESIGN.md` §9 (Phase 5 row), existing e2e specs that assert the "Out of date" note or guest after-end views

- [ ] **Step 1:** Playwright (mobile only; reuse one organizer sign-in per the budget comments): organizer + guest on a paid active outing; organizer ends the outing early → guest page shows "This outing has ended."; organizer opens the report: totals, an unresolved-at-end alert line, footer; PDF download succeeds (`download` event, filename `rallvo-report.pdf`); feedback answered; Delete report now → "Report deleted on …". axe on the report page at 390 px.
- [ ] **Step 2:** Full Playwright with `PLAYWRIGHT_PORT=3300 PLAYWRIGHT_API_PORT=3301` (controller stops dev servers first) → PASS.
- [ ] **Step 3:** Docs per spec "Retention document"; DESIGN.md row.
