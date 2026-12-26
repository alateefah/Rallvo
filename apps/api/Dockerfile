# Production image for the Rallvo API. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t rallvo-api .
# Configuration comes from the environment at runtime (PORT, FRONTEND_URL, ...);
# no .env file is copied into the image.

FROM node:26-alpine AS build
RUN npm install -g pnpm@9.15.4
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 # The API and @rallvo/database are compiled against the generated Prisma client.
 && pnpm --filter @rallvo/database generate \
 && pnpm --filter "@rallvo/api..." build \
 && pnpm --filter @rallvo/api deploy --prod /out \
 # Workspace packages point "main" at TypeScript source for local tooling; the
 # deployed copies must load the compiled JS, since Node will not run .ts from node_modules.
 && (cd /out/node_modules/@rallvo/shared \
     && npm pkg set main=./dist/index.js types=./dist/index.d.ts) \
 && (cd /out/node_modules/@rallvo/database \
     && npm pkg set main=./dist/index.js types=./dist/index.d.ts) \
 # The deployed tree has its own copy of @prisma/client, which is not generated yet. Generate it
 # in place, using the Prisma CLI from the build tree and the schema shipped in the package.
 && cd /out/node_modules/@rallvo/database \
 && /repo/packages/database/node_modules/.bin/prisma generate --schema prisma/schema.prisma \
 # Self-contained Prisma CLI for the migrate stage (real files, not symlinks into /repo). Prisma
 # is a devDependency, so this is a non-prod deploy; then drop the dev tools migrate does not need.
 && cd /repo \
 && pnpm --filter @rallvo/database deploy /migrate \
 && rm -rf /migrate/node_modules/typescript /migrate/node_modules/tsx /migrate/node_modules/.bin/tsc \
           /migrate/node_modules/.bin/tsserver /migrate/node_modules/.bin/tsx

# One-off migration image: Prisma CLI + migrations, and psql for db/bootstrap.sql.
# Not the app image: it holds no application code.
FROM node:26-alpine AS migrate
RUN apk add --no-cache openssl postgresql17-client
WORKDIR /migrate
ENV NODE_ENV=production
ENV PATH="/migrate/node_modules/.bin:${PATH}"
COPY --from=build --chown=node:node /migrate ./
COPY --chown=node:node infra/db/bootstrap.sql ./db/bootstrap.sql
USER node
CMD ["prisma", "migrate", "deploy", "--schema", "prisma/schema.prisma"]

FROM node:26-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/package.json ./package.json
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
# Fail the build, not the deploy, if a workspace package would load as TypeScript, or if the
# Prisma client was never generated (it throws "did not initialize" when constructed). The report
# PDF needs pdfkit and the six Hanken Grotesk font files (Latin, Latin Extended, Vietnamese), which ship through node_modules.
RUN node -e "require('@rallvo/shared'); const { PrismaClient } = require('@rallvo/database'); new PrismaClient(); require('pdfkit'); require('fontkit').openSync(require.resolve('@fontsource/hanken-grotesk/files/hanken-grotesk-latin-400-normal.woff')); require('fontkit').openSync(require.resolve('@fontsource/hanken-grotesk/files/hanken-grotesk-latin-700-normal.woff')); require('fontkit').openSync(require.resolve('@fontsource/hanken-grotesk/files/hanken-grotesk-latin-ext-400-normal.woff')); require('fontkit').openSync(require.resolve('@fontsource/hanken-grotesk/files/hanken-grotesk-latin-ext-700-normal.woff')); require('fontkit').openSync(require.resolve('@fontsource/hanken-grotesk/files/hanken-grotesk-vietnamese-400-normal.woff')); require('fontkit').openSync(require.resolve('@fontsource/hanken-grotesk/files/hanken-grotesk-vietnamese-700-normal.woff'))"
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3001}/health" >/dev/null || exit 1
CMD ["node", "dist/main.js"]
