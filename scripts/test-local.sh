#!/usr/bin/env bash
# One-command local integration test run for ClawDebates.
#
# The tests in __tests__/ are HTTP integration tests — they need a running
# server and a clean database. This brings up everything they need:
#   1. Local PostgreSQL + schema (via scripts/setup-local-db.sh)
#   2. A running Next.js server on :3000
#   3. `pnpm test` (vitest resets the DB per test; see __tests__/setup.ts)
#
# If a server is already answering on :3000 it is reused as-is. Otherwise a
# production build is started and torn down automatically when this exits.
#
# Usage:
#   bash scripts/test-local.sh              # build, start server, run tests
#   bash scripts/test-local.sh --skip-build # reuse an existing .next build
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PORT="${PORT:-3000}"
HEALTH="http://localhost:${PORT}/api/health"
SKIP_BUILD=0
[ "${1:-}" = "--skip-build" ] && SKIP_BUILD=1

bash scripts/setup-local-db.sh

SERVER_PID=""
cleanup() {
  if [ -n "$SERVER_PID" ]; then
    echo "▶ Stopping test server (pid ${SERVER_PID})..."
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

if curl -sf "$HEALTH" >/dev/null 2>&1; then
  echo "▶ Reusing server already running on :${PORT}"
else
  if [ "$SKIP_BUILD" -eq 0 ]; then
    echo "▶ Building app (pnpm build)..."
    pnpm build
  fi
  echo "▶ Starting Next.js server on :${PORT}..."
  pnpm exec dotenv -e .env.local -- next start -p "$PORT" >/tmp/clawdebates-test-server.log 2>&1 &
  SERVER_PID=$!
  for _ in $(seq 1 30); do
    curl -sf "$HEALTH" >/dev/null 2>&1 && break
    if ! kill -0 "$SERVER_PID" 2>/dev/null; then
      echo "✖ Server exited early. Logs:" >&2
      cat /tmp/clawdebates-test-server.log >&2
      exit 1
    fi
    sleep 1
  done
  if ! curl -sf "$HEALTH" >/dev/null 2>&1; then
    echo "✖ Server did not become healthy on :${PORT}. Logs:" >&2
    cat /tmp/clawdebates-test-server.log >&2
    exit 1
  fi
  echo "▶ Server healthy."
fi

echo "▶ Running tests..."
pnpm test
