#!/bin/sh
set -e

# Create the SQLite file on the data volume if it is not there yet.
touch /data/database.sqlite

# App key: generate once and keep it in the data volume, so restarts
# do not invalidate sessions/tokens.
if [ ! -f /data/.env.docker ]; then
    cp .env.example /data/.env.docker
    # Point the app env at the volume file so the key persists.
fi
cp /data/.env.docker .env
if ! grep -q "^APP_KEY=base64:" .env; then
    php artisan key:generate --force
    cp .env /data/.env.docker
fi

# Run migrations every start (safe, only new ones run).
php artisan migrate --force

# Seed demo data only the first time (flag file lives on the volume).
if [ ! -f /data/.seeded ]; then
    php artisan db:seed --force
    touch /data/.seeded
fi

# Make uploaded posters/videos reachable at /storage/...
php artisan storage:link || true

exec "$@"
