# Imagen del servidor de juego (multi-arquitectura: amd64 y arm64 para Oracle Ampere).
# Se construye desde la RAÍZ del repositorio:  docker build -f apps/server/Dockerfile .
FROM node:22-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter "@gol/server..."
RUN pnpm --filter @gol/server build
RUN pnpm --filter @gol/server deploy --prod --legacy /out

FROM node:22-slim
ENV NODE_ENV=production PORT=2567 ECONOMY_CONFIG=/app/config/economy.json
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/package.json ./package.json
COPY --from=build /repo/apps/server/dist ./dist
COPY --from=build /repo/apps/server/config ./config
USER node
EXPOSE 2567
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:2567/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]
