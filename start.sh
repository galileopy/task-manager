#!/usr/bin/env bash
# Prerequisites: Node.js >= 18 and pnpm installed
# Launches the NestJS server on port 10000 (per meta.json)

set -e
cd "$(dirname "$0")"

if ! command -v pnpm >/dev/null 2>&1; then
  echo "pnpm not found; installing via corepack..."
  corepack enable >/dev/null 2>&1 || true
fi

# Install deps if node_modules missing or stale
if [ ! -d node_modules ] || [ package.json -nt node_modules ]; then
  pnpm install --prefer-offline
fi

# Build TypeScript
pnpm run build

# Launch
echo "Starting Task Manager on http://localhost:10000"
exec node dist/main
