# Build a partir da raiz do monorepo: docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @psn-backlog/api...
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @psn-backlog/api build \
 && pnpm deploy --filter @psn-backlog/api --prod --legacy /out \
 && cp -r apps/api/dist /out/dist

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out ./
USER node
EXPOSE 3001
# As migrações rodam no boot (main.ts). SKIP_MIGRATIONS=true desliga.
CMD ["node", "dist/main.js"]
