#!/usr/bin/env bash
# Tests for staging-db-setup.sh. Offline: aws, terraform and docker are fakes on PATH that record
# calls and keep secrets in a temp folder. Never touches AWS. Needs jq and openssl.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$HERE/staging-db-setup.sh"

failed=0
ok() { echo "ok   - $1"; }
bad() { echo "FAIL - $1"; failed=1; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
BIN="$WORK/bin"
mkdir -p "$BIN"

# Fake terraform: only `output`.
cat >"$BIN/terraform" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *"output -raw ecr_repository_url") printf '111111111111.dkr.ecr.us-east-1.amazonaws.com/rallvo-api' ;;
  *"output -raw dbbootstrap_task_family") printf 'rallvo-staging-dbbootstrap' ;;
  *"output -raw task_sg_id") printf 'sg-test' ;;
  *"output -raw db_endpoint") printf 'db.example.test' ;;
  *"output -json public_subnet_ids") printf '["subnet-a","subnet-b"]' ;;
  *) echo "unexpected terraform call: $*" >&2; exit 1 ;;
esac
EOF

# Fake docker: records calls.
cat >"$BIN/docker" <<'EOF'
#!/usr/bin/env bash
[ "$1" = "login" ] && cat >/dev/null
echo "docker $*" >>"$FAKE_STATE/calls"
EOF

# Fake aws. Secrets live in $FAKE_STATE/secrets/<name with / as _>.
cat >"$BIN/aws" <<'EOF'
#!/usr/bin/env bash
echo "aws $*" >>"$FAKE_STATE/calls"
arg() { local want="$1"; shift; while [ $# -gt 0 ]; do [ "$1" = "$want" ] && { printf '%s' "$2"; return; }; shift; done; }
file() { local id; id="$(arg --secret-id "$@")"; printf '%s/secrets/%s' "$FAKE_STATE" "${id//\//_}"; }
[ "$1" = "--profile" ] && shift 2
case "$1 $2" in
  "secretsmanager list-secret-version-ids") [ -f "$(file "$@")" ] && printf "1${FAKE_CR:-}\n" || printf "0${FAKE_CR:-}\n" ;;
  "secretsmanager put-secret-value") cat >"$(file "$@")" ;;
  "secretsmanager get-secret-value") cat "$(file "$@")" ;;
  "ecr describe-images") [ -n "${FAKE_IMAGES_EXIST:-}" ] ;;
  "ecr get-login-password") echo fake-token ;;
  "ecs run-task") echo "arn:aws:ecs:us-east-1:111111111111:task/rallvo-staging/abc123" ;;
  "ecs wait") ;;
  "ecs describe-tasks") echo "${FAKE_BOOTSTRAP_EXIT:-0}" ;;
  "logs get-log-events") printf 'GRANT\tALTER DEFAULT PRIVILEGES\n' ;;
  *) echo "unexpected aws call: $*" >&2; exit 1 ;;
esac
EOF
chmod +x "$BIN"/*

# The script cds to the git top level; give it a throwaway repo that carries the URL builder.
REPO="$WORK/repo"
mkdir -p "$REPO/infra/scripts"
cp "$SCRIPT" "$HERE/build-database-url.sh" "$REPO/infra/scripts/"
git -C "$REPO" init -q

# run <state-dir> <stdin> [args...] — output in $OUT, exit code in $RC.
run() {
  local state="$1" input="$2"
  shift 2
  mkdir -p "$state/secrets"
  OUT="$(cd "$REPO" && printf '%s' "$input" | FAKE_STATE="$state" PATH="$BIN:$PATH" \
    bash infra/scripts/staging-db-setup.sh "$@" 2>&1)"
  RC=$?
}
secret() { cat "$1/secrets/rallvo_staging_$2" 2>/dev/null; }

KEY="sk_test_FAKEKEY123"
DSN="https://abc@o1.ingest.example.test/2"
MAIL="enquiries@example.test"

# 1. Fresh run: everything filled, nothing secret printed.
S1="$WORK/s1"
run "$S1" "$KEY"$'\n'"$DSN"$'\n'"$MAIL"$'\n'
[ "$RC" -eq 0 ] && ok "fresh run succeeds" || { bad "fresh run exit $RC"; echo "$OUT"; }
APP_PW="$(secret "$S1" db_app | jq -r .password)"
[ "${#APP_PW}" -eq 64 ] && ok "app password generated (64 hex)" || bad "app password: '${#APP_PW}' chars"
[ "$(secret "$S1" DATABASE_URL)" = "postgresql://rallvo_app:$APP_PW@db.example.test:5432/rallvo?sslmode=require&connection_limit=5" ] \
  && ok "DATABASE_URL built from db/app" || bad "DATABASE_URL wrong"
MIG_PW="$(secret "$S1" db_migrator | jq -r .password)"
[ "$(secret "$S1" MIGRATOR_DATABASE_URL)" = "postgresql://rallvo_migrator:$MIG_PW@db.example.test:5432/rallvo?sslmode=require" ] \
  && ok "MIGRATOR_DATABASE_URL built from db/migrator" || bad "MIGRATOR_DATABASE_URL wrong"
[ "$(secret "$S1" STRIPE_SECRET_KEY)" = "$KEY" ] && [ "$(secret "$S1" SENTRY_DSN)" = "$DSN" ] \
  && [ "$(secret "$S1" CONTACT_NOTIFY_TO)" = "$MAIL" ] && ok "typed values stored exactly" || bad "typed values wrong"
leak=0
for v in "$APP_PW" "$MIG_PW" "$KEY" "$DSN" "$MAIL"; do
  case "$OUT" in *"$v"*) leak=1 ;; esac
  grep -qF -- "$v" "$S1/calls" && leak=1
done
[ "$leak" -eq 0 ] && ok "no secret in output or on any command line" || bad "a secret value leaked"
grep -q "docker buildx build .*--target migrate .*:bootstrap-migrate --push" "$S1/calls" \
  && grep -q "docker buildx build .*--target runtime .*:bootstrap --push" "$S1/calls" \
  && ok "both bootstrap images built" || bad "bootstrap images not built"
grep -q "subnets=\[subnet-a,subnet-b\],securityGroups=\[sg-test\]" "$S1/calls" \
  && ok "bootstrap task uses Terraform subnets and SG" || bad "run-task network config wrong"

# 2. Second run: keeps passwords and typed values, skips images, asks nothing.
FAKE_IMAGES_EXIST=1 run "$S1" ""
[ "$RC" -eq 0 ] && ok "re-run succeeds" || { bad "re-run exit $RC"; echo "$OUT"; }
[ "$(secret "$S1" db_app | jq -r .password)" = "$APP_PW" ] && ok "re-run keeps the app password" || bad "re-run changed the password"
[ "$(secret "$S1" STRIPE_SECRET_KEY)" = "$KEY" ] && ok "re-run keeps typed values" || bad "re-run changed a typed value"
case "$OUT" in *"already in ECR"*) ok "re-run skips images already pushed" ;; *) bad "re-run rebuilt images" ;; esac

# 3. --rotate-passwords replaces both passwords and rebuilds the URLs.
run "$S1" "" --rotate-passwords --skip-images
NEW_PW="$(secret "$S1" db_app | jq -r .password)"
[ "$RC" -eq 0 ] && [ "$NEW_PW" != "$APP_PW" ] && grep -qF "$NEW_PW@" "$S1/secrets/rallvo_staging_DATABASE_URL" \
  && ok "--rotate-passwords replaces password and URL" || bad "--rotate-passwords did not rotate"

# 4. Bootstrap failure stops before the URLs and typed values.
S4="$WORK/s4"
FAKE_BOOTSTRAP_EXIT=1 run "$S4" "$KEY"$'\n'
[ "$RC" -ne 0 ] && ok "bootstrap failure exits non-zero" || bad "bootstrap failure exit 0"
[ ! -f "$S4/secrets/rallvo_staging_DATABASE_URL" ] && [ ! -f "$S4/secrets/rallvo_staging_STRIPE_SECRET_KEY" ] \
  && ok "nothing stored after a failed bootstrap" || bad "stored values after a failed bootstrap"
case "$OUT" in *"--rotate-passwords"*) ok "failure explains the next step" ;; *) bad "no guidance on failure" ;; esac

# 5. A live Stripe key is refused, then a blank line skips.
S5="$WORK/s5"
run "$S5" "sk_live_NOPE"$'\n\n\n\n' --skip-images
[ "$RC" -eq 0 ] && [ ! -f "$S5/secrets/rallvo_staging_STRIPE_SECRET_KEY" ] && ok "live Stripe key refused" || bad "live key accepted"
case "$OUT" in *sk_live_NOPE*) bad "refused key was echoed" ;; *) ok "refused key not echoed" ;; esac

# 6. A count that ends in CR (as the AWS CLI can print on a terminal) still reads as empty, and the
#    secret check prints name and count on one line.
S6="$WORK/s6cr"
FAKE_CR=$'\r' run "$S6" "" --skip-images
APP6="$(secret "$S6" db_app | jq -r .password 2>/dev/null)"
[ "$RC" -eq 0 ] && [ "${#APP6}" -eq 64 ] && ok "CR in the count does not hide an empty secret" || bad "CR count: password not generated"
case "$OUT" in *$'DATABASE_URL: 1\n'*) ok "secret check prints name and count on one line" ;; *) bad "secret check line garbled" ;; esac

# 7. Pasted values lose surrounding spaces, CR and bracketed-paste markers.
S7="$WORK/s7"
run "$S7" $'\e[200~  '"$KEY"$' \r\e[201~\n'"  $DSN  "$'\n'"$MAIL"$'\r\n' --skip-images
[ "$(secret "$S7" STRIPE_SECRET_KEY)" = "$KEY" ] && [ "$(secret "$S7" SENTRY_DSN)" = "$DSN" ] \
  && [ "$(secret "$S7" CONTACT_NOTIFY_TO)" = "$MAIL" ] && ok "pasted values are trimmed before storing" || bad "pasted values not trimmed"

# 8. Unknown flag.
run "$WORK/s8" "" --bogus
[ "$RC" -eq 2 ] && ok "unknown flag exits 2" || bad "unknown flag exit $RC"

[ "$failed" -eq 0 ] && echo "staging-db-setup.test.sh: OK" || { echo "staging-db-setup.test.sh: FAILED"; exit 1; }
