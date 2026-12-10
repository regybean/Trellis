
FROM node:22-bookworm-slim AS base

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends openssl bash && \
  corepack enable

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN pnpm config set store-dir /pnpm/store
RUN pnpm install -g dotenv-cli turbo@^2 --ignore-scripts

FROM base AS prepare

COPY . .

RUN turbo prune @acme/nextjs --docker

FROM base AS builder

ARG STAGE
ARG TURBO_TOKEN
ARG TURBO_TEAM

ENV STAGE=$STAGE
ENV TURBO_TOKEN=$TURBO_TOKEN
ENV TURBO_TEAM=$TURBO_TEAM
ENV CI=true
ENV NODE_ENV=production
ENV TURBO_REMOTE_ONLY=true

ENV APP_ENV=$STAGE
RUN case "$APP_ENV" in \
  staging | production) echo "Building with APP_ENV=$APP_ENV" ;; \
  *) echo "ERROR: APP_ENV must be 'staging' or 'production' for an image build (got '${APP_ENV:-unset}'); set the STAGE build-arg." >&2 && exit 1 ;; \
  esac

ENV NEXT_PUBLIC_WEBAPP=nextjs_slim

# See apps/docs/adr/0002-ci-build-stubs-for-infra-client-env.md
ENV DB_HOST=localhost
ENV REDIS_URL=redis://localhost:6379
ENV MODELS_CHAT='{"provider":"ollama","baseUrl":"http://localhost:11434/v1","model":"qwen2.5:1.5b"}'
ENV MODELS_EMBED='{"provider":"ollama","baseUrl":"http://localhost:11434/v1","model":"nomic-embed-text","dimensions":768}'

COPY --from=prepare /app/out/json/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm install --ignore-scripts

COPY --from=prepare /app/out/full/ .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm turbo build --filter=@acme/nextjs

FROM base AS production

RUN apt-get update && apt-get install -y tini jq curl netcat-openbsd postgresql-client

WORKDIR /app

ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

RUN addgroup --system --gid 1001 nodejs && \
  adduser --system --uid 1001 --ingroup nodejs --disabled-password --shell /usr/sbin/nologin nextjs

RUN mkdir -p /app/.config /app/.cache /app/.local/share/pnpm && \
  chown -R nextjs:nodejs /app

ENV HOME=/app
ENV PNPM_HOME=/app/.local/share/pnpm
ENV PATH="$PNPM_HOME:$PATH"
ENV XDG_CACHE_HOME=/app/.cache


COPY --from=builder --chown=nextjs:nodejs /app/apps/nextjs/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/nextjs/.next/static ./apps/nextjs/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/nextjs/public ./apps/nextjs/public

COPY --from=builder --chown=nextjs:nodejs /app/apps/nextjs/migrations/db ./migrations/db
COPY --from=builder --chown=nextjs:nodejs /app/apps/nextjs/drizzle.config.ts ./drizzle.config.ts
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules

RUN cat package.json
COPY --from=builder --chown=nextjs:nodejs /app/apps/nextjs/package.json ./package.json
RUN cat package.json
COPY --from=builder --chown=nextjs:nodejs /app/apps/nextjs/production.docker.entrypoint.sh ./production.docker.entrypoint.sh
RUN chmod +x ./production.docker.entrypoint.sh

USER nextjs

RUN pnpm config set store-dir /app/.local/share/pnpm/store

EXPOSE 3000

ENTRYPOINT ["/usr/bin/tini", "--", "./production.docker.entrypoint.sh"]
