FROM node:22-alpine
# Build: 2026-12-19 (aggiornamento di prova per ricostruire il container)
WORKDIR /app
ENV NODE_ENV=production PORT=5000 DATA_DIR=/app/data
COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY shared ./shared
COPY public ./public
RUN mkdir -p /app/data && chown node:node /app/data
VOLUME /app/data
EXPOSE 5000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:5000/health || exit 1
CMD ["node", "server/index.js"]
