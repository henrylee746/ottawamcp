# The web app and the MCP server for everyone, as deployed on Fly.io. See fly.toml.
FROM oven/bun:1.4.5-slim AS bun

FROM node:26-bookworm-slim AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
COPY packages/server/package.json packages/server/
COPY packages/web/package.json packages/web/
RUN bun install --frozen-lockfile
COPY . .
# Error messages speak to visitors. The web app reads this when it is built.
ENV OTTAWA_HOSTED=1
RUN bun run --filter @ottawamcp/server build && bun run --filter @ottawamcp/web build
# Streets and the address index. Building them takes about 1.3 GB, more than the server has, so it happens here.
RUN OTTAWA_STREETS_DB=/app/streets.sqlite node packages/server/src/streets/build-streets.ts

FROM node:26-bookworm-slim
WORKDIR /app
COPY --from=build /app /app
ENV NODE_ENV=production \
    OTTAWA_GTFS_DB=/data/gtfs.sqlite \
    OTTAWA_STREETS_DB=/app/streets.sqlite \
    OTTAWA_CLIENT_IP_HEADER=fly-client-ip \
    NODE_OPTIONS=--max-old-space-size=256
EXPOSE 3000
CMD ["sh", "deploy/start.sh"]
