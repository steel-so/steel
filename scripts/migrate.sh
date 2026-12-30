#!/usr/bin/env bash
# Applies the pending Prisma migrations from an already built Steel image.
#
#   DATABASE_URL=postgresql://... scripts/migrate.sh <image>
#
# The image carries the Prisma CLI, the schema and the migrations in
# /app/migrate (Dockerfile, ADR 0107), so the server never runs `pnpm install`:
# that took the homologação host out of memory on 2026-12-30.
#
# Host network: DATABASE_URL is written from the host's point of view.
set -euo pipefail

image="${1:-}"
[[ -n "$image" ]] || { sed -n '2,4p' "$0" | sed 's/^# \{0,1\}//'; exit 64; }
[[ -n "${DATABASE_URL:-}" ]] || { echo '[migrate] DATABASE_URL is not set' >&2; exit 1; }

exec docker run --rm --network host --memory "${MIGRATE_MEMORY:-512m}" \
  --env DATABASE_URL --env CHECKPOINT_DISABLE=1 \
  --workdir /app/migrate "$image" \
  node node_modules/prisma/build/index.js migrate deploy
