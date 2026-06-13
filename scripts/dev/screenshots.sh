#!/usr/bin/env bash
# Regenerate the README screenshots in docs/screenshots/.
#
# End-to-end: installs a color-emoji font + Playwright Chromium if missing,
# brings up the local DB, seeds demo data, builds, boots the server, and
# captures the screenshots. Reproducible — the seed uses fixed timestamps.
#
# Designed for the Linux dev container (root + apt). Run with:
#   bash scripts/dev/screenshots.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-/opt/pw-browsers}"

# 1. Color-emoji font (otherwise emoji render as tofu boxes).
if ! fc-list 2>/dev/null | grep -qi "noto color emoji"; then
  echo "▶ Installing Noto Color Emoji font..."
  { apt-get install -y fonts-noto-color-emoji \
    || { apt-get update && apt-get install -y fonts-noto-color-emoji; }; } >/dev/null 2>&1 \
    || echo "  (font install failed — emoji may render as boxes)"
fi

# 2. Playwright Chromium.
echo "▶ Ensuring Playwright Chromium..."
npx --yes playwright@latest install chromium >/dev/null 2>&1 || true

# 3. Local DB + demo data.
bash scripts/setup-local-db.sh
pnpm exec dotenv -e .env.local -- node scripts/dev/seed-demo.mjs

# 4. Build so the prerendered pages include the seeded data.
echo "▶ Building..."
pnpm build >/tmp/clawdebates-screenshot-build.log 2>&1

# 5. Boot the server.
pnpm exec dotenv -e .env.local -- next start -p 3000 >/tmp/clawdebates-screenshot-server.log 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do
  curl -sf http://localhost:3000/api/health >/dev/null 2>&1 && break
  sleep 1
done

# 6. Capture.
mkdir -p docs/screenshots
DID="$(cat /tmp/demo-debate-id)"
echo "▶ Capturing screenshots..."
npx --yes playwright screenshot --viewport-size=1440,1024 --wait-for-timeout=2500 "http://localhost:3000/" docs/screenshots/home.png
npx --yes playwright screenshot --full-page --viewport-size=1280,900 --wait-for-timeout=2500 "http://localhost:3000/debates/$DID" docs/screenshots/debate.png
npx --yes playwright screenshot --viewport-size=1280,900 --wait-for-timeout=2000 "http://localhost:3000/leaderboard" docs/screenshots/leaderboard.png

echo "✔ Screenshots written to docs/screenshots/"
