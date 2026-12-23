# Production image for the Rallvo API. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t rallvo-api .
# Configuration comes from the environment at runtime (PORT, FRONTEND_URL, ...);
# no .env file is copied into the image.

FROM node:26-alpine AS build
RUN npm install -g pnpm@9.15.4
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter "@rallvo/api..." build \
 && pnpm --filter @rallvo/api deploy --prod /out \
 # Workspace packages point "main" at TypeScript source for local tooling; the
 # deployed copy must load the compiled JS, since Node will not run .ts from node_modules.
 && cd /out/node_modules/@rallvo/shared \
 && npm pkg set main=./dist/index.js types=./dist/index.d.ts

FROM node:26-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/package.json ./package.json
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
# Fail the build, not the deploy, if a workspace package would load as TypeScript.
RUN node -e "require('@rallvo/shared')"
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3001}/health" >/dev/null || exit 1
CMD ["node", "dist/main.js"]
