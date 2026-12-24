#!/usr/bin/env bash
# Builds a DATABASE_URL from a password secret. Reads {"password":"..."} on stdin and prints
# the URL on stdout; nothing else is printed and no file is written.
# Usage: build-database-url.sh <user> <host> [extra-query]
#   e.g. ... | build-database-url.sh rallvo_app <host> '&connection_limit=5'
set -euo pipefail

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  echo "usage: build-database-url.sh <user> <host> [extra-query]" >&2
  exit 2
fi
user="$1" host="$2" extra="${3:-}"

password="$(jq -r '.password // empty | @uri')"
if [ -z "$password" ]; then
  echo "build-database-url.sh: no password in the JSON on stdin" >&2
  exit 1
fi

printf 'postgresql://%s:%s@%s:5432/rallvo?sslmode=require%s' "$user" "$password" "$host" "$extra"
