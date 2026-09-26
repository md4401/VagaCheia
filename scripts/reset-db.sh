#!/usr/bin/env bash
# Recria o banco local do zero (apenas desenvolvimento).
set -euo pipefail
DB=${1:-vagacheia}
psql "${ADMIN_URL:-postgres://postgres:postgres@localhost:5432/postgres}" -q \
  -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" -c "CREATE DATABASE $DB"
DATABASE_URL="postgres://postgres:postgres@localhost:5432/$DB" npx tsx scripts/migrate.ts
