# VegaFact for a cloud server. Build from web/:  docker build -t vegafact .
# The image holds no secrets; configuration comes from the environment (see deploy/.env.example).

FROM node:24.10.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Cloud wording in the interface ("en el servidor" instead of "en este equipo").
ENV VEGA_DEPLOYMENT=cloud
RUN npm run build && npm prune --omit=dev

FROM node:24.10.0-bookworm-slim
ENV NODE_ENV=production \
    VEGA_DEPLOYMENT=cloud \
    VEGA_DOCUMENTS_PATH=/app/data/documents \
    PORT=3000
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# IBM Plex (OFL) embedded in the printed documents; read from server/fonts at runtime.
COPY --from=build /app/server/fonts ./server/fonts
# Migrations and the migration runner, used by the one-shot "migrate" service.
COPY --from=build /app/db ./db
COPY --from=build /app/scripts ./scripts
RUN mkdir -p /app/data/documents && chown -R node:node /app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Inside the container it listens on all interfaces; only the reverse proxy can reach it.
CMD ["node", "node_modules/vinext/dist/cli.js", "start", "--hostname", "0.0.0.0", "--port", "3000"]
