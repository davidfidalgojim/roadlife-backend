FROM node:24.12.0-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && chown node:node /app
COPY --chown=node:node . .

USER node
ENV NODE_ENV=development
ENV HOST=0.0.0.0
EXPOSE 3000
CMD ["npm", "run", "start:dev"]
