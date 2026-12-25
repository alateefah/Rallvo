# Rallvo staging infrastructure: founder runbook

This is the step-by-step guide to build Rallvo's **staging** environment on AWS. You run every
command yourself, in order. Nothing here is automated except the deploy workflow, which only starts
working after step (j).

- Region: `us-east-1`. Everything is tagged `Project=rallvo`, `Env=staging`, `ManagedBy=terraform`.
- Every AWS command uses `--profile rallvo-staging`. Every Terraform command runs with
  `AWS_PROFILE=rallvo-staging` in the environment, so export it once per terminal:

  ```bash
  export AWS_PROFILE=rallvo-staging
  aws sso login --profile rallvo-staging
  ```

  Repeat the `aws sso login` whenever the session expires.

- Tools on your machine: AWS CLI v2, Terraform `>= 1.10, < 2.0`, `jq`, `openssl`, Docker with
  buildx, `curl`.
- Placeholders you replace: `<account-id>` (the 12-digit staging account id), `<ecr-url>`,
  `you@example.test`. Never commit real values to this public repository.
- Never paste a password, key or secret into a chat, an issue or a commit. Every secret below is
  generated or pasted straight into Secrets Manager.

What Terraform builds (summary): a VPC with 2 public and 2 private subnets (no NAT gateway), an RDS
PostgreSQL 17 instance (private, deletion protection on), an ECS Fargate cluster `rallvo-staging`
with the service `rallvo-api` behind an Application Load Balancer, an ECR repository `rallvo-api`,
SES for email, ten empty Secrets Manager secrets, and alerts (SNS email, budget, CloudWatch alarms).

## (a) Prerequisites

1. In your existing AWS account (the one holding the Activate credits), which becomes the
   **management account** and runs no workloads:
   - Turn on MFA for the root user. Never create root access keys.
   - Create an AWS Organization.
   - Create a member account named `rallvo-staging` (use an email alias you control).
2. Billing, then Credits: confirm the Activate credits apply to the member account's usage. Under
   consolidated billing they normally do. If they do not, stop and sort it out before going on.
3. Enable **IAM Identity Center**. Create a user for yourself and give it admin access to the
   `rallvo-staging` account. Turn on MFA for that user.
4. Configure the CLI profile and sign in:

   ```bash
   aws configure sso
   aws sso login --profile rallvo-staging
   aws sts get-caller-identity --profile rallvo-staging
   ```

   In `aws configure sso`, use the profile name `rallvo-staging` and region `us-east-1`.
   The last command prints the staging account id. Use it wherever `<account-id>` appears below,
   and check that it is the `rallvo-staging` account and not the management account.

## (b) GitHub first: the `staging` environment

Do this **before** step (c). The deploy role trusts only GitHub jobs running in the `staging`
environment, so no other branch may be able to create that environment first.

1. In GitHub: repository `alateefah/Rallvo`, Settings, Environments, New environment, name it
   `staging`.
2. Under Deployment branches and tags, choose "Selected branches and tags" and add the single rule
   `staging`.
3. Do not add secrets. The variables come later, in step (i).

## (c) Bootstrap: state bucket and deploy role

The bootstrap root creates the Terraform state bucket and the GitHub OIDC deploy role. The role
trusts the repository by its **immutable** GitHub id (`github_repo` in `variables.tf`), because this
repository uses GitHub's immutable OIDC subject. If the deploy fails with "Not authorized to perform
sts:AssumeRoleWithWebIdentity", compare `github_repo` with
`gh api repos/alateefah/Rallvo/actions/oidc/customization/sub`. It starts on
local state, then moves its state into the bucket it created.

```bash
cd "$(git rev-parse --show-toplevel)/infra/bootstrap"
terraform init
terraform plan
terraform apply
terraform output
```

Review the plan before you type `yes`. Note the two outputs: `state_bucket`
(`rallvo-staging-tfstate-<account-id>`) and `deploy_role_arn`.

Now migrate the state into the bucket:

1. Edit `infra/bootstrap/versions.tf`: uncomment the `backend "s3"` block, and leave its `bucket`
   line as the placeholder. Do not commit this edit, and never write the account id into the file.
2. Run (answer `yes` when asked to copy the local state):

   ```bash
   terraform init -migrate-state -backend-config="bucket=rallvo-staging-tfstate-<account-id>"
   ```

3. Check, then remove the leftover local state:

   ```bash
   terraform state list
   rm -f terraform.tfstate terraform.tfstate.backup
   ```

   `terraform state list` must list the bucket, role and policy resources.

## (d) First staging apply

```bash
cd "$(git rev-parse --show-toplevel)/infra/envs/staging"
cp private.auto.tfvars.example private.auto.tfvars
```

Edit `private.auto.tfvars` and set `alert_email` to the address that should receive alerts. The
file is gitignored: keep it that way, and never commit it.

Phase 2b (notification readiness) adds Web Push, which needs a VAPID key pair. The staging API will
not start without it, so do this **before** merging Phase 2b to staging, in this order:

1. Generate the key pair locally: `npx web-push generate-vapid-keys`. Keep the output out of the
   repo, your shell history notes and chat.
2. In `private.auto.tfvars`, set `vapid_public_key` (the **public** key) and `vapid_subject`.
   Use an `https://` subject, the site URL (for example `https://rallvo.com`). A `mailto:` address
   also works, but then the address is visible in the ECS task definition. Both are variables in
   `infra/envs/staging`; the example file shows the shape and holds no real values.
3. Run `terraform plan` and `terraform apply` (founder only). This creates the new, empty
   `rallvo/staging/VAPID_PRIVATE_KEY` secret. Nothing rolls out, because the service ignores
   task-definition changes until a deploy.
4. Immediately paste the **private** key into that secret (the step (f) script does not ask for
   it). Copy the private key to the clipboard, then:

   ```bash
   pbpaste | tr -d '\n' | aws secretsmanager put-secret-value --profile rallvo-staging \
     --secret-id rallvo/staging/VAPID_PRIVATE_KEY --secret-string file:///dev/stdin
   pbcopy </dev/null
   ```

   Any deploy to staging between steps 3 and 4 would fail to start, because the task now expects
   this secret to have a value.

5. Only then merge Phase 2b to staging.

Initialise with the state bucket (the bucket name is not committed, because it contains the account
id):

```bash
terraform init -backend-config="bucket=rallvo-staging-tfstate-<account-id>"
terraform plan
```

Review the plan. Then apply only the certificate and the email module first, so you can publish the
DNS records they need:

```bash
terraform apply \
  -target=module.api_service.aws_acm_certificate.api \
  -target=module.email
terraform output acm_validation_records
terraform output ses_dns_records
terraform output api_caa_record
```

Add these records in **Vercel** (the DNS stays there): Domains, `rallvo.com`, DNS Records.

- The CAA record from `api_caa_record`: type `CAA`, name `api.staging`, value `0 issue "amazon.com"`.
  **Without it the certificate fails with `CAA_ERROR`:** Vercel publishes CAA records for
  `rallvo.com` that allow only Let's Encrypt, Google and Sectigo to issue certificates. This record
  allows Amazon for the API name only; Vercel's own certificates are unaffected.
- The ACM validation CNAME from `acm_validation_records`.
- The 3 DKIM CNAMEs, and the `bounce-staging` MX and SPF TXT records from `ses_dns_records`.

Enter each record the way Vercel wants it:

- **Name:** relative to `rallvo.com`, without a trailing dot and without the `.rallvo.com` suffix
  (Vercel adds the domain). For example `_abc123.api.staging` or `bounce-staging`.
- **Value:** without a trailing dot. The ACM values printed by Terraform end with a dot
  (`...acm-validations.aws.`); strip it.
- **MX priority:** Vercel has a separate priority field. The `ses_dns_records` MX value reads
  `10 feedback-smtp...amazonses.com`: put `10` in the priority field and the host
  (`feedback-smtp...amazonses.com`) in the value.

Now run the full apply:

```bash
terraform apply
```

It waits in "certificate validation" until the ACM record has propagated, up to 45 minutes. This is
normal; leave it running. The RDS instance takes about 10 minutes more.

If it stops with `CAA_ERROR`, the CAA record above was missing. ACM never retries a failed
certificate, so add the CAA record, then request a new certificate and finish the apply:

```bash
terraform apply -replace=module.api_service.aws_acm_certificate.api
```

When it finishes, add the final record in Vercel:

```bash
terraform output api_alias_record
```

That is an **ALIAS** record for `api.staging` pointing at the load balancer (value without a
trailing dot). Use ALIAS, not CNAME: a CNAME cannot sit next to the CAA record, and the CAA record
must stay so the certificate can renew.

**Second plan check.** Run the plan again. It must say "No changes":

```bash
terraform plan
```

If the only difference is the budget limit changing `75` to `75.0` (or the reverse), do not apply
anything. Report it to me: it is a known possible provider quirk. Anything else that shows up is a
real problem; report that too.

**Expected alarm.** The CloudWatch alarm `rallvo-staging-healthy-hosts` fires from now until the
first deploy scales the service to 1 task (step j), because the service starts at 0 tasks. The alert
email it sends is expected.

## (e) Confirm the alert subscription

Terraform subscribes `alert_email` to the SNS topic `rallvo-staging-alerts`. AWS sends a
confirmation email from "AWS Notifications" to that address. **Open it and click "Confirm
subscription".** Without this, no alert (alarms, SES bounces, complaints) ever arrives. The budget
emails go out separately and need no confirmation.

## (f) Database roles and secrets

Every command in this step runs from the repo root:

```bash
cd "$(git rev-parse --show-toplevel)"
```

Terraform created ten empty secrets (containers only; it never sees a value). **All ten must have
a value before the first deploy, or the tasks cannot start.** They are:

| Secret                                   | Filled in step                       |
| ---------------------------------------- | ------------------------------------ |
| `rallvo/staging/db/app`                  | (f), generated by the script         |
| `rallvo/staging/db/migrator`             | (f), generated by the script         |
| `rallvo/staging/DATABASE_URL`            | (f), built from `db/app`             |
| `rallvo/staging/MIGRATOR_DATABASE_URL`   | (f), built from `db/migrator`        |
| `rallvo/staging/STRIPE_SECRET_KEY`       | (f), you paste it (Stripe test mode) |
| `rallvo/staging/STRIPE_WEBHOOK_SECRET`   | (g)                                  |
| `rallvo/staging/STRIPE_PRICE_GROUP_PASS` | (g)                                  |
| `rallvo/staging/SENTRY_DSN`              | (f), you paste it (staging Sentry)   |
| `rallvo/staging/CONTACT_NOTIFY_TO`       | (f), you paste it (enquiry inbox)    |
| `rallvo/staging/VAPID_PRIVATE_KEY`       | (d) Phase 2b step 4, you paste it    |

`CONTACT_NOTIFY_TO` is the inbox that receives website enquiries (the website branch needs it). It
is stored as a secret because it is an email address.

**Run one script.** From the repository root, with the SSO session logged in:

```bash
cd "$(git rev-parse --show-toplevel)"
bash infra/scripts/staging-db-setup.sh
```

It takes about 10 minutes, mostly the image build and the bootstrap task. In order, it:

1. builds and pushes the two bootstrap images (`<ecr-url>:bootstrap-migrate` for the db-bootstrap
   task, `<ecr-url>:bootstrap` for the first app start). It skips this when both are already in ECR.
   An ECR lifecycle rule keeps these two tags; the first deploy replaces them;
2. generates the two database role passwords (`openssl rand -hex 32`) straight into `db/app` and
   `db/migrator`, keeping any that already exist;
3. runs the `db-bootstrap` task once on on-demand Fargate. It creates (or updates) the
   `rallvo_migrator` and `rallvo_app` roles as the RDS master user, waits for it, prints its log
   and stops if the exit code is not `0`;
4. builds `DATABASE_URL` and `MIGRATOR_DATABASE_URL` from the passwords and the database host
   (`infra/scripts/build-database-url.sh`) and stores them;
5. asks for three values, with typing hidden: the Stripe **test-mode** secret key (`sk_test_...`;
   a live key is refused), the **staging** Sentry project DSN, and the inbox that receives website
   enquiries. Paste each one and press Enter, or press Enter on an empty line to skip it for now.
   Values already stored are kept and not asked for again;
6. prints the secret check: each secret's name and number of stored versions, never a value.

No value is printed or put on a command line, so nothing lands in your shell history. Running it
again is safe: it skips what is done. Flags: `--skip-images` (do not build images) and
`--rotate-passwords` (new role passwords; the task and both URLs are redone). If the API is
already running, start a new deployment after a rotation (step k), because running tasks keep the
old URL.

`STRIPE_WEBHOOK_SECRET` and `STRIPE_PRICE_GROUP_PASS` come from Stripe in step (g), so they show
`0` until then.

**If the db-bootstrap task fails** (the script stops and says so): a failing `CREATE ROLE` or
`ALTER ROLE` statement can end up in the RDS PostgreSQL log, **including that role's password**,
and the log keeps it until RDS log retention expires. So:

1. Check the RDS log for the failing statement:

   ```bash
   aws rds describe-db-log-files --profile rallvo-staging --db-instance-identifier rallvo-staging
   ```

   ```bash
   aws rds download-db-log-file-portion --profile rallvo-staging \
     --db-instance-identifier rallvo-staging --log-file-name <file-from-the-list> --output text
   ```

2. Fix the cause, then run `bash infra/scripts/staging-db-setup.sh --rotate-passwords --skip-images`
   so both roles get new passwords and both URLs are rebuilt.

If the script says the task did not start, run the task by hand without `--query` to read the
`failures` reason:

```bash
aws ecs run-task --profile rallvo-staging --cluster rallvo-staging \
  --task-definition "$(terraform -chdir=infra/envs/staging output -raw dbbootstrap_task_family)" \
  --capacity-provider-strategy capacityProvider=FARGATE,weight=1 --count 1 \
  --network-configuration "awsvpcConfiguration={subnets=[$(terraform -chdir=infra/envs/staging output -json public_subnet_ids | jq -r 'join(",")')],securityGroups=[$(terraform -chdir=infra/envs/staging output -raw task_sg_id)],assignPublicIp=ENABLED}"
```

**Secret check after step (g)** (prints counts only; every line must show `1` or more before the
first deploy):

```bash
for s in db/app db/migrator DATABASE_URL MIGRATOR_DATABASE_URL STRIPE_SECRET_KEY \
         STRIPE_WEBHOOK_SECRET STRIPE_PRICE_GROUP_PASS SENTRY_DSN CONTACT_NOTIFY_TO; do
  printf '%s: ' "$s"
  aws secretsmanager list-secret-version-ids --profile rallvo-staging \
    --secret-id "rallvo/staging/$s" --query 'length(Versions || `[]`)' --output text
done
```

## (g) Stripe: staging webhook endpoint and Price

Use Stripe **test mode** only.

1. **Webhook endpoint.** Dashboard, Developers, Webhooks, add an endpoint:
   - URL: `https://api.staging.rallvo.com/v1/payments/stripe/webhook`
   - Events: exactly the nine listed in [docs/deployment.md](../docs/deployment.md#stripe-setup-staging-test-mode)
     (`checkout.session.completed`, `checkout.session.async_payment_succeeded`,
     `checkout.session.async_payment_failed`, `checkout.session.expired`, `refund.created`,
     `refund.updated`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`).
   - Copy its signing secret (`whsec_...`) to the clipboard, then:

     ```bash
     pbpaste | tr -d '\n' | aws secretsmanager put-secret-value --profile rallvo-staging \
       --secret-id rallvo/staging/STRIPE_WEBHOOK_SECRET --secret-string file:///dev/stdin
     pbcopy </dev/null
     ```

2. **Price.** One Product (Rallvo Group Pass), one Price: one-time, CAD, unit amount `1499`,
   `tax_behavior: exclusive`. Details in docs/deployment.md. Copy its id (`price_...`) to the
   clipboard and store it:

   ```bash
   pbpaste | tr -d '\n' | aws secretsmanager put-secret-value --profile rallvo-staging \
     --secret-id rallvo/staging/STRIPE_PRICE_GROUP_PASS --secret-string file:///dev/stdin
   pbcopy </dev/null
   ```

## (h) SES: production access and alert check

New SES accounts start in the **sandbox** (mail only to verified addresses). Request production
access:

1. Wait until the DKIM records from step (d) verify (the identity `rallvo.com` shows "Verified" in
   SES, region us-east-1). This can take a few minutes after the DNS records exist.
2. SES console, Account dashboard, "Request production access". Mail type: transactional. Website:
   `https://rallvo.com`. Describe the use: sign-in links and payment receipts for users who asked
   for them; bounces and complaints go to an SNS topic and are alerted on; no marketing mail.
3. AWS usually answers within a day. Until it does, only verified addresses can receive staging mail.

The API's task role may send through any SES identity in the account (restricted to
`*@rallvo.com` senders and the staging configuration set). While SES is in the sandbox, SES also
checks permission against the recipient's verified identity, so a policy limited to the `rallvo.com`
identity would be denied.

**Alert check.** After the identity is verified, send one test to the SES mailbox simulator,
through the configuration set. It always bounces, and the bounce alert email must reach the
`alert_email` inbox within a few minutes (you confirmed the subscription in step e):

```bash
aws sesv2 send-email --profile rallvo-staging \
  --from-email-address noreply@rallvo.com \
  --destination ToAddresses=bounce@simulator.amazonses.com \
  --configuration-set-name rallvo-staging \
  --content 'Simple={Subject={Data=Staging bounce alert test},Body={Text={Data=Test}}}'
```

If no alert email arrives, check that the SNS subscription is confirmed and look in spam.

## (i) GitHub environment variables

Terraform outputs, copied into the GitHub `staging` environment (Settings, Environments, `staging`,
Environment variables). They are **variables, not secrets**: none is sensitive.

| Variable              | Value                                                               |
| --------------------- | ------------------------------------------------------------------- |
| `AWS_DEPLOY_ROLE_ARN` | output `deploy_role_arn` of `infra/bootstrap`                       |
| `STAGING_SUBNET_IDS`  | output `public_subnet_ids` of `infra/envs/staging`, comma-separated |
| `STAGING_TASK_SG_ID`  | output `task_sg_id` of `infra/envs/staging`                         |

Print the three values from the repository root:

```bash
terraform -chdir=infra/bootstrap output -raw deploy_role_arn
terraform -chdir=infra/envs/staging output -json public_subnet_ids | jq -r 'join(",")'
terraform -chdir=infra/envs/staging output -raw task_sg_id
```

Do not merge into `staging` until steps (f), (g) and (i) are all complete.

## (j) First deploy

1. **Trigger the first deploy by merging this branch into `staging`.** The workflow file
   `.github/workflows/deploy-api.yml` is on neither `main` nor `staging` yet, so the "Run workflow"
   button does not exist. The "Run workflow" (`workflow_dispatch`) button appears only once the
   file is on the default branch (`main`). Until then, a deploy is a push to `staging`. The push that
   merges `feature/staging-infra` into `staging` touches the workflow file, so **that push is the
   first deploy**. It must happen only after steps (f) (all ten secrets have a value) and (i) (the
   three GitHub variables) are complete; otherwise it fails. Open the merge pull request into
   `staging` as usual and merge it when you are ready. The workflow builds both images, runs the
   migration as a one-off task, then rolls the service. Watch it under Actions, "Deploy API
   (staging)".
2. The service was created with 0 tasks, so the workflow's "stable" check passes with nothing
   running. It is **not** proof. **Once only**, start the service yourself:

   ```bash
   aws ecs update-service --profile rallvo-staging \
     --cluster rallvo-staging --service rallvo-api --desired-count 1
   aws ecs wait services-stable --profile rallvo-staging --cluster rallvo-staging --services rallvo-api
   ```

3. Check the real proof, `/health` (it is not under `/v1`):

   ```bash
   curl -fsS https://api.staging.rallvo.com/health
   ```

   It must answer ok. The `rallvo-staging-healthy-hosts` alarm returns to OK a few minutes later.

If the service does not become healthy, read the app log (stream prefix `app/`) in
`/rallvo/staging/api`, and the service events:

```bash
aws ecs describe-services --profile rallvo-staging --cluster rallvo-staging --services rallvo-api \
  --query 'services[0].events[:5].message' --output text
```

**Fargate Spot.** Staging's API runs on Fargate Spot. A rare Spot interruption stops the task and ECS
starts a replacement; the health alarm may blip. This is expected on staging.

**A stuck migration.** If a deploy's migration step times out (20 minutes), the workflow stops the
one-off task itself (`aws ecs stop-task`, reason "deploy timeout"), waits for it to stop, then fails.
If that step could not run (for example the workflow was cancelled), stop the task by hand:

```bash
aws ecs list-tasks --profile rallvo-staging --cluster rallvo-staging \
  --family rallvo-api-migrate-staging --desired-status RUNNING

aws ecs stop-task --profile rallvo-staging --cluster rallvo-staging \
  --task <task-arn-from-the-list> --reason "stuck migration"
```

Check the migration log first (stream `migrate/migrate/<task-id>` in `/rallvo/staging/api`). Fix the
cause, then deploy again (a push to `staging`, or "Run workflow" once the file is on `main`).

## (k) After any Terraform change to task settings

Changing the API's environment, secrets or size in Terraform creates a new task-definition revision,
but the service ignores it (`ignore_changes = [task_definition, desired_count]`). **Run the deploy
workflow to roll the change out.** It always starts from the latest revision of the family.

**Migrations must be backwards-compatible** with the API version still running (expand, then
contract; see docs/deployment.md). Old tasks keep serving while the migration runs and until the new
tasks are healthy. Add a column first, deploy, and only drop or rename in a later release.

## (l) Vercel: staging web environment variables

For the `staging` environment (branch `staging`, `staging.rallvo.com`):

| Variable                            | Value                            |
| ----------------------------------- | -------------------------------- |
| `ORGANIZER_APP_ENABLED`             | `true`                           |
| `NEXT_PUBLIC_ORGANIZER_APP_ENABLED` | `true`                           |
| `NEXT_PUBLIC_API_URL`               | `https://api.staging.rallvo.com` |
| `NEXT_PUBLIC_APP_URL`               | `https://staging.rallvo.com`     |
| `NEXT_PUBLIC_SITE_ENV`              | `staging`                        |

Redeploy the web app after setting them. `NEXT_PUBLIC_API_URL` has no `/v1`. See docs/deployment.md
for the other web variables. Never put a backend secret in Vercel.

## (m) Verification

- `curl -fsS https://api.staging.rallvo.com/health` answers ok.
- A sign-in email arrives from `noreply@rallvo.com`. In the message source, DKIM shows `pass` (and
  SPF passes for `bounce-staging.rallvo.com`). While SES is in the sandbox (see step h), use a verified
  address.
- A Stripe test-mode checkout (card `4242 4242 4242 4242`) on staging goes to paid through the real
  webhook: the Stripe endpoint shows 2xx deliveries.
- `terraform plan` in `infra/envs/staging` still says "No changes".

## (n) Rollback and break-glass

- **Roll back a bad release (redeploy a previous SHA):** in GitHub, Actions, open the last good
  "Deploy API (staging)" run and choose "Re-run all jobs". This works at any time, before or after
  the workflow reaches `main`. It deploys that run's commit; if its images are still in ECR (the
  last 20 are kept) they are reused, otherwise they are rebuilt from that commit. It also runs that
  commit's `prisma migrate deploy`, which is safe because migrations are backwards-compatible. If
  the run is too old to re-run, revert the bad commit on `staging` and push, which starts a normal
  deploy. No schema rollback is needed.
- **Database access:** a one-off `psql` through ECS Exec is **not** enabled. Use a one-off task with a
  command override instead. **Never register a new revision of the migrate family:** the deploy
  workflow copies the latest revision, so a changed command would run in the next deploy. The
  override applies to this one run only. The migrate image contains `psql` and gets `DATABASE_URL`
  from the migrator secret. Set the SQL, then run (from the repository root):

  ```bash
  SUBNETS="$(terraform -chdir=infra/envs/staging output -json public_subnet_ids | jq -r 'join(",")')"
  TASK_SG="$(terraform -chdir=infra/envs/staging output -raw task_sg_id)"
  : "${SUBNETS:?run terraform output first}" "${TASK_SG:?run terraform output first}"

  TASK_ARN="$(aws ecs run-task --profile rallvo-staging \
    --cluster rallvo-staging \
    --task-definition rallvo-api-migrate-staging \
    --capacity-provider-strategy capacityProvider=FARGATE,weight=1 \
    --count 1 \
    --network-configuration "awsvpcConfiguration={subnets=[$SUBNETS],securityGroups=[$TASK_SG],assignPublicIp=ENABLED}" \
    --overrides '{"containerOverrides":[{"name":"migrate","command":["sh","-c","psql \"$DATABASE_URL\" -c \"SELECT count(*) FROM _prisma_migrations\""]}]}' \
    --query 'tasks[0].taskArn' --output text)"
  echo "$TASK_ARN"
  ```

  Wait for it and read its output exactly as in step (f).3, but use the log stream
  `migrate/migrate/<task-id>`. The example is read-only; run anything that changes data only after
  taking a manual RDS snapshot.

- **Lost or exposed database password:** repeat (f) steps 2, 3 and 5 for that role, then deploy so
  the tasks pick up the new secret.

## (o) Teardown note

Teardown is deliberately hard. Before `terraform destroy` can work you must turn protections off **in
code** (and apply):

- `infra/modules/database/main.tf`: `deletion_protection = true` on the database. Set it to `false`
  and apply, or the destroy fails.
- `infra/bootstrap/main.tf`: the state bucket has `prevent_destroy = true`. Remove it before
  destroying the bootstrap root. That root's own state lives in that bucket, so destroy it last and
  only if you no longer need any Terraform state.

When the database is deleted it takes a **final snapshot** named `rallvo-staging-final`. A second
teardown fails on that name until you delete the old snapshot in RDS (only when you no longer need the
data). Secrets stay recoverable for 7 days after deletion. Empty the ECR repository first if the
destroy refuses to delete it. Order: `infra/envs/staging` first, then `infra/bootstrap`.
