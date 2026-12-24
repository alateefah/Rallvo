# Staging Infrastructure (Terraform) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Terraform code, a migrate image stage and a deploy workflow that let the founder stand up Rallvo staging on AWS: the API on ECS Fargate behind an ALB at `api.staging.rallvo.com`, private RDS Postgres, SES email, alarms and a budget. It deploys automatically from the `staging` branch.

**Architecture:** `infra/bootstrap` (state bucket, GitHub OIDC, deploy role) plus reusable `infra/modules/*` wired by `infra/envs/staging`. Every module is proven offline with `terraform test` against a mocked AWS provider, so no AWS credentials are ever needed to develop or check it. GitHub Actions builds the app and migrate images, runs the migration as a one-off ECS task, then rolls the service.

**Tech Stack:**

- Terraform `>= 1.10, < 2.0` and the AWS provider `~> 6.0`, both run through the `hashicorp/terraform` Docker image, plus tflint through its Docker image.
- GitHub Actions with `aws-actions/configure-aws-credentials` (OIDC), checked with actionlint through Docker.
- Docker multi-stage for the API.

**Spec:** `docs/superpowers/specs/2026-12-23-staging-infrastructure-design.md`. Context: `docs/deployment.md`, `apps/api/Dockerfile`.

## Global Constraints

- **Claude never touches AWS.**
  - No `aws` CLI, no reading `~/.aws`, and no `terraform plan`/`apply`/`import`/`state` against a real backend.
  - Allowed locally: `terraform fmt`, `terraform init -backend=false`, `terraform validate`, `terraform test` (mocked provider only), `tflint` and `actionlint`, all through Docker.
  - The founder runs every AWS command.
- **Branch:** `feature/staging-infra`, created from `feature/phase-1-organizer-payment` (it needs the Docker fix in 6639f36). Commit only after the founder's explicit "yes" for that commit.
- **Region:** `us-east-1`. **Tags on everything:** `Project=rallvo`, `Env=staging`, `ManagedBy=terraform` (provider `default_tags`).
- **Version pins:** Terraform `required_version = ">= 1.10, < 2.0"`; AWS provider `~> 6.0`. Commit `.terraform.lock.hcl` per root (`bootstrap`, `envs/staging`).
- **No secret values anywhere.** That rules out `aws_secretsmanager_secret_version` resources, `random_password`, secret values in variables, outputs or tfvars, and RDS passwords outside `manage_master_user_password = true`.
- **No NAT gateway** (`aws_nat_gateway` must not exist). The database is never public (`publicly_accessible = false`).
- `alert_email` is a variable with no default. It is set only in the gitignored `infra/envs/staging/private.auto.tfvars`. It never appears in a committed file.
- **Names:**
  - ECR repo `rallvo-api`; cluster `rallvo-staging`; service `rallvo-api`;
  - task families `rallvo-api-staging` and `rallvo-api-migrate-staging`;
  - log group `/rallvo/staging/api`;
  - deploy role `rallvo-staging-deploy`;
  - API domain `api.staging.rallvo.com`; web origin `https://staging.rallvo.com`.
- **API container:** port `3001`. The health path is `/health`, which is NOT under `/v1`. The container sizes are 256 CPU and 512 MB memory.
- **App env (plain):**
  - `APP_ENV=staging`, `NODE_ENV=production`, `ORGANIZER_APP_ENABLED=true`, `TRUST_PROXY=1`, `PORT=3001`;
  - `FRONTEND_URL` and `WEB_URL` = `https://staging.rallvo.com`;
  - `EMAIL_PROVIDER=ses`, `EMAIL_FROM=Rallvo (staging) <noreply@rallvo.com>`;
  - `PAYMENTS_PROVIDER=stripe`, `STRIPE_AUTOMATIC_TAX=false`, `PAYMENTS_RECONCILE_ENABLED=true`;
  - `SENTRY_ENVIRONMENT=staging`, `LOG_LEVEL=info`.
- **App env (Secrets Manager, by ARN):** `DATABASE_URL` (the `rallvo_app` role), `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_GROUP_PASS`, `SENTRY_DSN`. `SENTRY_RELEASE` is set by the deploy workflow to the commit SHA.
- **Migrate task env:** only `DATABASE_URL`, taken from the `rallvo/staging/MIGRATOR_DATABASE_URL` secret (the `rallvo_migrator` role). No Stripe or Sentry secrets.
- **Database roles:**
  - `rallvo_migrator` owns the schema;
  - `rallvo_app` has data read/write only (`SELECT, INSERT, UPDATE, DELETE` on tables and `USAGE, SELECT` on sequences, via `ALTER DEFAULT PRIVILEGES FOR ROLE rallvo_migrator`);
  - the RDS master user is used only by the one-off `db-bootstrap` task.
- **Migrations must be backwards-compatible** with the API version still running (expand, then contract; docs/deployment.md). Write this in the README and the workflow header comment.
- **Service lifecycle:** `ignore_changes = [task_definition, desired_count]`. Terraform creates the service at `desired_count = 0`. CI rolls images, always starting from the latest revision of the family.
- **Terraform tests run against a mocked provider.** Write IAM and SNS policies with inline `jsonencode(...)`, not `data "aws_iam_policy_document"`, so tests can `jsondecode` them. Use `override_data` / `override_resource` with ARN-shaped values (for example `arn:aws:iam::111111111111:role/x`) wherever a test reads a computed attribute.
- **SES:**
  - identity `rallvo.com` with Easy DKIM;
  - MAIL FROM `bounce-staging.rallvo.com`, with `behavior_on_mx_failure = "USE_DEFAULT_VALUE"`;
  - configuration set `rallvo-staging`, set as the identity's default configuration set (the app's `SESv2Client` sends without naming one);
  - bounce and complaint events go to SNS, then to `alert_email`.
- **RDS:**
  - engine `postgres` major `17` (it matches CI's `postgres:17-alpine`);
  - `db.t4g.micro`, 20 GB gp3, single-AZ;
  - `storage_encrypted`, backups kept 7 days, `deletion_protection = true`, `skip_final_snapshot = false`;
  - parameter `rds.force_ssl = 1`.
- **Budget** US$75 a month. Alerts at 80% and 100% actual, and at 100% forecast.
- **Logs** are kept 30 days (docs/deployment.md). **ECR** keeps the last 20 images, with immutable tags and scan on push.
- **OIDC trust:** `sub` must equal `repo:alateefah/Rallvo:environment:staging`, and `aud` must equal `sts.amazonaws.com`.

## Review Focus

1. **The first apply has no image in ECR yet, and a later apply must not undo the scale-up.** Expected: the service is created at `desired_count = 0` and ignores `desired_count` afterwards. The README raises it to 1 once with `aws ecs update-service --desired-count 1`, after the first deploy, then checks `/health`. The test is in Task 5.
2. **ACM and SES DNS records live in Vercel, so a single apply would block on validation.** Expected: a targeted first apply produces `acm_validation_records` and `ses_dns_records`. Those depend only on the certificate and the SES identity, not on the ALB. The founder adds them, then a full apply validates them (waiting up to 45 minutes) and produces `api_cname_record`. The test is in Task 8.
3. **Database credentials.**
   - The app must not use the master user. The master password rotates about every 7 days, so a copied snapshot of it would break staging.
   - A password with URL-special characters must not break the URL.
   - Expected: two roles with their own long-lived passwords; URLs built with the password URL-encoded, plus `sslmode=require` (and `connection_limit=5` for the app); `rallvo_app` cannot create tables.
   - The tests are in Task 9 (the roles, against local Postgres) and Task 10 (the URL script).
4. **The ALB health check hits `/v1/health` (404), so every task is marked unhealthy.** Expected: the target group health check path is exactly `/health`, with matcher `200`. The test is in Task 5.
5. **A failed or never-started migration still rolls the service forward.** Expected: anything other than exactly one stopped task with container exit code `0` fails the deploy before `update-service`. That includes `failures[]`, an empty `tasks[]`, a null exit code and a timeout. The test is `infra/scripts/migrate-result.test.sh` in Task 9.

---

## File Structure

```
infra/
  .gitignore                     # .terraform/, *.tfstate*, private.auto.tfvars, crash.log
  .tflint.hcl                    # aws ruleset, recommended preset
  scripts/check.sh               # fmt -check, init -backend=false, validate, test, tflint, no-secrets grep, via Docker
  README.md                      # founder runbook
  bootstrap/{versions,main,variables,outputs}.tf + tests/bootstrap.tftest.hcl
  modules/network/{main,variables,outputs}.tf + tests/network.tftest.hcl
  modules/database/...           + tests/database.tftest.hcl
  modules/api_service/...        + tests/api_service.tftest.hcl
  modules/email/...              + tests/email.tftest.hcl
  modules/observability/...      + tests/observability.tftest.hcl
  envs/staging/{versions,backend,main,variables,outputs,secrets}.tf, terraform.tfvars, private.auto.tfvars.example + tests/staging.tftest.hcl
  db/bootstrap.sql               # creates rallvo_migrator and rallvo_app, plus grants (idempotent)
  scripts/migrate-result.sh      # reads run-task / describe-tasks JSON → exit 0 only on a clean exit 0 (+ .test.sh)
  scripts/build-database-url.sh  # (+ .test.sh)
.github/workflows/infra-check.yml
.github/workflows/deploy-api.yml
apps/api/Dockerfile               # + migrate stage
docs/deployment.md                # point to infra/README.md; staging rows updated
```

Every module has `variables.tf` (typed, described), `outputs.tf` and `main.tf`. No module configures a provider. Modules declare `required_providers` only.

---

### Task 1: Scaffolding and the offline check

**Files:**

- Create: `infra/.gitignore`, `infra/.tflint.hcl`, `infra/scripts/check.sh`, `.github/workflows/infra-check.yml`
- Modify: `.prettierignore` only if prettier would touch `infra/**`

**Interfaces:**

- Produces: `bash infra/scripts/check.sh`. It runs, for each root (`infra/bootstrap`, `infra/envs/staging`) and each module:
  - `terraform fmt -check -recursive`;
  - `terraform init -backend=false -input=false`;
  - `terraform validate`;
  - `terraform test` (where a `tests/` folder exists);
  - `tflint --recursive`;
  - a grep gate that fails if any committed `infra/**/*.tf` contains `aws_secretsmanager_secret_version`, `random_password` or `aws_nat_gateway`, or an `@` in a tfvars file other than `*.example`.
- Images: `hashicorp/terraform:1.10` or newer 1.x, pinned by tag; `ghcr.io/terraform-linters/tflint` pinned.
- Every later task ends by running this script.

- [ ] **Step 1:** Write `check.sh` (`set -euo pipefail`; Docker runs with `-v "$PWD":/w -w /w`; **no AWS env or `~/.aws` mount**). Commit an empty `infra/modules/.keep`, so the script handles "no modules yet" and exits 0.
- [ ] **Step 2:** Prove the grep gate. A temp file containing `resource "aws_nat_gateway" "x" {}` → the script exits non-zero with `forbidden resource: aws_nat_gateway`. Then delete the temp file.
- [ ] **Step 3:** `infra-check.yml` runs on `pull_request` and on `push` to `staging` and `main`, with path filter `infra/**` and the workflow file. It runs `bash infra/scripts/check.sh`. No `permissions` beyond `contents: read`; no AWS step.
- [ ] **Step 4:** Run `docker run --rm -v "$PWD":/repo -w /repo rhysd/actionlint:latest` → 0 problems. Run `bash infra/scripts/check.sh` → exit 0.
- [ ] **Step 5:** Commit, after the founder approves: `chore(infra): terraform scaffolding and offline check`

### Task 2: Bootstrap (state bucket, GitHub OIDC, deploy role)

**Files:** `infra/bootstrap/*.tf`, `infra/bootstrap/tests/bootstrap.tftest.hcl`

**Interfaces:**

- Variables: `github_repo` (default `alateefah/Rallvo`), `github_environment` (default `staging`), `env` (default `staging`).
- Resources:
  - `aws_s3_bucket.state`, named `rallvo-${var.env}-tfstate-${data.aws_caller_identity.current.account_id}`, with versioning, SSE-S3, public access block, `lifecycle { prevent_destroy = true }`, and a bucket policy denying non-TLS access;
  - `aws_iam_openid_connect_provider.github` for `https://token.actions.githubusercontent.com`, client id `sts.amazonaws.com`;
  - `aws_iam_role.deploy`, named `rallvo-staging-deploy`.
- Deploy role permissions, scoped by ARNs built from the fixed names in Global Constraints:
  - `ecr:GetAuthorizationToken` (on `*`), and push and pull on `rallvo-api`;
  - `ecs:RegisterTaskDefinition` and `ecs:DescribeTaskDefinition` (`*`; AWS has no resource scoping for these);
  - `ecs:RunTask` on the two families, `ecs:DescribeTasks`, and `ecs:UpdateService`/`DescribeServices` on `rallvo-staging/rallvo-api`;
  - `iam:PassRole` only for the two task roles and the execution role, named `rallvo-api-staging-task`, `rallvo-api-migrate-staging-task` and `rallvo-api-staging-exec`, with condition `iam:PassedToService = ecs-tasks.amazonaws.com`;
  - `logs:GetLogEvents` on the log group (so the workflow can print migrate output).
- Outputs: `state_bucket`, `deploy_role_arn`.
- `versions.tf` starts with local state. A commented `backend "s3"` block, plus README steps, migrates it into the bucket afterwards.

- [ ] **Step 1: Failing tests** in `bootstrap.tftest.hcl` (`mock_provider "aws"` with an `override_data` for `aws_caller_identity`, `account_id = "111111111111"`; the policies are `jsonencode`d, so the tests `jsondecode` them):
  - `run "state_bucket_is_locked_down"`: assert versioning status `Enabled`; all four public-access-block flags `true`; bucket name `rallvo-staging-tfstate-111111111111`.
  - `run "oidc_trust_is_environment_scoped"`: decode the role's `assume_role_policy`. Assert the condition `StringEquals` `token.actions.githubusercontent.com:sub` = `repo:alateefah/Rallvo:environment:staging`, and `...:aud` = `sts.amazonaws.com`, with no `StringLike` wildcard.
  - `run "passrole_is_limited"`: the policy's `iam:PassRole` resources are exactly the three role ARNs, with the `iam:PassedToService` condition.
- [ ] **Step 2:** `bash infra/scripts/check.sh` → these tests FAIL (no resources yet).
- [ ] **Step 3:** Implement the resources above.
- [ ] **Step 4:** `bash infra/scripts/check.sh` → PASS.
- [ ] **Step 5:** Commit, after approval: `feat(infra): bootstrap state bucket and GitHub OIDC deploy role`

### Task 3: Network module

**Files:** `infra/modules/network/*`, `tests/network.tftest.hcl`

**Interfaces:**

- Input: `name` (string), `cidr` (default `10.40.0.0/16`), `az_count` (default 2), `app_port` (default 3001).
- Outputs:
  - `vpc_id`;
  - `public_subnet_ids` and `private_subnet_ids` (list(string), length 2 each);
  - `alb_sg_id`, `task_sg_id`, `db_sg_id`.
- Internet gateway and one public route table. Private subnets get a route table with no default route.
- Security-group rules (as separate `aws_vpc_security_group_*_rule` resources):
  - ALB: in 80 and 443 from `0.0.0.0/0` and `::/0`; out to the task SG on `app_port`;
  - task: in `app_port` from the ALB SG only; out 443 to `0.0.0.0/0`, and 5432 to the DB SG;
  - DB: in 5432 from the task SG only.

- [ ] **Step 1: Failing tests:**
  - `run "two_azs_each"`: assert `length(output.public_subnet_ids) == 2` and `length(output.private_subnet_ids) == 2`;
  - `run "private_has_no_internet_route"`: no `aws_route` with destination `0.0.0.0/0` targets the private route table;
  - `run "task_ingress_only_from_alb"`: the single ingress rule on the task SG has `referenced_security_group_id == aws_security_group.alb.id` and port 3001;
  - `run "db_ingress_only_from_tasks"`: the same pattern, port 5432.
- [ ] **Step 2:** check.sh → FAIL. **Step 3:** implement. **Step 4:** check.sh → PASS.
- [ ] **Step 5:** Commit, after approval: `feat(infra): network module`

### Task 4: Database module

**Files:** `infra/modules/database/*`, `tests/database.tftest.hcl`

**Interfaces:**

- Input: `name`, `private_subnet_ids`, `db_sg_id`, `instance_class` (default `db.t4g.micro`), `allocated_storage` (default 20).
- Resources:
  - `aws_db_subnet_group`;
  - `aws_db_parameter_group`, family `postgres17`, with `rds.force_ssl = 1`;
  - `aws_db_instance`: values from Global Constraints, `manage_master_user_password = true`, `username = "rallvo_admin"`, `db_name = "rallvo"`, `final_snapshot_identifier = "${name}-final"`.
- Outputs: `endpoint`, `port`, `db_name`, `master_user_secret_arn` (from `master_user_secret[0].secret_arn`).

- [ ] **Step 1: Failing tests** (`run "safe_defaults"`):
  - `publicly_accessible == false`, `storage_encrypted == true`, `deletion_protection == true`, `skip_final_snapshot == false`, `backup_retention_period == 7`, `manage_master_user_password == true`;
  - the parameter group contains a `rds.force_ssl` parameter with value `"1"`;
  - `engine_version` starts with `"17"`.
- [ ] **Step 2–4:** check.sh FAIL → implement → PASS.
- [ ] **Step 5:** Commit, after approval: `feat(infra): database module`

### Task 5: API service module

**Files:** `infra/modules/api_service/*`, `tests/api_service.tftest.hcl`

**Interfaces:**

- Input:
  - `name_prefix` (`rallvo`), `env` (`staging`), `domain` (`api.staging.rallvo.com`);
  - `vpc_id`, `public_subnet_ids`, `alb_sg_id`, `task_sg_id`;
  - `plain_env` (map(string)), `secret_env` (map(string): name → secret ARN, for the app), `migrate_database_url_secret_arn` (string), `db_master_secret_arn` (string), `db_role_secret_arns` (object `{ app = string, migrator = string }`), `db_host` (string);
  - `ses_identity_arn`, `ses_configuration_set_arn`;
  - `desired_count` (number, **default 0**), `bootstrap_image_tag` (default `bootstrap`).
- Resources:
  - **ECR** `rallvo-api` (immutable tags, scan on push, lifecycle policy keeping the last 20);
  - **ECS cluster** `rallvo-staging` (Container Insights off);
  - **log group** `/rallvo/staging/api` (30 days);
  - **execution role** `rallvo-api-staging-exec`: the managed ECS execution policy plus `secretsmanager:GetSecretValue` on exactly `values(var.secret_env)`, `migrate_database_url_secret_arn`, `db_master_secret_arn` and the two `db_role_secret_arns`;
  - **task roles:**
    - `rallvo-api-staging-task`: `ses:SendEmail` and `ses:SendRawEmail` on the identity and configuration-set ARNs only;
    - `rallvo-api-migrate-staging-task`: no permissions;
  - **task definitions** `rallvo-api-staging` and `rallvo-api-migrate-staging`:
    - awsvpc networking, 256/512, Linux/ARM64 (the image must be built for `linux/arm64`; see Task 9);
    - the image is `${ecr_url}:${var.bootstrap_image_tag}`;
    - the migrate definition uses the `-migrate` image. Its command is `["prisma","migrate","deploy","--schema","prisma/schema.prisma"]` (the exact path is confirmed in Task 9). Its only secret is `DATABASE_URL` ← `migrate_database_url_secret_arn`, and its plain env is `NODE_ENV=production` only;
    - the app definition gets `plain_env` and the `secrets` from `secret_env`;
    - **a third family, `rallvo-api-dbbootstrap-staging`,** uses the migrate image and runs `psql -v ON_ERROR_STOP=1 -f db/bootstrap.sql`. Its env is `PGHOST=db_host`, `PGDATABASE=rallvo` and `PGSSLMODE=require`. Its secrets are `PGUSER` and `PGPASSWORD`, taken from the `username` and `password` JSON keys of `db_master_secret_arn` (`<arn>:username::`, `<arn>:password::`), plus `APP_PASSWORD` and `MIGRATOR_PASSWORD`, taken from the `password` JSON key of `db_role_secret_arns.app` and `.migrator` (see Task 8). Its task role is the migrate task role (no permissions). It is run by the founder only, never by CI;
  - **ACM certificate** for `domain` (DNS validation) plus `aws_acm_certificate_validation`;
  - **ALB:**
    - HTTP listener 301 → HTTPS;
    - HTTPS listener (`ELBSecurityPolicy-TLS13-1-2-2021-06`) forwarding to the target group;
    - target group of type `ip`, port 3001, health check path `/health`, matcher `200`;
  - **ECS service** `rallvo-api`:
    - **capacity: Fargate Spot** (founder decision 2026-12-23): the cluster gets the capacity providers `FARGATE` and `FARGATE_SPOT`, and the service uses `capacity_provider_strategy { capacity_provider = "FARGATE_SPOT", weight = 1 }` with no `launch_type`. The variable `use_spot` defaults to `true`, and production sets it `false`. One-off migrate and db-bootstrap tasks run on on-demand `FARGATE`, so a migration is never interrupted;
    - public subnets, `assign_public_ip = true`, the task SG;
    - deployment circuit breaker with rollback on;
    - `lifecycle { ignore_changes = [task_definition, desired_count] }`.
- Outputs: `alb_dns_name`, `ecr_repository_url`, `cluster_name`, `service_name`, `app_task_family`, `migrate_task_family`, `certificate_validation_records` (list of `{name, type, value}`, from `domain_validation_options`), `log_group_name`.

- [ ] **Step 1: Failing tests:**
  - `run "first_apply_starts_with_zero_tasks"`: `aws_ecs_service.api.desired_count == 0` with the defaults;
  - `run "service_uses_fargate_spot"`: with the defaults, the service's capacity-provider strategy is exactly `FARGATE_SPOT` with weight 1; with `use_spot = false`, it is `FARGATE`;
  - `run "health_check_is_root_health"`: the target group `health_check[0].path == "/health"` and `matcher == "200"`;
  - `run "service_ignores_task_definition"`: assert the circuit breaker `rollback == true`. Note: `ignore_changes` isn't assertable; the reviewer verifies it by reading.
  - `run "exec_role_reads_only_given_secrets"`: with `secret_env = { DATABASE_URL = "arn:aws:secretsmanager:us-east-1:111111111111:secret:a" }`, `migrate_database_url_secret_arn = "...:secret:m"` and `db_master_secret_arn = "...:secret:root"` and `db_role_secret_arns = { app = "...:secret:ra", migrator = "...:secret:rm" }`, the policy's `GetSecretValue` resources equal exactly those five ARNs;
  - `run "migrate_task_has_only_migrator_url"`: the migrate container's `secrets` is exactly `[{ name = "DATABASE_URL", valueFrom = "...:secret:m" }]`;
  - `run "secrets_not_in_plain_env"`: no container `environment` entry is named any key of `secret_env`;
  - `run "validation_records_output"`: with `override_resource` on `aws_acm_certificate.api` giving one `domain_validation_options` entry, `output.certificate_validation_records` has length 1 with that name, type and value.
- [ ] **Step 2–4:** check.sh FAIL → implement → PASS.
- [ ] **Step 5:** Commit, after approval: `feat(infra): API service module (ECR, ECS, ALB, ACM)`

### Task 6: Email module (SES)

**Files:** `infra/modules/email/*`, `tests/email.tftest.hcl`

**Interfaces:**

- Input: `domain` (`rallvo.com`), `mail_from_subdomain` (`bounce-staging`), `configuration_set_name` (`rallvo-staging`), `alert_topic_arn`.
- Resources:
  - `aws_sesv2_configuration_set`;
  - `aws_sesv2_configuration_set_event_destination` for `BOUNCE` and `COMPLAINT`, going to `alert_topic_arn`;
  - `aws_sesv2_email_identity` with `configuration_set_name` set (the default set) and DKIM `EASY_DKIM`;
  - `aws_sesv2_email_identity_mail_from_attributes`;
  - `aws_sns_topic_policy` on `alert_topic_arn`: it keeps the account owner's default access and allows `ses.amazonaws.com` `SNS:Publish`, with conditions `aws:SourceAccount` = the account id and `aws:SourceArn` = the configuration set ARN.
- Outputs:
  - `identity_arn`, `configuration_set_arn`;
  - `dns_records`: a list of `{name, type, value}` holding 3 DKIM CNAMEs (`<token>._domainkey.rallvo.com` → `<token>.dkim.amazonses.com`), an MX `bounce-staging.rallvo.com` → `10 feedback-smtp.us-east-1.amazonses.com`, and a TXT `bounce-staging.rallvo.com` → `"v=spf1 include:amazonses.com ~all"`.

- [ ] **Step 1: Failing tests:**
  - `run "mail_from_is_staging_subdomain"`: `mail_from_domain == "bounce-staging.rallvo.com"`;
  - `run "default_configuration_set"`: the identity's `configuration_set_name == "rallvo-staging"`;
  - `run "dns_records_shape"`: `length(output.dns_records) == 5`, and one record has `type == "MX"` and a value containing `feedback-smtp.us-east-1.amazonses.com` (use `override_resource` for the DKIM tokens);
  - `run "ses_can_publish_alerts"`: the decoded topic policy has a statement with `Principal.Service == "ses.amazonaws.com"`, `Action` including `SNS:Publish`, and an `aws:SourceArn` condition equal to the configuration set ARN.
- [ ] **Step 2–4:** check.sh FAIL → implement → PASS.
- [ ] **Step 5:** Commit, after approval: `feat(infra): SES email module`

### Task 7: Observability module

**Files:** `infra/modules/observability/*`, `tests/observability.tftest.hcl`

**Interfaces:**

- Input: `env`, `alert_email` (string, no default, `sensitive = true`), `monthly_budget_usd` (default 75), `alb_arn_suffix`, `target_group_arn_suffix`, `db_instance_id`.
- Resources:
  - `aws_sns_topic.alerts` (`rallvo-staging-alerts`) with an email subscription to `alert_email`;
  - an `aws_budgets_budget` with three notifications (80 actual, 100 actual, 100 forecast) to `alert_email`;
  - CloudWatch alarms, each with the topic as its action:
    - `HTTPCode_ELB_5XX_Count` ≥ 5 in 5 minutes;
    - `HealthyHostCount` < 1 for 5 minutes;
    - RDS `FreeStorageSpace` < 2 GiB;
    - RDS `CPUUtilization` > 80 for 15 minutes.
- Output: `alert_topic_arn`.
- Note on wiring: email needs `alert_topic_arn`, and observability needs ALB and DB ids. The staging root creates the observability module first (with alarm inputs as module outputs from later modules); Terraform's graph handles it. If it would be circular, move the topic into its own tiny `alerts` resource in the root.

- [ ] **Step 1: Failing tests:**
  - `run "budget_amount_and_alerts"`: `limit_amount == "75"`; 3 notifications; thresholds `[80, 100, 100]`;
  - `run "health_alarm"`: an alarm on `HealthyHostCount` with `comparison_operator == "LessThanThreshold"` and threshold 1;
  - `run "alert_email_validated"`: `variables { alert_email = "not-an-email" }` → `expect_failures = [var.alert_email]`. This needs a `validation` block (the value must match `^[^@\s]+@[^@\s]+$`).
- [ ] **Step 2–4:** check.sh FAIL → implement → PASS.
- [ ] **Step 5:** Commit, after approval: `feat(infra): alerts, alarms and budget`

### Task 8: Staging root

**Files:** `infra/envs/staging/{versions,backend,main,variables,outputs,secrets}.tf`, `terraform.tfvars`, `private.auto.tfvars.example`, `tests/staging.tftest.hcl`

**Interfaces:**

- `backend.tf`: `backend "s3"` with `bucket` passed through `-backend-config` (the README shows how; no account id is committed), `key = "staging/terraform.tfstate"`, `region = "us-east-1"`, `use_lockfile = true`, `encrypt = true`.
- `secrets.tf`: `aws_secretsmanager_secret` (no versions), with `recovery_window_in_days = 7`, for:
  - `rallvo/staging/DATABASE_URL`, `MIGRATOR_DATABASE_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_GROUP_PASS` and `SENTRY_DSN`;
  - `rallvo/staging/db/app` and `rallvo/staging/db/migrator`: JSON `{"password": "..."}`, filled by the founder with generated passwords and read by `db-bootstrap`.
  - That's 8 secret resources in total.
- `main.tf` wires network → database → email/observability → api_service, with `plain_env` exactly as in Global Constraints and `secret_env` mapping the 5 names to those ARNs.
- `variables.tf`: `api_desired_count` (default 0), `alert_email` (no default).
- `terraform.tfvars`: only non-personal values, or empty.
- `private.auto.tfvars.example`: `alert_email = "you@example.test"`.
- Outputs:
  - `acm_validation_records` (from the certificate only);
  - `ses_dns_records` (from the SES identity and MAIL FROM only);
  - `api_cname_record` = `{ name = "api.staging.rallvo.com", type = "CNAME", value = module.api_service.alb_dns_name }`, which exists only after the full apply;
  - `ecr_repository_url`, `cluster_name`, `service_name`, `app_task_family`, `migrate_task_family`;
  - `public_subnet_ids`, `task_sg_id` (the deploy workflow needs these for `run-task`);
  - `secret_arns` (map; ARNs aren't secret);
  - `db_endpoint`, `db_master_secret_arn`.

- [ ] **Step 1: Failing tests** (`staging.tftest.hcl`, mocked provider, with `variables { alert_email = "alerts@example.test" }`):
  - `run "plain_env_matches_spec"`: the app container's environment includes `APP_ENV=staging`, `TRUST_PROXY=1`, `ORGANIZER_APP_ENABLED=true`, `FRONTEND_URL=https://staging.rallvo.com`, `EMAIL_PROVIDER=ses`, `PAYMENTS_PROVIDER=stripe`, `PAYMENTS_RECONCILE_ENABLED=true`;
  - `run "secrets_no_values"`: exactly 8 `aws_secretsmanager_secret` resources and no secret versions. The app container's `secrets` names equal `["DATABASE_URL","SENTRY_DSN","STRIPE_PRICE_GROUP_PASS","STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET"]` (sorted), and the app's `DATABASE_URL` points at `rallvo/staging/DATABASE_URL`, not the migrator secret;
  - `run "dns_outputs_split"`: `output.api_cname_record.name == "api.staging.rallvo.com"` with type `CNAME`. `acm_validation_records` and `ses_dns_records` don't reference the ALB; the reviewer checks that by reading.
- [ ] **Step 2–4:** check.sh FAIL → implement → PASS.
- [ ] **Step 5:** Commit, after approval: `feat(infra): staging environment root`

### Task 9: Migrate image stage and the deploy workflow

**Files:** Modify `apps/api/Dockerfile`; Create `.github/workflows/deploy-api.yml`

**Interfaces:**

- **Dockerfile:**
  - add `FROM node:26-alpine AS migrate`, with `apk add --no-cache openssl postgresql17-client`;
  - it gets a self-contained Prisma CLI through `pnpm --filter @rallvo/database deploy /migrate` in the build stage. That command copies real files, not symlinks into `/repo/node_modules/.pnpm`. Prisma stays a devDependency, so use the non-prod deploy, then prune;
  - it also copies `infra/db/bootstrap.sql` to `db/bootstrap.sql`;
  - the `PATH` includes the deployed `node_modules/.bin`; it runs as user `node`;
  - keep `runtime` as the **last** stage, so a plain `docker build` still produces the app image.
- **`infra/db/bootstrap.sql`** (psql, idempotent):
  - create `rallvo_migrator` and `rallvo_app` with `LOGIN` and passwords from `:'migrator_password'` / `:'app_password'`, passed as `-v` from the env (`\getenv`). If a role exists, `ALTER ROLE ... PASSWORD`;
  - `GRANT CONNECT` on the database to both;
  - `ALTER SCHEMA public OWNER TO rallvo_migrator`;
  - `GRANT USAGE ON SCHEMA public TO rallvo_app`;
  - `ALTER DEFAULT PRIVILEGES FOR ROLE rallvo_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO rallvo_app`, plus the same for `USAGE, SELECT ON SEQUENCES`;
  - grants on existing tables and sequences, for re-runs.
- **`infra/scripts/migrate-result.sh`:** reads the `run-task` JSON, then the final `describe-tasks` JSON. It exits 0 only when `failures` is empty, there is exactly one task, `lastStatus == "STOPPED"`, and `containers[0].exitCode == 0` (a number, not null). Otherwise it prints the reason, including `stoppedReason`.
- **Workflow:**
  - `on: push: branches: [staging]`, with paths `apps/api/**`, `packages/**`, `pnpm-lock.yaml`, `apps/api/Dockerfile`, `.github/workflows/deploy-api.yml`; plus `workflow_dispatch`;
  - `concurrency: deploy-api-staging` with `cancel-in-progress: false`;
  - the job uses `runs-on: ubuntu-24.04-arm` (native arm64, so no QEMU emulation), `environment: staging` and `permissions: id-token: write, contents: read`.
- **Steps:**
  1. checkout;
  2. `configure-aws-credentials` with `role-to-assume: ${{ vars.AWS_DEPLOY_ROLE_ARN }}` and region us-east-1;
  3. ECR login;
  4. `docker buildx build --platform linux/arm64` for the targets `runtime` → `:${sha}` and `migrate` → `:${sha}-migrate`, then push;
  5. register a migrate task definition revision. Start from `describe-task-definition --task-definition rallvo-api-migrate-staging` (the latest revision, which includes any Terraform change), keep only the registrable fields (drop `taskDefinitionArn`, `revision`, `status`, `requiresAttributes`, `compatibilities`, `registeredAt`, `registeredBy`, `deregisteredAt`), and swap the image with `jq`;
  6. `aws ecs run-task` using the subnets and SG from the environment variables `STAGING_SUBNET_IDS` and `STAGING_TASK_SG_ID`. Poll `describe-tasks` every 15 s for up to 20 minutes until `STOPPED`, then pass both JSON documents to `infra/scripts/migrate-result.sh`. **If it is not 0, print the CloudWatch log stream and fail**;
  7. register an app task definition revision the same way, from the latest `rallvo-api-staging`, with the new image and `SENTRY_RELEASE=${sha}`;
  8. `aws ecs update-service --task-definition <new arn>`, then `aws ecs wait services-stable`.

- [ ] **Step 1: Failing test** `infra/scripts/migrate-result.test.sh`, using fixture JSON files. Each case states its expected exit code:
  - a clean exit `0` → exit 0;
  - `exitCode` 1 → exit 1;
  - `exitCode` null with `stoppedReason` "CannotPullContainerError" → exit 1;
  - `failures` non-empty with `tasks` empty → exit 1;
  - `lastStatus` "RUNNING" (timeout) → exit 1.

  Run it → FAIL. Implement `migrate-result.sh` → PASS. Add it to `check.sh`.

- [ ] **Step 2:** Local Docker proof, with no AWS, against a throwaway database `rallvo_bootstrap_test` on the local Postgres (127.0.0.1:5433). On Docker Desktop for Mac, use `host.docker.internal:5433`, not `--network host`.
  - `docker build --target migrate -f apps/api/Dockerfile -t rallvo-migrate-check .`;
  - run `db/bootstrap.sql` as the local superuser with test passwords → both roles exist. Run it a second time → no error (idempotent);
  - run the migrate image with `DATABASE_URL` as `rallvo_migrator` → exit 0, and migrations are applied;
  - as `rallvo_app`: `INSERT` and `SELECT` on `"Organizer"` succeed, and `CREATE TABLE x(id int)` fails with "permission denied";
  - `docker build -f apps/api/Dockerfile -t rallvo-api-check .` still produces the app image, and its boot check passes;
  - drop the throwaway database and both images. **Never touch the `rallvo` or `rallvo_test` databases.**
- [ ] **Step 3:** actionlint through Docker → 0 problems. Read the workflow once more against Review Focus #5: no step after run-task executes unless `migrate-result.sh` exits 0.
- [ ] **Step 4:** Commit, after approval: `ci(api): migrate image stage and staging deploy workflow`

### Task 10: Founder runbook and docs

**Files:** Create `infra/README.md`, `infra/scripts/build-database-url.sh`; Modify `docs/deployment.md` (link to the README; staging API row = ECS Fargate us-east-1; DNS stays in Vercel)

**Interfaces:** the README sections, in order. Every AWS command uses `--profile rallvo-staging`.

- (a) Prerequisites: Organizations, the `rallvo-staging` account, Identity Center, `aws configure sso`, MFA, and the Billing → Credits check.
- (b) **GitHub first:** create the `staging` environment and restrict its deployment branches to `staging`. This must happen before (c), so no other branch can claim the environment the deploy role trusts.
- (c) Bootstrap: `terraform init` → `apply` → migrate the state into the bucket.
- (d) First staging apply, run as a targeted apply:
  - `-target=module.api_service.aws_acm_certificate.api -target=module.email`, then `terraform output acm_validation_records` and `terraform output ses_dns_records`;
  - add them in Vercel;
  - then the full `apply`. It waits until the certificate validates, up to 45 minutes;
  - then add `terraform output api_cname_record` in Vercel.
- (e) **Confirm the AWS alert subscription email** (from "AWS Notifications"). Without it, no alerts arrive.
- (f) Database roles and secrets:
  - generate two passwords (`openssl rand -hex 32`, which is URL-safe), and put them in `rallvo/staging/db/app` and `rallvo/staging/db/migrator` as `{"password":"..."}`;
  - run the `db-bootstrap` task once (an `aws ecs run-task` command, with the subnets and SG from outputs), and check its log says it finished;
  - build both URLs with `build-database-url.sh`, and put them in `DATABASE_URL` and `MIGRATOR_DATABASE_URL`;
  - then put the Stripe and Sentry secret values.
- (g) Stripe staging webhook endpoint (9 events, linked to docs/deployment.md) and Price.
- (h) SES production access request.
- (i) GitHub environment variables `AWS_DEPLOY_ROLE_ARN`, `STAGING_SUBNET_IDS` and `STAGING_TASK_SG_ID`, taken from outputs.
- (j) First deploy (`workflow_dispatch`). Then, once only, `aws ecs update-service --cluster rallvo-staging --service rallvo-api --desired-count 1`, then `curl https://api.staging.rallvo.com/health` → ok. The first deploy's "stable" check runs with 0 tasks, so this `/health` check is the real proof.
- (k) **After any Terraform change to task settings** (env, secrets, size), run the deploy workflow, which rolls it out. Migrations must be backwards-compatible (expand, then contract).
- (l) Vercel staging env vars.
- (m) Verification: `/health`, a sign-in email with DKIM passing, a Stripe test payment.
- (n) Rollback and break-glass:
  - redeploy a previous SHA;
  - a one-off psql through ECS Exec is **not** enabled; use a migrate-style one-off task instead.
- (o) Teardown note: deletion protection, and the final snapshot.

**`build-database-url.sh <user> <host> [extra-query]`:**

- Input: the password JSON `{"password":"..."}` on stdin.
- Output: `postgresql://<user>:<urlencoded password>@<host>:5432/rallvo?sslmode=require<extra>` on stdout.
- It uses `jq -r '@uri'` for the password.
- It never echoes anything else and never writes a file.
- The README uses it with `rallvo_app <host> '&connection_limit=5'` and with `rallvo_migrator <host>`.

- [ ] **Step 1: Failing test:** `infra/scripts/build-database-url.test.sh`.
  - Feed in `{"password":"p@ss/w:rd?#"}` with args `rallvo_app db.example.test '&connection_limit=5'` → it prints exactly `postgresql://rallvo_app:p%40ss%2Fw%3Ard%3F%23@db.example.test:5432/rallvo?sslmode=require&connection_limit=5`.
  - With `rallvo_migrator db.example.test` → it prints the URL with no `connection_limit`.
- [ ] **Step 2:** Run it → FAIL. **Step 3:** implement. **Step 4:** Run it → PASS. Add this test to `check.sh`.
- [ ] **Step 5:** `bash infra/scripts/check.sh` → PASS, and `pnpm format:check` → PASS.
- [ ] **Step 6:** Commit, after approval: `docs(infra): founder runbook for staging`

### Task 11: Final review (controller)

- [ ] `/code-review high` plus multi-llm-review (code) on `feature/staging-infra` against its base. Fix what holds up, with one fix wave and one re-review.
- [ ] Present the diff and the PR text. Open the PR into `staging` only after approval.
- [ ] The founder then follows `infra/README.md`. Claude helps by reading only the non-secret output the founder pastes back.

## Not in this plan

- Production infrastructure (`envs/production`, the second account).
- Terraform plan or apply in CI.
- ECS Exec, a bastion host, autoscaling and WAF.
