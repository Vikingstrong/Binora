FROM node:24.19.0-bookworm-slim AS build
WORKDIR /app
RUN npm install --global pnpm@12.15.0
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter api build && pnpm --filter web build

FROM build AS runtime
ENV NODE_ENV=production
WORKDIR /app
CMD ["node", "deploy/railway/start.mjs"]
