#!/usr/bin/env bash
# Runbook step (f) in one go: database roles and the nine staging secrets.
# Run it yourself after the first `terraform apply` (step d). Safe to run again: it skips what is
# already done. It never prints a secret value; values you type are read hidden.
#
# Usage: bash infra/scripts/staging-db-setup.sh [--rotate-passwords] [--skip-images]
#   --rotate-passwords  generate new database role passwords even if they already exist
#   --skip-images       do not build or push the two bootstrap images
set -euo pipefail

PROFILE="rallvo-staging"
CLUSTER="rallvo-staging"
REPO_NAME="rallvo-api"
LOG_GROUP="/rallvo/staging/api"
export AWS_PROFILE="$PROFILE" # terraform reads it

rotate=0
skip_images=0
for arg in "$@"; do
  case "$arg" in
    --rotate-passwords) rotate=1 ;;
    --skip-images) skip_images=1 ;;
    *)
      echo "usage: staging-db-setup.sh [--rotate-passwords] [--skip-images]" >&2
      exit 2
      ;;
  esac
done

for cmd in aws terraform jq openssl docker git; do
  command -v "$cmd" >/dev/null || { echo "missing tool: $cmd" >&2; exit 1; }
done

cd "$(git rev-parse --show-toplevel)"
SCRIPTS="infra/scripts"

step() { printf '\n== %s ==\n' "$1"; }
awsc() { aws --profile "$PROFILE" "$@"; }
tfout() {
  local v
  v="$(terraform -chdir=infra/envs/staging output -raw "$1")"
  [ -n "$v" ] || { echo "terraform output $1 is empty: run step (d) first" >&2; exit 1; }
  printf '%s' "$v"
}
# 0 when the secret already holds a value.
has_value() {
  local n
  n="$(awsc secretsmanager list-secret-version-ids --secret-id "rallvo/staging/$1" \
    --query 'length(Versions || `[]`)' --output text | tr -d '[:space:]')"
  [ -n "$n" ] && [ "$n" != "0" ]
}
# Stores stdin as the secret value. The value never appears on a command line.
put_secret() {
  awsc secretsmanager put-secret-value --secret-id "rallvo/staging/$1" \
    --secret-string file:///dev/stdin >/dev/null
}
get_secret() {
  awsc secretsmanager get-secret-value --secret-id "rallvo/staging/$1" \
    --query SecretString --output text
}

step "Reading Terraform outputs"
ECR_URL="$(tfout ecr_repository_url)"
FAMILY="$(tfout dbbootstrap_task_family)"
TASK_SG="$(tfout task_sg_id)"
DB_HOST="$(tfout db_endpoint)"
SUBNETS="$(terraform -chdir=infra/envs/staging output -json public_subnet_ids | jq -r 'join(",")')"
[ -n "$SUBNETS" ] || { echo "terraform output public_subnet_ids is empty" >&2; exit 1; }
echo "ok"

step "1. Bootstrap images"
image_exists() {
  awsc ecr describe-images --repository-name "$REPO_NAME" --image-ids "imageTag=$1" \
    >/dev/null 2>&1
}
if [ "$skip_images" -eq 1 ]; then
  echo "skipped (--skip-images)"
elif image_exists bootstrap-migrate && image_exists bootstrap; then
  echo "both bootstrap images already in ECR, skipping"
else
  awsc ecr get-login-password --region us-east-1 \
    | docker login --username AWS --password-stdin "${ECR_URL%%/*}"
  for target in migrate runtime; do
    tag="bootstrap"
    [ "$target" = "migrate" ] && tag="bootstrap-migrate"
    docker buildx build --platform linux/arm64 --provenance=false --sbom=false \
      --target "$target" -f apps/api/Dockerfile -t "$ECR_URL:$tag" --push .
  done
fi

step "2. Database role passwords"
for s in db/app db/migrator; do
  if [ "$rotate" -eq 0 ] && has_value "$s"; then
    echo "$s: already set, keeping it"
  else
    openssl rand -hex 32 | jq -Rc '{password: .}' | put_secret "$s"
    echo "$s: new password generated"
  fi
done

step "3. db-bootstrap task (creates or updates the two database roles)"
TASK_ARN="$(awsc ecs run-task --cluster "$CLUSTER" --task-definition "$FAMILY" \
  --capacity-provider-strategy capacityProvider=FARGATE,weight=1 --count 1 \
  --network-configuration "awsvpcConfiguration={subnets=[$SUBNETS],securityGroups=[$TASK_SG],assignPublicIp=ENABLED}" \
  --query 'tasks[0].taskArn' --output text)"
if [ -z "$TASK_ARN" ] || [ "$TASK_ARN" = "None" ]; then
  echo "the task did not start. Run the run-task command in infra/README.md step (f) without --query to see why." >&2
  exit 1
fi
echo "started, waiting for it to finish (a few minutes)..."
awsc ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK_ARN"
EXIT_CODE="$(awsc ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK_ARN" \
  --query 'tasks[0].containers[0].exitCode' --output text)"
echo "--- task log ---"
awsc logs get-log-events --log-group-name "$LOG_GROUP" \
  --log-stream-name "dbbootstrap/dbbootstrap/${TASK_ARN##*/}" \
  --query 'events[].message' --output text | tr '\t' '\n' || echo "(log not available yet)"
echo "--- end of log ---"
if [ "$EXIT_CODE" != "0" ]; then
  cat >&2 <<EOF

db-bootstrap FAILED (exit code: $EXIT_CODE). Nothing after this step was changed.
A failed CREATE ROLE or ALTER ROLE can leave that role's password in the RDS log. Follow
"If the db-bootstrap task fails" in infra/README.md step (f), then run this script again with
--rotate-passwords --skip-images.
EOF
  exit 1
fi
echo "db-bootstrap finished OK"

step "4-5. Database URLs"
get_secret db/app | "$SCRIPTS/build-database-url.sh" rallvo_app "$DB_HOST" '&connection_limit=5' \
  | put_secret DATABASE_URL
echo "DATABASE_URL: stored"
get_secret db/migrator | "$SCRIPTS/build-database-url.sh" rallvo_migrator "$DB_HOST" \
  | put_secret MIGRATOR_DATABASE_URL
echo "MIGRATOR_DATABASE_URL: stored"

step "6. Values you paste (typing is hidden; press Enter on an empty line to skip for now)"
# Removes what a paste can carry around the value: bracketed-paste markers, CR, spaces, tabs.
clean_paste() {
  local v="$1"
  v="${v//$'\e[200~'/}"
  v="${v//$'\e[201~'/}"
  v="${v//$'\r'/}"
  v="${v#"${v%%[![:space:]]*}"}"
  v="${v%"${v##*[![:space:]]}"}"
  printf '%s' "$v"
}
# ask <secret> <prompt> <check-name>
ask() {
  local secret="$1" prompt="$2" check="$3" value=""
  if has_value "$secret"; then
    echo "$secret: already set, keeping it"
    return 0
  fi
  while :; do
    printf '%s: ' "$prompt"
    IFS= read -rs value || value=""
    echo
    value="$(clean_paste "$value")"
    if [ -z "$value" ]; then
      echo "$secret: skipped, still empty (run this script again to fill it)"
      return 0
    fi
    case "$check" in
      stripe) [[ "$value" == sk_test_* ]] && break
        echo "  must be a TEST-mode key starting with sk_test_ (staging never uses a live key)" ;;
      dsn) [[ "$value" == https://* ]] && break
        echo "  must be the staging Sentry DSN, starting with https://" ;;
      email) [[ "$value" == ?*@?*.?* && "$value" != *[[:space:]]* ]] && break
        echo "  must be one email address" ;;
    esac
  done
  printf '%s' "$value" | put_secret "$secret"
  echo "$secret: stored"
}
ask STRIPE_SECRET_KEY "Stripe test-mode secret key (sk_test_...)" stripe
ask SENTRY_DSN "Staging Sentry project DSN" dsn
ask CONTACT_NOTIFY_TO "Inbox that receives website enquiries" email
echo "STRIPE_WEBHOOK_SECRET and STRIPE_PRICE_GROUP_PASS come from Stripe in step (g)."

step "7. Secret check (number of stored versions; 0 means still empty)"
for s in db/app db/migrator DATABASE_URL MIGRATOR_DATABASE_URL STRIPE_SECRET_KEY \
  STRIPE_WEBHOOK_SECRET STRIPE_PRICE_GROUP_PASS SENTRY_DSN CONTACT_NOTIFY_TO; do
  n="$(awsc secretsmanager list-secret-version-ids --secret-id "rallvo/staging/$s" \
    --query 'length(Versions || `[]`)' --output text | tr -d '[:space:]')"
  printf '%s: %s\n' "$s" "${n:-?}"
done
echo
echo "Done. Every line must show 1 or more before the first deploy (the two Stripe values fill in step g)."
