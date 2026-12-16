#!/usr/bin/env bash
set -euo pipefail

echo "=========================================="
echo "  Cogniva — Instalação e Configuração"
echo "=========================================="

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "[OK] Arquivo .env criado a partir de .env.example"
else
  echo "[OK] Arquivo .env já existe"
fi

echo "[1/3] Instalando dependências (raiz, backend e frontend)..."
npm run install:all

echo "[2/3] Inicializando banco SQLite e dados iniciais (seed)..."
npm run seed

echo "[3/3] Gerando build de verificação..."
npm run build

echo ""
echo "=========================================="
echo "  Instalação concluída com sucesso!"
echo "  Desenvolvimento: npm run dev"
echo "  Produção:        npm start"
echo "=========================================="
