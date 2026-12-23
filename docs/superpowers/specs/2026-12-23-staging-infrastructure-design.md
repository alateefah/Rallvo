# Staging infrastructure on AWS (Terraform)

Status: draft for founder approval · 2026-12-23

## Intent

AWS Activate has been approved. Rallvo needs a real **staging** environment, so Phase 1 (organizer email sign-in, outings, the Group Pass in Stripe test mode) can be tested end to end on real infrastructure before anything reaches production.

The infrastructure is **code in this repo**, so it can be reviewed, repeated for production later, and never edited by hand in the console. The founder's other product (LRR) has an ECS task definition that was edited by hand, and that drift is the thing to avoid.

**Hard boundary.** Claude never touches AWS. That means no aws CLI, no reading AWS credentials or config, and no terraform plan or apply. Claude writes the code and the steps. The founder runs every command against AWS and pastes back only non-secret output when needed.

## Goals

- `api.staging.rallvo.com` serves the API container over HTTPS, reachable from `staging.rallvo.com` (web, on Vercel).
- A private Postgres for staging only. Migrations run as part of each deploy, never from a laptop.
- Sign-in email sends through SES from the `rallvo.com` domain, with DKIM, so it lands in the inbox.
- Pushing to `staging` that changes the API (or a package it depends on) builds, migrates and deploys automatically. Web-only changes never touch AWS.
- No long-lived AWS keys anywhere: GitHub uses OIDC, and the API container uses its task role.
- Secrets live only in AWS Secrets Manager. Terraform creates the empty secrets, and the founder sets the values in the console or CLI, so secret values never enter Terraform state or the repo.
- The same modules can stand up production later in its own AWS account by adding `envs/production`.

## Non-goals

- Production infrastructure. Only the module boundaries anticipate it.
- Autoscaling, multi-AZ database, WAF, CDN for the API.
- Moving DNS off Vercel.
- A CI job that runs `terraform apply`. The founder applies by hand; CI may run `terraform fmt -check` and `validate` only.
- Bastion or SSH access to the database. One-off access goes through an ECS one-off task, documented as a runbook.

## Anti-goals (a failure even if it works)

- Any console click-ops that Terraform doesn't know about, other than the listed one-time founder steps.
- Secret values in Terraform state, tfvars, GitHub, logs or the repo.
- A publicly reachable database.
- A NAT gateway (about US$35/month) when public-subnet tasks behind the load balancer do the job.
- Staging able to reach anything of production's (separate account).

## Constraints and decided facts

| Item     | Decision                                                                                                                                                                                | Who decided                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Tool     | Terraform (HCL), not CDK                                                                                                                                                                | founder                                             |
| Region   | `us-east-1`                                                                                                                                                                             | founder                                             |
| DNS      | stays at Vercel; Terraform outputs the records, and the founder adds them in Vercel once                                                                                                | founder (DNS at Vercel) / Claude (approach)         |
| Accounts | separate staging AWS account under AWS Organizations; production gets its own later                                                                                                     | Claude's call (deployment.md already recommends it) |
| Compute  | ECS Fargate behind an Application Load Balancer (ALB); `TRUST_PROXY=1` assumes exactly that one hop                                                                                     | Claude's call                                       |
| Network  | one VPC with 2 public and 2 private subnets across 2 AZs; tasks in public subnets with public IPs, ingress only from the ALB security group; RDS in private subnets; **no NAT gateway** | Claude's call                                       |
| State    | S3 bucket in the staging account with versioning, encryption and public access blocked; Terraform's native S3 lock file (`use_lockfile = true`, Terraform ≥ 1.10); no DynamoDB          | Claude's call                                       |
| Node     | the image is `node:26-alpine` (existing Dockerfile)                                                                                                                                     | existing                                            |

**Privacy consequence (us-east-1).** Organizer data is stored in the United States, and the Privacy page must say so. This is added to the landing-page to-dos.

## Approaches considered

1. **Infrastructure as code vs a console checklist.** The founder picked IaC. A checklist is faster today, but it drifts, and production would be a second manual build.
2. **Terraform vs AWS CDK.** The founder picked Terraform: the industry standard, readable `plan` output, portable. The cost is a second language (HCL) and a state bucket to bootstrap. CDK would have kept TypeScript and needed no state bucket.
3. **Compute: ECS Fargate + ALB vs App Runner.** Claude's call is ECS Fargate:
   - it gives a standard load balancer (matching `TRUST_PROXY=1`), one-off tasks for migrations, and full control of the task role;
   - App Runner needs a VPC connector to reach a private RDS, and then outbound calls to Stripe, SES and Sentry need a NAT gateway.
4. **Public-subnet tasks vs private subnets + NAT.** Claude's call is public subnets with security-group-only ingress from the ALB. Saving about US$35/month matters for staging. The cost is a public IPv4 address per task (about US$3.60/month), and tasks have public IPs, though nothing can reach them except the ALB.

## Layout

```
infra/
  README.md                 # founder runbook: prerequisites, bootstrap, apply, DNS, secrets, rollback
  bootstrap/                # one-time per account: state bucket + GitHub OIDC provider + deploy role
  modules/
    network/                # VPC, subnets, route tables, internet gateway, security groups
    database/               # RDS Postgres, subnet group, parameter group (force_ssl), secret
    api_service/            # ECR repo, ECS cluster/service/task defs (app + migrate), ALB, target group, listeners, ACM cert, log group, task + execution roles
    email/                  # SES domain identity, DKIM, custom MAIL FROM, configuration set
    observability/          # budget alarm, ALB 5xx / unhealthy-target / RDS CPU-storage alarms → SNS email
  envs/
    staging/                # wires the modules; backend.tf; terraform.tfvars (non-secret, non-personal only); private.auto.tfvars (gitignored: alert_email)
.github/workflows/
  deploy-api.yml            # path-filtered build → push → migrate → deploy (staging branch)
  infra-check.yml           # terraform fmt -check + validate (no AWS credentials)
```

Pin Terraform `>= 1.10, < 2.0` and the AWS provider `~> 6.0` (the builder confirms the current major) in `versions.tf`, and commit `.terraform.lock.hcl`.

## Component design

### Network

- A /16 VPC with 2 public and 2 private subnets in 2 AZs. The ALB and RDS both require two AZs.
- Security groups:
  - **ALB:** 443 and 80 from anywhere. 80 only redirects to 443.
  - **Tasks:** port 3001 from the ALB security group only.
  - **RDS:** 5432 from the task security group only.
- Tasks have `assign_public_ip = true` for outbound access to Stripe, SES, Sentry, ECR and Secrets Manager.

### Database

- RDS PostgreSQL 16 (or the newest version Prisma 6.19 supports; the builder checks), `db.t4g.micro`, 20 GB gp3, single-AZ.
- Encrypted at rest. A parameter group with `rds.force_ssl = 1`.
- Backups kept 7 days. Deletion protection on, and a final snapshot on delete.
- Not publicly accessible.
- The master password is managed by RDS in Secrets Manager (`manage_master_user_password`).
- Point-in-time recovery is on (it comes with automated backups).
- **Database roles** (as docs/deployment.md requires; the master user is never used by the app):
  - `rallvo_migrator` owns the schema, and is used only by the migrate task through the `MIGRATOR_DATABASE_URL` secret;
  - `rallvo_app` has data read/write only, and is used by the API through the `DATABASE_URL` secret.
  - Both have their own long-lived passwords, generated by the founder's runbook script. They never rotate on their own.
  - RDS rotates the managed master password automatically (about every 7 days). That's fine, because only the one-off `db-bootstrap` task uses it, reading it fresh from its secret each time.
  - The `db-bootstrap` task (the migrate image with `psql`) creates both roles, then grants `rallvo_app` the right to read and write data in tables `rallvo_migrator` creates (`ALTER DEFAULT PRIVILEGES`). It is idempotent, and it is run by the founder once, from the runbook.
- Both URLs use `sslmode=require`, and the app's URL adds `connection_limit=5` (see "Reconcile sweep" in docs/deployment.md). Passwords are URL-encoded.

### API service

- **ECR** repository `rallvo-api`, with immutable tags, scan on push, and a lifecycle rule that keeps the last 20 images.
- **ECS cluster.** One Fargate service running 1 task of 0.25 vCPU and 0.5 GB, with deployment circuit breaker and rollback on.
- **Health checks:** the container's `/health`, plus the ALB target group health check on `/health`.
- **ALB:**
  - HTTPS listener with an ACM certificate for `api.staging.rallvo.com`, using DNS validation (the founder adds the CNAME in Vercel);
  - HTTP listener that redirects to HTTPS;
  - idle timeout left at the default.
- **Task definition environment:**
  - **Plain values:** `APP_ENV=staging`, `ORGANIZER_APP_ENABLED=true`, `TRUST_PROXY=1`, `PORT=3001`, `FRONTEND_URL`/`WEB_URL=https://staging.rallvo.com`, `EMAIL_PROVIDER=ses`, `EMAIL_FROM`, `PAYMENTS_PROVIDER=stripe`, `STRIPE_AUTOMATIC_TAX=false`, `SENTRY_ENVIRONMENT=staging`, `SENTRY_RELEASE` (set by deploy), the AWS region.
  - **From Secrets Manager:** `DATABASE_URL` (the `rallvo_app` role), `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_GROUP_PASS`, `SENTRY_DSN`.
  - The migrate task gets only `DATABASE_URL`, set from the `MIGRATOR_DATABASE_URL` secret, and none of the Stripe or Sentry secrets.
  - The builder checks the full list against `apps/api/src/config/env.validation.ts` and docs/deployment.md, including `PAYMENTS_RECONCILE_ENABLED`.
- **Migrate task definition:** same network and secrets. It runs `prisma migrate deploy`.
  - The runtime image has no Prisma CLI, so add a `migrate` stage to `apps/api/Dockerfile`: the same build, plus the Prisma CLI and the `prisma/` folder. Its command is `prisma migrate deploy`.
  - Push it as a second tag (for example `<sha>-migrate`) of the same ECR repository.
- **Roles:**
  - The **execution role** can pull from ECR, write logs, and read exactly the listed secrets.
  - The **task role** can only `ses:SendEmail`/`SendRawEmail` from the `rallvo.com` identity, using the configuration set.
- **Logs:** CloudWatch log group `/rallvo/staging/api`, kept 30 days (docs/deployment.md). The app's JSON logs go there; Sentry stays the error channel.

### Email (SES)

- Domain identity `rallvo.com` with Easy DKIM (3 CNAMEs).
- A custom MAIL FROM of `bounce-staging.rallvo.com` (an MX and an SPF TXT on that subdomain). This leaves the root domain's existing mail records (`hello@rallvo.com`) untouched. Production can later use its own MAIL FROM subdomain (for example `bounce.rallvo.com`) from its own account without changing staging's DNS.
- Each account verifies `rallvo.com` with its own Easy DKIM selectors, and both accounts' CNAMEs coexist in DNS. Staging's display name is `Rallvo (staging)`.
- A configuration set with bounce and complaint events going to SNS, then to the founder's alert email. The SNS topic policy lets `ses.amazonaws.com` publish, scoped by `aws:SourceAccount` and the configuration-set ARN. AWS sends a confirmation email for the subscription, and the founder must click it, or no alerts arrive.
- The sender is `Rallvo <noreply@rallvo.com>`.
- New SES accounts start in the **sandbox**, which only sends to verified addresses. The founder requests production access for the staging account so testers can sign in with any email. Until it's granted, the founder verifies each tester address.

### Observability and cost

- An AWS Budgets monthly budget of US$75 on the staging account, with email alerts at 80% and 100% (actual) and at 100% (forecast).
- CloudWatch alarms to SNS, then to the founder's email: ALB 5xx count, healthy targets below 1 for 5 minutes, RDS free storage below 2 GB, RDS CPU above 80% for 15 minutes.
- Sentry is already wired in the app; staging uses the staging Sentry DSN.
- **Rough monthly cost** (before Activate credits):
  - RDS about US$15;
  - ALB about US$18;
  - Fargate about US$9;
  - public IPv4 about US$7;
  - Secrets Manager about US$2;
  - CloudWatch, ECR and SES about US$2;
  - **total about US$50–55.**

### Deploy pipeline (`deploy-api.yml`)

- **Trigger:** a push to `staging` when it touches `apps/api/**`, `packages/**`, `pnpm-lock.yaml`, `apps/api/Dockerfile` or the workflow file itself; plus `workflow_dispatch`.
- **Auth:** the deploy job uses `environment: staging`, so GitHub's OIDC `sub` claim is `repo:alateefah/Rallvo:environment:staging`. The role's trust matches exactly that `sub` (and `aud = sts.amazonaws.com`). The GitHub `staging` environment's deployment-branch rule allows only `staging`, so only that branch can assume the role.
- **Permissions:** push to the one ECR repository, register the two task definitions, run the migrate task, update the one service, and pass only the two task roles.
- **Steps:**
  1. Build both image stages and tag them with the commit SHA.
  2. Push both.
  3. Run the migrate task and wait. A non-zero exit fails the deploy, and the service stays on the old version.
  4. Register a new app task definition with the new image and `SENTRY_RELEASE=<sha>`.
  5. Update the service and wait for it to stabilise. The circuit breaker rolls back on failed health checks.
- **Rule:** never deploy unchecked code. The trigger is a plain push to `staging`. Branch protection already requires the `quality` check to pass before any PR merges into `staging`, so a push there is checked code. No `workflow_run` trigger is used (it only fires from the default branch's workflow files).
- **Concurrency:** one deploy at a time per environment.

**Who owns what.**

- Terraform owns every task setting (env, secrets, sizes, roles) and registers each change as a new revision of the task family.
- The service ignores `task_definition` and `desired_count` (`lifecycle { ignore_changes = [...] }`). A later plain apply therefore never rolls the image back, and never scales the API back to 0.
- CI owns rollouts. Each deploy starts from the **latest revision of the family** (which includes any Terraform setting change), swaps in the new image, and registers that.
- So after a Terraform change to task settings, the founder runs the deploy workflow (`workflow_dispatch`) to roll it out. The runbook says so.
- `desired_count` is set by Terraform only when the service is created (0). The runbook raises it to 1 once, with one `aws ecs update-service --desired-count 1` after the first deploy.

**Migrations must be backwards-compatible** with the API version still running, as docs/deployment.md requires (expand, then contract). The migration runs before the new code, and an ECS rollback never rolls the schema back.

**The migrate step fails closed.** Any outcome other than one task that stopped with container exit code exactly `0` fails the deploy before the service is touched. That includes a `failures[]` from run-task, an empty `tasks[]`, a null exit code (the task never started), or a wait timeout. The waiter polls past the default 10 minutes, up to 20.

### Bootstrap (one-time, founder-run)

- `infra/bootstrap` creates:
  - the state bucket (versioned, encrypted, public access blocked, `prevent_destroy`);
  - the GitHub OIDC identity provider;
  - the `rallvo-staging-deploy` role.
- It uses local state the first time, then migrates its own state into the bucket. The README gives the exact commands.

## Founder steps (outside Terraform, one-time)

1. **Account.** The founder's existing AWS account (the one holding the Activate credits) becomes the Organization's **management account** and runs no workloads.
   - In it, create the Organization and a `rallvo-staging` member account.
   - Confirm under Billing → Credits that the Activate credits apply to member-account usage. Under consolidated billing they normally do.
   - Turn on MFA for root, and never create root access keys.
   - Enable IAM Identity Center, give the founder a user with admin access to `rallvo-staging`, and use `aws sso login --profile rallvo-staging` for every Terraform command.
   - The README writes every command with `--profile rallvo-staging` / `AWS_PROFILE=rallvo-staging`.
2. **Bootstrap.** Run the bootstrap apply, then `envs/staging` plan and apply. Review the plan before every apply.
3. **DNS records in Vercel.** These come from two outputs that exist after the first, targeted apply, `acm_validation_records` and `ses_dns_records`. A third output, `api_cname_record`, exists after the full apply. The full apply waits in certificate validation until the ACM record has propagated (up to 45 minutes).
   - the ACM validation CNAME;
   - `api.staging` CNAME → ALB DNS name;
   - 3 DKIM CNAMEs;
   - `bounce-staging` MX + SPF TXT.
4. **Secrets in Secrets Manager:** run the `db-bootstrap` task, which creates the two database roles; then fill `DATABASE_URL` (app role) and `MIGRATOR_DATABASE_URL` (migrator role) using the runbook script, and the Stripe test keys, the Price id, the webhook secret (from the Stripe Dashboard endpoint for `https://api.staging.rallvo.com/v1/payments/stripe/webhook`, with the 9 events in docs/deployment.md), and the staging Sentry DSN.
5. **SES production access** request (see Email).
6. **GitHub, before the bootstrap apply:** create the `staging` environment and restrict its deployment branches to `staging` only. Otherwise a workflow on another branch could create the environment first and get a token AWS trusts. After the applies, add the environment variables `AWS_DEPLOY_ROLE_ARN`, `STAGING_SUBNET_IDS` and `STAGING_TASK_SG_ID`. None of these are secrets.
7. **Vercel:** for the staging web, set `ORGANIZER_APP_ENABLED=true` and `NEXT_PUBLIC_API_URL=https://api.staging.rallvo.com`.

## Verification (definition of done)

- `terraform fmt -check`, `terraform validate` and `tflint` are clean in CI (no AWS credentials needed).
- The founder pastes back a `terraform plan` summary (resource counts, nothing secret) before the first apply.
- After apply and DNS:
  - `https://api.staging.rallvo.com/health` returns ok;
  - a sign-in email arrives from `noreply@rallvo.com` with DKIM passing;
  - a Stripe test checkout on staging goes paid through the real webhook.

  Claude runs only read-only checks against staging URLs. Never production.

- A deploy of a trivial API change runs migrate then deploy, and the rollback path is shown by deploying a deliberately failing health check (optional, founder's call).

## Left to the builder

- Exact CIDRs, resource names and tags (`Project=rallvo`, `Env=staging`, `ManagedBy=terraform`).
- The newest Postgres major that Prisma 6.19 supports.
- Whether `PAYMENTS_RECONCILE_ENABLED` is on in staging (default on, since it's the backup for missed webhooks).
- tflint ruleset, and module input/output names.

## Alert email (decided)

- AWS alerts (SNS and Budgets) go to the founder's AWS account email. That address is the AWS root login, so it is **kept out of the public repo**: it is the variable `alert_email`, set in a gitignored `envs/staging/private.auto.tfvars`. The README shows a placeholder only.
