FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
COPY demo-service/package.json ./demo-service/
RUN npm ci --workspace client --include=dev --no-fund --no-audit
COPY client ./client
COPY docs/screenshots/overview.png ./docs/screenshots/overview.png
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/client/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/api/health || exit 1
