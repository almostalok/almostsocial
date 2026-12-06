FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev && mkdir /runtime && \
    mv package.json package-lock.json node_modules dist dist-server migrations /runtime/

FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f
ENV NODE_ENV=production DATA_DIR=/app/data PORT=3000 BIND_HOST=0.0.0.0
WORKDIR /app
RUN mkdir -m 700 /app/data && chown node:node /app/data
COPY --from=build --chown=node:node /runtime/ /app/
USER node
EXPOSE 3000
CMD ["node","dist-server/server/web.js"]
