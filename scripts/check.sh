#!/usr/bin/env bash
# Corre todas las verificaciones locales y termina con error si alguna falla.
set -euo pipefail
cd "$(dirname "$0")/.."
pnpm lint
pnpm typecheck
pnpm test
pnpm --filter @gol/shared sim 200
pnpm build
echo "TODO EN VERDE"
