#!/bin/sh
set -e

DB_URL="${DATABASE_URL:-file:/app/data/devsphere.db}"

case "$DB_URL" in
  file:*)
    DB_PATH="${DB_URL#file:}"
    case "$DB_PATH" in
      /*) ;;
      *) DB_PATH="/app/prisma/$DB_PATH" ;;
    esac
    mkdir -p "$(dirname "$DB_PATH")"
    if [ ! -s "$DB_PATH" ]; then
      cp /app/backend/devsphere-template.db "$DB_PATH"
    fi
    ;;
esac

exec python -m uvicorn app.main:app --app-dir /app/backend --host 0.0.0.0 --port "${PORT:-8001}"
