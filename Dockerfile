# Unified Full-Stack Dove Container for Sevalla (Frontend SPA + Hono API + Managed PostgreSQL)
# ---- 1. Build Frontend ----
FROM node:20-bookworm-slim AS frontend-builder

WORKDIR /app/frontend
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- 2. Build Backend ----
FROM node:20-bookworm-slim AS backend-builder

WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
# msedge-tts publishes compiled JS but has a pnpm-only preinstall gate.
# No backend dependency needs lifecycle scripts for this TypeScript runtime.
RUN npm ci --ignore-scripts
COPY backend/tsconfig.json backend/tsconfig.build.json ./
COPY backend/src ./src
COPY backend/drizzle-pg ./drizzle-pg
RUN npm run build
RUN npm prune --omit=dev --ignore-scripts

# ---- 3. Unified Runtime ----
FROM node:20-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    STATIC_DIR=/app/public

COPY --from=backend-builder /app/backend/package.json ./
COPY --from=backend-builder /app/backend/node_modules ./node_modules
COPY --from=backend-builder /app/backend/dist ./dist
COPY --from=backend-builder /app/backend/drizzle-pg ./drizzle-pg
COPY --from=frontend-builder /app/frontend/dist ./public

RUN chown -R node:node /app
USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/index.js"]
