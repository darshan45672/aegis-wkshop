# AEGIS in a container: Mission 09, "Deploy the shield".
# The same image runs on a laptop, a college server or any cloud that runs containers.
# Build: npm run container:build   Run: npm run container:run   (see README)

# ---- stage 1: build the app ----
FROM docker.io/library/node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- stage 2: the image that ships ----
FROM docker.io/library/node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
# No secrets in the image: DATABASE_URL and AEGIS_KEY arrive at run time (--env-file).
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
# The watchtower: the platform restarts the container if this keeps failing.
HEALTHCHECK --interval=15s --timeout=3s --retries=3 CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]
