#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Uso: ./scripts/restore.sh <caminho-do-backup.tar.gz>"
  exit 1
fi

ARCHIVE_PATH="$1"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [ ! -f "$ARCHIVE_PATH" ]; then
  echo "[Erro] Arquivo não encontrado: $ARCHIVE_PATH"
  exit 1
fi

STAGE_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$STAGE_DIR"
}
trap cleanup EXIT

echo "IMPORTANTE: Pare a aplicação (ex.: pm2 stop cogniva) antes de restaurar."
echo "[1/3] Extraindo backup..."
tar -xzf "$ARCHIVE_PATH" -C "$STAGE_DIR"

if [ ! -f "$STAGE_DIR/database.db" ]; then
  echo "[Erro] O arquivo de backup não contém database.db."
  exit 1
fi

echo "[2/3] Restaurando backend/data/database.db..."
mkdir -p "$ROOT_DIR/backend/data"
rm -f "$ROOT_DIR/backend/data/database.db-wal" "$ROOT_DIR/backend/data/database.db-shm"
cp "$STAGE_DIR/database.db" "$ROOT_DIR/backend/data/database.db"

echo "[3/3] Restaurando backend/uploads..."
if [ -d "$STAGE_DIR/uploads" ]; then
  rm -rf "$ROOT_DIR/backend/uploads"
  cp -R "$STAGE_DIR/uploads" "$ROOT_DIR/backend/uploads"
fi

echo "[OK] Restauração concluída. Reinicie a aplicação (ex.: pm2 start cogniva)."
