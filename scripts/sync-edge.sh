#!/usr/bin/env bash
# Copia el catálogo de productos a las Edge Functions antes de desplegarlas.
set -euo pipefail
cd "$(dirname "$0")/.."
cp packages/shared/src/billing/products.ts supabase/functions/_shared/products.ts
cp packages/shared/src/progression/season.ts supabase/functions/_shared/season.ts
echo "Edge Functions sincronizadas"
