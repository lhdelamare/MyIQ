#!/bin/sh
set -e

# Ensure runtime directories exist (works cleanly with mounted persistent volumes)
mkdir -p /app/backend/data \
         /app/backend/storage/reports \
         /app/backend/logs \
         /app/backend/uploads/questions \
         /app/backend/uploads/branding

# Populate default seed assets (SVGs + logo.png) into uploads volume without overwriting user files
if [ -d /app/defaults/uploads/questions ]; then
  for f in /app/defaults/uploads/questions/*; do
    [ -e "$f" ] || continue
    base=$(basename "$f")
    [ -e "/app/backend/uploads/questions/$base" ] || cp "$f" "/app/backend/uploads/questions/$base"
  done
fi

if [ -d /app/defaults/uploads/branding ]; then
  for f in /app/defaults/uploads/branding/*; do
    [ -e "$f" ] || continue
    base=$(basename "$f")
    [ -e "/app/backend/uploads/branding/$base" ] || cp "$f" "/app/backend/uploads/branding/$base"
  done
fi

exec node /app/backend/dist/index.js
