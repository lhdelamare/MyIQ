# syntax=docker/dockerfile:1

# ============================================================
# Stage 1: Build Frontend (Vite + React + TypeScript)
# ============================================================
FROM node:22-bookworm-slim AS frontend-builder

WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN NODE_ENV=development npm ci --include=dev

COPY frontend/ ./
RUN NODE_ENV=development npm run build


# ============================================================
# Stage 2: Build Backend (Express + TypeScript + SQLite)
# ============================================================
FROM node:22-bookworm-slim AS backend-builder

WORKDIR /app/backend

# Native build toolchain in case better-sqlite3 / bcrypt need source compilation
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

COPY backend/package.json backend/package-lock.json ./
RUN NODE_ENV=development npm ci --include=dev

COPY backend/ ./
RUN NODE_ENV=development npm run build
RUN npm prune --omit=dev


# ============================================================
# Stage 3: Minimal Production Runtime
# ============================================================
FROM node:22-bookworm-slim AS runner

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=3001

# Compiled frontend bundle served by Express
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist

# Compiled backend + production node_modules
COPY --from=backend-builder /app/backend/dist /app/backend/dist
COPY --from=backend-builder /app/backend/node_modules /app/backend/node_modules
COPY --from=backend-builder /app/backend/package.json /app/backend/package.json

# Default uploads (40 seed SVGs + branding logo) kept as template for fresh volumes
COPY backend/uploads /app/defaults/uploads

# Entrypoint script
COPY docker-entrypoint.sh /app/docker-entrypoint.sh
RUN chmod +x /app/docker-entrypoint.sh

# Pre-create runtime directories
RUN mkdir -p /app/backend/data \
             /app/backend/storage/reports \
             /app/backend/logs \
             /app/backend/uploads/questions \
             /app/backend/uploads/branding

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:${PORT:-3001}/api/health || exit 1

ENTRYPOINT ["/app/docker-entrypoint.sh"]
