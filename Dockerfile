# syntax=docker/dockerfile:1

FROM node:22-slim AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.33.2 --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY tsconfig.json tsconfig.build.json ./
COPY src/contract ./src/contract
COPY src/bot ./src/bot
COPY src/cloud ./src/cloud
COPY src/cli/h5-lab.ts src/cli/h5-arcade.ts src/cli/h5-ttt.ts src/cli/h5-demo.ts src/cli/cloud-server.ts ./src/cli/
RUN pnpm build:cloud

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080

RUN corepack enable && corepack prepare pnpm@10.33.2 --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile

COPY --from=builder /app/dist ./dist

USER node
EXPOSE 8080
CMD ["node", "dist/cli/cloud-server.js"]
