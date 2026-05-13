#!/bin/sh
set -e

# Run pending migrations
npx prisma migrate deploy

# Ensure storage directories exist with correct permissions
mkdir -p /app/storage/uploads /app/storage/hls /app/storage/thumbnails

# Fix ownership if running as root (volume mount overrides Dockerfile permissions)
if [ "$(id -u)" = '0' ]; then
  chown -R appuser:appgroup /app/storage
  exec su-exec appuser "$@"
fi

exec "$@"
