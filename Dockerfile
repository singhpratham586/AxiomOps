FROM node:24-bookworm-slim AS build
WORKDIR /site
COPY package*.json ./
RUN npm ci --no-fund --no-audit
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
COPY live/guides.mjs ./live/guides.mjs
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /site
ENV HOST=0.0.0.0 PORT=4173
COPY --from=build /site/dist ./dist
COPY --from=build /site/node_modules ./node_modules
COPY package.json serve.mjs ./
COPY api ./api
COPY live ./live
USER node
EXPOSE 4173
CMD ["node","serve.mjs"]
