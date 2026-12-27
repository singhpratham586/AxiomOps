FROM node:22-bookworm-slim AS build
WORKDIR /site
COPY package*.json ./
RUN npm ci --no-fund --no-audit
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
COPY shared ./shared
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /site
ENV HOST=0.0.0.0 PORT=4173 AXIOM_DB=/site/data/axiomops.sqlite
RUN mkdir -p /site/data && chown node:node /site/data
COPY --from=build /site/dist ./dist
COPY serve.mjs ./
COPY server ./server
COPY shared ./shared
USER node
EXPOSE 4173
CMD ["node","serve.mjs"]

