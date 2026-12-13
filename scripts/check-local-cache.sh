#!/usr/bin/env bash
# Checks serve-stale behaviour of public pages through the local caching proxy
# (infra/local-cache/nginx.conf). Phase 0 spike; results in docs/decisions/0003.
#
# Needs: Docker running, `pnpm build` done, nothing else listening on port 3000.
# It starts its own API, and briefly stops the local database and the API.
# Everything is restored on exit. Takes about 90 seconds.
#
# Usage: pnpm check:cache

set -u
cd "$(dirname "$0")/.."

CACHE_URL="http://localhost:8080/spike/team"
API_URL="http://localhost:3000"
EXPIRY_WAIT=32 # cache lifetime is 30 s
API_PID=""
FAILED=0

pass() { printf '  PASS  %s\n' "$1"; }
fail() { printf '  FAIL  %s\n' "$1"; FAILED=1; }
step() { printf '\n%s\n' "$1"; }

start_api() {
  (cd apps/api && PORT=3000 node dist/main.js >/dev/null 2>&1) &
  API_PID=$!
  for _ in $(seq 1 40); do
    curl -s -o /dev/null "$API_URL/api/health" && return 0
    sleep 0.25
  done
  echo "API did not start" >&2
  exit 1
}

stop_api() {
  if [ -n "$API_PID" ]; then
    pkill -P "$API_PID" 2>/dev/null
    kill "$API_PID" 2>/dev/null
    wait "$API_PID" 2>/dev/null
    API_PID=""
  fi
}

start_db() {
  docker compose start db >/dev/null 2>&1
  for _ in $(seq 1 40); do
    docker compose exec -T db pg_isready -q 2>/dev/null && return 0
    sleep 0.5
  done
}

cleanup() {
  stop_api
  start_db
  docker compose --profile cache stop cache >/dev/null 2>&1
}
trap cleanup EXIT

# fetch URL -> sets STATUS, CACHE (X-Cache-Status) and UPDATED (<time datetime>)
fetch() {
  local headers body
  headers=$(mktemp)
  body=$(curl -s -D "$headers" "$1")
  STATUS=$(awk 'NR==1 {print $2}' "$headers")
  CACHE=$(grep -i '^x-cache-status:' "$headers" | awk '{print $2}' | tr -d '\r')
  UPDATED=$(printf '%s' "$body" | sed -n 's/.*<time datetime="\([^"]*\)".*/\1/p' | head -n 1)
  rm -f "$headers"
}

# --- preconditions -----------------------------------------------------------
[ -f apps/api/dist/main.js ] || { echo "Run pnpm build first." >&2; exit 1; }
if curl -s -o /dev/null "$API_URL/api/health"; then
  echo "Something is already listening on port 3000 (pnpm dev?). Stop it first." >&2
  exit 1
fi

step "Setup: database, fresh cache, API"
start_db
docker compose --profile cache up -d --force-recreate cache >/dev/null 2>&1
start_api
for _ in $(seq 1 20); do
  curl -s -o /dev/null "http://localhost:8080/api/health" && break
  sleep 0.25
done

# --- 1. cached -----------------------------------------------------------------
step "1. A page is cached"
fetch "$CACHE_URL"
[ "$STATUS" = 200 ] && [ "$CACHE" = MISS ] && pass "first request: 200 MISS" || fail "first request: $STATUS $CACHE"
FIRST_UPDATED=$UPDATED
fetch "$CACHE_URL"
[ "$STATUS" = 200 ] && [ "$CACHE" = HIT ] && pass "second request: 200 HIT" || fail "second request: $STATUS $CACHE"
[ "$UPDATED" = "$FIRST_UPDATED" ] && pass "same page served (last updated $FIRST_UPDATED)" || fail "page changed: $UPDATED"

# --- 2. database down ----------------------------------------------------------
step "2. Database down: last copy served"
docker compose stop db >/dev/null 2>&1
direct=$(curl -s -o /dev/null -w '%{http_code}' "$API_URL/spike/team")
[ "$direct" = 503 ] && pass "origin answers 503" || fail "origin answered $direct"
echo "  ... waiting ${EXPIRY_WAIT}s for the cached copy to expire"
sleep "$EXPIRY_WAIT"
fetch "$CACHE_URL"
fetch "$CACHE_URL" # the first request after expiry may only start a background refresh
[ "$STATUS" = 200 ] && pass "visitor still gets 200 ($CACHE)" || fail "visitor got $STATUS ($CACHE)"
[ "$UPDATED" = "$FIRST_UPDATED" ] && pass "old last-updated time shown" || fail "last updated is '$UPDATED'"
start_db

# --- 3. app down ---------------------------------------------------------------
step "3. App down: last copy served"
stop_api
direct=$(curl -s -o /dev/null -w '%{http_code}' "$API_URL/spike/team")
[ "$direct" = 000 ] && pass "origin unreachable" || fail "origin answered $direct"
fetch "$CACHE_URL"
[ "$STATUS" = 200 ] && pass "visitor still gets 200 ($CACHE)" || fail "visitor got $STATUS ($CACHE)"
[ "$UPDATED" = "$FIRST_UPDATED" ] && pass "old last-updated time shown" || fail "last updated is '$UPDATED'"
fetch "http://localhost:8080/spike/never-cached"
# 502 if the connection is refused, 504 if it times out (Docker Desktop does the latter).
case "$STATUS" in
  502 | 504) pass "never-cached page gives a clear gateway error ($STATUS)" ;;
  *) fail "never-cached page gave $STATUS" ;;
esac

# --- 4. recovery ---------------------------------------------------------------
step "4. Recovery: fresh page returns"
start_api
recovered=""
for _ in $(seq 1 10); do
  fetch "$CACHE_URL"
  if [ "$STATUS" = 200 ] && [ -n "$UPDATED" ] && [ "$UPDATED" != "$FIRST_UPDATED" ]; then
    recovered=1
    break
  fi
  sleep 1
done
[ -n "$recovered" ] && pass "new page served (last updated $UPDATED)" || fail "still serving the old page"

echo
if [ "$FAILED" = 0 ]; then echo "All checks passed."; else echo "Some checks failed."; fi
exit "$FAILED"
