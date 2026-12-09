# NX Blog: static blog pages + MCP server (Coolify resource, base directory /blog)
FROM node:22-bookworm-slim

# chromium + fonts: render_image (HTML to PNG). curl + wget: Coolify's health check.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl wget chromium fonts-noto-core \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY assets ./assets
COPY shell ./shell

ENV NODE_ENV=production \
    PORT=3000 \
    CHROMIUM_PATH=/usr/bin/chromium \
    CONTENT_DIR=/data/content \
    CACHE_DIR=/data/cache \
    DIST_DIR=/data/dist

EXPOSE 3000

# No Docker HEALTHCHECK: Coolify/Traefik only route to a container once its
# health check passes, and a failing check leaves the blog unreachable.
# GET /healthz is still available for monitoring.

CMD ["node", "src/server.js"]
