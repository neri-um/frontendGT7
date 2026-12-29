FROM node:24-alpine AS build

WORKDIR /app

COPY index.html style.css config.js ./
COPY src ./src
COPY scripts/build.mjs ./scripts/build.mjs

RUN node scripts/build.mjs

FROM node:24-alpine AS runtime

ENV NODE_ENV=production \
    PORT=3000 \
    STATIC_ROOT=/app/dist \
    BENCHMARK_USE_MOCKS=true \
    BENCHMARK_TIMEOUT_MS=5000

WORKDIR /app

COPY scripts/serve.mjs ./scripts/serve.mjs
COPY --from=build /app/dist ./dist

USER node

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "scripts/serve.mjs"]
