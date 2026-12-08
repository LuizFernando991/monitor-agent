FROM node:24-slim

WORKDIR /app

COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm ci

COPY tsconfig.json ./
COPY src ./src

RUN mkdir -p /run/agent-token && chown node:node /run/agent-token
USER node

EXPOSE 3000
CMD ["node", "--import", "tsx", "src/server.ts"]
