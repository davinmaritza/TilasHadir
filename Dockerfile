# syntax=docker/dockerfile:1
# --- Tahap 1: install semua dependency & build frontend ---
FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock .npmrc ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run typecheck && bun run build

# --- Tahap 2: runtime ramping (hanya express + compression) ---
FROM oven/bun:1-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    TZ=Asia/Jakarta
COPY package.json bun.lock .npmrc ./
RUN bun install --production --frozen-lockfile && rm -rf /root/.bun/install/cache
COPY --chown=bun:bun server ./server
COPY --from=build --chown=bun:bun /app/dist ./dist
# Jalankan sebagai user non-root
USER bun
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["bun", "server/index.ts"]
