#!/usr/bin/env bash
# Decide whether a one-off migrate task succeeded.
# Usage: migrate-result.sh <run-task.json> <final-describe-tasks.json>
# Exit 0 only if both documents have empty failures[], the final one has exactly one task,
# lastStatus is STOPPED and containers[0].exitCode is the number 0. Anything else prints why
# and exits 1, so a deploy never rolls the service after a failed or missing migration.
set -uo pipefail

run_json="${1:?run-task JSON file}"
desc_json="${2:?describe-tasks JSON file}"

fail() {
  echo "migration FAILED: $*" >&2
  exit 1
}

jq -e . "$run_json" >/dev/null 2>&1 || fail "run-task output is not valid JSON"
jq -e . "$desc_json" >/dev/null 2>&1 || fail "describe-tasks output is not valid JSON"

n_run_fail="$(jq '(.failures // []) | length' "$run_json")"
[ "$n_run_fail" -eq 0 ] || fail "run-task reported failures: $(jq -c '.failures' "$run_json")"
n_run_tasks="$(jq '(.tasks // []) | length' "$run_json")"
[ "$n_run_tasks" -eq 1 ] || fail "run-task started $n_run_tasks tasks, expected exactly 1"

n_fail="$(jq '(.failures // []) | length' "$desc_json")"
[ "$n_fail" -eq 0 ] || fail "describe-tasks reported failures: $(jq -c '.failures' "$desc_json")"
n_tasks="$(jq '(.tasks // []) | length' "$desc_json")"
[ "$n_tasks" -eq 1 ] || fail "describe-tasks returned $n_tasks tasks, expected exactly 1"

status="$(jq -r '.tasks[0].lastStatus // "unknown"' "$desc_json")"
reason="$(jq -r '.tasks[0].stoppedReason // "none"' "$desc_json")"
[ "$status" = "STOPPED" ] || fail "task is $status, not STOPPED (timed out?); stoppedReason: $reason"

if ! jq -e '.tasks[0].containers[0].exitCode | type == "number"' "$desc_json" >/dev/null; then
  fail "container has no exit code; stoppedReason: $reason"
fi
code="$(jq -r '.tasks[0].containers[0].exitCode' "$desc_json")"
[ "$code" -eq 0 ] || fail "container exit code $code; stoppedReason: $reason"

echo "migration succeeded (exit code 0)"
