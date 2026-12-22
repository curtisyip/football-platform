#!/usr/bin/env bash
# Restore test (N12; decision 0016): dumps a database, restores the dump into a new, empty
# local database, and checks that every table came back row for row (count and checksum)
# and that the restored schema is current with the migrations. Read-only on the source.
#
# Source: the local database, or the database at RESTORE_SOURCE_URL when set (for the
# hosted one, its unpooled URL). The URL is passed through the environment and never
# printed. Needs Docker running (docker compose up -d) and `pnpm install` done.
#
# Usage: pnpm check:restore
#        RESTORE_SOURCE_URL=... pnpm check:restore

set -euo pipefail
cd "$(dirname "$0")/.."

TARGET="restore_check"
DUMP="$(mktemp -t football-restore.XXXXXX)"
FAILED=0

local_psql() { docker compose exec -T db psql -U football -v ON_ERROR_STOP=1 -tAq "$@"; }
cleanup() {
  rm -f "$DUMP"
  local_psql -d postgres -c "DROP DATABASE IF EXISTS $TARGET" >/dev/null 2>&1 || true
}
trap cleanup EXIT

if [ -n "${RESTORE_SOURCE_URL:-}" ]; then
  echo "Source: the database at RESTORE_SOURCE_URL"
  dump() {
    docker compose exec -T -e RESTORE_SOURCE_URL db sh -c \
      'pg_dump --format=custom --schema=public --no-owner --no-privileges "$RESTORE_SOURCE_URL"'
  }
  source_psql() {
    docker compose exec -T -e RESTORE_SOURCE_URL db sh -c \
      'psql "$RESTORE_SOURCE_URL" -v ON_ERROR_STOP=1 -tAq'
  }
else
  echo "Source: the local database"
  dump() {
    docker compose exec -T db pg_dump -U football --format=custom --schema=public \
      --no-owner --no-privileges football_platform
  }
  source_psql() { local_psql -d football_platform; }
fi

echo "Dumping..."
dump > "$DUMP"
printf '  %s bytes\n' "$(wc -c < "$DUMP" | tr -d ' ')"

echo "Restoring into a new, empty database ($TARGET)..."
local_psql -d postgres -c "DROP DATABASE IF EXISTS $TARGET" >/dev/null 2>&1
local_psql -d postgres -c "CREATE DATABASE $TARGET" >/dev/null
# The dump creates the public schema itself, so start without one.
local_psql -d "$TARGET" -c "DROP SCHEMA public" >/dev/null
docker compose exec -T db pg_restore -U football -d "$TARGET" --no-owner --no-privileges \
  --exit-on-error < "$DUMP"

echo "Comparing every table..."
TABLES_SQL="SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1"
fingerprint() {
  # One line per table: name, row count, checksum of every row.
  local tables sql=""
  tables="$(echo "$TABLES_SQL" | "$@")"
  for t in $tables; do
    sql+="SELECT '$t' || ' ' || count(*) || ' ' || coalesce(md5(string_agg(r::text, E'\\n' ORDER BY r::text)), '-') FROM public.\"$t\" r;"
  done
  echo "$sql" | "$@"
}
SOURCE_PRINT="$(fingerprint source_psql)"
TARGET_PRINT="$(fingerprint local_psql -d "$TARGET")"
while read -r table count _; do
  printf '  %-28s %8s rows\n' "$table" "$count"
done <<< "$SOURCE_PRINT"
if [ "$SOURCE_PRINT" = "$TARGET_PRINT" ] && [ -n "$SOURCE_PRINT" ]; then
  echo "  PASS  every table matches, row for row"
else
  echo "  FAIL  the restored tables differ:"
  diff <(echo "$SOURCE_PRINT") <(echo "$TARGET_PRINT") || true
  FAILED=1
fi

echo "Checking the restored schema against the migrations..."
if (cd apps/api && DATABASE_URL="postgresql://football:football@localhost:5432/$TARGET" \
  pnpm --silent exec prisma migrate status < /dev/null 2>&1 | grep -q "Database schema is up to date"); then
  echo "  PASS  schema is up to date"
else
  echo "  FAIL  the restored schema is not current with the migrations"
  FAILED=1
fi

[ "$FAILED" -eq 0 ] && echo "Restore check passed." || echo "Restore check FAILED."
exit "$FAILED"
