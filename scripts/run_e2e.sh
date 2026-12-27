#!/usr/bin/env bash
# Full Playwright suite against the isolated TEST-ONLY backend harness.
# The harness resets only the smart_learning_rag_browser_test database and
# backend/data/browser-tests; it never touches the main database.
set -eo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HARNESS_PORT=8123
export PLAYWRIGHT_BROWSERS_PATH="$ROOT/backend/data/playwright"
BROWSER_DB="postgresql+psycopg://smart_learning_rag:smart_learning_rag_dev@127.0.0.1:55432/smart_learning_rag_browser_test"

export E2E_PORT="${E2E_PORT:-5183}"
if lsof -iTCP:"$E2E_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $E2E_PORT is in use. Choose another E2E_PORT." >&2
  exit 1
fi

# Several specs write evidence screenshots into docs/verification/. Those files are
# committed history, so restore them after the run when they were clean before.
cd "$ROOT"
EVIDENCE_CLEAN=0
[ -z "$(git status --porcelain -- docs/verification)" ] && EVIDENCE_CLEAN=1

cd "$ROOT/backend"
DATABASE_URL="$BROWSER_DB" .venv/bin/alembic upgrade head
BROWSER_TEST_DATABASE_URL="$BROWSER_DB" .venv/bin/python -m tests.browser_server &
HARNESS_PID=$!
cleanup() {
  kill "$HARNESS_PID" 2>/dev/null || true
  wait "$HARNESS_PID" 2>/dev/null || true
  if [ "$EVIDENCE_CLEAN" = 1 ]; then git -C "$ROOT" checkout -- docs/verification; fi
}
trap cleanup EXIT

for _ in $(seq 1 120); do
  curl -fs "http://127.0.0.1:$HARNESS_PORT/health" >/dev/null 2>&1 && break
  kill -0 "$HARNESS_PID" 2>/dev/null || { echo "Test harness exited early." >&2; exit 1; }
  sleep 1
done

cd "$ROOT/frontend"
# The UI keeps calling the same-origin /api/v1 (so fixture specs can read headers
# such as X-Total-Count); Vite proxies those calls to the test harness.
RUN_REAL_BACKEND=1 \
BROWSER_TEST_API_URL="http://127.0.0.1:$HARNESS_PORT/api/v1" \
VITE_API_BASE_URL="/api/v1" \
API_PROXY_TARGET="http://127.0.0.1:$HARNESS_PORT" \
  npx playwright test "$@"
