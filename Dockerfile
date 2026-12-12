FROM node:24-slim

WORKDIR /app

COPY package.json bun.lock ./
RUN npm install --no-audit --no-fund --legacy-peer-deps

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV DASTAAN_DATA_DIR=/app/data
EXPOSE 3000

RUN mkdir -p /app/data && chown -R node:node /app
USER node

CMD ["npm", "start"]
