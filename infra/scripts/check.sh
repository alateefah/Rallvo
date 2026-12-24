#!/usr/bin/env bash
# Offline Terraform checks. Never touches AWS: no credentials, no ~/.aws mount, no plan/apply.
# Usage: bash infra/scripts/check.sh   (run from anywhere; needs Docker and perl)
set -euo pipefail

TERRAFORM_IMAGE="hashicorp/terraform:1.17.3"
TFLINT_IMAGE="ghcr.io/terraform-linters/tflint:v0.66.0"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$REPO_ROOT"

# Writable, gitignored cache dirs (bind-mounted) so containers run as the host user.
mkdir -p infra/.cache/home infra/.cache/tf-plugins infra/.tflint.d/plugins

docker_run() {
  local workdir="$1" image="$2"
  shift 2
  local extra=()
  [ -n "${GITHUB_TOKEN:-}" ] && extra+=(-e GITHUB_TOKEN) # GitHub API rate limits for tflint --init
  docker run --rm --user "$(id -u):$(id -g)" -v "$REPO_ROOT":/w -w "/w/$workdir" \
    -e HOME=/w/infra/.cache/home \
    -e TF_PLUGIN_CACHE_DIR=/w/infra/.cache/tf-plugins \
    -e TFLINT_PLUGIN_DIR=/w/infra/.tflint.d/plugins \
    "${extra[@]+"${extra[@]}"}" "$image" "$@"
}
tf() { local d="$1"; shift; docker_run "$d" "$TERRAFORM_IMAGE" "$@"; }
tflint_run() { local d="$1"; shift; docker_run "$d" "$TFLINT_IMAGE" "$@"; }

has_tf() { compgen -G "$1/*.tf" >/dev/null || compgen -G "$1/*.tf.json" >/dev/null; }

# Discover roots and modules; skip any that do not exist or hold no .tf files yet.
dirs=()
for d in infra/bootstrap infra/envs/* infra/modules/*; do
  [ -d "$d" ] || continue
  has_tf "$d" || continue
  dirs+=("$d")
done

fail=0

echo "== grep gate =="
# Working-tree .tf / .tf.json (so a new file is caught before it is committed); gitignored ones too.
while IFS= read -r f; do
  perl infra/scripts/gate.pl "$f" || fail=1
done < <(find infra \( -name '*.tf' -o -name '*.tf.json' \) \
  -not -path '*/.terraform/*' -not -path '*/.cache/*' -not -path '*/.tflint.d/*' -not -path '*/tests/fixtures/*')
# tfvars: tracked or untracked-but-not-ignored files only. The founder's gitignored
# private.auto.tfvars (holds alert_email) must never fail the check.
while IFS= read -r f; do
  [ -f "$f" ] || continue
  case "$f" in *.example) continue ;; esac
  if grep -q '@' "$f"; then
    echo "forbidden: '@' in tfvars file $f (no emails in committed tfvars)"
    fail=1
  fi
done < <(git ls-files --cached --others --exclude-standard -- 'infra/*.tfvars' 'infra/*.tfvars.json')

if [ "${#dirs[@]}" -eq 0 ]; then
  echo "no terraform roots or modules yet; nothing else to check"
else
  for d in "${dirs[@]}"; do
    echo "== $d =="
    tf "$d" fmt -check -recursive || fail=1
    tf "$d" init -backend=false -input=false >/dev/null || fail=1
    tf "$d" validate || fail=1
    if [ -d "$d/tests" ]; then
      tf "$d" test || fail=1
    fi
  done
  echo "== tflint =="
  tflint_run infra --init --config=/w/infra/.tflint.hcl >/dev/null || fail=1
  tflint_run infra --recursive --config=/w/infra/.tflint.hcl || fail=1
fi

echo "== migrate-result.sh =="
bash infra/scripts/migrate-result.test.sh || fail=1

echo "== build-database-url.sh =="
bash infra/scripts/build-database-url.test.sh || fail=1

echo "== staging-db-setup.sh =="
bash infra/scripts/staging-db-setup.test.sh || fail=1

if [ "$fail" -ne 0 ]; then
  echo "check.sh: FAILED"
  exit 1
fi
echo "check.sh: OK"
