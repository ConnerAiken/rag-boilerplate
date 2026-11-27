FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY scripts ./scripts
COPY sample-docs ./sample-docs
COPY eval ./eval

ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "src/server.js"]
