#!/usr/bin/env bash
# Tests for build-database-url.sh. Needs jq. No AWS.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$HERE/build-database-url.sh"

failed=0
# check <name> <expected stdout> <stdin> <args...>
check() {
  local name="$1" want="$2" input="$3" got
  shift 3
  got="$(printf '%s' "$input" | "$SCRIPT" "$@" 2>&1)"
  if [ "$got" = "$want" ]; then
    echo "ok   - $name"
  else
    echo "FAIL - $name"
    echo "       want: $want"
    echo "       got:  $got"
    failed=1
  fi
}

PW='{"password":"p@ss/w:rd?#"}'
check "app URL with connection limit" \
  'postgresql://rallvo_app:p%40ss%2Fw%3Ard%3F%23@db.example.test:5432/rallvo?sslmode=require&connection_limit=5' \
  "$PW" rallvo_app db.example.test '&connection_limit=5'
check "migrator URL without extra query" \
  'postgresql://rallvo_migrator:p%40ss%2Fw%3Ard%3F%23@db.example.test:5432/rallvo?sslmode=require' \
  "$PW" rallvo_migrator db.example.test

# The URL must carry no trailing newline (it is stored as a secret value). "$(...)" would hide one.
out="$(printf '%s' "$PW" | "$SCRIPT" rallvo_app db.example.test; printf x)"
if [ "${out: -1}" = "x" ] && [ "${out%x}" = 'postgresql://rallvo_app:p%40ss%2Fw%3Ard%3F%23@db.example.test:5432/rallvo?sslmode=require' ]; then
  echo "ok   - no trailing newline"
else
  echo "FAIL - output must end without a newline"; failed=1
fi

# Missing arguments or a missing password must fail and print nothing on stdout.
fails() { # <name> <stdin> <args...>
  local name="$1" input="$2" out rc
  shift 2
  out="$(printf '%s' "$input" | "$SCRIPT" "$@" 2>/dev/null)"
  rc=$?
  if [ "$rc" -ne 0 ] && [ -z "$out" ]; then
    echo "ok   - $name"
  else
    echo "FAIL - $name (exit $rc, stdout: '$out')"; failed=1
  fi
}
fails "missing host fails with empty stdout" "$PW" rallvo_app
fails "missing password fails with empty stdout" '{}' rallvo_app db.example.test
fails "empty password fails with empty stdout" '{"password":""}' rallvo_app db.example.test

exit "$failed"
