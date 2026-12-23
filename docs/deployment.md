# Deployment and environments

How Rallvo is meant to be deployed. **Nothing here is provisioned yet.** Each external step needs the
founder's approval before anyone performs it. The release procedure itself is kept outside the repo, in
`repos/backlog/rallvo/RELEASE_PROCESS.md`.

## Who deploys what

| Part       | Host               | Deploys when                                                                      |
| ---------- | ------------------ | --------------------------------------------------------------------------------- |
| `apps/web` | Vercel             | A push to `staging` or `main` that changes the web app or a package it depends on |
| `apps/api` | AWS (container)    | A push to `staging` or `main` that changes the API or a package it depends on     |
| Database   | AWS RDS PostgreSQL | Migrations run as a step of the API deploy, never from a laptop                   |

**Why the API is not on Vercel.** Vercel can run a NestJS app as serverless functions. Rallvo still
keeps the API on AWS because it needs private network access to the database, and later long-lived
connections (real-time updates) and Stripe webhooks with predictable latency. A container
(ECS Fargate or App Runner) also runs Node 26 today. AWS Lambda's `nodejs26.x` runtime is still in preview,
so Lambda is not used.

### Only deploy what changed

- **Web (Vercel):** in the Vercel project, turn on _Settings → Git → Skip deployments when there are no
  changes to the root directory or its dependencies_. Vercel then skips the web build when a commit only
  touches `apps/api`. Vercel works out the dependencies from the pnpm workspace, so a change in
  `packages/shared` still deploys the web app. An API-only change never triggers a web deployment.
- **API (AWS):** the future deploy workflow must use path filters, so a web-only change never builds or
  deploys the API. It should trigger on: `apps/api/**`, `packages/database/**`, `packages/shared/**`,
  `pnpm-lock.yaml`, `package.json`, `.nvmrc`, `.npmrc`, `apps/api/Dockerfile`. A manual
  `workflow_dispatch` covers re-deploys. This keeps AWS build minutes, image storage and deploy churn
  down to real changes.
- **CI checks** follow the same rule. Lint, typecheck, unit tests and build always run, because they are
  cheap. Playwright, the Prisma migration check and the API image build only run when their area changed.

## Environments

|                 | Local                         | Staging                               | Production                              |
| --------------- | ----------------------------- | ------------------------------------- | --------------------------------------- |
| Web URL         | http://localhost:3000         | https://staging.rallvo.com            | https://rallvo.com                      |
| API URL         | http://localhost:3001         | e.g. https://api.staging.rallvo.com   | e.g. https://api.rallvo.com             |
| Git branch      | any                           | `staging`                             | `main`                                  |
| Database        | Docker Compose (`pnpm db:up`) | Its own RDS instance, own credentials | Its own RDS instance, own credentials   |
| Stripe          | Test mode                     | Test mode                             | Live mode, only after explicit approval |
| Data            | Fictional                     | Fictional test users and data only    | Real                                    |
| Search indexing | Off                           | Off (`noindex`, robots disallow)      | On                                      |
| Access          | Developer                     | Restricted (see below)                | Public site; app access needs auth      |

### Keeping staging away from production

- **Separate AWS accounts** for staging and production are recommended (AWS Organizations, no extra cost).
  Credentials then cannot reach across environments, even if someone copies the wrong value.
  Failing that, use at least separate VPCs, security groups and IAM roles.
- Each environment's secrets live only in that environment's secret store. No production value is ever
  set in staging, Vercel Preview or a `.env` file.
- Stripe: the API must refuse to start outside production with a live key (`sk_live_…` or `rk_live_…`).
  This check is part of the payments work. It is not built yet.

## GitHub

### Branches

- `main`: production. Changes arrive only through a pull request from `staging`.
- `staging`: the persistent test environment. Changes arrive through pull requests from short-lived branches.
- `feature/*`, `fix/*`, `chore/*`: short-lived. Delete each one after merge.

**Finding:** the repository's default branch is currently `phase-1-foundation`. It should be `main`
(_Settings → General → Default branch_). Until then, new pull requests target the wrong branch by default.

### Recommended branch protection (for `main` and `staging`)

_Settings → Rules → Rulesets → New branch ruleset_, targeting `main` and `staging`:

- Require a pull request before merging; at least 1 approval on `main`.
- Require status checks to pass: `quality`, `e2e`, `database`, `api-image`, `security`.
  Jobs skipped because their area did not change count as passed.
- Require branches to be up to date before merging.
- Block force pushes. Restrict deletions.
- Require linear history (optional; it keeps the staging → main promotions readable).
- Do not allow bypass, admins included, for `main`.

## Vercel (web)

1. **New project** → import `alateefah/Rallvo`.
2. **Root directory:** `apps/web`. Framework preset: Next.js. Leave the install and build commands at their defaults.
   Vercel detects pnpm from the lockfile and the `packageManager` field.
3. **Node.js version:** taken from `engines.node` in `apps/web/package.json` (26.x).
4. **Production branch:** `main` (_Settings → Git_).
5. **Staging:** create a custom environment named `staging` tracking branch `staging` (Pro plan). On the
   Hobby plan, use a Preview deployment of branch `staging` instead, with a branch-specific domain.
6. **Domains:** `rallvo.com` → Production. `staging.rallvo.com` → the `staging` environment or branch.
7. **Environment variables** (only `NEXT_PUBLIC_*` values, which are public by design):

   | Variable               | Production            | Staging                      | Preview (other branches) |
   | ---------------------- | --------------------- | ---------------------------- | ------------------------ |
   | `NEXT_PUBLIC_APP_URL`  | `https://rallvo.com`  | `https://staging.rallvo.com` | unset                    |
   | `NEXT_PUBLIC_SITE_ENV` | `production` or unset | `staging`                    | unset (= not indexable)  |

   Turning the organizer app on in an environment (`ORGANIZER_APP_ENABLED=true`) requires `NEXT_PUBLIC_API_URL` to be set there, or the build fails.

   When the web app starts calling the API, add `NEXT_PUBLIC_API_URL` per environment, with its matching
   `FRONTEND_URL` on the API side for CORS. **Never** add a backend secret (database URL, Stripe secret,
   webhook secret) to the Vercel project. Every variable a Next.js app reads in the browser is shipped
   in the bundle. The one planned exception is `PAYMENTS_SANDBOX_TOKEN` (payments Phase 1). It is a test-only,
   server-side variable (no `NEXT_PUBLIC_` prefix), set only on the **staging** and local environments,
   and never on Production.

8. **Restrict staging:** turn on _Deployment Protection → Vercel Authentication_ for Preview and staging.
   Only signed-in team members can then open them. The site itself also sends `X-Robots-Tag: noindex`, a
   `noindex` meta tag and a disallow-all `robots.txt` unless the build is production (`NEXT_PUBLIC_SITE_ENV=production`,
   or unset on a Vercel production build). A Vercel production build labelled anything else fails, so
   rallvo.com can never silently go noindex.
   So even an exposed preview stays out of search results.
9. **Skip unaffected deployments:** see "Only deploy what changed" above.

Leave the Install, Build and Output Directory overrides off (_Settings → Build and Deployment_). The root
directory is already `apps/web`, so an override such as `apps/web/.next` points Vercel at
`apps/web/apps/web/.next` and the deployment fails.

## AWS readiness (not provisioned)

A minimal, low-cost shape to approve before anything is created:

- **Compute:** ECS Fargate service (or App Runner) running the image from `apps/api/Dockerfile`.
  Images go to ECR. Use one small task per environment to start, and an ALB (or App Runner) with an ACM certificate for TLS.
- **Database:** RDS PostgreSQL 17, a separate instance per environment, in private subnets with no public IP.
  The security group allows port 5432 only from the API's security group.
  - Encryption at rest (KMS) on, and TLS in transit enforced (`rds.force_ssl=1`; `sslmode=require` in `DATABASE_URL`).
  - Automated backups: 7 days on staging, 14–35 days on production. Point-in-time recovery on. Deletion
    protection on for production. Test a restore before go-live.
  - Database roles: an `app` role with data read/write only, and a separate `migrator` role that owns the
    schema and is used only by the migration step. Never use the master user from the app.
- **Secrets:** AWS Secrets Manager or SSM Parameter Store (SecureString), injected into the task as
  environment variables. Use one secret path per environment. Never put secrets in the image, in the task
  definition as plain text, or in GitHub.
- **Least privilege:**
  - The task role can read only its own environment's secrets.
  - GitHub Actions deploys through OIDC (no long-lived AWS keys), into a role limited to pushing to one ECR
    repository and updating one ECS service.
  - Staging and production use separate roles.
- **Migrations:** `prisma migrate deploy` runs as a one-off ECS task from the new image, using the
  `migrator` credentials, before the service is updated. The API never runs migrations on start-up.
  Migrations must be backwards-compatible with the version still running (expand, then contract) so a
  rollback of the code does not need a rollback of the schema.
- **Monitoring:** CloudWatch logs with 30-day retention. Alarms on 5xx rate, unhealthy targets, RDS CPU and
  free storage. Add error reporting (e.g. Sentry) before real users. Configure it to drop request bodies,
  query strings and any child or guardian data.
- **Cost controls:** AWS Budgets with alerts at 50/80/100% of a monthly limit set by the founder.
  Use the smallest instance classes, single-AZ RDS on staging, and stop staging out of hours if it is idle.
  Set an ECR lifecycle policy to keep the last 10 images, and log retention limits.

## Frontend bundle secrets check

There are no backend secrets in the web bundle. A production build was searched for every server-side
variable name and for Stripe/Postgres key patterns, with no matches. Repeat this check whenever new
environment variables are added (see the release process).
