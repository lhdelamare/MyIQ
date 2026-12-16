#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${1:-$ROOT_DIR/backups}"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
STAGE_DIR="$(mktemp -d)"
ARCHIVE_PATH="$BACKUP_DIR/cogniva-backup-$TIMESTAMP.tar.gz"

cleanup() {
  rm -rf "$STAGE_DIR"
}
trap cleanup EXIT

mkdir -p "$BACKUP_DIR"

echo "[1/3] Gerando snapshot consistente do SQLite (API online backup)..."
npm --prefix "$ROOT_DIR/backend" run --silent backup -- "$STAGE_DIR/database.db"

echo "[2/3] Copiando arquivos de upload (backend/uploads)..."
if [ -d "$ROOT_DIR/backend/uploads" ]; then
  cp -R "$ROOT_DIR/backend/uploads" "$STAGE_DIR/uploads"
else
  mkdir -p "$STAGE_DIR/uploads"
fi

echo "[3/3] Compactando arquivo de backup..."
tar -czf "$ARCHIVE_PATH" -C "$STAGE_DIR" database.db uploads

SIZE="$(du -h "$ARCHIVE_PATH" | awk '{print $1}')"
echo "[OK] Backup concluído: $ARCHIVE_PATH ($SIZE)"
