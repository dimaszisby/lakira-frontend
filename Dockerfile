# The production image (ADR-0048), run as a service in lakira-backend's Compose stacks
# (ADR-0047). Its contract is docs/reference/production-image.md; scripts/image-smoke.sh proves it.

# ── The base of both stages ─────────────────────────────────────────────────
# Pinned by version and digest (ADR-0071). Docker reads only the digest, so change the two together.
# Dependabot proposes updates weekly, and nothing else reports a vulnerable Node here: merge them
# promptly. The major follows .nvmrc (ADR-0018); the smoke test fails when they disagree.
FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base

# ── Stage 1: build ──────────────────────────────────────────────────────────
FROM base AS build
WORKDIR /app

# NEXT_PUBLIC_* values are inlined by `next build`, the API origin into the Content Security
# Policy too, so they are build arguments and an image serves one environment. Without the app's
# own URL, every page that loads its data on the server renders 404.
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_API_BASE_URL
ARG NEXT_PUBLIC_SITE_URL
RUN for name in NEXT_PUBLIC_APP_URL NEXT_PUBLIC_API_BASE_URL; do \
    eval "value=\${$name}"; \
    case "$value" in \
      http://*|https://*) ;; \
      *) echo "build argument $name is required, as an http(s):// URL" >&2; exit 1 ;; \
    esac; \
  done

# Nothing here runs Cypress, whose install script would download its binary (ADR-0019).
ENV CYPRESS_INSTALL_BINARY=0 \
  NEXT_TELEMETRY_DISABLED=1 \
  NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
  NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL \
  NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL

COPY package*.json ./
RUN npm ci
COPY . .
# What ships is made unwritable by group and others here, in a stage that does not ship, so the
# runtime's copies keep the modes without a second layer of every file (ADR-0060).
RUN NEXT_OUTPUT=standalone npm run build \
  && chmod -R go-w .next/standalone .next/static public

# ── Stage 2: runtime ────────────────────────────────────────────────────────
FROM base AS runtime
ENV NODE_ENV=production \
  NEXT_TELEMETRY_DISABLED=1 \
  HOSTNAME=0.0.0.0 \
  PORT=3000
# Alpine's fixes are taken at build time rather than whenever the base is next updated. Node as
# PID 1 ignores SIGTERM unless it installs a handler; dumb-init forwards it. `node server.js` runs
# no Node package manager, so the base image's npm, npx, corepack and yarn are removed (ADR-0060).
RUN apk upgrade --no-cache \
  && apk add --no-cache dumb-init \
  && rm -rf /usr/local/lib/node_modules /opt/yarn-v* \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app

# The standalone server, plus the two folders it serves but does not copy itself. Root owns them
# and no one else can write them, so the server cannot rewrite what it serves (ADR-0060). The one path
# it writes is .next/cache, where /_next/image keeps what it resizes; without it, each such
# request logs an unhandled rejection.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
RUN install -d -o node -g node .next/cache

USER node
EXPOSE 3000
# Alpine has no curl; Node's fetch does the same job. --start-interval needs Docker Engine 25+.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=2s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "server.js"]
