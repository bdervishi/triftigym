#!/usr/bin/env bash
# Runs every migration and every SQL test in a fresh, disposable database of a local PostgreSQL server.
# Connection through the usual PG* variables (PGHOST, PGUSER, PGPASSWORD); the user must be a superuser.
# It creates its own database, drops only that one, and refuses servers that are not on this machine.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${PGHOST:-local}" in local|localhost|127.0.0.1|/*) ;; *) echo "Refusing to run against $PGHOST: only a local test server is allowed." >&2; exit 1 ;; esac
unset PGSERVICE PGHOSTADDR PGDATABASE

db="gymora_sqltest_$$"
logs="$(mktemp -d)"
createdb "$db"
trap 'dropdb --if-exists --force "$db"; rm -rf "$logs"' EXIT
run() { psql -X -q -v ON_ERROR_STOP=1 -d "$db" "$@"; }

run < supabase/tests/helpers/bootstrap.sql
# One transaction per migration, like the Supabase SQL editor.
for file in supabase/migrations/*.sql; do
  run -1 < "$file" > "$logs/out" 2>&1 || { cat "$logs/out" >&2; echo "FAILED  $file" >&2; exit 1; }
done
echo "ok      $(ls supabase/migrations/*.sql | wc -l) migrations"

run < supabase/tests/helpers/fixtures.sql

failed=0
for file in supabase/tests/*.sql; do
  if run < "$file" > "$logs/out" 2>&1; then echo "ok      $file"
  else failed=1; echo "FAILED  $file"; tail -20 "$logs/out"; fi
done
exit $failed
