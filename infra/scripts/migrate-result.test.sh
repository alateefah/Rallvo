#!/usr/bin/env bash
# Tests for migrate-result.sh using fixture JSON. Needs jq. No AWS.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$HERE/migrate-result.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

RUN_OK='{"tasks":[{"taskArn":"arn:aws:ecs:us-east-1:111111111111:task/rallvo-staging/abc"}],"failures":[]}'
RUN_FAIL='{"tasks":[],"failures":[{"arn":"x","reason":"RESOURCE:FARGATE"}]}'

failed=0
# case <name> <expected exit> <run json> <describe json>
case_() {
  local name="$1" want="$2" run="$3" desc="$4" got
  printf '%s' "$run" >"$TMP/run.json"
  printf '%s' "$desc" >"$TMP/desc.json"
  "$SCRIPT" "$TMP/run.json" "$TMP/desc.json" >"$TMP/out.txt" 2>&1
  got=$?
  if [ "$got" -eq "$want" ]; then
    echo "ok   - $name"
  else
    echo "FAIL - $name (want exit $want, got $got)"
    sed 's/^/       /' "$TMP/out.txt"
    failed=1
  fi
}

task() { # <lastStatus> <containers json> [stoppedReason]
  printf '{"tasks":[{"lastStatus":"%s","stoppedReason":"%s","containers":%s}],"failures":[]}' "$1" "${3:-}" "$2"
}

case_ "clean exit 0" 0 "$RUN_OK" "$(task STOPPED '[{"name":"migrate","exitCode":0}]')"
case_ "exit code 1" 1 "$RUN_OK" "$(task STOPPED '[{"name":"migrate","exitCode":1}]' 'Essential container exited')"
case_ "null exit code (pull error)" 1 "$RUN_OK" "$(task STOPPED '[{"name":"migrate","exitCode":null}]' 'CannotPullContainerError')"
case_ "missing exit code" 1 "$RUN_OK" "$(task STOPPED '[{"name":"migrate"}]')"
case_ "run-task failures, no tasks" 1 "$RUN_FAIL" '{"tasks":[],"failures":[{"arn":"x","reason":"MISSING"}]}'
case_ "describe failures non-empty" 1 "$RUN_OK" '{"tasks":[{"lastStatus":"STOPPED","containers":[{"exitCode":0}]}],"failures":[{"reason":"MISSING"}]}'
case_ "still RUNNING (timeout)" 1 "$RUN_OK" "$(task RUNNING '[{"name":"migrate"}]')"
case_ "two tasks" 1 "$RUN_OK" '{"tasks":[{"lastStatus":"STOPPED","containers":[{"exitCode":0}]},{"lastStatus":"STOPPED","containers":[{"exitCode":0}]}],"failures":[]}'
case_ "stopped reason is printed" 1 "$RUN_OK" "$(task STOPPED '[{"exitCode":null}]' 'CannotPullContainerError')"
grep -q 'CannotPullContainerError' "$TMP/out.txt" || { echo "FAIL - stoppedReason not printed"; failed=1; }
case_ "empty input" 1 "" ""
case_ "no tasks launched" 1 '{"tasks":[],"failures":[]}' '{"tasks":[],"failures":[]}'

[ "$failed" -eq 0 ] && echo "migrate-result tests: OK" || { echo "migrate-result tests: FAILED"; exit 1; }
