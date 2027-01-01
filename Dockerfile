FROM node:22-alpine

RUN apk add --no-cache python3 make g++
WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

COPY backend/ ./
RUN mkdir -p /data && chown -R node:node /app/backend /data

ENV NODE_ENV=production
ENV DATABASE_PATH=/data/darkwatch.sqlite3
EXPOSE 4000
USER node

CMD ["node", "server.js"]
