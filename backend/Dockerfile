FROM node:20-alpine
WORKDIR /app

# pg_dump for the daily database backup (owner 6.85). Client major matches the
# PostgreSQL 16 server (docker-compose / Coolify resource).
RUN apk add --no-cache postgresql16-client

# Install prod deps first (better layer caching)
COPY package.json package-lock.json* ./
RUN npm install --omit=dev && npm cache clean --force

COPY src ./src
COPY standards ./standards
COPY site-content ./site-content

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000

# Apply schema (idempotent) then start. Seeding is a manual one-off, never on boot.
CMD ["sh", "-c", "node src/db/migrate.js && node src/server.js"]
