#!/usr/bin/env bash
# Arranca la imagen del servidor, comprueba /health y /api/economy, y la detiene.
# Uso: ./scripts/container-smoke.sh imagen:etiqueta
set -euo pipefail
IMAGE="$1"
NAME="gd-smoke-$$"

cleanup() { docker stop "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run -d --rm --name "$NAME" -p 2567:2567 "$IMAGE" >/dev/null
for _ in $(seq 1 30); do
  if curl -fsS http://localhost:2567/health >/dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS http://localhost:2567/health | grep -q '"ok":true'
curl -fsS http://localhost:2567/api/economy | grep -q '"chestSlots"'
docker logs "$NAME"
echo "OK: el contenedor responde"
