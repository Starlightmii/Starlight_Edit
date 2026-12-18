# =============================================================================
# StarEdit Studio v2.0 Docker Image
#
# Runs the Express 5 + Vite production build with:
#   - 44-tool MCP server at /mcp
#   - FFmpeg for server-side audio/video rendering
#   - Bundled demo projects and real-time WebGL2 GPU frontend
#
# Usage:
#   docker run -p 3000:3000 -v $(pwd)/projects:/app/projects ghcr.io/starlightmii/staredit-studio
# =============================================================================

# ---------------------------------------------------------------------------
# Stage 1: Build the frontend bundle
# ---------------------------------------------------------------------------
FROM node:20-bookworm-slim AS builder

WORKDIR /app

COPY package.json tsconfig.json vite.config.ts index.html ./
RUN npm install --no-audit --no-fund

COPY src/ ./src/
COPY public/ ./public/
COPY server/ ./server/
COPY server.ts metadata.json ./
RUN npm run build

# ---------------------------------------------------------------------------
# Stage 2: Runtime image with FFmpeg
# ---------------------------------------------------------------------------
FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    git \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/public ./public
COPY --from=builder /app/server ./server
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/vite.config.ts ./vite.config.ts
COPY --from=builder /app/index.html ./index.html
COPY --from=builder /app/metadata.json ./metadata.json
COPY projects/ ./projects/

EXPOSE 3000

CMD ["npm", "start"]
