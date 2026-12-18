# Add-on 39: one image for any host. No dependencies to install.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY web ./web
COPY config ./config
COPY content ./content
ENV NODE_ENV=production PORT=8787 HOST=0.0.0.0 PUBLIC_DEMO=1 TRUST_PROXY=1 LOG_DIR=/data/logs DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/healthz || exit 1
CMD ["node", "server/server.js"]
